import { test } from 'node:test'
import assert from 'node:assert/strict'
import study from '../data/etude-adjacences-v3.json'
import { gates,systems,systemById } from '../lib/gate-network'
import { chartSystem } from '../lib/territory-geometry'
import layout from '../data/table-de-guerre.json'

function distances(edges:readonly (readonly string[])[]) {
  const adjacency=new Map<string,Set<string>>()
  for(const [a,b] of edges) {
    assert.notEqual(a,b);assert.ok(!adjacency.get(a)?.has(b))
    for(const [from,to] of [[a,b],[b,a]]) {
      if(!adjacency.has(from))adjacency.set(from,new Set())
      adjacency.get(from)!.add(to)
    }
  }
  let longest=0,total=0
  for(const node of adjacency.keys()){
    const seen=new Map([[node,0]]),queue=[node]
    for(const from of queue)for(const to of adjacency.get(from)!)if(!seen.has(to)){
      const d=seen.get(from)!+1;seen.set(to,d);queue.push(to);total+=d;longest=Math.max(longest,d)
    }
    assert.equal(seen.size,adjacency.size,'Chaque territoire doit être joignable.')
  }
  return {count:adjacency.size,longest,mean:total/(adjacency.size*(adjacency.size-1)),degree:Math.max(...Array.from(adjacency.values(),s=>s.size))}
}
test('Comparaison reproductible des 12 Portes publiées et des 16 proposées, sur neuf systèmes',()=>{
  const existing=gates.map(({a,b})=>[systemById.get(a)!.name,systemById.get(b)!.name])
  for(const [edges,diameter,mean] of [[existing,4,1.94],[[...existing,...study.gates],3,1.67]] as const) {
    const metrics=distances(edges);assert.equal(metrics.count,systems.length);assert.equal(metrics.longest,diameter);assert.equal(+metrics.mean.toFixed(2),mean)
  }
})
test('Les 179 frontières de l’étude ne relient que les 121 emplacements publics potentiels et forment neuf graphes connexes',()=>{
  let worlds=0,theoretical=0,local=0
  const used=new Set<string>()
  for(const edges of Object.values(study.systems)){
    const metrics=distances(edges);worlds+=metrics.count;theoretical+=metrics.count*(metrics.count-1)/2;local+=edges.length
    assert.ok(metrics.degree<=4);assert.equal(metrics.longest,metrics.count===2?1:7)
    for(const id of new Set(edges.flat())){assert.ok(Object.hasOwn(layout.cells,id));assert.ok(!used.has(id));used.add(id)}
  }
  assert.equal(worlds,121);assert.equal(local,179);assert.equal(theoretical,1048)
})

test('Les territoires gardent une position stable par système, sur téléphone et grand écran',()=>{
  const planets=Array.from({length:24},(_,i)=>({id:'territoire-'+i,x:i%4,y:Math.floor(i/4)}))
  for (const [width,height] of [[400,550],[1000,530]]) {
    const geometry=chartSystem('Meros',planets,width,height)
    assert.deepEqual(chartSystem('Meros',[...planets].reverse(),width,height),geometry)
    assert.equal(new Set(geometry.cells.map(c=>c.path)).size,planets.length)
    for (const cell of geometry.cells) {
      assert.ok(cell.x>0 && cell.x<width && cell.y>0 && cell.y<height)
      assert.match(cell.path,/^M[^N]+ Z$/)
      assert.ok((cell.path.match(/L/g)||[]).length>=2)
    }
  }
})
