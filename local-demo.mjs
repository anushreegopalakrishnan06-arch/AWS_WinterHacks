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
const sam=process.argv.includes('--sam');
const artifacts=resolve('node_modules/.cache/santa-sam');
const {handler}=sam?require(artifacts+'/Exchange/api.js'):await import('./amplify/api.ts');
const {handler:unlock}=sam?require(artifacts+'/Unlock/timer.js'):await import('./amplify/timer.ts');
const event=sam?JSON.parse(readFileSync(artifacts+'/event.json','utf8')):{requestContext:{}};
if(sam){
  assert.equal(event.version,'2.0');
  assert.equal(event.rawPath,'/exchange');
  assert.equal(event.requestContext.http.method,'POST');
  console.log('Running SAM-built Exchange and Unlock in Node with a SAM HTTP API v2 event');
}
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
const assets=new Map([['/', ['text/html; charset=utf-8',`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" type="image/svg+xml" href="/gobbo.svg"><title>Secret Santa, Sorted · Local Demo</title><link rel="stylesheet" href="/app.css"><div style="padding:8px 12px;text-align:center;font:13px/1.4 system-ui,sans-serif;background:#0f4635;color:#fffdfa">Local demo · DynamoDB Local · simulated sign-in &amp; KMS — fictional data only</div><div id="root"></div><script src="/app.js"></script></html>`]],
  ['/gobbo.svg',['image/svg+xml',readFileSync('public/gobbo.svg')]],
  ['/favicon.ico',['image/svg+xml',readFileSync('public/gobbo.svg')]]]);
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
    const r=await handler({...event,requestContext:{...event.requestContext,authorizer:{jwt:{claims:{sub,token_use:'access'}}}},body,isBase64Encoded:false});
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
  await call('unknown','list',{},401);
  await call('host','create',{input:{name:'Invalid',budget:{...budget,min:999},revealAt:Date.now()+60000}},400);
  await call('maya','draw',{id,blocked:[]},400);
  await call('maya','remove',{id,target:players.get('dev')},400);
  const participant=await call('maya','view',{id});
  for(const field of ['code','roster','vault','blocked','members','wishlist'])assert.ok(!(field in participant));
  await call('host','draw',{id,blocked:names.slice(1).map(n=>[players.get('maya'),players.get(n)])},400);
  assert.equal((await call('host','view',{id})).drawn,false);
  assert.ok((await call('maya','list')).some(g=>g.id===id));
  await call('host','draw',{id,blocked:[[players.get('maya'),players.get('dev')]]});
  await call('maya','reveal',{id},400);
  const now=Date.now;
  try {Date.now=()=>now()+60000;await unlock()}finally{Date.now=now}
  await call('maya','reveal',{id},400);
  // Both scheduled flag and server time must permit revealing.
  const original=Date.now;
  Date.now=()=>original()+60000;
  const reveal=async group=>Promise.all(group.map(n=>call(n,'reveal',{id})));
  const first=await reveal(names);
  assert.equal(new Set(first.map(m=>m.name)).size,4);
  assert.notEqual(first[0].name,'dev');
  assert.ok(first.every((m,i)=>m.name!==names[i]&&m.wishlist[0]===m.name+' notebook'));
  await call('host','reveal',{id},400);
  const giver=names[first.findIndex(m=>m.name==='maya')];
  const purchase=async(purchased,version,status=200)=>call(giver,'purchase',{id,purchased,version},status);
  const version=(await call(giver,'view',{id})).version;
  await purchase(true,version);
  await purchase(false,version,400);
  await call('host','remove',{id,target:players.get('maya')},400);
  assert.equal((await call(giver,'reveal',{id})).name,'maya');
  await purchase(false,(await call(giver,'view',{id})).version);
  console.log('PASS: permissions, invalid budget, impossible draw, dual reveal checks, purchase locks and stale writes');
  await call('host','remove',{id,target:players.get('maya')});
  await call('maya','view',{id},400);
  await call('maya','reveal',{id},400);
  const after=await reveal(names.slice(1));
  assert.equal(after.filter((v,i)=>v.name!==first[i+1].name).length,1);
  Date.now=original;
  console.log('PASS: HTTP create, join, list, exclusions, delayed reveal, concurrent reads, privacy, removal and minimum repair');
  process.exit(0);
}
setInterval(()=>unlock().catch(e=>console.error(e.name)),2000);
