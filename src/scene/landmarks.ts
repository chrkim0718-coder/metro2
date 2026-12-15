import {Batch} from './geometry.ts'
import type {Course} from '../course.ts'
import type {LightMode,Surfaces} from './materials.ts'
import {facade} from './cityscape.ts'

const REF_LAT = 37.5642
const REF_LON = 126.9770
const EARTH_R = 6378137
const COS_LAT = Math.cos(REF_LAT * Math.PI / 180)

export function toXZ(lat:number, lon:number):[number,number] {
  return [
    (lon - REF_LON) * (Math.PI / 180) * EARTH_R * COS_LAT,
    -(lat - REF_LAT) * (Math.PI / 180) * EARTH_R
  ]
}

/**
 * 서울 주요 랜드마크 3D 모델 (단순 박스가 아닌 다단·테이퍼드·스파이어·야간조명 조합).
 * 원거리 LOD로 그림자 비활성화 상태로 렌더링하여 성능 부하를 최소화함.
 */
export function buildSeoulLandmarks(c:Course, kit:Surfaces, mode:LightMode):Batch {
  const b = new Batch(c, kit, 'Seoul Landmarks')
  const night = mode === 'night'
  const dusk = mode === 'dusk'
  const lit = night || dusk
  const glassMat = facade(kit, 3, mode)
  const officeMat = facade(kit, 2, mode)
  const glass = night ? 0x3b4d63 : dusk ? 0x7b8ea3 : 0xa5bed4
  const darkGlass = night ? 0x2a394d : 0x677c94
  const beacon = night ? 0xff3b30 : 0xcc2222

  // 1. 롯데월드타워 (잠실, 555m, 다단 테이퍼드 + 최상부 갈라진 랜턴 + 야간 LED)
  {
    const [x, z] = toXZ(37.5126, 127.1025)
    const tiers = 8
    const totalH = 495
    const tierH = totalH / tiers
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers
      const w = 68 * (1 - t * 0.62)
      const y = 1.5 + (i + 0.5) * tierH
      b.block(glassMat, x, y, z, w, tierH + 0.2, w, i % 2 === 0 ? glass : darkGlass, 0.3)
      if (lit && i >= 4) {
        b.block('strip', x, y, z, w + 0.6, 1.4, w + 0.6, 0xffe4a8, 0.3)
      }
    }
    // 최상부 스파이어 (양갈래 팁)
    for (const s of [-1, 1]) {
      b.block('steel', x + s * 6, 495 + 30, z + s * 2, 7, 60, 12, 0xc8d4e0, 0.3)
    }
    if (lit) {
      b.block('lamp', x, 556, z, 3, 6, 3, beacon, 0.3)
    }
  }

  // 2. 남산 N서울타워 (남산 정상 산체 + 전망대 + 송신탑)
  {
    const [x, z] = toXZ(37.5512, 126.9882)
    // 남산 산체(계단형 녹지 언덕)
    b.block('base', x, 55, z, 420, 110, 380, 0x1b3328, 0.2)
    b.block('base', x, 125, z, 240, 45, 220, 0x223d30, 0.2)
    // 팔각정 / 기단부
    b.block('paint', x, 155, z, 48, 16, 48, 0x5c636b, 0)
    // 타워 샤프트
    b.block('paint', x, 240, z, 11, 160, 11, 0xd8dde3, 0)
    // 전망대 2단
    b.block('paint', x, 326, z, 36, 14, 36, 0x9aa6b2, 0.4)
    b.block(lit ? 'lamp' : 'paint', x, 336, z, 40, 10, 40, lit ? 0x5eead4 : 0x557a99, 0.4)
    b.block('paint', x, 344, z, 32, 8, 32, 0xcbd4de, 0.4)
    // 송신 안테나 마스트
    b.block('steel', x, 392, z, 4, 92, 4, 0xd1d5db, 0)
    if (lit) {
      b.block('lamp', x, 439, z, 3.5, 5, 3.5, beacon, 0)
    }
  }

  // 3. 여의도 63빌딩 (황금빛 테이퍼드 타워, 249m)
  {
    const [x, z] = toXZ(37.5194, 126.9403)
    const gold = night ? 0x8f7438 : dusk ? 0xe0b55c : 0xdcc065
    for (let i = 0; i < 6; i++) {
      const w = 52 * (1 - i * 0.08)
      const l = 30 * (1 - i * 0.05)
      b.block(glassMat, x, 1.5 + (i + 0.5) * 41, z, w, 41.2, l, gold, 0.15)
    }
    if (lit) b.block('lamp', x, 250, z, 2.5, 4, 2.5, beacon, 0.15)
  }

  // 4. 여의도 파크원 (붉은 철골 외골격 쌍둥이 타워, 333m / 256m) & IFC
  {
    const [px, pz] = toXZ(37.5263, 126.9285)
    const redFrame = 0xb83227
    for (const [dx, dz, h] of [[0, 0, 333], [72, 28, 256]]) {
      b.block(glassMat, px + dx, 1.5 + h * 0.5, pz + dz, 44, h, 44, glass, 0.4)
      // 외골격 붉은 기둥 및 수평 벨트
      for (const sx of [-23, 23]) {
        b.block('paint', px + dx + sx, 1.5 + h * 0.5, pz + dz, 3.2, h + 6, 46, redFrame, 0.4)
      }
      for (let y = 60; y < h; y += 75) {
        b.block('paint', px + dx, y, pz + dz, 47, 4, 47, redFrame, 0.4)
      }
      if (lit) b.block('lamp', px + dx, h + 4, pz + dz, 2.5, 4, 2.5, beacon, 0.4)
    }
    // IFC 타워 3동
    const [ix, iz] = toXZ(37.5252, 126.9248)
    for (const [dx, dz, h] of [[0, 0, 285], [-55, -20, 200], [50, -30, 176]]) {
      b.block(glassMat, ix + dx, 1.5 + h * 0.5, iz + dz, 40, h, 40, darkGlass, 0.35)
    }
  }

  // 5. 성수 아크로서울포레스트 & 트리마제 (한강변 초고층)
  {
    const [ax, az] = toXZ(37.5441, 127.0439)
    for (const [dx, dz, h] of [[0, 0, 200], [52, -18, 200], [-45, 22, 152]]) {
      b.block(glassMat, ax + dx, 1.5 + h * 0.5, az + dz, 34, h, 34, glass, 0.1)
      if (lit) b.block('strip', ax + dx, h - 2, az + dz, 35, 2.5, 35, 0xfff0c2, 0.1)
    }
    const [tx, tz] = toXZ(37.5390, 127.0490)
    for (let i = 0; i < 4; i++) {
      b.block(officeMat, tx + i * 42, 76, tz - i * 10, 28, 150, 22, darkGlass, 0.2)
    }
  }

  // 6. 강변 테크노마트 (강변역 바로 옆 거대 포디움 + 고층 타워)
  {
    const [gx, gz] = toXZ(37.5357, 127.0958)
    b.block(officeMat, gx, 21, gz, 125, 40, 88, 0xb8bfc7, 0.18)
    b.block('base', gx, 41.5, gz, 127, 1.2, 90, 0x7d848a, 0.18)
    b.block(glassMat, gx + 15, 115, gz, 52, 150, 48, glass, 0.18)
    b.block('base', gx + 15, 191, gz, 54, 2.2, 50, 0x626970, 0.18)
    if (lit) b.block('strip', gx + 15, 188, gz, 54, 3, 50, 0x99e2ff, 0.18)
  }

  // 7. 잠실종합운동장 주경기장 (원형 스타디움)
  {
    const [sx, sz] = toXZ(37.5150, 127.0728)
    const segs = 16
    const R = 115
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2
      const bx = sx + Math.cos(a) * R
      const bz = sz + Math.sin(a) * R
      b.block('base', bx, 20, bz, 48, 38, 22, 0xb8bcc2, -a + Math.PI / 2)
      b.block('paint', bx * 0.96 + sx * 0.04, 41, bz * 0.96 + sz * 0.04, 50, 4, 36, 0xdde2e8, -a + Math.PI / 2)
    }
  }

  // 8. 서울 외곽 주요 산맥 실루엣 (북한산/북악산, 아차산, 관악산)
  {
    const mtnColor = night ? 0x101820 : dusk ? 0x3b424d : 0x4b5c58
    const peaks: [number, number, number, number, number][] = [
      // 북한산 / 북악산 능선 (강북 원경)
      [37.625, 126.978, 3200, 420, 1600],
      [37.605, 126.955, 2400, 310, 1400],
      [37.590, 126.975, 1800, 220, 1100],
      // 아차산 / 용마산 (강변·광진 동측)
      [37.556, 127.105, 1800, 260, 1100],
      [37.572, 127.098, 2000, 310, 1200],
      // 관악산 / 우면산 (강남·사당 남측)
      [37.452, 126.962, 3400, 460, 1600],
      [37.470, 127.005, 2200, 240, 1100],
    ]
    for (const [lat, lon, w, h, l] of peaks) {
      const [mx, mz] = toXZ(lat, lon)
      b.block('base', mx, h * 0.45, mz, w, h, l, mtnColor, 0.25)
      b.block('base', mx + w * 0.15, h * 0.65, mz - l * 0.1, w * 0.55, h * 0.5, l * 0.55, mtnColor, -0.3)
    }
  }

  b.finish()
  b.group.traverse(o => { o.castShadow = false; o.receiveShadow = false })
  return b
}
