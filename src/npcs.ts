import * as T from 'three'
import type { Train } from './train/index.ts'
import type { PassengerAssetLibrary, BuiltCharacterRig } from './passengers/PassengerAssets.ts'
import type { KenneyModelId } from './passengers/PassengerConfig.ts'
import { tr } from './i18n.ts'

export type NpcId = 'peddler' | 'preacher' | 'student'
export type ItemId = 'strange_item' | 'prayer_card' | 'gangnam_badge'

export interface StampStationSpec {
  id: string
  nameKo: string
  nameEn: string
  code: string
}

export interface ItemSpec {
  id: ItemId
  nameKo: string
  nameEn: string
  descKo: string
  descEn: string
  icon: string
}

export interface NpcSpec {
  id: NpcId
  nameKo: string
  nameEn: string
  hintKo: string
  hintEn: string
  dialogueKo: string
  dialogueEn: string
  doneDialogueKo: string
  doneDialogueEn: string
  objectiveKo: string
  objectiveEn: string
  rewardItem: ItemId
  carIndex: number
  localX: number
  localZ: number
  yaw: number
  modelId: KenneyModelId
  tint: number
  accent: number
  markerColor: string
}

export interface ActiveQuestState {
  npcId: NpcId
  acceptedAtStation: string
  acceptedWhileStopped: boolean
  leftOriginStation: boolean
  platformWaitSec: number
  boardedPlatformStation: string | null
  stayedOnTrain: boolean
}

export interface SavedProgress {
  stamps: string[]
  items: ItemId[]
  completedQuests: NpcId[]
}

export interface ProgressEvent {
  type: 'stamp' | 'quest-complete' | 'quest-warn'
  stamp?: StampStationSpec
  npc?: NpcSpec
  item?: ItemSpec
  messageKo: string
  messageEn: string
}

export const PROGRESS_STORAGE_KEY = 'seoulmetro2.progress.v1'
export const STAMP_ICON_PATH = '/items/stamp.webp'

export const STAMP_STATIONS: readonly StampStationSpec[] = [
  { id: '시청', nameKo: '시청', nameEn: 'City Hall', code: '201' },
  { id: '성수', nameKo: '성수', nameEn: 'Seongsu', code: '211' },
  { id: '잠실', nameKo: '잠실', nameEn: 'Jamsil', code: '216' },
  { id: '강남', nameKo: '강남', nameEn: 'Gangnam', code: '222' },
  { id: '신도림', nameKo: '신도림', nameEn: 'Sindorim', code: '234' },
  { id: '홍대입구', nameKo: '홍대입구', nameEn: 'Hongik Univ.', code: '239' },
]

export const QUEST_ITEMS: Record<ItemId, ItemSpec> = {
  strange_item: {
    id: 'strange_item',
    nameKo: '이상한 물품',
    nameEn: 'Strange Gadget',
    descKo: '잡상인이 건네준 정체불명의 다기능 손전등 안마기',
    descEn: 'A mysterious multi-purpose flashlight massager from the peddler',
    icon: '/items/strange_item.webp',
  },
  prayer_card: {
    id: 'prayer_card',
    nameKo: '기도 카드',
    nameEn: 'Prayer Card',
    descKo: '성수역까지 함께 타고 받은 따뜻한 축복 카드',
    descEn: 'A warm blessing card received after riding to Seongsu',
    icon: '/items/prayer_card.webp',
  },
  gangnam_badge: {
    id: 'gangnam_badge',
    nameKo: '강남 뱃지',
    nameEn: 'Gangnam Badge',
    descKo: '강남역에서 학생의 친구를 기다려주고 받은 기념 뱃지',
    descEn: 'A collector pin earned by waiting for a friend at Gangnam',
    icon: '/items/gangnam_badge.webp',
  },
}

export const NPCS: readonly NpcSpec[] = [
  {
    id: 'student',
    nameKo: '학생',
    nameEn: 'Student',
    hintKo: '백팩을 멘 젊은 승객',
    hintEn: 'Young passenger with backpack',
    dialogueKo: '강남역에서 내려서 친구를 기다려줘. 나 대신 잠깐만 승강장에 내려주면 이 뱃지 줄게!',
    dialogueEn: 'Get off at Gangnam Station and wait for my friend. I’ll give you this badge!',
    doneDialogueKo: '강남역에서 기다려줘서 고마워! 뱃지 잘 간직해줘.',
    doneDialogueEn: 'Thanks for waiting at Gangnam! Enjoy the badge.',
    objectiveKo: '강남역에 하차하기',
    objectiveEn: 'Alight at Gangnam Station',
    rewardItem: 'gangnam_badge',
    carIndex: 0,
    localX: -0.62,
    localZ: 4.2,
    yaw: Math.PI / 2,
    modelId: 'character-female-c',
    tint: 0xe6effa,
    accent: 0x2d6cb5,
    markerColor: '#4cc9f0',
  },
  {
    id: 'preacher',
    nameKo: '전도사',
    nameEn: 'Subway Preacher',
    hintKo: '전단지를 든 사람',
    hintEn: 'Passenger holding a leaflet',
    dialogueKo: '성수역까지 같이 타고 가면서 내 말을 들어줘. 내리지 말고 끝까지 함께하면 기도 카드를 주겠네.',
    dialogueEn: 'Ride with me all the way to Seongsu Station and hear me out. Stay aboard for a Prayer Card.',
    doneDialogueKo: '성수역까지 함께해 주어 감사하네. 평안이 가득하길!',
    doneDialogueEn: 'Thank you for riding to Seongsu with me. Peace be with you!',
    objectiveKo: '내리지 않고 성수역 도착까지 열차에 남아 있기',
    objectiveEn: 'Stay aboard until arriving at Seongsu Station',
    rewardItem: 'prayer_card',
    carIndex: 0,
    localX: 0.62,
    localZ: 0.0,
    yaw: -Math.PI / 2,
    modelId: 'character-male-b',
    tint: 0xd8d2e8,
    accent: 0x6f42c1,
    markerColor: '#f7c948',
  },
  {
    id: 'peddler',
    nameKo: '잡상인',
    nameEn: 'Subway Peddler',
    hintKo: '가방을 든 중년',
    hintEn: 'Middle-aged vendor with bag',
    dialogueKo: '이 전단지를 다음 역 승강장에 버려줘. 내려서 3초만 서 있으면 내가 아끼는 이상한 물품 하나 줄게!',
    dialogueEn: 'Drop this flyer on the next station’s platform. Stand there for 3 seconds and I’ll give you a Strange Gadget!',
    doneDialogueKo: '어이구, 고마워! 그 물품 써보면 아주 기가 막힐 거야.',
    doneDialogueEn: 'Appreciate it! That gadget is one of a kind.',
    objectiveKo: '다음 역에 하차 후 승강장에서 3초 이상 서 있기',
    objectiveEn: 'Alight at the next station and stand on the platform for 3s',
    rewardItem: 'strange_item',
    carIndex: 0,
    localX: -0.62,
    localZ: -4.2,
    yaw: Math.PI / 2,
    modelId: 'character-male-d',
    tint: 0xf2e1cc,
    accent: 0xa45a2a,
    markerColor: '#ff924c',
  },
]

export function getNpcSpec(id: NpcId): NpcSpec {
  return NPCS.find(n => n.id === id) ?? NPCS[0]
}

export class QuestProgressStore {
  stamps: Set<string>
  items: Set<ItemId>
  completedQuests: Set<NpcId>
  activeQuest: ActiveQuestState | null = null
  private storage: Pick<Storage, 'getItem' | 'setItem'> | null

  constructor(storage?: Pick<Storage, 'getItem' | 'setItem'> | null) {
    this.storage = storage === undefined
      ? (typeof localStorage !== 'undefined' ? localStorage : null)
      : storage
    const loaded = this.load()
    this.stamps = new Set(loaded.stamps)
    this.items = new Set(loaded.items)
    this.completedQuests = new Set(loaded.completedQuests)
  }

  private load(): SavedProgress {
    try {
      const raw = this.storage?.getItem(PROGRESS_STORAGE_KEY)
      if (!raw) return { stamps: [], items: [], completedQuests: [] }
      const parsed = JSON.parse(raw) as Partial<SavedProgress>
      const validStamps = new Set(STAMP_STATIONS.map(s => s.id))
      const validItems = new Set(Object.keys(QUEST_ITEMS) as ItemId[])
      const validNpcs = new Set(NPCS.map(n => n.id))
      return {
        stamps: Array.isArray(parsed.stamps) ? parsed.stamps.filter((s): s is string => typeof s === 'string' && validStamps.has(s)) : [],
        items: Array.isArray(parsed.items) ? parsed.items.filter((i): i is ItemId => typeof i === 'string' && validItems.has(i as ItemId)) : [],
        completedQuests: Array.isArray(parsed.completedQuests) ? parsed.completedQuests.filter((q): q is NpcId => typeof q === 'string' && validNpcs.has(q as NpcId)) : [],
      }
    } catch {
      return { stamps: [], items: [], completedQuests: [] }
    }
  }

  private save() {
    try {
      const data: SavedProgress = {
        stamps: [...this.stamps],
        items: [...this.items],
        completedQuests: [...this.completedQuests],
      }
      this.storage?.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(data))
    } catch {
      // Ignore quota / privacy mode storage errors
    }
  }

  isCompleted(npcId: NpcId): boolean {
    return this.completedQuests.has(npcId)
  }

  acceptQuest(npcId: NpcId, currentStationName: string, stopped: boolean): { ok: boolean; reason?: 'busy' | 'done' } {
    if (this.completedQuests.has(npcId)) return { ok: false, reason: 'done' }
    if (this.activeQuest && this.activeQuest.npcId !== npcId) return { ok: false, reason: 'busy' }
    if (this.activeQuest?.npcId === npcId) return { ok: true }
    this.activeQuest = {
      npcId,
      acceptedAtStation: currentStationName,
      acceptedWhileStopped: stopped,
      leftOriginStation: !stopped,
      platformWaitSec: 0,
      boardedPlatformStation: null,
      stayedOnTrain: true,
    }
    return { ok: true }
  }

  cancelQuest() {
    this.activeQuest = null
  }

  private completeActiveQuest(events: ProgressEvent[]) {
    if (!this.activeQuest) return
    const npc = getNpcSpec(this.activeQuest.npcId)
    const item = QUEST_ITEMS[npc.rewardItem]
    this.completedQuests.add(npc.id)
    this.items.add(item.id)
    this.activeQuest = null
    this.save()
    events.push({
      type: 'quest-complete',
      npc,
      item,
      messageKo: `의뢰 완료! [${item.nameKo}] 아이템을 획득했습니다`,
      messageEn: `Quest complete! Obtained [${item.nameEn}]`,
    })
  }

  /** Called when the player alights onto a station platform. */
  onAlight(stationName: string): ProgressEvent[] {
    const events: ProgressEvent[] = []

    // 1. Station stamp tour check
    const stamp = STAMP_STATIONS.find(s => s.id === stationName)
    if (stamp && !this.stamps.has(stamp.id)) {
      this.stamps.add(stamp.id)
      this.save()
      events.push({
        type: 'stamp',
        stamp,
        messageKo: `스탬프 획득! ${stamp.nameKo}역 (${this.stamps.size}/${STAMP_STATIONS.length})`,
        messageEn: `Stamp collected! ${stamp.nameEn} (${this.stamps.size}/${STAMP_STATIONS.length})`,
      })
    }

    // 2. Active quest checks on alight
    const q = this.activeQuest
    if (!q) return events

    if (q.npcId === 'student' && stationName === '강남') {
      this.completeActiveQuest(events)
      return events
    }

    if (q.npcId === 'peddler') {
      const isNextStation = !q.acceptedWhileStopped || stationName !== q.acceptedAtStation || q.leftOriginStation
      if (isNextStation) {
        q.boardedPlatformStation = stationName
        q.platformWaitSec = 0
      }
      return events
    }

    if (q.npcId === 'preacher' && stationName !== '성수') {
      q.stayedOnTrain = false
      events.push({
        type: 'quest-warn',
        npc: getNpcSpec('preacher'),
        messageKo: '전도사 의뢰: 성수역에 도착할 때까지 열차에 타 있어야 합니다',
        messageEn: 'Preacher quest: Stay aboard the train until arriving at Seongsu',
      })
    }

    return events
  }

  /** Called every simulation tick to track movement, arrivals, and platform wait timers. */
  onStep(dt: number, state: {
    currentStationName: string
    stopped: boolean
    onPlatform: boolean
    platformStationName: string | null
  }): ProgressEvent[] {
    const events: ProgressEvent[] = []
    const q = this.activeQuest
    if (!q) return events

    if (!state.stopped || state.currentStationName !== q.acceptedAtStation) {
      q.leftOriginStation = true
    }

    if (q.npcId === 'peddler') {
      if (state.onPlatform && state.platformStationName) {
        const valid = q.boardedPlatformStation === state.platformStationName ||
          (!q.acceptedWhileStopped || state.platformStationName !== q.acceptedAtStation || q.leftOriginStation)
        if (valid) {
          q.boardedPlatformStation = state.platformStationName
          q.platformWaitSec += dt
          if (q.platformWaitSec >= 3.0) {
            this.completeActiveQuest(events)
          }
        }
      }
      return events
    }

    if (q.npcId === 'preacher') {
      if (!state.onPlatform && state.stopped && state.currentStationName === '성수') {
        const rodeIntoSeongsu = q.leftOriginStation || q.acceptedAtStation !== '성수'
        if (rodeIntoSeongsu && q.stayedOnTrain) {
          this.completeActiveQuest(events)
        }
      }
      return events
    }

    if (q.npcId === 'student') {
      if (state.onPlatform && state.platformStationName === '강남') {
        this.completeActiveQuest(events)
      }
    }

    return events
  }
}

interface SpawnedNpc {
  spec: NpcSpec
  root: T.Group
  rig: BuiltCharacterRig | null
  marker: T.Sprite
  markerCanvas: HTMLCanvasElement
  markerTex: T.CanvasTexture
  lastMarkerSymbol: string
  baseY: number
  phase: number
}

function drawMarker(canvas: HTMLCanvasElement, symbol: string, color: string) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width, h = canvas.height
  ctx.clearRect(0, 0, w, h)

  // Soft outer glow
  ctx.beginPath()
  ctx.arc(w / 2, h / 2, 42, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(10, 16, 24, 0.88)'
  ctx.fill()
  ctx.lineWidth = 6
  ctx.strokeStyle = color
  ctx.stroke()

  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 54px -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(symbol, w / 2, h / 2 + 2)
}

function buildFallbackCharacter(spec: NpcSpec): T.Group {
  const g = new T.Group()
  const bodyMat = new T.MeshStandardMaterial({ color: spec.accent, roughness: 0.72 })
  const skinMat = new T.MeshStandardMaterial({ color: 0xf1c7a6, roughness: 0.75 })
  const pantsMat = new T.MeshStandardMaterial({ color: 0x262f3b, roughness: 0.8 })

  const legs = new T.Mesh(new T.BoxGeometry(0.32, 0.68, 0.2), pantsMat)
  legs.position.y = 0.34
  const torso = new T.Mesh(new T.BoxGeometry(0.4, 0.56, 0.22), bodyMat)
  torso.position.y = 0.96
  const head = new T.Mesh(new T.SphereGeometry(0.145, 12, 10), skinMat)
  head.position.y = 1.4
  g.add(legs, torso, head)
  return g
}

/**
 * Spawns and animates the 3 interactive quest NPCs inside Car 1 (`train.cars[0]`).
 * Reuses the loaded Kenney Mini Characters (CC0) library with a low-poly fallback.
 */
export class CabinNpcManager {
  private train: Train
  private items: SpawnedNpc[] = []
  private disposed = false

  constructor(train: Train, assets?: PassengerAssetLibrary) {
    this.train = train
    this.spawnAll(assets)
  }

  private spawnAll(assets?: PassengerAssetLibrary) {
    const car = this.train.cars[0]
    if (!car) return
    const floorY = this.train.floor

    for (let i = 0; i < NPCS.length; i++) {
      const spec = NPCS[i]
      const root = new T.Group()
      root.name = `quest_npc_${spec.id}`

      let rig: BuiltCharacterRig | null = null
      if (assets?.ready) {
        rig = assets.createCharacter(spec.modelId, spec.tint, 1.12, 1.02, {
          backpack: spec.id === 'student',
          briefcase: spec.id === 'peddler',
          suitcase: false,
          glasses: spec.id === 'student',
          hat: spec.id === 'peddler',
          scarf: spec.id === 'preacher',
          phone: false,
          accentColor: spec.accent,
        })
      }

      if (rig) {
        root.add(rig.root)
        // Preacher holds a visible golden leaflet/flyer in right hand
        if (spec.id === 'preacher' && rig.bones.armRight) {
          const flyer = new T.Mesh(
            new T.BoxGeometry(0.14, 0.19, 0.012),
            new T.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0x3b2f10, emissiveIntensity: 0.35, roughness: 0.55 })
          )
          flyer.position.set(-0.02, -0.15, 0.06)
          flyer.rotation.set(0.3, 0.2, 0)
          rig.bones.armRight.add(flyer)
        }
      } else {
        root.add(buildFallbackCharacter(spec))
      }

      // Floating quest marker above head so player spots NPCs easily
      const canvas = document.createElement('canvas')
      canvas.width = 128
      canvas.height = 128
      drawMarker(canvas, '!', spec.markerColor)
      const tex = new T.CanvasTexture(canvas)
      tex.colorSpace = T.SRGBColorSpace
      const mat = new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
      const marker = new T.Sprite(mat)
      marker.scale.set(0.28, 0.28, 1)
      marker.position.set(0, 1.88, 0)
      marker.renderOrder = 10
      root.add(marker)

      root.position.set(spec.localX, floorY, spec.localZ)
      root.rotation.y = spec.yaw
      car.add(root)

      this.items.push({
        spec,
        root,
        rig,
        marker,
        markerCanvas: canvas,
        markerTex: tex,
        lastMarkerSymbol: '!',
        baseY: floorY,
        phase: i * 2.1 + 0.4,
      })
    }
  }

  update(time: number, speed: number, playerCar: number, playerX: number, playerZ: number, store: QuestProgressStore) {
    if (this.disposed) return
    const swayAmp = 0.012 + Math.min(1, speed / 40) * 0.02
    for (const item of this.items) {
      // Gentle standing train-sway idle animation
      item.root.rotation.z = Math.sin(time * 2.2 + item.phase) * swayAmp
      item.root.position.y = item.baseY + Math.sin(time * 3.1 + item.phase) * 0.008

      // Subtle head turn toward player when nearby in Car 1
      if (item.rig?.bones.head && playerCar === item.spec.carIndex) {
        const dx = playerX - item.spec.localX
        const dz = playerZ - item.spec.localZ
        const dist = Math.hypot(dx, dz)
        if (dist < 3.6) {
          const desired = Math.atan2(dx, dz) - item.spec.yaw
          const clamped = Math.max(-0.65, Math.min(0.65, Math.atan2(Math.sin(desired), Math.cos(desired))))
          item.rig.bones.head.rotation.y += (clamped - item.rig.bones.head.rotation.y) * 0.08
        } else {
          item.rig.bones.head.rotation.y *= 0.92
        }
      }

      // Floating marker bob + status symbol update
      const isActive = store.activeQuest?.npcId === item.spec.id
      const isDone = store.isCompleted(item.spec.id)
      const symbol = isDone ? '✓' : isActive ? '…' : '!'
      const color = isDone ? '#48d68d' : isActive ? '#ffd166' : item.spec.markerColor
      if (symbol !== item.lastMarkerSymbol) {
        drawMarker(item.markerCanvas, symbol, color)
        item.markerTex.needsUpdate = true
        item.lastMarkerSymbol = symbol
      }
      item.marker.position.y = 1.88 + Math.sin(time * 3.4 + item.phase) * 0.045
      item.marker.visible = playerCar === item.spec.carIndex
    }
  }

  findNearbyNpc(carIndex: number, localX: number, localZ: number, maxDist = 2.35): NpcSpec | null {
    let best: NpcSpec | null = null
    let bestDist = maxDist
    for (const item of this.items) {
      if (item.spec.carIndex !== carIndex) continue
      const dist = Math.hypot(localX - item.spec.localX, localZ - item.spec.localZ)
      if (dist < bestDist) {
        bestDist = dist
        best = item.spec
      }
    }
    return best
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const item of this.items) {
      item.root.removeFromParent()
      item.markerTex.dispose()
      item.marker.material.dispose()
    }
    this.items.length = 0
  }
}

export function formatNpcPrompt(npc: NpcSpec, store: QuestProgressStore): string {
  if (store.isCompleted(npc.id)) {
    return tr(`${npc.nameKo}에게 말 걸기 (완료) · E / 클릭`, `Talk to ${npc.nameEn} (Done) · E / Tap`)
  }
  if (store.activeQuest?.npcId === npc.id) {
    return tr(`${npc.nameKo} 의뢰 진행 중 · E / 클릭`, `${npc.nameEn} quest active · E / Tap`)
  }
  return tr(`${npc.nameKo}에게 말 걸기 · E / 클릭`, `Talk to ${npc.nameEn} · E / Tap`)
}
