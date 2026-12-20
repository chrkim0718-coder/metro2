import * as T from 'three'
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

function hash2(x:number, y:number):number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function vnoise(x:number, y:number):number {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy), b = hash2(ix + 1, iy)
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1)
  return (a + (b - a) * ux) + (c - a) * uy + (a - b - c + d) * ux * uy
}

function fbm(x:number, y:number):number {
  let v = 0, amp = 0.55, freq = 1
  for (let i = 0; i < 4; i++) {
    v += amp * vnoise(x * freq, y * freq)
    freq *= 2.08
    amp *= 0.48
  }
  return v
}

function buildMountainMesh(
  cx:number, cz:number, w:number, h:number, l:number, rot:number,
  baseHex:number, ridgeHex:number, snow:boolean, seed:number,
):T.Mesh {
  const segs = 28
  const geo = new T.PlaneGeometry(w, l, segs, segs)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position as T.BufferAttribute
  const colors = new Float32Array(pos.count * 3)
  const cBase = new T.Color(baseHex)
  const cRidge = new T.Color(ridgeHex)
  const cSnow = new T.Color(0xdce6f0)
  const cTmp = new T.Color()

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i), pz = pos.getZ(i)
    const nx = px / (w * 0.5)
    const nz = pz / (l * 0.5)
    const r = Math.hypot(nx, nz)
    const envelope = Math.max(0, 1 - r * r)
    const ridgeNoise = fbm(nx * 2.2 + seed, nz * 2.2 - seed * 0.7)
    const sharp = Math.pow(envelope, 1.35) * (0.45 + 0.9 * ridgeNoise)
    const y = Math.max(-4, sharp * h - (1 - envelope) * 10)
    pos.setY(i, y)

    const tElev = Math.max(0, Math.min(1, y / Math.max(1, h)))
    cTmp.copy(cBase).lerp(cRidge, tElev * 0.85)
    if (snow) {
      const snowMask = Math.max(0, Math.min(1, (tElev - 0.18) * 1.45 + (ridgeNoise - 0.45) * 0.55))
      cTmp.lerp(cSnow, snowMask * 0.78)
    }
    colors[i * 3] = cTmp.r
    colors[i * 3 + 1] = cTmp.g
    colors[i * 3 + 2] = cTmp.b
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: snow ? 0.88 : 0.96,
    metalness: 0.0,
    flatShading: false,
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.position.set(cx, 0.5, cz)
  mesh.rotation.y = rot
  mesh.castShadow = false
  mesh.receiveShadow = false
  return mesh
}

/**
 * 서울 주요 랜드마크 3D 모델 (다단·테이퍼드·스파이어·야간조명) 및
 * fBM 절차적 능선 하이트맵 원경 산맥(북한산·아차산·관악산·남산).
 */
export function buildSeoulLandmarks(c:Course, kit:Surfaces, mode:LightMode, snow=false):Batch {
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
    for (const s of [-1, 1]) {
      b.block('steel', x + s * 6, 495 + 30, z + s * 2, 7, 60, 12, 0xc8d4e0, 0.3)
    }
    if (lit) {
      b.block('lamp', x, 556, z, 3, 6, 3, beacon, 0.3)
    }
  }

  // 2. 남산 N서울타워 (부드러운 남산 능선 + 전망대 + 송신탑)
  {
    const [x, z] = toXZ(37.5512, 126.9882)
    b.block('paint', x, 155, z, 48, 16, 48, 0x5c636b, 0)
    b.block('paint', x, 240, z, 11, 160, 11, 0xd8dde3, 0)
    b.block('paint', x, 326, z, 36, 14, 36, 0x9aa6b2, 0.4)
    b.block(lit ? 'lamp' : 'paint', x, 336, z, 40, 10, 40, lit ? 0x5eead4 : 0x557a99, 0.4)
    b.block('paint', x, 344, z, 32, 8, 32, 0xcbd4de, 0.4)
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

  // 4. 여의도 파크원 & IFC
  {
    const [px, pz] = toXZ(37.5263, 126.9285)
    const redFrame = 0xb83227
    for (const [dx, dz, h] of [[0, 0, 333], [72, 28, 256]]) {
      b.block(glassMat, px + dx, 1.5 + h * 0.5, pz + dz, 44, h, 44, glass, 0.4)
      for (const sx of [-23, 23]) {
        b.block('paint', px + dx + sx, 1.5 + h * 0.5, pz + dz, 3.2, h + 6, 46, redFrame, 0.4)
      }
      for (let y = 60; y < h; y += 75) {
        b.block('paint', px + dx, y, pz + dz, 47, 4, 47, redFrame, 0.4)
      }
      if (lit) b.block('lamp', px + dx, h + 4, pz + dz, 2.5, 4, 2.5, beacon, 0.4)
    }
    const [ix, iz] = toXZ(37.5252, 126.9248)
    for (const [dx, dz, h] of [[0, 0, 285], [-55, -20, 200], [50, -30, 176]]) {
      b.block(glassMat, ix + dx, 1.5 + h * 0.5, iz + dz, 40, h, 40, darkGlass, 0.35)
    }
  }

  // 5. 성수 아크로서울포레스트 & 트리마제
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

  // 6. 강변 테크노마트
  {
    const [gx, gz] = toXZ(37.5357, 127.0958)
    b.block(officeMat, gx, 21, gz, 125, 40, 88, 0xb8bfc7, 0.18)
    b.block('base', gx, 41.5, gz, 127, 1.2, 90, 0x7d848a, 0.18)
    b.block(glassMat, gx + 15, 115, gz, 52, 150, 48, glass, 0.18)
    b.block('base', gx + 15, 191, gz, 54, 2.2, 50, 0x626970, 0.18)
    if (lit) b.block('strip', gx + 15, 188, gz, 54, 3, 50, 0x99e2ff, 0.18)
  }

  // 7. 잠실종합운동장 주경기장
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

  b.finish()

  // 8. 절차적 fBM 능선 산맥 메쉬 (기존 박스 조합 대체)
  const baseHex = night ? 0x101a22 : dusk ? 0x2f3b3c : 0x3b4e43
  const ridgeHex = night ? 0x1c2733 : dusk ? 0x525660 : 0x66736e
  const ridges: [number, number, number, number, number, number, number][] = [
    // 남산
    [37.5512, 126.9882, 1150, 190, 920, 0.25, 1.4],
    // 북한산 / 북악산 / 인왕산 능선
    [37.625, 126.978, 4200, 490, 2400, 0.2, 3.1],
    [37.605, 126.955, 3100, 360, 1900, -0.15, 5.7],
    [37.590, 126.975, 2400, 270, 1600, 0.4, 7.2],
    // 아차산 / 용마산 (강변·광진 동측)
    [37.556, 127.105, 2400, 300, 1600, 0.3, 9.4],
    [37.572, 127.098, 2800, 355, 1750, -0.22, 11.8],
    // 관악산 / 우면산 (강남·사당 남측)
    [37.452, 126.962, 4600, 520, 2500, 0.18, 14.3],
    [37.470, 127.005, 2900, 280, 1700, -0.28, 16.9],
  ]
  const mtnGroup = new T.Group()
  mtnGroup.name = 'Seoul Mountain Ridges'
  for (const [lat, lon, w, h, l, rot, seed] of ridges) {
    const [mx, mz] = toXZ(lat, lon)
    mtnGroup.add(buildMountainMesh(mx, mz, w, h, l, rot, baseHex, ridgeHex, snow, seed))
  }
  b.group.add(mtnGroup)
  b.group.traverse(o => { o.castShadow = false; o.receiveShadow = false })
  return b
}
