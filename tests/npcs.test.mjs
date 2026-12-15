import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  NPCS,
  PROGRESS_STORAGE_KEY,
  QUEST_ITEMS,
  QuestProgressStore,
  STAMP_ICON_PATH,
  STAMP_STATIONS,
} from '../src/npcs.ts'

function makeMemoryStorage() {
  const map = new Map()
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null },
    setItem(k, v) { map.set(k, String(v)) },
  }
}

test('All 4 item and stamp icon PNGs exist in public/items', () => {
  const paths = [
    STAMP_ICON_PATH,
    QUEST_ITEMS.strange_item.icon,
    QUEST_ITEMS.prayer_card.icon,
    QUEST_ITEMS.gangnam_badge.icon,
  ]
  for (const rel of paths) {
    const full = path.join(process.cwd(), 'public', rel)
    assert.ok(fs.existsSync(full), `Missing icon asset: ${rel}`)
    assert.ok(fs.statSync(full).size > 1000, `Icon file too small: ${rel}`)
  }
})

test('All 6 NPC TTS voice MP3s exist in public/audio/npcs', () => {
  for (const npc of NPCS) {
    for (const kind of ['ask', 'done']) {
      const rel = `/audio/npcs/${npc.id}_${kind}.mp3`
      const full = path.join(process.cwd(), 'public', rel)
      assert.ok(fs.existsSync(full), `Missing NPC voice: ${rel}`)
      assert.ok(fs.statSync(full).size > 10000, `NPC voice too small: ${rel}`)
    }
  }
})

test('Three special NPCs are placed inside Car 1 within walkable bounds', () => {
  assert.equal(NPCS.length, 3)
  const ids = new Set(NPCS.map(n => n.id))
  assert.deepEqual(ids, new Set(['peddler', 'preacher', 'student']))
  for (const npc of NPCS) {
    assert.equal(npc.carIndex, 0)
    assert.ok(Math.abs(npc.localX) <= 0.85)
    assert.ok(npc.localZ > -7.0 && npc.localZ < 6.8)
  }
})

test('Only one quest can be active at a time', () => {
  const store = new QuestProgressStore(makeMemoryStorage())
  assert.equal(store.acceptQuest('peddler', '시청', true).ok, true)
  const second = store.acceptQuest('student', '시청', true)
  assert.equal(second.ok, false)
  assert.equal(second.reason, 'busy')
  store.cancelQuest()
  assert.equal(store.acceptQuest('student', '시청', true).ok, true)
})

test('Peddler quest completes after alighting at next station and waiting 3 seconds', () => {
  const storage = makeMemoryStorage()
  const store = new QuestProgressStore(storage)
  store.acceptQuest('peddler', '시청', true)

  // Train departs 시청 and arrives at 을지로입구
  store.onStep(1.0, { currentStationName: '시청', stopped: false, onPlatform: false, platformStationName: null })
  store.onAlight('을지로입구')

  // Waiting 2.0s is not enough
  let ev = store.onStep(2.0, { currentStationName: '을지로입구', stopped: true, onPlatform: true, platformStationName: '을지로입구' })
  assert.equal(ev.length, 0)
  assert.equal(store.items.has('strange_item'), false)

  // Another 1.1s crosses 3.0s -> quest complete!
  ev = store.onStep(1.1, { currentStationName: '을지로입구', stopped: true, onPlatform: true, platformStationName: '을지로입구' })
  assert.equal(ev.some(e => e.type === 'quest-complete' && e.item?.id === 'strange_item'), true)
  assert.equal(store.items.has('strange_item'), true)
  assert.equal(store.activeQuest, null)
})

test('Preacher quest completes when staying aboard until arriving at Seongsu', () => {
  const store = new QuestProgressStore(makeMemoryStorage())
  store.acceptQuest('preacher', '왕십리', false)

  // Alighting early triggers warning and invalidates stay
  const warn = store.onAlight('한양대')
  assert.equal(warn.some(e => e.type === 'quest-warn'), true)
  assert.equal(store.activeQuest?.stayedOnTrain, false)

  // Re-accept and stay aboard until 성수
  store.cancelQuest()
  store.acceptQuest('preacher', '뚝섬', false)
  const done = store.onStep(0.5, { currentStationName: '성수', stopped: true, onPlatform: false, platformStationName: null })
  assert.equal(done.some(e => e.type === 'quest-complete' && e.item?.id === 'prayer_card'), true)
  assert.equal(store.items.has('prayer_card'), true)
})

test('Student quest and major station stamps award and persist via localStorage', () => {
  const storage = makeMemoryStorage()
  const store = new QuestProgressStore(storage)
  store.acceptQuest('student', '역삼', false)

  const events = store.onAlight('강남')
  assert.equal(events.some(e => e.type === 'stamp' && e.stamp?.id === '강남'), true)
  assert.equal(events.some(e => e.type === 'quest-complete' && e.item?.id === 'gangnam_badge'), true)
  assert.equal(store.stamps.has('강남'), true)
  assert.equal(store.items.has('gangnam_badge'), true)

  // Collect another major stamp and verify persistence across reload
  store.onAlight('홍대입구')
  const raw = storage.getItem(PROGRESS_STORAGE_KEY)
  assert.ok(raw)
  const reloaded = new QuestProgressStore(storage)
  assert.equal(reloaded.stamps.size, 2)
  assert.equal(reloaded.stamps.has('강남'), true)
  assert.equal(reloaded.stamps.has('홍대입구'), true)
  assert.equal(reloaded.items.has('gangnam_badge'), true)
  assert.equal(reloaded.isCompleted('student'), true)
  assert.equal(STAMP_STATIONS.length, 6)
})
