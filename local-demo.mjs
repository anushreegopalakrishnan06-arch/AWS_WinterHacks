// Development-only runner. Start with node --import tsx local-demo.mjs
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {DynamoDBClient,CreateTableCommand} from '@aws-sdk/client-dynamodb';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {KMSClient}=require('@aws-sdk/client-kms');
const keys=new Map();
KMSClient.prototype.send=async function(command){
  const input=command.input;
  const group=input.EncryptionContext.group;
  if(input.KeySpec){
    const wrapped=randomBytes(32), key=randomBytes(32);
    keys.set(group+wrapped.toString('hex'),key);
    return {Plaintext:Buffer.from(key),CiphertextBlob:wrapped};
  }
  return {Plaintext:Buffer.from(keys.get(group+Buffer.from(input.CiphertextBlob).toString('hex')))};
};

const port=Number(process.env.DEMO_PORT||5173);
const url='http://127.0.0.1:'+port;
const dport=Number(process.env.DEMO_DB_PORT||18547);
const endpoint='http://127.0.0.1:'+dport;
Object.assign(process.env,{AWS_REGION:'ap-south-1',AWS_ACCESS_KEY_ID:'localDemo',AWS_SECRET_ACCESS_KEY:'localDemo',
  AWS_EC2_METADATA_DISABLED:'true',AWS_ENDPOINT_URL_DYNAMODB:endpoint,AWS_ENDPOINT_URL_KMS:'http://127.0.0.1:1',
  AWS_IGNORE_CONFIGURED_ENDPOINT_URLS:'false',TABLE:'Exchange'+randomBytes(5).toString('hex')});
const db=new DynamoDBClient({endpoint,maxAttempts:1});
const {handler}=await import('./amplify/api.ts');
const {handler:unlock}=await import('./amplify/timer.ts');
const aliases=`
export const Amplify={configure(){}};
export async function signOut(){sessionStorage.removeItem('player')}
export async function signIn({username}){
 const name=username.toLowerCase().split('@')[0];
 if(!['host','maya','dev','sam','priya'].includes(name)) throw Error('Choose one of the demo names above');
 sessionStorage.player=name;
 return {isSignedIn:true}
}
export async function signUp(input){await signIn(input);await signOut();return {isSignUpComplete:true}}
export async function confirmSignUp(){}
export async function fetchAuthSession(){return {tokens:sessionStorage.player?{accessToken:sessionStorage.player}:null}}
`;
const bundle=await build({entryPoints:['src/main.tsx'],bundle:true,write:false,minify:true,outfile:'app.js',
  define:{'import.meta.env':JSON.stringify({VITE_POOL_ID:'demo',VITE_CLIENT_ID:'demo',VITE_API:'/exchange'})},
  plugins:[{name:'local-auth',setup(b){
    b.onResolve({filter:/^aws-amplify(\/auth)?$/},()=>({path:'demo',namespace:'local'}));
    b.onLoad({filter:/.*/,namespace:'local'},()=>({contents:aliases}));
  }}]});
const players=new Map(['host','maya','dev','sam','priya'].map(name=>[name,randomUUID()]));
const assets=new Map([['/', ['text/html; charset=utf-8',`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Secret Santa · Local</title><link rel="stylesheet" href="/app.css"><div style="padding:12px;text-align:center;background:#153e34;color:white">Local demo · DynamoDB Local · simulated sign-in and KMS<br>Use host@test.local, maya@test.local, dev@test.local, sam@test.local or priya@test.local with demo1234. Never enter real credentials.</div><div id="root"></div><script src="/app.js"></script>`]],
  ['/gobbo.svg',['image/svg+xml',readFileSync('public/gobbo.svg')]]]);
for(const f of bundle.outputFiles){
  const css=f.path.endsWith('.css');
  assets.set(css?'/app.css':'/app.js',[css?'text/css':'application/javascript',f.contents]);
}
const server=createServer(async (req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.headers.host!=='127.0.0.1:'+port || (req.headers.origin && req.headers.origin!==url))return res.writeHead(403).end();
  const asset=assets.get(req.url);
  if(asset&&req.method==='GET')return res.writeHead(200,{'Content-Type':asset[0]}).end(asset[1]);
  if(req.url!='/exchange'||req.method!=='POST')return res.writeHead(404).end();
  const sub=players.get(req.headers.authorization?.replace(/^Bearer /,''));
  if(!sub)return res.writeHead(401).end('{}');
  try{
    let body='';
    req.setEncoding('utf8');
    for await(const chunk of req){body+=chunk;if(body.length>32768)return res.writeHead(413).end('{}')}
    const r=await handler({requestContext:{authorizer:{jwt:{claims:{sub,token_use:'access'}}}},body});
    res.writeHead(r.statusCode,{'Content-Type':'application/json'}).end(r.body);
  }catch{res.writeHead(500).end('{}')}
});
const java=spawn(process.env.DEMO_JAVA||'java',['-Djava.library.path=./DynamoDBLocal_lib','-jar','DynamoDBLocal.jar','-inMemory','-sharedDb','-disableTelemetry','-port',String(dport)],
  {cwd:resolve(process.env.DEMO_DB_DIR||'dynamo'),windowsHide:true,stdio:'inherit'});
java.on('error',err=>{console.error(err.message);process.exit(1)});
process.on('exit',()=>java.kill());
process.on('SIGINT',()=>process.exit());
java.on('exit',()=>{if(server.listening)process.exit(1)});
for(let i=0;;i++){
  try{
    await db.send(new CreateTableCommand({TableName:process.env.TABLE,BillingMode:'PAY_PER_REQUEST',
      AttributeDefinitions:['pk','userId'].map(AttributeName=>({AttributeName,AttributeType:'S'})),
      KeySchema:[{AttributeName:'pk',KeyType:'HASH'}],
      GlobalSecondaryIndexes:[{IndexName:'Users',KeySchema:[{AttributeName:'userId',KeyType:'HASH'}],Projection:{ProjectionType:'ALL'}}]}));
    break;
  }catch(e){if(i>=60||java.exitCode!==null)throw e;await delay(500)}
}
await new Promise(ok=>server.listen(port,'127.0.0.1',ok));
const budget={min:300,max:750,currency:'INR'};
async function call(who,op,fields={},status=200){
  const r=await fetch(url+'/exchange',{method:'POST',headers:{Authorization:'Bearer '+who,'Content-Type':'application/json'},body:JSON.stringify({op,...fields})});
  const result=await r.json();
  assert.equal(r.status,status,op+' '+(result.error||''));
  return result;
}
const test=process.argv.includes('--test');
const {id}=await call('host','create',{input:{name:'Winter friends',budget,revealAt:Date.now()+(test?30000:60000)}});
const {code}=await call('host','view',{id});
const names=['maya','dev','sam','priya'];
for(const name of names)await call(name,'join',{code,input:{name,budget,wishlist:[name+' notebook','Mug','Scarf']}});
console.log('Open '+url+' as host@test.local with demo1234. Select Winter friends.');
if(test){
  assert.ok((await call('maya','list')).some(g=>g.id===id));
  await call('host','draw',{id,blocked:[[players.get('maya'),players.get('dev')]]});
  await call('maya','reveal',{id},400);
  const now=Date.now;
  try {Date.now=()=>now()+60000;await unlock()}finally{Date.now=now}
  // Both scheduled flag and server time must permit revealing.
  const original=Date.now;
  Date.now=()=>original()+60000;
  const reveal=async group=>Promise.all(group.map(n=>call(n,'reveal',{id})));
  const first=await reveal(names);
  assert.equal(new Set(first.map(m=>m.name)).size,4);
  assert.notEqual(first[0].name,'dev');
  assert.ok(first.every((m,i)=>m.name!==names[i]&&m.wishlist[0]===m.name+' notebook'));
  await call('host','reveal',{id},400);
  await call('host','remove',{id,target:players.get('maya')});
  await call('maya','view',{id},400);
  const after=await reveal(names.slice(1));
  assert.equal(after.filter((v,i)=>v.name!==first[i+1].name).length,1);
  Date.now=original;
  console.log('PASS: HTTP create, join, list, exclusions, delayed reveal, concurrent reads, privacy, removal and minimum repair');
  process.exit(0);
}
setInterval(()=>unlock().catch(e=>console.error(e.name)),2000);
