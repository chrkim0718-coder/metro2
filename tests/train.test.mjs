import {test} from 'node:test'
import assert from 'node:assert/strict'
import {getTrainSpec} from '../src/train/fleet.ts'

const cases=[
  ['G', '1000', 6, 16, 3, 1.435],
  ['M', '2000', 6, 18, 3, 1.435],
  ['H', '13000', 7, 20, 4, 1.067],
  ['T', '15000', 10, 20, 4, 1.067],
  ['C', '16000', 10, 20, 4, 1.067],
  ['Y', '17000', 10, 20, 4, 1.067],
  ['Z', '18000', 10, 20, 4, 1.067],
  ['N', '9000', 8, 20, 4, 1.067],
  ['F', '17000', 8, 20, 4, 1.067],
  ['A', '5500', 8, 18, 3, 1.435],
  ['I', '6500', 8, 20, 4, 1.067],
  ['S', '10-300', 10, 20, 4, 1.372],
  ['E', '12-600', 8, 16.5, 3, 1.435]
]

test('13 line-specific subway consists plus the Honancho branch',()=>{
  for(const [code,series,count,pitch,nDoors,gauge] of cases){
    const train=getTrainSpec(code)
    assert.equal(train.series,series,code)
    assert.equal(train.count,count,code)
    assert.equal(train.length,pitch,code)
    assert.equal(train.doors.length,nDoors,code)
    assert.equal(train.gauge,gauge,code)
    assert.equal(train.wire===0,code==='G'||code==='M',code)
    if(train.wire)assert.ok(train.wire>train.height,code)
    assert.ok(train.height-train.floor>2.29,code)
    assert.ok(train.width>train.gauge+1,code)
  }
  assert.deepEqual(getTrainSpec('Mb'),getTrainSpec('M'))
  assert.equal(getTrainSpec('E').floor,.80)
  assert.equal(getTrainSpec('T').doorWidth,1.80)
  assert.equal(getTrainSpec('M').doorWidth,1.40)
})

test('reversed trailing cab still aligns with the platform screen doors',()=>{
  for(const [code] of cases){
    const t=getTrainSpec(code)
    const offsets=[]
    for(let car=0;car<t.count;car++){
      const center=(car-(t.count-1)*.5)*t.length
      t.doors.forEach((z,i)=>{
        assert.ok(Math.abs(z+t.doors[t.doors.length-1-i])<1e-9,code)
        assert.ok(Math.abs(z)+t.doorWidth<t.length/2,code)
        offsets.push(center+z)
      })
    }
    for(let j=1;j<offsets.length;j++)assert.ok(offsets[j]-offsets[j-1]>2*t.doorWidth,code)
  }
})

test('the mutable door offsets and selected model cannot leak into a second journey',()=>{
  const local=getTrainSpec('Mb')
  local.doors.fill(0)
  local.series='test'
  assert.equal(getTrainSpec('M').series,'2000')
  assert.equal(getTrainSpec('Mb').doors[0],-6)
  assert.throws(()=>getTrainSpec('X'),RangeError)
})
