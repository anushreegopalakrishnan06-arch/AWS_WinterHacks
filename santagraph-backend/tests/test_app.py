import unittest, itertools, random, sys, time, tempfile, json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import local
from app import run, Problem
from matching import solve, repair


class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        original=local.root
        local.root=Path(self.tmp.name)
        self.db=local.Local()
        local.root=original

    def tearDown(self):
        self.db.db.close()
        self.tmp.cleanup()

    def call(self,who,op,**args):
        params=dict(op=op,id=getattr(self,'eid',''),revision=getattr(self,'rev',0))
        data=run(self.db,who,{**params,**args})
        if 'revision' in data:
            self.rev=data['revision']
        return data

    def group(self,n):
        c=self.call('a','create',name='a',title='test',budget=500)
        self.eid=c['id']
        for i in 'bcdef'[:n-1]:
            self.call(i,'join',token=c['token'],name=i)

    def test_access(self):
        self.group(6)
        with self.assertRaises(Problem): self.call('x','get')
        with self.assertRaises(Problem): self.call('b','draw')
        self.call('c','wish',wish='private!')
        data=self.call('a','draw')
        self.assertNotIn('private!',json.dumps(data))
        self.assertNotIn('draw',data)
        with self.assertRaises(Problem): self.call('a','draw')
        for who in 'abcdef':
            result=self.call(who,'reveal',userId='x')['recipient']
            self.assertEqual(result['name']=='c',result['wish']=='private!')
        self.call('b','leave')
        with self.assertRaises(Problem): self.call('b','get')
        draws=self.db.load(self.eid)['draw']
        self.assertEqual(set(draws.values()),set('acdef'))

    def test_contention(self):
        self.group(3)
        copy=self.db.load(self.eid)
        self.call('a','draw')
        with self.assertRaises(Problem) as err: self.db.save(copy,copy['revision'])
        self.assertEqual(err.exception.status,409)
        self.call('b','leave')
        self.assertFalse(self.db.load(self.eid)['draw'])

    def test_pause(self):
        self.group(4)
        a,b,c,d=[m['key'] for m in self.call('a','get')['members']]
        self.call('a','rules',rules=[[a,b],[a,c]])
        self.call('a','draw')
        self.call('d','leave')
        self.assertEqual(self.call('a','get')['state'],'PAUSED')
        with self.assertRaises(Problem): self.call('a','reveal')
        with self.assertRaises(Problem): self.call('a','draw')
        self.call('a','rules',rules=[])
        self.call('a','draw')

    def test_optimum(self):
        rng=random.Random(42)
        for _ in range(350):
            ids=list(range(rng.randint(3,7)))
            blocked={(a,b) for a in ids for b in ids if rng.random()<.32}
            def optimum(group,old):
                return min((sum(old.get(a)!=b for a,b in zip(group,p))
                            for p in itertools.permutations(group)
                            if all(a!=b and (a,b) not in blocked for a,b in zip(group,p))),default=None)
            result=solve(ids,blocked)
            self.assertEqual(result is None,optimum(ids,{}) is None)
            if result:
                new=repair(result,0,blocked)
                self.assertEqual(optimum(ids[1:],result),None if new is None else
                                 sum(result[a]!=b for a,b in new.items()))
                if new:
                    self.assertEqual(set(new.values()),set(ids[1:]))
                    self.assertTrue(all(a!=b and (a,b) not in blocked for a,b in new.items()))

    def test_random(self):
        rng=random.Random(17)
        for i in range(10000):
            group=range(rng.randrange(3,11))
            blocked={(a,b) for a in group for b in group if rng.random()<.25}
            draw=solve(group,blocked)
            if draw:
                self.assertEqual(set(draw.values()),set(group))
                self.assertTrue(all(a!=b and (a,b) not in blocked for a,b in draw.items()))

    def test_capacity(self):
        for n in (10,50,100):
            t=time.perf_counter()
            for _ in range(5):
                self.assertEqual(len(solve(range(n),set())),n)
            print(n,round((time.perf_counter()-t)*200,2),'ms average, local solve only')

if __name__=='__main__':
    unittest.main()
