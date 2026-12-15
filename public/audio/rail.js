// Shared by the AudioWorklet, compatibility playback and offline audition.
// Stereo field recordings, credits and reproduction notes: docs/audio.md.

// Sound-design parameters by fleet: effective rolling diameter, gear ratio,
// electrical cycles/rev, two inverter bands, transition speed, mechanical
// level, door chime pitch. These approximate timbre, not inverter schematics.
const STOCK = {
  G: [.82, 7.79, 3, 515, 1070, 4.2, 1.04, 1.00],
  M: [.82, 7.79, 3, 661, 1320, 5.2, .92, 1.06],
  H: [.86, 7.07, 3, 740, 1250, 4.6, .93, 1.00],
  T: [.86, 7.79, 2, 584,  865, 5.8, 1.10, .98],
  C: [.86, 7.79, 3, 580, 1150, 4.1, 1.03, 1.01],
  Y: [.86, 7.07, 3, 800, 1490, 5.6, .86, 1.046],
  F: [.86, 7.07, 3, 800, 1490, 5.6, .86, 1.046],
  Z: [.86, 7.07, 3, 890, 1620, 5.2, .85, 1.026],
  N: [.86, 7.79, 2, 495,  983, 4.9, 1.06, 1.00],
  A: [.86, 6.53, 2, 543,  897, 4.3, 1.02, 1.16],
  I: [.86, 6.53, 2, 685, 1050, 5.4, .96, 1.14],
  S: [.86, 7.07, 2, 490,  760, 5.0, 1.14, 1.15],
  E: [.61, 0, 0,  625, 1210, 3.8, 1.09, 1.22],
}
const TAU = 2 * Math.PI
const wave = new Float32Array(16384)
for (let i = 0; i < wave.length; i++) wave[i] = Math.sin(TAU * i / wave.length)
const sin = phase => wave[(phase * 16384) & 16383]
const unit = x => x <= 0 ? 0 : x >= 1 ? 1 : x
const ramp = (a, b, x) => { const t = unit((x-a)/(b-a)); return t*t*(3-2*t) }
const smooth = (a, b, t) => a + (b-a)*t
const saturate = x => Math.abs(x) < .7 ? x : Math.sign(x) * (.7 + .23 * (1 - Math.exp((.7 - Math.abs(x)) / .23)))

// Parse little-endian PCM16 WAV bank, or accept pre-decoded interleaved Int16Array
// (e.g. decoded from compressed field.mp3 on the main thread).
function pcm16(wav) {
  if (wav instanceof Int16Array) return wav
  const view = new DataView(wav)
  for (let i = 12; i + 8 <= view.byteLength;) {
    const tag = view.getUint32(i)
    const size = view.getUint32(i + 4, true)
    if (tag === 0x64617461) return new Int16Array(wav, i + 8, size / 2)
    i += 8 + size + (size & 1)
  }
  throw Error('Unable to read rail sound bank')
}

class Sample {
  constructor() {
    this.start = this.frames = this.begin = this.cursor = this.pitch = 0
    this.left = this.right = this.level = this.pan = 0
    this.loop = false
    this.end = Infinity
  }
  enable(region, level, pitch, pan, begin, duration, loop = false) {
    this.start = region[0]
    this.frames = region[1]
    this.cursor = 0
    this.level = level
    this.pitch = pitch
    this.pan = pan
    this.begin = begin
    this.end = begin + duration
    this.loop = loop
    this.left = this.right = 0
  }
  mix(samples, left, right, offset, size, at, ratio, level, pitch, pan) {
    if (!this.frames || (!this.cursor && at < this.begin)) return
    const n = this.frames, first = this.start
    const gain = level * ramp(0, .24, this.end - at) / 32768
    if (at >= this.end) { this.frames = 0; return }
    const step = pitch * ratio
    const l = gain * Math.sqrt(1-pan)
    const r = gain * Math.sqrt(1+pan)
    const dl = (l - this.left) / size
    const dr = (r - this.right) / size
    if (this.loop && level < .00001 && !this.left && !this.right) {
      this.cursor = (this.cursor + size * step) % n
      return
    }
    let x = this.cursor, vl = this.left, vr = this.right
    for (let i = offset, end = offset + size; i < end; i++, x += step) {
      if (x >= n) {
        if (!this.loop) { this.frames = 0; break }
        x -= n
      }
      const j = x | 0
      const f = x - j
      const a = (first+j)*2
      const b = j + 1 < n ? a + 2 : first*2
      left[i] += (vl += dl) * (samples[a] + f * (samples[b] - samples[a]))
      right[i] += (vr += dr) * (samples[a+1] + f * (samples[b+1] - samples[a+1]))
    }
    this.cursor = x
    this.left = l
    this.right = r
  }
}

// Independent room paths with cross-coupled, damped late reflections. As a
// portal opens the running noise loses its short tunnel slap and its tail.
class Space {
  constructor(rate) {
    this.rate = rate
    this.a = new Float32Array(Math.round(.0133 * rate))
    this.b = new Float32Array(Math.round(.0191 * rate))
    this.c = new Float32Array(Math.round(.0397 * rate))
    this.d = new Float32Array(Math.round(.0533 * rate))
    this.ia = this.ib = this.ic = this.id = 0
    this.hl = this.hr = this.loL = this.loR = this.dcL = this.dcR = 0
    this.master = 0
  }
  process(left, right, offset, size, tunnel, platform, outside, opening, volume) {
    const { a,b,c,d } = this
    const tail = .31 + .31 * tunnel + .15 * platform
    const wet = (.04 + tunnel * .23 + platform * .12) * (.72 + outside * .65)
    const damp = 1 - Math.exp(-TAU * 3650 / this.rate)
    const lp = 1 - Math.exp(-TAU * (3750 + 9700*outside + 2450*opening) / this.rate)
    const hp = 1 - Math.exp(-TAU * 26 / this.rate)
    const gainStep = (volume - this.master) / size
    for (let i = offset, end = offset+size; i < end; i++) {
      const l = left[i], r = right[i]
      const al = a[this.ia], br = b[this.ib], cl = c[this.ic], dr = d[this.id]
      this.hl += damp * (cl - this.hl)
      this.hr += damp * (dr - this.hr)
      a[this.ia] = l + .27*br
      b[this.ib] = r - .24*al
      c[this.ic] = .61*al + .3*r + tail * .7071 * (this.hl + this.hr)
      d[this.id] = .61*br + .3*l + tail * .7071 * (this.hl - this.hr)
      if (++this.ia === a.length) this.ia = 0
      if (++this.ib === b.length) this.ib = 0
      if (++this.ic === c.length) this.ic = 0
      if (++this.id === d.length) this.id = 0
      this.loL += lp * (l + wet*(.62*al + .3*br + .78*cl + .4*dr) - this.loL)
      this.loR += lp * (r + wet*(.58*br + .3*al + .82*dr - .29*cl) - this.loR)
      this.dcL += hp * (this.loL - this.dcL)
      this.dcR += hp * (this.loR - this.dcR)
      this.master += gainStep
      left[i] = saturate((this.loL - this.dcL) * this.master)
      right[i] = saturate((this.loR - this.dcR) * this.master)
    }
  }
}

export class RailMixer {
  constructor(sampleRate, options) {
    this.rate = sampleRate
    this.code = options.code === 'Mb' ? 'M' : options.code
    this.stock = STOCK[this.code] ?? STOCK.G
    this.linear = this.code === 'E'
    this.space = new Space(sampleRate)
    this.started = this.disposed = false
    this.seed = 3569 + this.code.charCodeAt(0) * 17881
    this.time = this.liveTime = this.position = this.error = this.sinceFrame = 0
    this.speed = this.power = this.brake = this.opening = this.station = this.tunnel = 0
    this.steer = this.outside = this.front = this.cab = this.window = this.level = 0
    this.approach = 1
    this.relative = Infinity
    this.crossSpeed = this.crossLevel = 0
    this.doppler = 1
    this.impact = this.ringing = this.metal = 0
    this.bass = this.floor = this.contact = this.flutter = 0
    this.wheel = this.phase = this.secondary = this.inverter = this.hf = this.mesh = 0
    this.fan = this.auxiliary = this.whistle = this.lastNote = 0
    this.voices = Array.from({ length:32 }, () => new Sample())
    this.loop = {}
    this.lastValve = this.lastClick = -10
    this.length = options.length || 20
    const b = this.length * .34, w = this.linear ? .94 : 1.055
    // Two wheelsets at each bogie, plus the closest bogie of the following car.
    this.axles = [b+w, b-w, -b+w, -b-w, -this.length+b+w, -this.length+b-w]
    if (options.pcm) this.bank(options)
  }

  random() {
    let n = this.seed | 0
    n ^= n << 13
    n ^= n >>> 17
    n ^= n << 5
    this.seed = n
    return n / 2147483648
  }
  bank({ index, pcm }) {
    this.samples = pcm16(pcm)
    this.ratio = index.rate / this.rate
    this.regions = index.regions
    for (const key of ['vent','platform','roll','rail','roar','draft','pass','flange','friction']) {
      const voice = this.loop[key] = new Sample()
      voice.enable(this.regions[key], 0, 1, 0, 0, Infinity, true)
      voice.cursor = (.5 + .48*this.random()) * voice.frames
    }
  }
  play(key, level, pitch = 1, pan = 0, at = this.time, duration = Infinity) {
    if (!this.samples) return
    let quiet = this.voices[0]
    for (const voice of this.voices) {
      if (!voice.frames) { quiet = voice; break }
      if (voice.level < quiet.level) quiet = voice
    }
    quiet.enable(this.regions[key], level, pitch, pan, at, duration)
  }
  receive(msg) {
    if (this.disposed) return
    if (msg.type === 'dispose') {
      this.disposed = true
      this.samples = null
      return
    }
    if (msg.type === 'bank') { this.bank(msg); return }
    if (msg.type === 'event') { this.event(msg); return }
    if (msg.type !== 'frame') return
    const previous = this.goal
    this.goal = msg
    this.time = msg.at
    this.sinceFrame = 0
    if (!previous || Math.abs(msg.position - this.position) > 8) {
      this.position = msg.position
      this.speed = msg.speed
      this.station = msg.station
      this.tunnel = msg.tunnel
      this.opening = msg.doors
      this.started = true
    }
    this.error = msg.position - this.position
    if (Number.isFinite(msg.passing)) {
      // Reconstruct signed separation from the two train centres. The other
      // train reaches the front car before the centre-to-centre distance is 0.
      const dt = previous ? msg.at - previous.at : 0
      if (!previous || !Number.isFinite(previous.passing)) {
        this.approach = 1
        this.crossSpeed = 12 + msg.speed
      } else if (dt > .001) {
        const speed = (previous.passing - msg.passing) / dt
        if (Math.abs(speed) > .05) this.approach = Math.sign(speed)
        this.crossSpeed = smooth(this.crossSpeed, Math.min(64, Math.abs(speed)), .35)
      }
      const next = msg.passing * this.approach - msg.earOffset
      if (Number.isFinite(this.relative) && next < this.relative && this.relative - next < 8) {
        const seam = msg.half - next
        const before = msg.half - this.relative
        if (seam >= 0 && seam <= msg.half * 2 && Math.floor(seam/this.length) !== Math.floor(before/this.length)) {
          this.play('seam2', .135 * unit(this.crossSpeed / 20), 1.12+this.random()*.08, .74)
        }
      }
      this.relative = next
    } else {
      this.relative = Infinity
      this.crossSpeed = 0
    }
    if (msg.paused || !previous) return
    if (msg.drive && msg.notch !== previous.notch && msg.camera === 'cab' && msg.at - this.lastClick > .055) {
      this.lastClick = msg.at
      this.play('relay', .21, .86+this.random()*.06, -.48)
    }
    if (msg.brake > .29 && previous.brake <= .29 && msg.speed > 2 && msg.at-this.lastValve > 3) {
      this.lastValve = msg.at
      this.play('breathe', .23, .85 + this.random()*.08, .27)
    }
  }
  event({ name, at, side }) {
    const pan = side * .47, tone = this.stock[7]
    const scatter = this.random() * .027
    switch (name) {
      case 'close':
        this.play('chime', .6, tone, pan * .5, at)
        if ((this.goal?.rate ?? 1) < 4) this.play('chime', .52, tone, pan * .5, at+1.32)
        this.play('switch', .28, .91+scatter, pan, at+1.425)
        this.play('slide', .26, .91+scatter, pan, at+1.47, 1.88)
        this.play('shut', .63, .97+scatter, pan, at+3.325)
        this.play('shut', .23, .92-scatter, -pan*.5, at+3.419)
        break
      case 'lock':
        this.play('latch', .33, 1.12+scatter, pan, at)
        this.play('relay', .16, 1.01, -.23, at+.13)
        break
      case 'unlock':
        this.play('switch', .31, .96-scatter, pan, at)
        this.play('chime', .45, tone*1.03, pan*.5, at+.05)
        this.play('slide', .31, .99+scatter, pan, at+.198, 1.76)
        this.play('open', .56, .99+scatter, pan, at+1.916)
        this.play('open', .21, 1.06-scatter, -pan*.6, at+2.014)
        break
      case 'opened':
        this.play('relay', .1, .87, pan, at)
        break
      case 'depart':
        this.play('latch', .28, .88, .29, at)
        if (this.random() > -.18) this.play('release', .22, 1.1+scatter, -.28, at+.043, 1.6)
        else this.play('valve', .192, .84+scatter, -.24, at+.06, .94)
        break
      case 'approach':
        this.play('relay', .16, .87, .21, at)
        break
      case 'arrival':
        this.play('open', .22, .72, .1, at)
        this.play('breathe', .29, .84, -.31, at+.045)
        this.play('valve', .184, 1.02+scatter, .24, at+.15, .95)
        break
      case 'brake':
      case 'miss':
        this.play('thump', .4, .81, -.08, at)
        this.play('valve', .52, 1.05, -.19, at+.04)
        break
    }
  }

  joints(from, to, speed, rate) {
    if (speed < .32 || to <= from) return
    for (let i = 0; i < this.axles.length; i++) {
      // Vary seam strength along the right of way. Most welded seams are
      // almost silent. Turnouts before the platforms produce a harder impact.
      const axle = this.axles[i]
      const id = Math.floor((to + axle) / 25)
      if (id === Math.floor((from + axle) / 25)) continue
      const special = Math.abs(this.goal.clearance - axle) < 45
      const wear = ((Math.imul(id, 16807) + 47) & 255) / 255
      const severity = special ? .71 + .22*wear : id % 5 === 0 ? .95 : .1 + .68*wear*wear
      const near = i < 2 ? 1 : i < 4 ? .76 - this.cab*.32 : .31
      const grade = severity * near * Math.sqrt(unit(speed/15) / rate)
      const pan = (i < 2 ? .21 : -.27) + this.random()*.117
      const pitch = .84 + speed*.014 + this.random()*.087
      this.play(i % 3 === 0 ? 'seam1' : i % 3 === 1 ? 'seam2' : 'seam3', .46*grade, pitch, pan)
      this.play('thump', (.19+this.outside*.19)*grade, .61 + pitch*.44, pan, this.time+.005)
      this.impact = Math.max(this.impact, grade)
      this.ringing = Math.max(this.ringing, grade)
    }
  }

  recordings(left, right, offset, size) {
    const { station, tunnel, outside, window, cab, speed, steer, opening, brake } = this
    const movement = ramp(.18, 4, speed)
    const fast = ramp(5, 19, speed)
    const run = unit(speed/20)
    const field = this.loop
    const ratio = this.ratio
    const data = this.samples
    const t = this.time
    const side = this.goal.side
    const lfo = sin(this.liveTime * .29)
    const track = this.position * .001
    const rough = 1 + .075 * sin(track * 9.86) + .034 * sin(track * 24.33)
    const tube = tunnel * (1 - .69 * station)
    const cabin = 1 - outside * .72 - window*.13
    const pace = .82 + .19 * run
    const platform = station * (.12 + .37 * opening + outside * .58 + window*.14) * (1-.32*cab-.27*this.front)
    const slow = movement * (1-.58*fast) * (.24 + .23*run) * (1-.34*outside)
    const rail = movement * (.07 + run*.43) * (.81 + .25*tube) * (1-.44*outside)
    const roar = tube * (.11 + .46*fast) * movement * (this.linear ? 1.17 : 1)
    const draft = movement * (.12 + .88*run) * (.044 + .15*window + .07*tube + .48*outside + .17*this.front + .02*cab)
    const flange = unit(Math.abs(steer) * 212) * ramp(3, 10, speed)
    // Let the descending regenerative sound lead. Only bring up sustained pad
    // friction for the low-speed portion of the stop.
    const braking = unit(brake*1.5) * ramp(.05, .83, speed) * (1 - ramp(2.3, 8.35, speed))
    const pressure = .83 + .17 * sin(.44*this.liveTime)**2
    const friction = (braking * pressure * .22 + flange * .071) * (.86 + .33*outside + .18*window)
    field.vent.mix(data, left, right, offset, size, t, ratio, cabin*(.193 + .021*lfo), .997, -.04)
    field.platform.mix(data, left, right, offset, size, t, ratio, platform, .985, side*.29)
    field.roll.mix(data, left, right, offset, size, t, ratio, slow*rough, .7 + run*.52, .09)
    field.rail.mix(data, left, right, offset, size, t, ratio, rail*rough, .67 + run*.46, -.19)
    field.roar.mix(data, left, right, offset, size, t, ratio, roar*rough, pace*.986, .16)
    field.draft.mix(data, left, right, offset, size, t, ratio, draft*rough, .8 + run*.37, side*.29*window)
    field.flange.mix(data, left, right, offset, size, t, ratio, flange * (this.linear ? .53 : .31),
      .86 + .15*run, -.4 * clampCurve(steer))
    field.friction.mix(data, left, right, offset, size, t, ratio, friction, .79 + .16*run + .017*lfo,
      -.34 * clampCurve(steer))
    // Air displacement, wheels and the two ends of an opposing train follow
    // its relative position. Leave the field voice turning between encounters.
    const near = Number.isFinite(this.relative)
    const longitudinal = near ? this.relative - this.sinceFrame * this.crossSpeed * this.goal.rate : 0
    const gap = near ? Math.abs(longitudinal) - this.goal.half : Infinity
    const incidence = longitudinal / Math.hypot(longitudinal, 12)
    const push = (.21 * (1 - ramp(3, 78, gap)) + .71 * (1 - ramp(-4, 9, gap))
      + .27 * (1 - ramp(0, 9, Math.abs(gap)))) * ramp(.9, 9, this.crossSpeed)
    const pass = push * (.59 + .59*outside + .26*window + .12*cab) * (1+.12*sin(longitudinal/this.length))
    this.crossLevel = smooth(this.crossLevel, pass, .08)
    this.doppler = smooth(this.doppler, 343 / (343 - this.crossSpeed * incidence), .035)
    const crossPan = smooth(.66, -side*incidence*.43, window)
    field.pass.mix(data, left, right, offset, size, t, ratio, this.crossLevel, this.doppler, crossPan)
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i]
      if (v.frames) {
        const wall = v.start === this.regions.chime[0] || v.start === this.regions.slide[0]
        const level = v.level * (wall ? 1 - .26*cab - .17*outside - .32*this.front : 1)
        v.mix(data, left, right, offset, size, t, ratio, level, v.pitch, v.pan * (1-.6*window))
      }
    }
  }

  traction(left, right, offset, size, dt) {
    const { speed, power, brake, outside, cab, opening, tunnel } = this
    const [diameter, gear, cycles, lowBand, highBand, transition, gain] = this.stock
    const fs = this.rate, inv = 1 / fs
    const progress = unit(speed/22)
    const moving = ramp(.2, 4, speed)
    const regeneration = unit(brake*1.2) * ramp(.9, 3, speed)
    const torque = power + .75 * regeneration
    const wheelHz = speed / (Math.PI * diameter)
    const rotor = wheelHz * gear
    const drift = (power - regeneration) * (cycles === 2 ? 2.25 : 0)
    // A linear-motor train has no gear mesh. For the rotating machines the
    // electrical and mechanical orders follow wheel speed independently.
    const motorHz = this.linear ? speed*6.8 + 3.7*torque : Math.max(0, rotor*cycles + drift)
    const motorStep = motorHz * inv
    const meshStep = rotor * 14 * inv
    const lowStep = lowBand * (1 + speed * (this.code === 'A' ? .073 : .012)) * inv
    const highStep = highBand * (1 + speed * .0104) * inv
    const swap = ramp(transition-.29, transition+.29, speed)
    const asynchronous = 1 - ramp(8.8, 13.8, speed)
    const housing = (.033 * torque + .004 * moving) * gain * ramp(9, 32, motorHz)
    const magnetic = (.018 + .006*(cycles === 2 ? 1 : 0)) * torque * asynchronous * gain
    const mesh = this.linear ? 0 : (.009 + .015*torque) * moving * (.74 + .26*outside)
    const bass = moving * (.31 + .83*progress) * (.88 + .21*tunnel)
    const hum = .0048 * (1-.58*outside)
    const seal = 4 * opening * (1 - opening)
    const friction = ramp(.15, 1.15, speed)*(1-ramp(2,6,speed))*unit(brake)
    const doorStep = (264 + 133*seal) * inv
    const lockStep = (1655 + 46*speed + 23*sin(this.liveTime*.87)) * inv
    const airborne = progress*progress * (.006 + outside*.016)
    const impactDecay = Math.exp(-inv*21), ringDecay = Math.exp(-inv*58)
    const inertia = 1 - Math.exp(-inv * TAU * 118)
    const lower = 1 - Math.exp(-inv * TAU * 36)
    const rattle = 1 - Math.exp(-inv * TAU * 1460)
    const toneFlutter = .32 + .68 * sin(this.liveTime * .88)**2
    const phaseDelta = (motorStep - this.lastNote) / size
    const wheels = wheelHz * inv
    const converter = (.95 + .29*outside - .1*cab - .3*this.front)
    for (let i = offset, end = offset + size; i < end; i++) {
      const noise = this.random()
      const other = this.random()
      this.bass += lower * (noise - this.bass)
      this.floor += inertia * (noise - this.floor)
      this.contact += rattle * (noise - this.contact)
      this.flutter += .002 * (other - this.flutter)
      this.wheel += wheels
      this.phase += (this.lastNote += phaseDelta)
      this.secondary += motorStep * 1.0039 + .41*inv
      this.mesh += meshStep
      this.metal += 583*inv
      this.inverter += lowStep * (1 + .043*this.flutter)
      this.hf += highStep * (1 + .027*this.flutter)
      this.fan += 49.97*inv
      this.auxiliary += doorStep
      this.whistle += lockStep * (1 + this.flutter * .22)
      if (this.wheel >= 1) this.wheel--
      if (this.phase >= 1) this.phase--
      if (this.secondary >= 1) this.secondary--
      if (this.inverter >= 1) this.inverter--
      if (this.mesh >= 1) this.mesh--
      if (this.metal >= 1) this.metal--
      if (this.hf >= 1) this.hf--
      if (this.fan >= 1) this.fan--
      if (this.auxiliary >= 1) this.auxiliary--
      if (this.whistle >= 1) this.whistle--
      const rotorWobble = .027*sin(this.wheel) + this.flutter*.37
      const p = this.phase + .024 * this.flutter
      const poles = (sin(p*2) + .53*sin(p*4 + .14) + .4*sin(p*6) + .19*sin(this.secondary*6))
      const far = sin(this.secondary*2) + .55*sin(this.secondary*4)
      const pwm = smooth(sin(this.inverter), sin(this.hf), swap)
      const inverter = magnetic * pwm * (.82 + .79*sin(3*p) + .26*sin(6*p))
      const gearSound = mesh * (sin(this.mesh + rotorWobble) + .32*sin(2*this.mesh - rotorWobble)) * (1 + .2*sin(this.wheel*4))
      const motor = converter * (housing*poles + inverter + gearSound)
      const bogie = (this.floor - this.bass) * bass * (1+.097*sin(this.wheel*2))
      const wheelImpact = this.impact * (.83*(this.floor-this.bass) + .16*this.contact)
        + this.ringing * (.045*sin(this.metal) + .024*sin(3*this.metal) + .041*noise)
      this.impact *= impactDecay
      this.ringing *= ringDecay
      const fan = hum * (sin(this.fan) + .64*sin(2*this.fan) + .47*sin(3*this.fan))
      const servo = seal * (.008*sin(this.auxiliary) + .014*this.contact)
      const brakeTone = .011*friction*toneFlutter*(sin(this.whistle)+.23*sin(this.whistle*2 + rotorWobble))
      const center = fan + bogie + wheelImpact + servo + brakeTone
      left[i] += center + motor + airborne*noise + .23*housing*far
      right[i] += center + .84*motor + airborne*other + .43*housing*far
    }
    this.liveTime += dt
  }

  render(left, right, offset = 0, size = left.length - offset) {
    left.fill(0, offset, offset + size)
    right.fill(0, offset, offset + size)
    if (this.disposed || !this.started || !this.samples) return
    const g = this.goal
    const dt = size / this.rate
    const paused = g.paused || this.sinceFrame > .85
    this.sinceFrame += dt
    const volume = paused ? 0 : 1.12*unit(g.volume)
    this.level = smooth(this.level, volume, 1 - Math.exp(-dt * 118))
    if (!volume && this.level < .00001) this.level = 0
    if (paused && !this.level) return
    const fast = 1 - Math.exp(-dt * 27)
    const slow = 1 - Math.exp(-dt * 7)
    this.speed = smooth(this.speed, g.speed, fast)
    this.power = smooth(this.power, g.power, 1 - Math.exp(-dt * 9))
    this.brake = smooth(this.brake, g.brake, 1 - Math.exp(-dt * 13))
    this.opening = smooth(this.opening, g.doors, fast)
    this.tunnel = smooth(this.tunnel, g.tunnel, slow)
    this.station = smooth(this.station, g.station, slow)
    this.steer = smooth(this.steer, g.curve, slow)
    this.outside = smooth(this.outside, +(g.camera === 'front' || g.camera === 'exterior'), slow)
    this.front = smooth(this.front, +(g.camera === 'front'), slow)
    this.cab = smooth(this.cab, +(g.camera === 'cab'), slow)
    this.window = smooth(this.window, +(g.camera === 'window'), slow)
    const rate = Math.max(.1, g.rate)
    const correction = this.error*fast
    this.error -= correction
    const next = this.position + Math.max(0, this.speed*dt*rate + correction)
    this.joints(this.position, next, this.speed, rate)
    this.position = next
    this.recordings(left, right, offset, size)
    this.traction(left, right, offset, size, dt)
    this.space.process(left, right, offset, size, this.tunnel, this.station, this.outside, this.opening, this.level)
    if (!paused) this.time += dt * rate
  }
}

function clampCurve(radiansPerMetre) {
  return Math.min(1, Math.max(-1, radiansPerMetre * 245))
}

if (typeof AudioWorkletProcessor !== 'undefined') {
  class RailProcessor extends AudioWorkletProcessor {
    constructor(options) {
      super()
      this.mixer = new RailMixer(sampleRate, options.processorOptions)
      this.port.onmessage = event => this.mixer.receive(event.data)
    }
    process(_inputs, outputs) {
      if (this.mixer.disposed) return false
      this.mixer.render(outputs[0][0], outputs[0][1])
      return true
    }
  }
  registerProcessor('tokyo-rail', RailProcessor)
}
