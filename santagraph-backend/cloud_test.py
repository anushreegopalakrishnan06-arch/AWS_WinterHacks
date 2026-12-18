"""Run only against the dedicated Mumbai stack. No mail or frontend required."""
import concurrent.futures
import json
import secrets
import time
import urllib.request
import urllib.error
import boto3

REGION = 'ap-south-1'
STACK = 'santagraph-anushree'


def main():
    session = boto3.Session(region_name=REGION)
    stack = session.client('cloudformation').describe_stacks(StackName=STACK)['Stacks'][0]
    out = {x['OutputKey']:x['OutputValue'] for x in stack['Outputs']}
    origin = next(x['ParameterValue'] for x in stack['Parameters'] if x['ParameterKey']=='Origin')
    identity = session.client('cognito-idp')
    pool = out['PoolId']
    created, tokens = [], []
    group = None
    samples = []

    def post(index,op,**payload):
        headers={'Content-Type':'application/json','Origin':origin}
        if index is not None:
            headers['Authorization']='Bearer '+tokens[index]
        req=urllib.request.Request(out['ApiUrl'],data=json.dumps(dict(op=op,**payload)).encode(),headers=headers)
        t=time.monotonic()
        try:
            with urllib.request.urlopen(req,timeout=20) as r:
                samples.append(time.monotonic()-t)
                assert r.headers.get('Access-Control-Allow-Origin')==origin
                return r.status,json.load(r)
        except urllib.error.HTTPError as err:
            return err.code, {}

    def ok(*args,**kw):
        status,data=post(*args,**kw)
        assert status==200,(args[1],status)
        return data

    try:
        assert post(None,'get')[0]==401
        for i in range(4):
            address='santa-'+secrets.token_hex(10)+'@example.invalid'
            password='Z8!z'+secrets.token_hex(20)
            user=identity.admin_create_user(UserPoolId=pool,Username=address,MessageAction='SUPPRESS',
                UserAttributes=[{'Name':'email','Value':address}])['User']
            created.append(user['Username'])
            identity.admin_set_user_password(UserPoolId=pool,Username=user['Username'],Password=password,Permanent=True)
            auth=identity.initiate_auth(ClientId=out['ClientId'],AuthFlow='USER_PASSWORD_AUTH',
                AuthParameters={'USERNAME':address,'PASSWORD':password})
            tokens.append(auth['AuthenticationResult']['AccessToken'])
        c=ok(0,'create',name='Host',title='Automated check',budget=100)
        group=c['id']
        assert post(1,'get',id=group)[0]==403
        for i in range(1,4):
            current=ok(i,'join',id=group,token=c['token'],name='Test'+str(i))
        current=ok(1,'wish',id=group,revision=current['revision'],wish='Private')
        keys=[m['key'] for m in current['members']]
        current=ok(0,'rules',id=group,revision=current['revision'],rules=[[keys[0],keys[1]]])
        with concurrent.futures.ThreadPoolExecutor(4) as workers:
            codes=list(workers.map(lambda _:post(0,'draw',id=group,revision=current['revision'])[0],range(4)))
        assert sorted(codes)==[200,409,409,409],codes
        for n in [4,3]:
            names=set()
            for i in range(n):
                current=ok(i,'get',id=group)
                assert 'recipient' not in current and 'draw' not in current
                result=ok(i,'reveal',id=group,revision=current['revision'])
                target=result['recipient']
                assert target['name']!=('Host' if i==0 else 'Test'+str(i))
                assert i!=0 or target['name']!='Test1'
                assert (target['wish']=='Private')==(target['name']=='Test1')
                names.add(target['name'])
            assert len(names)==n
            if n==4:
                ok(3,'leave',id=group,revision=result['revision'])
                assert post(3,'get',id=group)[0]==403
        print('Passed AWS flow. Successful calls:',len(samples),'max seconds:',round(max(samples),3))
    finally:
        try:
            if group:
                session.client('dynamodb').delete_item(TableName=out['TableName'],Key={'id':{'S':group}})
        finally:
            for username in created:
                identity.admin_delete_user(UserPoolId=pool,Username=username)


if __name__=='__main__':
    main()
