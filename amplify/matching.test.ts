import { expect, test } from "vitest";
import { drawMatching, splice, type Pair } from "./draw";

test("finds two disjoint cycles even if every single cycle is forbidden", () => {
  const ids = ["a","b","c","d"];
  const blocked: Pair[] = [];
  for (const [i,a] of ids.entries())
    for (const [j,b] of ids.entries())
      if (i!==j && (i ^ 1)!==j) blocked.push([a,b]);
  expect(drawMatching(ids,blocked,()=>0)).toEqual([["a","b"],["b","a"],["c","d"],["d","c"]]);
  expect(() => drawMatching(ids,[...blocked,["a","b"]])).toThrow("No valid draw");
});

test("minimum repair agrees with exhaustive enumeration, including impossible removals", () => {
  const ids = ["a","b","c","d","e","f"];
  const old: Pair[] = ids.map((id,i)=>[id,ids[(i+1)%ids.length]]);
  const left = ids.slice(1);
  let seed=51;
  const rand=()=> (seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296;
  for(let trial=0;trial<500;trial++){
    const blocked: Pair[] = [];
    const prev = new Map(old);
    for(const x of left) for(const y of left)
      if(x!==y && prev.get(x)!==y && rand()<0.55) blocked.push([x,y]);
    const valid=(x:string,y:string)=>x!==y&&!blocked.some(([a,b])=>x===a&&y===b);
    function minimum(i:number,available:string[]):number {
      if(!available.length) return 0;
      return Math.min(...available.filter(y=>valid(left[i],y)).map(y=>
        Number(prev.get(left[i])!==y)+minimum(i+1,available.filter(z=>z!==y))));
    }
    const best=minimum(0,left);
    if(best===Infinity) {
      expect(()=>splice(old,"a",blocked,rand)).toThrow();
    } else {
      const {pairs}=splice(old,"a",blocked,rand);
      expect(pairs.map(([,r])=>r).sort()).toEqual(left);
      expect(pairs.every(([g,r])=>valid(g,r))).toBe(true);
      expect(pairs.filter(([g,r])=>prev.get(g)!==r)).toHaveLength(best);
    }
  }
});
