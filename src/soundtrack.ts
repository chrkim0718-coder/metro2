import type { EventName } from './simulation.ts'

export type WeatherKind =
  | 'clear'
  | 'cloudy'
  | 'misty'
  | 'overcast'
  | 'wind'
  | 'rain'
  | 'storm'
  | 'thunder'
  | 'snow'

export const BGM_TRACKS = [
  'acoustic_folk',
  'ambient_dawn',
  'bossa_sunset',
  'citypop_drive',
  'classical_piano',
  'golden',
  'jazz_lounge',
  'lofi_cafe',
  'night',
  'orchestral_hope',
  'rain',
  'rainy_jazz',
  'snow',
  'synthwave_night',
] as const

export type BgmKey = (typeof BGM_TRACKS)[number]

export const BGM_LABELS: Record<BgmKey, [ko: string, en: string]> = {
  acoustic_folk: ['어쿠스틱 포크', 'Acoustic Folk'],
  ambient_dawn: ['새벽 앰비언트', 'Ambient Dawn'],
  bossa_sunset: ['노을 보사노바', 'Bossa Sunset'],
  citypop_drive: ['시티팝 드라이브', 'Citypop Drive'],
  classical_piano: ['클래식 피아노', 'Classical Piano'],
  golden: ['골든 아워', 'Golden Hour'],
  jazz_lounge: ['재즈 라운지', 'Jazz Lounge'],
  lofi_cafe: ['로파이 카페', 'Lo-Fi Cafe'],
  night: ['서울의 밤', 'Seoul Night'],
  orchestral_hope: ['오케스트라', 'Orchestral Hope'],
  rain: ['빗속의 선율', 'Rainy Mood'],
  rainy_jazz: ['비 오는 재즈', 'Rainy Jazz'],
  snow: ['눈 내리는 겨울', 'Winter Snow'],
  synthwave_night: ['신스웨이브 나이트', 'Synthwave Night'],
}

/** Weather × Time-of-day track pools adapted from kuris/seoultrain. */
const COMBO_POOLS: Record<string, readonly BgmKey[]> = {
  storm_night: ['rainy_jazz', 'rain', 'synthwave_night', 'orchestral_hope'],
  storm_day: ['rain', 'orchestral_hope', 'rainy_jazz', 'classical_piano'],
  rain_night: ['rainy_jazz', 'rain', 'lofi_cafe', 'jazz_lounge'],
  rain_day: ['rain', 'classical_piano', 'lofi_cafe', 'acoustic_folk'],
  snow_night: ['snow', 'ambient_dawn', 'classical_piano', 'jazz_lounge'],
  snow_day: ['snow', 'orchestral_hope', 'ambient_dawn', 'classical_piano'],
  wind_night: ['synthwave_night', 'citypop_drive', 'jazz_lounge', 'night'],
  wind_day: ['citypop_drive', 'bossa_sunset', 'acoustic_folk', 'orchestral_hope'],
  misty_night: ['ambient_dawn', 'night', 'classical_piano', 'lofi_cafe'],
  misty_day: ['ambient_dawn', 'classical_piano', 'bossa_sunset', 'acoustic_folk'],
  cloudy_night: ['lofi_cafe', 'jazz_lounge', 'night', 'rainy_jazz'],
  cloudy_day: ['lofi_cafe', 'acoustic_folk', 'classical_piano', 'bossa_sunset'],
  clear_night: ['night', 'citypop_drive', 'synthwave_night', 'jazz_lounge'],
  clear_day: ['golden', 'bossa_sunset', 'acoustic_folk', 'citypop_drive', 'orchestral_hope'],
}

export function resolveBgmCombo(weather: WeatherKind, light: string): string {
  const isNight = light === 'night' || light === 'twilight' || light === 'dusk' ||
    (light === 'real' && (new Date().getHours() >= 19 || new Date().getHours() < 6))
  const time = isNight ? 'night' : 'day'
  const w = weather === 'thunder' ? 'storm' : weather === 'overcast' ? 'cloudy' : weather
  return `${w}_${time}`
}

export function pickBgmTrack(combo: string, exclude: BgmKey | null = null): BgmKey {
  const pool = COMBO_POOLS[combo] ?? BGM_TRACKS
  const candidates = pool.length > 1 && exclude ? pool.filter(k => k !== exclude) : pool
  return candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0]
}

/** Exact duration (seconds) of all 43 Line 2 synthesized station announcements (201–243, edge-tts + synthesized chime). */
export const STATION_VOICE_DURATIONS: Record<string, number> = {
  '201': 35, '202': 19, '203': 29, '204': 30, '205': 48, '206': 27, '207': 28, '208': 37,
  '209': 17, '210': 22, '211': 33, '212': 30, '213': 17, '214': 32, '215': 18, '216': 37,
  '217': 17, '218': 30, '219': 41, '220': 31, '221': 16, '222': 35, '223': 31, '224': 23,
  '225': 18, '226': 27, '227': 17, '228': 29, '229': 26, '230': 27, '231': 27, '232': 30,
  '233': 29, '234': 42, '235': 15, '236': 31, '237': 28, '238': 28, '239': 44, '240': 35,
  '241': 36, '242': 16, '243': 30,
}

export const STATION_VOICE_CODES = new Set<string>(Object.keys(STATION_VOICE_DURATIONS))

/** Occasional Seoul Subway Line 2 ambient cabin event clips (preacher, peddler, phone call). */
export const CABIN_EVENT_CLIPS = [
  'preacher_1',
  'preacher_2',
  'peddler_1',
  'peddler_2',
  'phone_1',
  'phone_2',
] as const

/** Occasional Seoul Metro driver PA announcements for headway spacing delays. */
export const HEADWAY_EVENT_CLIPS = ['headway_1', 'headway_2'] as const

/**
 * Manages curated weather/time-of-day BGM tracks (from kuris/seoultrain),
 * station arrival announcements sliced from info.mp3, synthesized weather ambience
 * (rain/wind/thunder), and Seoul Metro door/arrival chimes.
 */
export class SoundtrackPlayer {
  private ctx?: AudioContext
  private bgmEl?: HTMLAudioElement
  private voiceEl?: HTMLAudioElement
  private voicePlaying = false
  private lastAnnouncedCode = ''
  private cabinEventEl?: HTMLAudioElement
  private cabinEventPlaying = false
  private lastCabinEvent = ''
  private nextCabinEventAt = 35 + Math.random() * 45
  private headwayIndex = 0
  onCabinEvent?: (clip: string) => void
  private bgmKey: BgmKey | null = null
  private manualTrack = false
  private combo = ''
  private bgmVol = 0
  private disposed = false

  // Synthesized weather ambience nodes (rain sheet + wind gust)
  private masterGain?: GainNode
  private rainGain?: GainNode
  private windGain?: GainNode
  private noiseSrc?: AudioBufferSourceNode
  private lastThunder = 0

  constructor(ctx: AudioContext | undefined) {
    this.ctx = ctx
    if (ctx) this.initAmbience(ctx)
  }

  private initAmbience(ctx: AudioContext) {
    try {
      const master = ctx.createGain()
      master.gain.value = 0.5
      master.connect(ctx.destination)
      this.masterGain = master

      // Generate 3-second seamless pink/white noise buffer for rain & wind ambience
      const len = ctx.sampleRate * 3
      const buf = ctx.createBuffer(2, len, ctx.sampleRate)
      for (let ch = 0; ch < 2; ch++) {
        const data = buf.getChannelData(ch)
        let b0 = 0, b1 = 0, b2 = 0
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1
          b0 = 0.997 * b0 + w * 0.029
          b1 = 0.985 * b1 + w * 0.032
          b2 = 0.950 * b2 + w * 0.048
          data[i] = (b0 + b1 + b2 + w * 0.14) * 0.45
        }
      }

      const src = ctx.createBufferSource()
      src.buffer = buf
      src.loop = true

      // Rain bandpass sheet (inspired by seoultrain ambience.js)
      const rainHP = ctx.createBiquadFilter()
      rainHP.type = 'highpass'
      rainHP.frequency.value = 1350
      const rainLP = ctx.createBiquadFilter()
      rainLP.type = 'lowpass'
      rainLP.frequency.value = 7600
      const rainGain = ctx.createGain()
      rainGain.gain.value = 0
      src.connect(rainHP)
      rainHP.connect(rainLP)
      rainLP.connect(rainGain)
      rainGain.connect(master)

      // Wind bandpass sheet
      const windBP = ctx.createBiquadFilter()
      windBP.type = 'bandpass'
      windBP.frequency.value = 340
      windBP.Q.value = 0.7
      const windGain = ctx.createGain()
      windGain.gain.value = 0
      src.connect(windBP)
      windBP.connect(windGain)
      windGain.connect(master)

      src.start()
      this.noiseSrc = src
      this.rainGain = rainGain
      this.windGain = windGain
    } catch {
      // Non-fatal if AudioContext is restricted
    }
  }

  private startTrack(key: BgmKey) {
    if (this.disposed) return
    if (this.bgmEl) {
      try {
        this.bgmEl.pause()
        this.bgmEl.src = ''
      } catch {}
    }
    this.bgmKey = key
    this.bgmVol = 0.02
    const el = new Audio(`/audio/bgm/bgm_${key}.mp3`)
    el.preload = 'auto'
    el.volume = this.bgmVol
    el.addEventListener('ended', () => {
      if (this.bgmEl !== el || this.disposed) return
      this.manualTrack = false
      this.startTrack(pickBgmTrack(this.combo || 'clear_day', this.bgmKey))
    }, { once: true })
    this.bgmEl = el
    el.play().catch(() => {})
  }

  get currentTrack(): BgmKey | null {
    return this.bgmKey
  }

  get isBgmPlaying(): boolean {
    return Boolean(this.bgmEl && !this.bgmEl.paused && this.bgmVol > 0.004)
  }

  stepTrack(delta: 1 | -1) {
    if (this.disposed) return
    const curIdx = this.bgmKey ? BGM_TRACKS.indexOf(this.bgmKey) : -1
    const nextIdx = curIdx < 0 ? 0 : (curIdx + delta + BGM_TRACKS.length) % BGM_TRACKS.length
    this.manualTrack = true
    this.startTrack(BGM_TRACKS[nextIdx])
  }

  update(opts: {
    paused: boolean
    volume: number
    bgmEnabled: boolean
    bgmVolume?: number
    weather: WeatherKind
    light: string
    inTunnel: boolean
    speed: number
    elapsed: number
    driving?: boolean
    targetCode?: string
    remaining?: number
    progress?: number
    camera?: string
  }) {
    if (this.disposed) return
    const {
      paused, volume, bgmEnabled, bgmVolume, weather, light, inTunnel, speed, elapsed,
      driving = false, targetCode = '', remaining = Infinity, progress = 0, camera = 'cab',
    } = opts

    // 0. Proactive 4-language station announcement timing:
    // Short legs start shortly after departure (~12% progress) so all 4 languages finish
    // before doors open; longer legs trigger when remaining distance matches voice duration + margin.
    if (
      !paused &&
      volume > 0.01 &&
      driving &&
      targetCode &&
      STATION_VOICE_CODES.has(targetCode) &&
      this.lastAnnouncedCode !== targetCode &&
      progress >= 0.12 &&
      speed > 2.0
    ) {
      const voiceDur = STATION_VOICE_DURATIONS[targetCode] ?? 32
      const triggerDist = Math.max(460, (voiceDur + 5) * Math.max(13, speed))
      if (remaining <= triggerDist || progress >= 0.45) {
        this.lastAnnouncedCode = targetCode
        this.playStationVoice(targetCode, volume)
      }
    }

    // 1. BGM track selection & smooth volume ramp (ducks smoothly during station announcements)
    const effectiveBgm = bgmEnabled ? Math.max(0, Math.min(1, bgmVolume ?? volume)) : 0
    const nextCombo = resolveBgmCombo(weather, light)
    const duck = this.voicePlaying ? 0.28 : this.cabinEventPlaying ? 0.52 : 1.0
    const targetBgm = !paused && effectiveBgm > 0.001 ? Math.min(0.55, effectiveBgm * 0.45) * duck : 0

    // Occasional Seoul Line 2 ambient cabin events (preacher / peddler / loud phone call)
    // Events occur in the passenger cabin, and remain audible from every camera view.
    const isCabin = camera === 'passenger' || camera === 'window'
    if (this.cabinEventEl) {
      if (paused || volume <= 0.001) {
        if (!this.cabinEventEl.paused) this.cabinEventEl.pause()
      } else {
        const gain = isCabin ? 0.78 : 0.48
        this.cabinEventEl.volume = Math.min(1, volume * gain)
        if (this.cabinEventPlaying && this.cabinEventEl.paused) {
          this.cabinEventEl.play().catch(() => {})
        }
      }
    }
    if (
      !paused &&
      volume > 0.04 &&
      driving &&
      !this.voicePlaying &&
      !this.cabinEventPlaying &&
      elapsed >= this.nextCabinEventAt &&
      remaining > 280
    ) {
      this.nextCabinEventAt = elapsed + 65 + Math.random() * 75
      const pool = CABIN_EVENT_CLIPS.filter(c => c !== this.lastCabinEvent)
      const pick = pool[Math.floor(Math.random() * pool.length)] ?? CABIN_EVENT_CLIPS[0]
      this.lastCabinEvent = pick
      this.playCabinEvent(pick, volume * (isCabin ? 0.78 : 0.48))
      this.onCabinEvent?.(pick)
    }

    if (this.voiceEl) {
      if (paused || volume <= 0.001) {
        if (!this.voiceEl.paused) this.voiceEl.pause()
      } else {
        this.voiceEl.volume = Math.min(1, volume * 0.95)
        if (this.voicePlaying && this.voiceEl.paused) {
          this.voiceEl.play().catch(() => {})
        }
      }
    }

    if (effectiveBgm > 0.001 && !paused) {
      if (!this.bgmEl || (!this.manualTrack && nextCombo !== this.combo && (!this.bgmKey || !(COMBO_POOLS[nextCombo] ?? []).includes(this.bgmKey)))) {
        this.combo = nextCombo
        this.startTrack(pickBgmTrack(nextCombo, this.bgmKey))
      } else {
        this.combo = nextCombo
        if (this.bgmEl.paused) {
          this.bgmEl.play().catch(() => {})
        }
      }
    } else if (this.bgmEl && !this.bgmEl.paused && targetBgm === 0 && this.bgmVol < 0.005) {
      this.bgmEl.pause()
    }

    if (this.bgmEl) {
      this.bgmVol += (targetBgm - this.bgmVol) * 0.08
      this.bgmEl.volume = Math.max(0, Math.min(1, this.bgmVol))
    }

    // 2. Synthesized weather ambience (rain, wind, occasional thunder)
    if (this.ctx && this.masterGain && this.rainGain && this.windGain) {
      const now = this.ctx.currentTime
      const activeVol = paused ? 0 : volume
      this.masterGain.gain.setTargetAtTime(activeVol * 0.55, now, 0.12)

      const outdoor = inTunnel ? 0.12 : 1.0
      const rainTarget =
        weather === 'rain' ? 0.22 :
        weather === 'storm' ? 0.34 :
        weather === 'thunder' ? 0.38 : 0
      const windTarget =
        (weather === 'wind' ? 0.26 :
         weather === 'storm' || weather === 'thunder' ? 0.30 :
         weather === 'snow' ? 0.14 : 0.03) * (0.6 + Math.min(1, speed / 22) * 0.6)

      this.rainGain.gain.setTargetAtTime(rainTarget * outdoor, now, 0.25)
      this.windGain.gain.setTargetAtTime(windTarget * outdoor, now, 0.25)

      if (weather === 'thunder' && !paused && !inTunnel && activeVol > 0.05 && elapsed - this.lastThunder > 14) {
        this.lastThunder = elapsed
        this.playThunder(activeVol * 0.4)
      }
    }
  }

  /** Play station announcement on approach ("잠시 후 OO역") and Seoul Metro door/arrival chimes. */
  event(name: EventName, volume: number, stationCode?: string) {
    if (this.disposed || volume <= 0.01) return
    if (name === 'depart') {
      this.lastAnnouncedCode = ''
    } else if (name === 'close' && this.ctx) {
      this.playSeoulDoorChime(volume * 0.22)
    } else if (name === 'approach') {
      if (stationCode && STATION_VOICE_CODES.has(stationCode) && this.lastAnnouncedCode !== stationCode) {
        this.lastAnnouncedCode = stationCode
        this.playStationVoice(stationCode, volume)
      }
    } else if (name === 'headway') {
      if (!this.voicePlaying) {
        const clip = HEADWAY_EVENT_CLIPS[this.headwayIndex++ % HEADWAY_EVENT_CLIPS.length]
        this.playCabinEvent(clip, volume * 0.85)
      }
    } else if (name === 'arrival') {
      if (stationCode && STATION_VOICE_CODES.has(stationCode)) {
        if (this.lastAnnouncedCode !== stationCode) {
          this.lastAnnouncedCode = stationCode
          this.playStationVoice(stationCode, volume)
        }
      } else if (this.ctx) {
        this.playArrivalChime(volume * 0.18)
      }
    }
  }

  private playStationVoice(code: string, volume: number) {
    if (this.disposed) return
    // Station arrival announcement always takes priority over ambient cabin events
    if (this.cabinEventEl) {
      try {
        this.cabinEventEl.pause()
        this.cabinEventEl.src = ''
      } catch {}
      this.cabinEventEl = undefined
      this.cabinEventPlaying = false
    }
    if (this.voiceEl) {
      try {
        this.voiceEl.pause()
        this.voiceEl.src = ''
      } catch {}
    }
    const el = new Audio(`/audio/voice/${code}.mp3`)
    el.preload = 'auto'
    el.volume = Math.min(1, volume * 0.95)
    this.voiceEl = el
    this.voicePlaying = true
    el.addEventListener('ended', () => {
      if (this.voiceEl === el) {
        this.voicePlaying = false
        this.voiceEl = undefined
      }
    }, { once: true })
    el.addEventListener('error', () => {
      if (this.voiceEl === el) {
        this.voicePlaying = false
        this.voiceEl = undefined
      }
    }, { once: true })
    el.play().catch(() => {
      if (this.voiceEl === el) this.voicePlaying = false
    })
  }

  private playCabinEvent(id: string, level: number) {
    if (this.disposed) return
    if (this.cabinEventEl) {
      try {
        this.cabinEventEl.pause()
        this.cabinEventEl.src = ''
      } catch {}
    }
    const el = new Audio(`/audio/events/${id}.mp3`)
    el.preload = 'auto'
    el.volume = Math.max(0, Math.min(1, level))
    this.cabinEventEl = el
    this.cabinEventPlaying = true
    const clear = () => {
      if (this.cabinEventEl === el) {
        this.cabinEventPlaying = false
        this.cabinEventEl = undefined
      }
    }
    el.addEventListener('ended', clear, { once: true })
    el.addEventListener('error', clear, { once: true })
    el.play().catch(() => {
      if (this.cabinEventEl === el) this.cabinEventPlaying = false
    })
  }

  private playTone(freq: number, startOffset: number, duration: number, gainPeak: number, type: OscillatorType = 'sine') {
    const ctx = this.ctx
    if (!ctx || !this.masterGain) return
    const now = ctx.currentTime + startOffset
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, now)
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.connect(g)
    g.connect(this.masterGain)
    osc.start(now)
    osc.stop(now + duration + 0.02)
  }

  /** Soft Seoul Metro door-closing warning chime (two-tone descending chime). */
  private playSeoulDoorChime(level: number) {
    this.playTone(880, 0.0, 0.24, level, 'triangle')
    this.playTone(659.25, 0.22, 0.38, level, 'triangle')
  }

  /** Gentle 3-note station arrival chime. */
  private playArrivalChime(level: number) {
    this.playTone(523.25, 0.0, 0.25, level, 'sine')
    this.playTone(659.25, 0.18, 0.25, level, 'sine')
    this.playTone(783.99, 0.36, 0.45, level, 'sine')
  }

  private playThunder(level: number) {
    const ctx = this.ctx
    if (!ctx || !this.masterGain) return
    const now = ctx.currentTime
    const dur = 2.6
    const len = Math.floor(ctx.sampleRate * dur)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 1.8)
      data[i] = (Math.random() * 2 - 1) * env
    }
    const src = ctx.createBufferSource()
    src.buffer = buf
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(160, now)
    lp.frequency.exponentialRampToValueAtTime(55, now + dur)
    const g = ctx.createGain()
    g.gain.value = level
    src.connect(lp)
    lp.connect(g)
    g.connect(this.masterGain)
    src.start(now)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    if (this.bgmEl) {
      try {
        this.bgmEl.pause()
        this.bgmEl.src = ''
      } catch {}
      this.bgmEl = undefined
    }
    if (this.voiceEl) {
      try {
        this.voiceEl.pause()
        this.voiceEl.src = ''
      } catch {}
      this.voiceEl = undefined
      this.voicePlaying = false
    }
    if (this.cabinEventEl) {
      try {
        this.cabinEventEl.pause()
        this.cabinEventEl.src = ''
      } catch {}
      this.cabinEventEl = undefined
      this.cabinEventPlaying = false
    }
    try {
      this.noiseSrc?.stop()
      this.noiseSrc?.disconnect()
      this.masterGain?.disconnect()
    } catch {}
  }
}
