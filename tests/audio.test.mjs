import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { RailAudio, acousticFrame } from '../src/audio.ts'
import { branches } from '../src/lines.ts'
import { mixer, ride } from '../scripts/audio/render.mjs'

const rms = x => Math.sqrt(x.reduce((a,b) => a + b*b, 0) / x.length)
function tone(signal, hz, freq) {
  let re = 0, im = 0
  for (let i = 0; i < signal.length; i++) {
    re += signal[i] * Math.cos(2*Math.PI*freq*i/hz)
    im += signal[i] * Math.sin(2*Math.PI*freq*i/hz)
  }
  return 2 * Math.hypot(re, im) / signal.length
}

// Test real PCM output from 128-frame processing blocks. Control updates are
// deliberately much less frequent to mimic the browser's UI timing.
function run(engine, seconds, settings = {}) {
  const hz = engine.rate
  const length = Math.floor(hz * seconds)
  const l = new Float32Array(length), r = new Float32Array(length)
  let t = 0
  for (let i = 0; i < length; i += 128) {
    if (i / hz >= t) {
      const at = i / hz
      const opts = typeof settings === 'function' ? settings(at) : settings
      const speed = opts.speed ?? 10
      engine.receive({
        type:'frame', at, rate:1, paused:false, volume:1, camera:'passenger',
        speed, power:.7, brake:0, station:0, tunnel:1, curve:0, doors:0,
        side:1, position:at*speed, half:48, earOffset:0, passing:Infinity,
        drive:false, notch:0, clearance:120, ...opts,
      })
      t += .04
    }
    engine.render(l,r,i,Math.min(128,length-i))
  }
  return { l,r,hz }
}

test('all loops and cues fit inside the distributed PCM16 stereo bank', () => {
  const read = name => readFileSync(new URL('../public/audio/' + name, import.meta.url))
  const index = JSON.parse(read('regions.json'))
  const bank = read('field.wav')
  assert.equal(bank.toString('ascii',0,4), 'RIFF')
  assert.equal(bank.readUInt16LE(22), 2)
  assert.equal(bank.readUInt16LE(34), 16)
  assert.equal(bank.readUInt32LE(24), index.rate)
  let previous = -1
  for (const [start, frames] of Object.values(index.regions)) {
    assert.ok(start > previous && frames > 0)
    previous = start + frames
    assert.ok(previous * 4 + 44 <= bank.length)
  }
  assert.equal(Object.keys(index.regions).length, 23)
})

test('finite, bounded, non-mono audio for all lines and the branch', () => {
  for (const [i, code] of branches.entries()) {
    const engine = mixer(code, [44100,48000,96000][i%3])
    const { l,r } = run(engine,.48, {
      speed:18, curve:.006, passing:0, camera:['passenger','window','cab','exterior','front'][i%5],
    })
    assert.ok(l.every(x => Math.abs(x) <= .931), code)
    assert.ok(r.every(x => Math.abs(x) <= .931), code)
    assert.ok(rms(l) > .025 && rms(r) > .025, code)
    assert.ok(rms(l.map((value, j) => value-r[j])) > .008, code)
  }
})

test('traction frequency rises with speed, and coasting reduces the powered order', () => {
  const hz = 48000
  for (const speed of [5.25, 11.5]) {
    const f = 2 * 3 * 7.79 * speed / (Math.PI * .82)
    const powered = run(mixer('G',hz),1.4,{speed,power:1}).l.subarray(hz*.4)
    const coast = run(mixer('G',hz),1.4,{speed,power:0}).l.subarray(hz*.4)
    assert.ok(tone(powered, hz, f) > 2 * tone(coast, hz, f))
    assert.ok(tone(powered, hz, f) > 2 * tone(powered, hz, f + 11))
  }
})

test('joint impulses are triggered by axles crossing seams, not a metronome', () => {
  function impacts(speed) {
    const engine = mixer('H',24000)
    let count = 0
    const play = engine.play.bind(engine)
    engine.play = (name,...args) => {
      if (name.startsWith('seam')) count++
      play(name,...args)
    }
    run(engine,5,{speed})
    return count
  }
  assert.equal(impacts(0), 0)
  assert.ok(impacts(17) >= impacts(7)*2)
})

test('listener changes cars and the opposing train reaches the lead car first', () => {
  const sim = {
    course:{
      halfTrain:48, lengthOfCar:16, nearest:() => ({ d:130, half:54, side:1 }),
      curvature:()=>0, tunnel:d=>d>130, line:{ train:{ count:6, doors:[-5,0,5] }, accel:3.3, brake:3.5 },
    },
    position:100, speed:0, phase:'open', mode:'ride', doors:1, elapsed:0, notch:0, accel:0,
  }
  const front = acousticFrame(sim,'window',false,.74,1,0,68)
  const last = acousticFrame(sim,'window',false,.74,1,5,68)
  assert.equal(front.position - last.position, 80)
  assert.equal(front.tunnel,1)
  assert.equal(last.tunnel,0)
  const a = mixer('G',48000), b = mixer('G',48000)
  for (const [engine, state] of [[a,front],[b,last]]) {
    run(engine,.25, at => ({ ...state, at, passing:68-at*18 }))
  }
  assert.ok(a.crossLevel > .4 && b.crossLevel < .1)
})

test('silent pause, mute, resume and release, including no AudioContext', async () => {
  const engine = mixer('T',44100)
  const { l, hz } = run(engine, 1.4, t => ({
    paused:t>.28 && t<.66, volume:t>.88 && t<1.15 ? 0 : .7,
  }))
  assert.ok(rms(l.subarray(hz*.1,hz*.26)) > .01)
  assert.equal(rms(l.subarray(hz*.49,hz*.64)),0)
  assert.equal(rms(l.subarray(hz*1.05,hz*1.15)),0)
  assert.ok(rms(l.subarray(hz*1.25)) > .01)
  engine.receive({ type:'dispose' })
  assert.equal(rms(run(engine,.14).l),0)
  const audio = new RailAudio(undefined, {})
  await audio.init()
  audio.dispose()
  audio.dispose()
  assert.equal(audio.ready,false)
})

test('door cue timing and stop sequence follow the driving simulation at 4×', () => {
  const { l,r,hz,events } = ride({ code:'G', station:8, camera:'cab', rate:4, hz:24000, seconds:36 })
  const event = Object.fromEntries(events)
  assert.ok(Math.abs(event.lock - event.close - .9) < .04)
  assert.ok(event.lock < event.depart && event.depart < event.approach && event.approach < event.arrival)
  assert.ok(Math.abs(event.opened - event.unlock - .525) < .04)
  const loudness = (a,b) => rms(l.subarray(a*hz,b*hz)) + rms(r.subarray(a*hz,b*hz))
  assert.ok(loudness(event.close+.05,event.close+.41) > loudness(.4,1))
  assert.ok(loudness(event.arrival-1,event.arrival-.01) > .035)
})
