import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ResolutionPolicy } from '../src/scene/adaptive.ts'

function clock(){
  const policy=new ResolutionPolicy()
  let time=1
  const changes=[]
  policy.sample(time)
  function render(duration,dt){
    const end=time+duration
    while(time<end){
      const changed=policy.sample(time+=dt)
      if(changed)changes.push(policy.scale)
    }
  }
  return {policy,changes,render}
}
test('one hitch or hidden-tab gap does not lower resolution',()=>{
  const {policy,changes,render}=clock()
  for(let i=0;i<5;i++){
    render(1200,16.67);render(1,148);render(700,8.33);render(1,500)
  }
  assert.equal(policy.scale,1)
  assert.deepEqual(changes,[])
})
test('quality recovers gradually to native after sustained overload',()=>{
  const {policy,changes,render}=clock()
  render(9200,41.66)
  assert.deepEqual(changes,[.88,.76,.64])
  render(9500,25)
  assert.equal(policy.scale,.64)
  render(920,16.67)
  assert.equal(policy.scale,.64)
  render(17000,16.67)
  assert.deepEqual(changes,[.88,.76,.64,.76,.88,1])
  render(2000,40)
  policy.reset()
  assert.equal(policy.scale,1)
})
test('a slow scene interleaved with a short light interval does not oscillate',()=>{
  const {changes,render}=clock()
  for(let i=0;i<4;i++){render(3000,42);render(2100,12)}
  assert.deepEqual(changes,[.88,.76,.64])
})
