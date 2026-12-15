import {tr} from './i18n.ts'

/** Reused from kuris/playhanja (ads.txt & js/ad-pilot.js). */
export const ADSENSE_CLIENT = 'ca-pub-3321070604000141'
export const ADSENSE_SCRIPT_URL =
  `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}&tfat=1`
export const ADSENSE_SCRIPT_ATTR = 'data-seoul-adsense'

export type SimulatorStage = 'loading' | 'on' | 'pause' | 'route' | 'chart' | 'finish' | 'off'

declare global {
  interface Window {
    adsbygoogle?: {
      push: (arg: Record<string, unknown>) => void
      requestNonPersonalizedAds?: number
    } & unknown[]
  }
}

/**
 * Core visibility policy:
 * Ads are NEVER shown during initial load, driving, station stops, route/map views,
 * or terminus finish. Shown whenever the simulator is in the paused state.
 */
export function shouldShowPauseAd(stage: SimulatorStage, _userPaused = true): boolean {
  return stage === 'pause'
}

export interface AdSlotElement {
  hidden: boolean | string
  innerHTML: string
  dataset: Record<string, string | undefined>
}

export interface PauseAdDeps {
  client?: string
  slotId?: string
  isAllowedHost?: () => boolean
  loadSdk?: () => Promise<boolean>
  pushAd?: () => void
  onError?: (err: unknown) => void
}

let sharedSdkPromise: Promise<boolean> | null = null

function defaultIsAllowedHost(): boolean {
  if (typeof location === 'undefined') return false
  const h = location.hostname
  return h !== 'localhost' && h !== '127.0.0.1' && !h.endsWith('.local')
}

/**
 * Lazy, idempotent Google AdSense SDK loader adapted from kuris/playhanja/js/ad-pilot.js.
 * Never loads on initial page boot; only runs on the first user-triggered pause.
 */
function defaultLoadSdk(): Promise<boolean> {
  if (typeof document === 'undefined' || typeof window === 'undefined') return Promise.resolve(false)
  if (sharedSdkPromise) return sharedSdkPromise
  const existing = document.querySelector<HTMLScriptElement>(`script[${ADSENSE_SCRIPT_ATTR}]`)
  if (existing) {
    sharedSdkPromise = Promise.resolve(true)
    return sharedSdkPromise
  }
  sharedSdkPromise = new Promise<boolean>(resolve => {
    try {
      const queue = (window.adsbygoogle = window.adsbygoogle || ([] as unknown as NonNullable<Window['adsbygoogle']>))
      queue.requestNonPersonalizedAds = 1
      const script = document.createElement('script')
      script.setAttribute(ADSENSE_SCRIPT_ATTR, '1')
      script.src = ADSENSE_SCRIPT_URL
      script.async = true
      script.crossOrigin = 'anonymous'
      script.addEventListener('load', () => resolve(true), { once: true })
      script.addEventListener('error', () => resolve(false), { once: true })
      document.head.appendChild(script)
    } catch {
      resolve(false)
    }
  })
  return sharedSdkPromise
}

function defaultPushAd(): void {
  if (typeof window === 'undefined') return
  const queue = (window.adsbygoogle = window.adsbygoogle || ([] as unknown as NonNullable<Window['adsbygoogle']>))
  queue.push({})
}

function resolveEnvSlot(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    return env?.VITE_ADSENSE_SLOT?.trim() ?? ''
  } catch {
    return ''
  }
}

/**
 * Manages the pause-only ad slot lifecycle with revision-based cancellation,
 * duplicate request prevention, and full error isolation.
 */
export class PauseAdController {
  private readonly client: string
  private readonly slotId: string
  private readonly isAllowedHost: () => boolean
  private readonly loadSdk: () => Promise<boolean>
  private readonly pushAd: () => void
  private readonly onError: (err: unknown) => void

  private visible = false
  private revision = 0
  private container: AdSlotElement | null = null
  private activeSlotKey = ''
  private sdkRequested = false
  private pushCount = 0

  constructor(deps: PauseAdDeps = {}) {
    this.client = deps.client ?? ADSENSE_CLIENT
    this.slotId = deps.slotId ?? resolveEnvSlot()
    this.isAllowedHost = deps.isAllowedHost ?? defaultIsAllowedHost
    this.loadSdk = deps.loadSdk ?? defaultLoadSdk
    this.pushAd = deps.pushAd ?? defaultPushAd
    this.onError = deps.onError ?? (() => {})
  }

  get isVisible(): boolean {
    return this.visible
  }

  get currentRevision(): number {
    return this.revision
  }

  get totalPushes(): number {
    return this.pushCount
  }

  get hasRequestedSdk(): boolean {
    return this.sdkRequested
  }

  /**
   * Show the ad ONLY when stage === 'pause' && userPaused === true.
   * Prevents duplicate requests if the same pause slot is already mounted,
   * and aborts safely if hide() is called while the SDK is still loading.
   */
  async sync(stage: SimulatorStage, userPaused: boolean, container: AdSlotElement | null): Promise<boolean> {
    if (!shouldShowPauseAd(stage, userPaused) || !container) {
      this.hide(container ?? undefined)
      return false
    }

    // Avoid duplicate ad requests while already showing in the same container
    const alreadyMounted = this.visible && this.container === container && container.dataset.adMounted === '1'
    if (alreadyMounted) return true

    const run = ++this.revision
    this.visible = true
    this.container = container
    container.hidden = false

    const slotAttr = this.slotId ? ` data-ad-slot="${this.slotId}"` : ''
    const label = tr('광고', 'Sponsored')
    const key = `${this.client}:${this.slotId}:${run}`
    this.activeSlotKey = key
    container.dataset.adMounted = '1'
    container.dataset.adState = 'loading'
    container.innerHTML =
      `<div class="pause-ad-label">${label}</div>` +
      `<div class="pause-ad-frame">` +
      `<ins class="adsbygoogle" style="display:block;width:100%;max-width:320px;height:50px" ` +
      `data-ad-client="${this.client}"${slotAttr} data-full-width-responsive="false"></ins>` +
      `</div>`

    if (!this.isAllowedHost()) {
      container.dataset.adState = 'standby'
      return false
    }

    try {
      this.sdkRequested = true
      const loaded = await this.loadSdk()
      // Critical guard: if user resumed (or another transition happened) while loading, do NOT display/push!
      if (run !== this.revision || !this.visible || this.container !== container || this.activeSlotKey !== key) {
        return false
      }
      if (!loaded) {
        container.dataset.adState = 'failed'
        return false
      }
      this.pushAd()
      this.pushCount++
      container.dataset.adState = 'ready'
      return true
    } catch (err) {
      if (run === this.revision && this.container === container) {
        container.dataset.adState = 'failed'
      }
      this.onError(err)
      return false
    }
  }

  /** Immediately hide the ad slot and cancel any in-flight async ad load. */
  hide(target?: AdSlotElement | null): void {
    this.revision++
    this.visible = false
    this.activeSlotKey = ''
    const el = target ?? this.container
    if (el) {
      el.hidden = true
      el.innerHTML = ''
      el.dataset.adMounted = '0'
      el.dataset.adState = 'hidden'
    }
    this.container = null
  }

  dispose(): void {
    this.hide()
  }
}
