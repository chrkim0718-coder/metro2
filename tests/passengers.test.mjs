import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync } from 'node:fs'
import { KENNEY_MODELS, ARCHETYPES, CROWD_PRESETS, PASSENGER_LIMITS } from '../src/passengers/PassengerConfig.ts'
import { computeTargetPlatformCount, getStationProfile, pickArchetype } from '../src/passengers/StationPassengerConfig.ts'
import { BGM_TRACKS, CABIN_EVENT_CLIPS, HEADWAY_EVENT_CLIPS, STATION_VOICE_CODES } from '../src/soundtrack.ts'

test('All Kenney Mini Characters GLB assets, colormap texture, and CC0 License.txt exist', () => {
  for (const id of KENNEY_MODELS) {
    const p = new URL(`../public/models/passengers/${id}.glb`, import.meta.url)
    assert.ok(existsSync(p), `Missing GLB asset: ${id}.glb`)
  }
  assert.ok(existsSync(new URL('../public/models/passengers/Textures/colormap.png', import.meta.url)))
  assert.ok(existsSync(new URL('../public/models/passengers/License.txt', import.meta.url)))
})

test('Station passenger profiles differentiate major hubs vs quiet stations and time-of-day crowding', () => {
  const rng = () => 0.5
  const gangnamRush = computeTargetPlatformCount('강남', 'rush', 'normal', rng)
  const gangnamNormal = computeTargetPlatformCount('강남', 'normal', 'normal', rng)
  const gangnamLate = computeTargetPlatformCount('강남', 'late', 'normal', rng)
  const jamsilnaruNormal = computeTargetPlatformCount('잠실나루', 'normal', 'normal', rng)

  assert.ok(gangnamRush >= gangnamNormal && gangnamNormal > gangnamLate)
  assert.ok(gangnamNormal > jamsilnaruNormal)
  assert.ok(gangnamRush <= PASSENGER_LIMITS.maxPerPlatform)
  assert.equal(getStationProfile('강남').tier, 'transfer')
  assert.equal(getStationProfile('잠실나루').tier, 'quiet')
})

test('Station archetype sampler produces valid archetypes matching station character', () => {
  const counts = new Map()
  let seed = 1
  const rng = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
  for (let i = 0; i < 400; i++) {
    const arch = pickArchetype('홍대입구', rng)
    assert.ok(ARCHETYPES[arch], `Unknown archetype ${arch}`)
    counts.set(arch, (counts.get(arch) ?? 0) + 1)
  }
  // Hongdae should have strong college + casual + tourist presence
  assert.ok((counts.get('college') ?? 0) > (counts.get('senior') ?? 0))
  assert.equal(CROWD_PRESETS.length, 3)
})

test('All 14 seoultrain BGM tracks and all 43 Line 2 station announcement voice MP3s exist', () => {
  for (const key of BGM_TRACKS) {
    assert.ok(existsSync(new URL(`../public/audio/bgm/bgm_${key}.mp3`, import.meta.url)), `Missing BGM: ${key}`)
  }
  assert.equal(STATION_VOICE_CODES.size, 43)
  for (const code of STATION_VOICE_CODES) {
    assert.ok(existsSync(new URL(`../public/audio/voice/${code}.mp3`, import.meta.url)), `Missing voice: ${code}.mp3`)
  }
  assert.equal(CABIN_EVENT_CLIPS.length, 6)
  for (const clip of CABIN_EVENT_CLIPS) {
    assert.ok(existsSync(new URL(`../public/audio/events/${clip}.mp3`, import.meta.url)), `Missing cabin event: ${clip}.mp3`)
  }
  assert.equal(HEADWAY_EVENT_CLIPS.length, 2)
  for (const clip of HEADWAY_EVENT_CLIPS) {
    assert.ok(existsSync(new URL(`../public/audio/events/${clip}.mp3`, import.meta.url)), `Missing headway event: ${clip}.mp3`)
  }
})
