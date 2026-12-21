import type { Line } from './lines.ts'
import type { Simulation, EventName } from './simulation.ts'
import { SoundtrackPlayer, type WeatherKind } from './soundtrack.ts'

type Listener = 'cab' | 'passenger' | 'window' | 'exterior' | 'front'
type Command = ReturnType<typeof acousticFrame> | { type:'event'; name:EventName; at:number; side:number } | { type:'dispose' }
type Fallback = {
  receive:(command:Command)=>void
  render:(left:Float32Array, right:Float32Array, offset:number, size:number)=>void
}

// The simulation tracks the centre of the whole formation. Position acoustic
// changes at the selected car, particularly when passing a tunnel portal.
export function acousticFrame(sim:Simulation, camera:Listener, paused:boolean, volume:number, rate:number,
  car = 0, passing = Infinity) {
  const { course } = sim
  const index = Math.max(0, Math.min(car, (course.line.train.count ?? 1)-1))
  const centre = sim.position + course.halfTrain - course.lengthOfCar * (index+.5)
  const ear = centre + (camera === 'cab' || camera === 'front' ? course.lengthOfCar * .4
    : camera === 'window' ? -(course.line.train.doors.at(-1) ?? 0) : 0)
  const nearest = course.nearest(ear)
  const clearance = Math.abs(ear - nearest.d) - nearest.half
  const station = Math.max(0, Math.min(1, (25 - clearance) / 36))
  const curve = (course.curvature(centre - 5) + 2 * course.curvature(centre) + course.curvature(centre + 5)) * .25
  const drive = sim.phase === 'driving' && sim.mode === 'drive'
  const traction = Math.max(0, drive ? sim.notch / 5 : sim.accel * 3.6 / course.line.accel)
  const braking = Math.max(0, drive ? -sim.notch / 8 : -sim.accel * 3.6 / course.line.brake)
  return {
    type:'frame' as const, at:sim.elapsed, speed:sim.speed, position:centre, camera,
    half:course.halfTrain, earOffset:ear - sim.position, passing,
    rate, paused, volume, station, clearance, tunnel:Number(course.tunnel(ear)), curve,
    power:Math.min(1, traction), brake:Math.min(1.3, Math.max(braking, sim.autoBraking ? -sim.accel : 0)),
    side:nearest.side, doors:sim.doors, drive, notch:sim.notch,
  }
}

const workletModules = new WeakMap<BaseAudioContext, Promise<void>>()
const moduleUrl = '/audio/rail.js'

/** One mixer per ride. Context ownership remains with the game. */
export class RailAudio {
  private ctx?:AudioContext
  private line:Line
  private connected?:AudioWorkletNode | ScriptProcessorNode
  private post?: (msg:Command)=>void
  private readonly abort = new AbortController()
  private pending?:Promise<void>
  private latest?:ReturnType<typeof acousticFrame>
  private cues:Command[]=[]
  private soundtrack:SoundtrackPlayer
  private lastVolume = 0
  private npcAudio?:HTMLAudioElement

  constructor(context:AudioContext | undefined, line:Line) {
    this.ctx = context
    this.line = line
    this.soundtrack = new SoundtrackPlayer(context)
  }
  get ready() { return !!this.connected }
  init():Promise<void> {
    return this.pending ??= this.start().catch(error => {
      if (!this.abort.signal.aborted) console.warn('열차 오디오를 초기화하지 못했습니다', error)
    })
  }
  private async start() {
    const ctx = this.ctx
    if (!ctx || this.abort.signal.aborted || ctx.state === 'closed') return
    const signal = this.abort.signal
    const load = async (file:string) => {
      const response = await fetch('/audio/' + file, { signal })
      if (!response.ok) throw Error(file + ' HTTP ' + response.status)
      return response
    }
    const [rawIndex, encoded] = await Promise.all([
      load('regions.json').then(r=>r.json()), load('field.mp3').then(r=>r.arrayBuffer()),
    ])
    if (signal.aborted) return
    const decoded = await ctx.decodeAudioData(encoded)
    if (signal.aborted) return
    const frames = decoded.length
    const left = decoded.getChannelData(0)
    const right = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : left
    const pcm = new Int16Array(frames * 2)
    for (let i = 0; i < frames; i++) {
      const l = Math.max(-1, Math.min(1, left[i]))
      const r = Math.max(-1, Math.min(1, right[i]))
      pcm[i * 2] = l < 0 ? Math.round(l * 32768) : Math.round(l * 32767)
      pcm[i * 2 + 1] = r < 0 ? Math.round(r * 32768) : Math.round(r * 32767)
    }
    const scale = decoded.sampleRate / rawIndex.rate
    const regions: Record<string, [number, number]> = {}
    for (const [key, [start, count]] of Object.entries(rawIndex.regions as Record<string, [number, number]>)) {
      const s = Math.min(frames - 1, Math.max(0, Math.round(start * scale)))
      const n = Math.min(frames - s, Math.max(1, Math.round(count * scale)))
      regions[key] = [s, n]
    }
    const index = { rate: decoded.sampleRate, regions }
    const { code, length } = this.line.train
    const config = { code, length, index, pcm }
    if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      try {
        let loaded = workletModules.get(ctx)
        if (!loaded) {
          loaded = ctx.audioWorklet.addModule(moduleUrl)
          workletModules.set(ctx, loaded)
        }
        await loaded
        if (signal.aborted) return
        const node = new AudioWorkletNode(ctx, 'tokyo-rail', {
          numberOfInputs:0, numberOfOutputs:1, outputChannelCount:[2],
          processorOptions:{ code, length },
        })
        node.port.postMessage({ type:'bank', index, pcm }, [pcm.buffer])
        this.connected = node
        this.post = msg => node.port.postMessage(msg)
      } catch (error) {
        if (signal.aborted) return
        console.warn('AudioWorklet을 사용할 수 없어 호환 모드로 전환합니다', error)
      }
    }
    if (!this.connected) {
      // For browsers without AudioWorklet, run exactly the same DSP at a
      // larger buffer size. No alternate set of sounds or third-party URL.
      const { RailMixer } = await import(/* @vite-ignore */ moduleUrl)
      if (signal.aborted) return
      const engine:Fallback = new RailMixer(ctx.sampleRate, config)
      const node = ctx.createScriptProcessor(2048, 0, 2)
      node.onaudioprocess = event => {
        const left = event.outputBuffer.getChannelData(0), right = event.outputBuffer.getChannelData(1)
        for (let i = 0; i < left.length; i += 128) engine.render(left, right, i, 128)
      }
      this.connected = node
      this.post = msg => engine.receive(msg)
    }
    if (this.latest) this.post!(this.latest)
    for (const cue of this.cues) this.post!(cue)
    this.cues.length = 0
    this.connected.connect(ctx.destination)
  }
  update(sim:Simulation, camera:Listener, paused:boolean, volume:number, rate:number, car = 0, passing = Infinity,
    bgmEnabled = true, weather:WeatherKind = 'clear', light = 'real', bgmVolume = volume) {
    if (!this.ctx || this.abort.signal.aborted) return
    this.lastVolume = paused ? 0 : volume
    if (this.npcAudio) {
      if (paused) this.npcAudio.pause()
      else this.npcAudio.volume = Math.max(0, Math.min(1, volume))
    }
    this.latest = acousticFrame(sim, camera, paused, volume, rate, car, passing)
    this.post?.(this.latest)
    this.soundtrack.update({
      paused,
      volume,
      bgmEnabled,
      bgmVolume,
      weather,
      light,
      inTunnel: !!this.latest.tunnel,
      speed: sim.speed,
      elapsed: sim.elapsed,
      driving: sim.phase === 'driving',
      targetCode: sim.target.stop.code,
      remaining: sim.remaining,
      progress: sim.progress,
      camera,
    })
  }
  setCabinEventListener(fn: (clip: string) => void) {
    this.soundtrack.onCabinEvent = fn
  }
  get bgmTrack() {
    return this.soundtrack.currentTrack
  }
  get bgmPlaying() {
    return this.soundtrack.isBgmPlaying
  }
  stepBgm(delta: 1 | -1) {
    this.soundtrack.stepTrack(delta)
  }
  playNpcVoice(npcId: string, kind: 'ask' | 'done', volume: number) {
    if (typeof Audio === 'undefined' || this.abort.signal.aborted) return
    this.stopNpcVoice()
    const v = Math.max(0, Math.min(1, volume))
    if (v <= 0.001) return
    try {
      const el = new Audio(`/audio/npcs/${npcId}_${kind}.mp3`)
      el.volume = v
      el.preload = 'auto'
      this.npcAudio = el
      void el.play().catch(() => {})
    } catch {
      // Ignore autoplay or media errors
    }
  }
  stopNpcVoice() {
    if (!this.npcAudio) return
    try {
      this.npcAudio.pause()
      this.npcAudio.currentTime = 0
    } catch {
      // Ignore
    }
    this.npcAudio = undefined
  }
  event(name:EventName, sim:Simulation) {
    if (!this.ctx || this.abort.signal.aborted) return
    const msg:Command = { type:'event', name, at:sim.elapsed, side:sim.current.side }
    if (this.post) this.post(msg)
    else if (this.cues.length < 12) this.cues.push(msg)
    const stationCode = name === 'approach' ? sim.target.stop.code : sim.current.stop.code
    this.soundtrack.event(name, this.lastVolume, stationCode)
  }
  dispose() {
    if (this.abort.signal.aborted) return
    this.abort.abort()
    this.stopNpcVoice()
    this.soundtrack.dispose()
    this.post?.({ type:'dispose' })
    if (this.connected && 'onaudioprocess' in this.connected) this.connected.onaudioprocess = null
    if (this.connected && 'port' in this.connected) this.connected.port.close()
    this.connected?.disconnect()
    this.connected = undefined
    this.post = undefined
    this.ctx = undefined
    this.cues.length = 0
  }
}
