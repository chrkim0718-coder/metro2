import './career.css'
import {
  CAREER_MISSIONS,
  CAREER_RANKS,
  isMissionUnlocked,
  loadCareer,
  nextRankForXp,
  rankForXp,
  type CareerMission,
  type IncidentOption,
  type IncidentSpec,
  type MissionSummary,
} from './career.ts'

let activeCareerAudio: HTMLAudioElement | null = null

export function playCareerAudio(src: string, volume = 0.9) {
  if (!src || volume <= 0) return
  try {
    if (activeCareerAudio) {
      activeCareerAudio.pause()
      activeCareerAudio = null
    }
    const audio = new Audio(src)
    audio.volume = Math.max(0, Math.min(1, volume))
    activeCareerAudio = audio
    void audio.play().catch(() => {})
  } catch {}
}

export class CareerLauncherUI {
  private el: HTMLElement
  private selectedId: string
  private view: 'mode' | 'career' = 'mode'
  private onStartMission: (mission: CareerMission) => void
  private onFreeDrive: () => void

  constructor(
    onStartMission: (mission: CareerMission) => void,
    onFreeDrive: () => void
  ) {
    this.onStartMission = onStartMission
    this.onFreeDrive = onFreeDrive

    const rec = loadCareer()
    const unlocked = CAREER_MISSIONS.filter((m) => isMissionUnlocked(m, rec))
    const nextUnfinished = unlocked.find((m) => !rec.completedMissions[m.id])
    this.selectedId = (nextUnfinished ?? unlocked.at(-1) ?? CAREER_MISSIONS[0]).id

    this.el = document.createElement('div')
    this.el.id = 'career-launcher'
    this.el.className = 'career-overlay'
    document.body.appendChild(this.el)
  }

  show(view: 'mode' | 'career' = 'mode') {
    this.view = view
    this.render()
    this.el.hidden = false
  }

  hide() {
    this.el.hidden = true
  }

  private render() {
    const rec = loadCareer()
    const rank = rankForXp(rec.xp)
    const nextRank = nextRankForXp(rec.xp)
    const xpPct = nextRank
      ? Math.min(100, Math.round(((rec.xp - rank.minXp) / Math.max(1, nextRank.minXp - rank.minXp)) * 100))
      : 100

    if (this.view === 'mode') {
      this.el.innerHTML = `
        <div class="career-shell compact">
          <div class="career-hero" style="background-image:url('/art/incidents/career_banner.webp')">
            <div>
              <div class="career-kicker">🚇 SEOUL SUBWAY LINE 2 · 3D SIMULATOR</div>
              <h1>서울 2호선 3D 시뮬레이터</h1>
              <p>원하는 운행 방식을 선택해 시작하세요.</p>
            </div>
          </div>

          <div class="career-body">
            <div class="mode-choice-grid">
              <button type="button" class="mode-choice-card" data-entry="free">
                <div class="mode-choice-icon">🗺️</div>
                <div class="mode-choice-title">
                  <span>자유 주행</span>
                  <span style="font-size:11.5px;color:#9fb7aa;font-weight:600">부담 없이 체험</span>
                </div>
                <div class="mode-choice-desc">
                  서울 2호선 노선도에서 원하는 역·열차·날씨를 골라 자유롭게 승차하거나 직접 운전해 보세요.
                </div>
                <div class="mode-choice-cta" style="color:#e2eee7">노선도로 입장하기 →</div>
              </button>

              <button type="button" class="mode-choice-card career-accent" data-entry="career">
                <div class="mode-choice-icon">🎯</div>
                <div class="mode-choice-title">
                  <span>기관사 커리어</span>
                  <span class="rank-pill" style="background:${rank.color}">${rank.badge}</span>
                </div>
                <div class="mode-choice-desc">
                  수습 기관사부터 지도 기관사까지 6단계 승급 도전! 정밀 정차와 실시간 객실 비상상황에 대응하세요.
                </div>
                <div class="mode-choice-cta">커리어 지령 선택하기 →</div>
              </button>
            </div>
          </div>
        </div>
      `

      this.el.querySelector('[data-entry="free"]')?.addEventListener('click', () => {
        this.hide()
        this.onFreeDrive()
      })
      this.el.querySelector('[data-entry="career"]')?.addEventListener('click', () => {
        this.view = 'career'
        this.render()
      })
      return
    }

    const selectedMission =
      CAREER_MISSIONS.find((m) => m.id === this.selectedId) ?? CAREER_MISSIONS[0]

    const weatherText = (w: CareerMission['weather']) =>
      w === 'rain' ? '🌧️ 우천' : w === 'snow' ? '❄️ 적설' : '☀️ 맑음'
    const lightText = (l: CareerMission['light']) =>
      l === 'night' ? '🌙 야간' : l === 'dusk' ? '🌅 노을' : '🌤️ 주간'

    this.el.innerHTML = `
      <div class="career-shell">
        <div class="career-hero" style="background-image:url('/art/incidents/career_banner.webp')">
          <div>
            <div class="career-kicker">🚇 SEOUL LINE 2 · CAREER MODE</div>
            <h1>서울 2호선 기관사 커리어 모드</h1>
            <p>수습 기관사부터 지도 기관사까지 — 정밀 정차와 객실 비상상황을 돌파하며 승급하세요.</p>
          </div>
          <div class="license-card">
            <div class="license-top">
              <strong>🪪 ${rec.driverName}</strong>
              <span class="rank-pill" style="background:${rank.color}">${rank.badge} · ${rank.title}</span>
            </div>
            <div class="license-xp-bar"><div class="license-xp-fill" style="width:${Math.max(6, xpPct)}%"></div></div>
            <div class="license-meta">
              <span>누적 ${rec.xp} XP ${nextRank ? `(다음 승급 ${nextRank.minXp} XP)` : '(최고 계급 달성!)'}</span>
              <span>정차 ${rec.stationsServed}역 · 대응 ${rec.incidentsResolved}건</span>
            </div>
          </div>
        </div>

        <div class="career-body">
          <div class="career-mode-bar">
            <strong style="font-size:15px">📋 운행 지령 선택 (계급별 난이도 6단계)</strong>
            <span style="font-size:12px;color:#9cb5a8">클리어하면 다음 계급 운행 지령이 자동으로 해금됩니다</span>
          </div>
          <div class="career-grid">
            ${CAREER_MISSIONS.map((m) => {
              const unlocked = isMissionUnlocked(m, rec)
              const done = rec.completedMissions[m.id]
              const reqRank = CAREER_RANKS[m.requiredRank]
              const isSelected = m.id === selectedMission.id
              return `
                <button type="button" class="mission-card ${isSelected ? 'selected' : ''} ${unlocked ? '' : 'locked'}" data-mission="${m.id}" ${unlocked ? '' : 'disabled'}>
                  <div class="mission-head">
                    <span class="mission-diff">${unlocked ? `${m.order}단계 · ${m.difficultyLabel}` : `🔒 ${reqRank.title} 해금`}</span>
                    ${done ? `<span class="mission-grade">${done.grade} · ${done.bestScore}점</span>` : `<span style="font-size:11.5px;color:#86efac">+${m.rewardXp} XP</span>`}
                  </div>
                  <div class="mission-title">${m.title}</div>
                  <div class="mission-desc">${m.briefing}</div>
                  <div class="mission-tags">
                    <span>🚉 ${m.startStationName} 출발 (${m.stopsCount}역)</span>
                    <span>${weatherText(m.weather)} · ${lightText(m.light)}</span>
                    <span>🎯 ±${m.maxErrorMeters}m</span>
                    ${m.incidentCount > 0 ? `<span style="color:#fca5a5">🚨 비상 ${m.incidentCount}건</span>` : `<span>✅ 평온 운행</span>`}
                  </div>
                </button>
              `
            }).join('')}
          </div>
        </div>

        <div class="career-footer">
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="career-btn-secondary" data-career-action="back-mode">← 모드 선택</button>
            <button type="button" class="career-btn-secondary" data-career-action="free">🗺️ 자유 주행</button>
          </div>
          <div style="display:flex;align-items:center;gap:12px">
            <span style="font-size:12.5px;color:#b7cbc0">선택됨: <strong>${selectedMission.title}</strong></span>
            <button type="button" class="career-btn-primary" data-career-action="start">🚆 지령 수락 · 운행 시작</button>
          </div>
        </div>
      </div>
    `

    this.el.querySelectorAll<HTMLButtonElement>('[data-mission]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return
        this.selectedId = btn.dataset.mission!
        this.render()
      })
    })
    this.el.querySelector('[data-career-action="back-mode"]')?.addEventListener('click', () => {
      this.view = 'mode'
      this.render()
    })
    this.el.querySelector('[data-career-action="free"]')?.addEventListener('click', () => {
      this.hide()
      this.onFreeDrive()
    })
    this.el.querySelector('[data-career-action="start"]')?.addEventListener('click', () => {
      const m = CAREER_MISSIONS.find((x) => x.id === this.selectedId) ?? CAREER_MISSIONS[0]
      this.hide()
      this.onStartMission(m)
    })
  }
}

export class IncidentAlertUI {
  private el: HTMLElement
  private timer: number | null = null

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'incident-alert'
    this.el.hidden = true
    document.body.appendChild(this.el)
  }

  show(
    spec: IncidentSpec,
    volume: number,
    onResolve: (opt: IncidentOption | null) => void
  ) {
    this.clearTimer()
    playCareerAudio(spec.callAudio, volume)

    let remaining = spec.timeoutSec
    this.el.innerHTML = `
      <div class="incident-top">
        <span>🚨 [${spec.severity}] ${spec.carLabel}</span>
        <span id="inc-countdown">${remaining}초</span>
      </div>
      <div class="incident-cctv">
        <img src="${spec.image}" alt="${spec.title}" />
        <span class="incident-cctv-stamp">LIVE CCTV · ${spec.code}</span>
      </div>
      <div class="incident-body">
        <div class="incident-title">${spec.title}</div>
        <div class="incident-summary">${spec.summary}</div>
        <div class="incident-timer-track">
          <div id="inc-bar" class="incident-timer-fill" style="width:100%"></div>
        </div>
        <div class="incident-options">
          ${spec.options
            .map(
              (o) =>
                `<button type="button" class="incident-opt-btn" data-inc-opt="${o.id}">${o.label}</button>`
            )
            .join('')}
        </div>
      </div>
    `
    this.el.hidden = false

    const finish = (opt: IncidentOption | null) => {
      this.clearTimer()
      this.el.hidden = true
      if (opt?.responseAudio) {
        playCareerAudio(opt.responseAudio, volume)
      }
      onResolve(opt)
    }

    this.el.querySelectorAll<HTMLButtonElement>('[data-inc-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = spec.options.find((o) => o.id === btn.dataset.incOpt) ?? null
        finish(picked)
      })
    })

    this.timer = window.setInterval(() => {
      remaining -= 0.2
      const cd = this.el.querySelector('#inc-countdown')
      const bar = this.el.querySelector<HTMLElement>('#inc-bar')
      if (cd) cd.textContent = `${Math.max(0, Math.ceil(remaining))}초`
      if (bar) bar.style.width = `${Math.max(0, (remaining / spec.timeoutSec) * 100)}%`
      if (remaining <= 0) {
        finish(null)
      }
    }, 200)
  }

  hide() {
    this.clearTimer()
    this.el.hidden = true
  }

  private clearTimer() {
    if (this.timer !== null) {
      window.clearInterval(this.timer)
      this.timer = null
    }
  }

  dispose() {
    this.clearTimer()
    this.el.remove()
  }
}

export class MissionResultUI {
  private el: HTMLElement

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'career-overlay'
    this.el.hidden = true
    document.body.appendChild(this.el)
  }

  show(
    summary: MissionSummary,
    volume: number,
    actions: { onNext?: () => void; onRetry: () => void; onHub: () => void }
  ) {
    if (summary.promoted) {
      playCareerAudio('/audio/career/career_promote.mp3', volume)
    }
    this.el.innerHTML = `
      <div class="career-result-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:14px">
          <div>
            <div style="font-size:12px;color:${summary.passed ? '#4ade80' : '#f87171'};font-weight:800">
              ${summary.passed ? '✅ 운행 지령 완료' : '⚠️ 운행 기준 미달 (재도전 권장)'}
            </div>
            <h2 style="margin:4px 0 0;font-size:20px">${summary.mission.title}</h2>
          </div>
          <div class="result-grade-badge">${summary.grade}</div>
        </div>

        ${
          summary.promoted
            ? `<div class="promotion-banner">🎉 승급 축하합니다! [${summary.oldRank.title}] → [${summary.newRank.title}] 계급으로 진급했습니다!</div>`
            : ''
        }

        <div class="result-stats">
          <div class="result-stat">
            <small>종합 점수</small>
            <strong>${summary.finalScore}점</strong>
          </div>
          <div class="result-stat">
            <small>획득 경험치</small>
            <strong style="color:#4ade80">+${summary.gainedXp} XP</strong>
          </div>
          <div class="result-stat">
            <small>평균 정지선 오차 (기준 ±${summary.mission.maxErrorMeters}m)</small>
            <strong>±${summary.avgErrorMeters.toFixed(2)}m</strong>
          </div>
          <div class="result-stat">
            <small>평균 승차감 / 비상 대응</small>
            <strong>${summary.avgComfort}% · ${summary.incidentsHandled}/${summary.incidentsTotal}건</strong>
          </div>
        </div>

        <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">
          <button type="button" class="career-btn-secondary" data-res="hub">커리어 본부</button>
          <button type="button" class="career-btn-secondary" data-res="retry">다시 도전</button>
          ${
            actions.onNext
              ? `<button type="button" class="career-btn-primary" data-res="next">다음 계급 미션 →</button>`
              : ''
          }
        </div>
      </div>
    `
    this.el.hidden = false

    this.el.querySelector('[data-res="hub"]')?.addEventListener('click', () => {
      this.hide()
      actions.onHub()
    })
    this.el.querySelector('[data-res="retry"]')?.addEventListener('click', () => {
      this.hide()
      actions.onRetry()
    })
    this.el.querySelector('[data-res="next"]')?.addEventListener('click', () => {
      this.hide()
      actions.onNext?.()
    })
  }

  hide() {
    this.el.hidden = true
  }

  dispose() {
    this.el.remove()
  }
}
