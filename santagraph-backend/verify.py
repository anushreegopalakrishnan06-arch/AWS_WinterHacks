"""Run from santagraph-backend: python -B verify.py. Includes optional Moto integration."""
import concurrent.futures
import json
import os
import sys
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parent/'tests'))
import test_app
import app
import local
from notifications import recipients


class Extra(unittest.TestCase):
    setUp = test_app.Tests.setUp
    tearDown = test_app.Tests.tearDown
    call = test_app.Tests.call
    group = test_app.Tests.group

    def test_purchase_blocks_orphan(self):
        self.group(5)
        self.call('a','draw')
        target = self.call('a','reveal')['recipient']['name']
        self.call('a','purchase',purchased=True)
        self.call(target,'leave')
        state=self.call('a','get')
        self.assertTrue(state['purchased'])
        self.assertEqual(state['state'],'PAUSED')
        with self.assertRaises(app.Problem):
            self.call('a','draw')
        self.call('a','purchase',purchased=False)
        self.assertEqual(self.call('a','draw')['state'],'DRAWN')

    def test_purchase_survives_repair(self):
        self.group(6)
        self.call('a','draw')
        with self.assertRaises(app.Problem):
            self.call('a','purchase',purchased=True)
        target = self.call('a','reveal')['recipient']['name']
        self.call('a','purchase',purchased=True)
        self.call(next(c for c in 'bcdef' if c!=target),'leave')
        self.call('a','get')
        self.assertEqual(self.call('a','reveal')['recipient']['name'],target)

    def test_invalid_token_and_revision(self):
        self.group(4)
        self.assertEqual(app.handler({},None)['statusCode'],403)
        with self.assertRaises(app.Problem):
            self.call('a','draw',revision=True)
        with self.assertRaises(app.Problem):
            self.call('z','join',name='z',token='wrong')

    def test_notification_scope(self):
        self.group(4)
        with patch.dict(os.environ,EMAIL_ENABLED='true'):
            self.call('b','notify',enabled=True)
            before=self.db.load(self.eid)
            self.call('a','draw')
            after=self.db.load(self.eid)
            self.assertEqual(recipients(before,after),['b'])
            self.call('a','wish',wish='secret')
            self.assertFalse(recipients(after,self.db.load(self.eid)))

    def test_simultaneous_draws(self):
        self.group(6)
        barrier=threading.Barrier(16,timeout=15)
        def try_draw(i):
            db=local.Local()
            try:
                barrier.wait()
                return app.respond(db,'a',json.dumps(dict(op='draw',id=self.eid,revision=self.rev)))[0]
            finally:
                db.db.close()
        with patch.object(local,'root',Path(self.tmp.name)), concurrent.futures.ThreadPoolExecutor(16) as pool:
            codes=list(pool.map(try_draw,range(16)))
        self.assertEqual(codes.count(200),1)
        self.assertEqual(codes.count(409),15)

    def test_lambda_dynamo(self):
        try:
            import boto3
            from moto import mock_aws
        except ImportError as exc:
            self.skipTest(str(exc))
        with mock_aws(), patch.dict(os.environ,TABLE='TestTable',AWS_DEFAULT_REGION='us-east-1'), patch.object(app,'db',None):
            boto3.client('dynamodb').create_table(TableName='TestTable',BillingMode='PAY_PER_REQUEST',
                KeySchema=[dict(AttributeName='id',KeyType='HASH')],
                AttributeDefinitions=[dict(AttributeName='id',AttributeType='S')])
            def invoke(sub,**body):
                claims=dict(sub=sub,token_use='access')
                r=app.handler(dict(requestContext=dict(authorizer=dict(jwt=dict(claims=claims))),body=json.dumps(body)),None)
                self.assertEqual(r['statusCode'],200)
                return json.loads(r['body'])
            c=invoke('a',op='create',budget=600,title='test',name='a')
            draft=app.db.load(c['id'])
            for user in 'bcd':
                x=invoke(user,op='join',id=c['id'],name=user,token=c['token'])
            with self.assertRaises(app.Problem):
                app.db.save(draft,1)
            result=invoke('a',op='draw',id=c['id'],revision=x['revision'])
            self.assertEqual(result['state'],'DRAWN')
            self.assertNotIn('recipient',result)


if __name__=='__main__':
    suite=unittest.defaultTestLoader.loadTestsFromModule(test_app)
    suite.addTests(unittest.defaultTestLoader.loadTestsFromTestCase(Extra))
    sys.exit(not unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful())
