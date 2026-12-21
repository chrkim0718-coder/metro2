// Usage:
//   node scripts/capture-grade-screenshots.mjs
// Optional env vars:
//   URL=https://bb094766.metro2.pages.dev
//   OUT=screenshots/grade
//   HEADED=1
//   CHROME=/path/to/chrome

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const BASE_URL = (process.env.URL || 'https://bb094766.metro2.pages.dev').replace(/\/$/, '')
const OUT_DIR = path.resolve(process.env.OUT || 'screenshots/grade')
const HEADED = process.env.HEADED === '1'
const VIEWPORT = { width: 1440, height: 900 }

mkdirSync(OUT_DIR, { recursive: true })

function parsePermille(text) {
  const m = String(text || '').replace(/[^\d.+-]/g, '')
  const v = Number(m)
  return Number.isFinite(v) ? v : 0
}

async function readTelemetry(page) {
  return page.evaluate(() => {
    const pauseEl = document.querySelector('#pause-layer')
    const doorEl = document.querySelector('#door')
    return {
      kmh: Number(document.querySelector('#kmh')?.textContent?.trim() || '0'),
      gradeText: document.querySelector('#grade-value')?.textContent?.trim() || '0‰',
      gradeDir: document.querySelector('#grade-dir')?.textContent?.trim() || '',
      gradeRel: document.querySelector('#grade-reliability')?.textContent?.trim() || '',
      gradeNext: document.querySelector('#grade-next')?.textContent?.trim() || '',
      notch: document.querySelector('#notch')?.textContent?.trim() || '',
      door: doorEl?.textContent?.trim() || '',
      paused: Boolean(pauseEl && !pauseEl.hidden),
      station: document.querySelector('#next-name, .next-name, #station-name')?.textContent?.trim() || '',
    }
  })
}

async function resumeIfPaused(page) {
  const paused = await page.evaluate(() => {
    const el = document.querySelector('#pause-layer')
    return Boolean(el && !el.hidden)
  })
  if (!paused) return false
  const resumeBtn = page.locator('[data-act="resume"]:visible').first()
  if (await resumeBtn.count()) {
    await resumeBtn.click()
  } else {
    await page.keyboard.press('Escape')
  }
  await page.waitForTimeout(200)
  console.log('  ↺ Auto-resumed from pause (slow frame dt > 2s)')
  return true
}

async function openDriveAtStation(page, stationIndex) {
  console.log(`→ Loading ${BASE_URL} (station index ${stationIndex})...`)
  await page.goto(`${BASE_URL}/?photo=0`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('#card', { timeout: 60000 })

  // Open station selector and choose the target Seoul Line 2 station (inner loop dir=1)
  await page.locator('[data-do="stations"]:visible').first().click()
  await page.waitForSelector(`[data-stop="L2,${stationIndex}"]`, { timeout: 30000 })
  await page.locator(`[data-stop="L2,${stationIndex}"]`).click()

  // Launch Drive mode
  await page.locator('[data-do="drive"]:visible').first().click()
  await page.waitForSelector('#view', { timeout: 60000 })
  await page.waitForSelector('#loading', { state: 'hidden', timeout: 120000 })
  await page.waitForSelector('#grade-card', { timeout: 30000 })
  await page.waitForTimeout(800)
  await resumeIfPaused(page)
}

async function clickAction(page, act) {
  const btn = page.locator(`[data-act="${act}"]:visible`).first()
  if (await btn.count()) {
    await btn.click()
    return true
  }
  return false
}

async function departAndSetPower(page, notches = 5) {
  await resumeIfPaused(page)
  const initial = await readTelemetry(page)
  console.log(`  → Initial state: door="${initial.door}" notch=${initial.notch} paused=${initial.paused}`)
  if (!(await clickAction(page, 'door'))) {
    await page.keyboard.press('Space')
  }
  console.log('  → Closing doors (3.6s sim time) and waiting for departure...')
  const start = Date.now()
  let lastLog = start
  let departed = false
  while (Date.now() - start < 60000) {
    await resumeIfPaused(page)
    if (!(await clickAction(page, 'power'))) {
      await page.keyboard.press('ArrowUp')
    }
    await page.waitForTimeout(500)
    const t = await readTelemetry(page)
    if (t.notch.startsWith('P') || t.kmh >= 1) {
      departed = true
      console.log(`  → Departed! (${t.kmh} km/h, notch=${t.notch}, setting P${notches})`)
      break
    }
    if (Date.now() - lastLog >= 5000) {
      console.log(`  … closing/waiting (door="${t.door}" notch=${t.notch} kmh=${t.kmh} paused=${t.paused})`)
      lastLog = Date.now()
    }
  }
  if (!departed) {
    const last = await readTelemetry(page)
    throw new Error(`Failed to depart from station (last=${JSON.stringify(last)})`)
  }
  for (let i = 0; i < notches; i++) {
    if (!(await clickAction(page, 'power'))) {
      await page.keyboard.press('ArrowUp')
    }
    await page.waitForTimeout(100)
  }
}

async function waitForCondition(page, predicate, label, timeoutMs = 90000, pollMs = 200) {
  const start = Date.now()
  let lastLog = start
  while (Date.now() - start < timeoutMs) {
    await resumeIfPaused(page)
    const t = await readTelemetry(page)
    t.permille = parsePermille(t.gradeText)
    if (predicate(t)) return t
    if (Date.now() - lastLog >= 5000) {
      console.log(`  … waiting for ${label} (${t.kmh} km/h, notch=${t.notch}, ${t.gradeText} ${t.gradeDir}, paused=${t.paused})`)
      lastLog = Date.now()
    }
    await page.waitForTimeout(pollMs)
  }
  const last = await readTelemetry(page)
  throw new Error(`Timed out waiting for ${label} (last=${JSON.stringify(last)})`)
}

async function captureCoastingSample(page, { name, stationIndex, gradeCheck, targetKmh = 50, coastSeconds = 4 }) {
  await openDriveAtStation(page, stationIndex)

  // Accelerate to reach target speed near/inside the target grade ramp
  await departAndSetPower(page, 5)

  // Wait until we are both on the target grade AND at/above targetKmh
  const startTele = await waitForCondition(
    page,
    t => gradeCheck(t.permille) && t.kmh >= targetKmh,
    `${name} grade & ${targetKmh} km/h`,
    50000,
    120
  )

  // Switch to Coast (N)
  await page.keyboard.press('KeyN')
  await page.waitForTimeout(150)
  const t0 = await readTelemetry(page)
  const t0Path = path.join(OUT_DIR, `_${name}_t0.png`)
  await page.screenshot({ path: t0Path })
  console.log(`  [${name}] t=0s: ${t0.kmh} km/h | ${t0.gradeText} (${t0.gradeDir})`)

  await page.waitForTimeout(coastSeconds * 1000)
  const t1 = await readTelemetry(page)
  const t1Path = path.join(OUT_DIR, `_${name}_t1.png`)
  await page.screenshot({ path: t1Path })
  console.log(`  [${name}] t=${coastSeconds}s: ${t1.kmh} km/h | ${t1.gradeText} (${t1.gradeDir}) | Δv=${(t1.kmh - t0.kmh).toFixed(1)} km/h`)

  return { t0, t1, t0Path, t1Path, startTele }
}

function toDataUri(filePath) {
  const b64 = readFileSync(filePath).toString('base64')
  return `data:image/png;base64,${b64}`
}

async function buildComparisonImage(browser, { uphill, downhill, coastSeconds }) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1020 } })
  const upDelta = (uphill.t1.kmh - uphill.t0.kmh).toFixed(1)
  const downDelta = (downhill.t1.kmh - downhill.t0.kmh).toFixed(1)

  await page.setContent(`<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: #0c1017;
    color: #eef3fb;
    font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif;
    padding: 28px;
  }
  h1 { font-size: 24px; margin-bottom: 6px; letter-spacing: -0.02em; }
  .sub { color: #9db0ca; font-size: 14px; margin-bottom: 20px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
  .card {
    background: #141b26;
    border: 1px solid #263244;
    border-radius: 12px;
    overflow: hidden;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 12px 16px;
    background: #192231;
    border-bottom: 1px solid #263244;
    font-size: 15px;
    font-weight: 700;
  }
  .up { color: #ff8f5c; }
  .down { color: #4ecdc4; }
  .imgs { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; background: #0c1017; }
  .shot { position: relative; }
  .shot img { width: 100%; display: block; }
  .tag {
    position: absolute; top: 8px; left: 8px;
    background: rgba(12, 16, 23, 0.82);
    border: 1px solid rgba(255,255,255,0.2);
    border-radius: 6px;
    padding: 4px 8px;
    font-size: 12px;
    font-weight: 700;
  }
  .meta {
    display: flex;
    justify-content: space-between;
    padding: 10px 16px;
    font-size: 13px;
    color: #c7d5e8;
  }
  .delta { font-weight: 800; font-size: 14px; }
  .summary {
    margin-top: 18px;
    padding: 14px 18px;
    background: #141b26;
    border: 1px solid #263244;
    border-radius: 10px;
    display: flex;
    justify-content: space-between;
    font-size: 14px;
  }
</style>
</head>
<body>
  <h1>서울 2호선 구배에 따른 실제 열차 속도 변화 비교 (타력 N, ${coastSeconds}초)</h1>
  <div class="sub">배포 URL: ${BASE_URL} · 동일 운전 조건(타력 N)에서 오르막과 내리막 구배 주행 비교</div>
  <div class="grid">
    <div class="card">
      <div class="head">
        <span>왕십리 → 한양대 (오르막)</span>
        <span class="up">${uphill.t0.gradeText} ${uphill.t0.gradeDir}</span>
      </div>
      <div class="imgs">
        <div class="shot">
          <img src="${toDataUri(uphill.t0Path)}" alt="uphill t0">
          <div class="tag">t = 0s · ${uphill.t0.kmh} km/h</div>
        </div>
        <div class="shot">
          <img src="${toDataUri(uphill.t1Path)}" alt="uphill t1">
          <div class="tag">t = ${coastSeconds}s · ${uphill.t1.kmh} km/h</div>
        </div>
      </div>
      <div class="meta">
        <span>시작 ${uphill.t0.kmh} km/h → ${coastSeconds}초 후 ${uphill.t1.kmh} km/h</span>
        <span class="delta up">Δv = ${Number(upDelta) >= 0 ? '+' : ''}${upDelta} km/h</span>
      </div>
    </div>
    <div class="card">
      <div class="head">
        <span>잠실나루 → 잠실 (내리막)</span>
        <span class="down">${downhill.t0.gradeText} ${downhill.t0.gradeDir}</span>
      </div>
      <div class="imgs">
        <div class="shot">
          <img src="${toDataUri(downhill.t0Path)}" alt="downhill t0">
          <div class="tag">t = 0s · ${downhill.t0.kmh} km/h</div>
        </div>
        <div class="shot">
          <img src="${toDataUri(downhill.t1Path)}" alt="downhill t1">
          <div class="tag">t = ${coastSeconds}s · ${downhill.t1.kmh} km/h</div>
        </div>
      </div>
      <div class="meta">
        <span>시작 ${downhill.t0.kmh} km/h → ${coastSeconds}초 후 ${downhill.t1.kmh} km/h</span>
        <span class="delta down">Δv = ${Number(downDelta) >= 0 ? '+' : ''}${downDelta} km/h</span>
      </div>
    </div>
  </div>
  <div class="summary">
    <span>조건: 역행 P5로 약 50 km/h 도달 후 타력(N) 전환, ${coastSeconds}초 경과 측정</span>
    <span>오르막 vs 내리막 속도차 변화: <b>${(Number(downDelta) - Number(upDelta)).toFixed(1)} km/h</b></span>
  </div>
</body>
</html>`)

  const outPath = path.join(OUT_DIR, '05_speed_comparison.png')
  await page.screenshot({ path: outPath, fullPage: true })
  await page.close()
  return outPath
}

async function main() {
  const useSwiftShader = process.env.SWIFTSHADER === '1'
  const launchOpts = {
    headless: !HEADED,
    args: useSwiftShader
      ? [
          '--use-gl=angle',
          '--use-angle=swiftshader',
          '--enable-unsafe-swiftshader',
          '--ignore-gpu-blocklist',
        ]
      : ['--ignore-gpu-blocklist'],
  }
  if (process.env.CHROME) {
    launchOpts.executablePath = process.env.CHROME
  } else if (!existsSync(chromium.executablePath())) {
    launchOpts.channel = 'chrome'
  }

  const browser = await chromium.launch(launchOpts)
  const report = { url: BASE_URL, capturedAt: new Date().toISOString(), shots: {} }

  try {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      locale: 'ko-KR',
      timezoneId: 'Asia/Seoul',
    })
    const page = await context.newPage()

    // 1. 평탄 구간 운전 화면 (0‰) — 시청(0) -> 을지로입구
    await openDriveAtStation(page, 0)
    await departAndSetPower(page, 4)
    const levelTele = await waitForCondition(page, t => t.kmh >= 30, 'level 30 km/h', 30000, 150)
    const levelPath = path.join(OUT_DIR, '01_level_0permille.png')
    await page.screenshot({ path: levelPath })
    report.shots.level = { file: levelPath, ...levelTele }
    console.log(`✓ Saved 01_level_0permille.png (${levelTele.kmh} km/h, ${levelTele.gradeText})`)

    // 4. 전방 선로 구배 프로파일 화면 — 왕십리(7) 출발 직전/직후 (+32‰ 진입 전 1.2km 프로파일 노출)
    await openDriveAtStation(page, 7)
    const profileTele = await readTelemetry(page)
    const profilePath = path.join(OUT_DIR, '04_forward_profile.png')
    await page.screenshot({ path: profilePath })
    // Zoomed crop of #grade-card for report readability
    const gradeCardPath = path.join(OUT_DIR, '04b_grade_card_closeup.png')
    await page.locator('#grade-card').screenshot({ path: gradeCardPath })
    report.shots.forwardProfile = { file: profilePath, closeup: gradeCardPath, ...profileTele }
    console.log(`✓ Saved 04_forward_profile.png & 04b_grade_card_closeup.png (${profileTele.gradeNext})`)

    // 2 & 5a. 오르막 구간 운전 화면 (+32‰) 및 동일 조건 타력 비교
    const uphill = await captureCoastingSample(page, {
      name: 'uphill',
      stationIndex: 7, // 왕십리(5700m) -> 한양대(6700m), ramp 5920~6520m (+32‰)
      gradeCheck: g => g >= 20,
      targetKmh: 50,
      coastSeconds: 4,
    })
    const uphillPath = path.join(OUT_DIR, '02_uphill_plus.png')
    writeFileSync(uphillPath, readFileSync(uphill.t1Path))
    report.shots.uphill = { file: uphillPath, t0: uphill.t0, t1: uphill.t1 }
    console.log(`✓ Saved 02_uphill_plus.png (${uphill.t1.kmh} km/h, ${uphill.t1.gradeText})`)

    // 3 & 5b. 내리막 구간 운전 화면 (-33‰) 및 동일 조건 타력 비교
    const downhill = await captureCoastingSample(page, {
      name: 'downhill',
      stationIndex: 14, // 잠실나루(14400m) -> 잠실(15400m), ramp 14620~15220m (-33‰)
      gradeCheck: g => g <= -20,
      targetKmh: 50,
      coastSeconds: 4,
    })
    const downhillPath = path.join(OUT_DIR, '03_downhill_minus.png')
    writeFileSync(downhillPath, readFileSync(downhill.t1Path))
    report.shots.downhill = { file: downhillPath, t0: downhill.t0, t1: downhill.t1 }
    console.log(`✓ Saved 03_downhill_minus.png (${downhill.t1.kmh} km/h, ${downhill.t1.gradeText})`)

    await context.close()

    // 5. 오르막 vs 내리막 속도 변화 비교 이미지 생성
    const compPath = await buildComparisonImage(browser, { uphill, downhill, coastSeconds: 4 })
    report.shots.comparison = { file: compPath }
    console.log(`✓ Saved 05_speed_comparison.png`)

    const reportPath = path.join(OUT_DIR, 'report.json')
    writeFileSync(reportPath, JSON.stringify(report, null, 2))
    console.log(`\nDone! Report saved to ${reportPath}`)
  } finally {
    await browser.close()
  }
}

main().catch(err => {
  console.error('Screenshot capture failed:', err)
  process.exit(1)
})
