import * as T from 'three'
import {unzip} from '../city.ts'
import type {Course} from '../course.ts'
import {Batch,random} from './geometry.ts'
import type {LightMode,Surfaces} from './materials.ts'
import type {Clearance} from './clearance.ts'

type CorridorData = {
  roads: [width:number, pts:[number,number][]][]
  parks: [x:number, z:number, w:number, l:number, yawMrad:number][]
}

let cached: Promise<CorridorData> | undefined
function loadCorridor(): Promise<CorridorData> {
  return cached ??= unzip('/data/seoul-corridor.bin').then(buf => JSON.parse(new TextDecoder().decode(buf)))
}

let cachedAtlas: Promise<T.Texture> | undefined
function loadTreeAtlas(): Promise<T.Texture> {
  return cachedAtlas ??= new T.TextureLoader().loadAsync('/art/riverside-trees.webp').then(tex => {
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 4
    return tex
  })
}

// seoultrain src/vegetation/palette.js 기반 한국 수목 색조 팔레트 (소나무·참나무·포플러·자작/단풍)
const TREE_PALETTES = [
  [0x4f7848, 0x618c52, 0x3b633c], // 소나무 / 짙은 상록수
  [0x5d8240, 0x73994a, 0x4b6e35], // 참나무 / 느티나무
  [0x6b8c42, 0x87a34b, 0x5c7838], // 버드나무 / 포플러
  [0x9c823b, 0xb57b36, 0x6e8544], // 은행·단풍 악센트
]

function makeTurfMaterial(night: boolean, snow: boolean): T.MeshStandardMaterial {
  const mat = new T.MeshStandardMaterial({
    color: snow ? (night ? 0x627082 : 0xdce5ef) : night ? 0x1e3324 : 0x456b43,
    roughness: 0.96,
    metalness: 0.0
  })
  // seoultrain terrain-material.js 스타일 잔디 패치 & 튜프트 노이즈 + 겨울 적설 블렌딩
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 vTurfPos;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', `
      #include <worldpos_vertex>
      vTurfPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
    `)
    shader.fragmentShader = 'varying vec3 vTurfPos;\n' + `
      float gHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float gNoise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(gHash(i),gHash(i+vec2(1,0)),f.x),mix(gHash(i+vec2(0,1)),gHash(i+vec2(1,1)),f.x),f.y);
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 xz = vTurfPos.xz;
      float n2 = gNoise(xz / 2.0);
      float n8 = gNoise(xz / 8.0);
      float n32 = gNoise(xz / 32.0);
      float tuft = (n8 - 0.5) * 0.45 + (n2 - 0.5) * 0.35 + (n32 - 0.5) * 0.25;
      ${snow ? `
      float drift = smoothstep(0.22, 0.78, n8 * 0.6 + n32 * 0.4);
      diffuseColor.rgb = mix(diffuseColor.rgb * 0.72, vec3(0.93, 0.96, 1.0), 0.55 + 0.38 * drift);
      diffuseColor.rgb *= (0.94 + tuft * 0.16);
      ` : `
      diffuseColor.rgb *= (1.0 + tuft);
      float straw = smoothstep(0.55, 0.78, gNoise(xz / 24.0)) * 0.42;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.28, 1.14, 0.72), straw);
      `}
    `)
  }
  return mat
}

/**
 * 서울 2호선 지상 구간 주변 실제 간선도로와 공원·한강변 수목/지형 효과.
 * seoultrain의 수목 팔레트 + 다중 스케일 지형 노이즈 + 3단 교차 빌보드를 적용.
 */
export class SeoulCorridor {
  private data?: CorridorData
  private atlas?: T.Texture
  private batch?: Batch
  private turfMeshes: T.Mesh[] = []
  private turfMats: T.MeshStandardMaterial[] = []
  private treeMeshes: T.InstancedMesh[] = []
  private treeGeos: T.PlaneGeometry[] = []
  private treeMats: T.MeshBasicMaterial[] = []
  private lastKey = ''
  private scene: T.Scene
  private kit: Surfaces
  private c: Course
  private envelope: Clearance

  constructor(scene: T.Scene, kit: Surfaces, c: Course, envelope: Clearance) {
    this.scene = scene
    this.kit = kit
    this.c = c
    this.envelope = envelope
  }

  async load() {
    const [data, atlas] = await Promise.all([loadCorridor(), loadTreeAtlas()])
    this.data = data
    this.atlas = atlas
  }

  private clearDynamic() {
    for (const m of this.treeMeshes) { m.removeFromParent(); m.dispose() }
    for (const g of this.treeGeos) g.dispose()
    for (const mat of this.treeMats) mat.dispose()
    for (const m of this.turfMeshes) { m.removeFromParent(); m.geometry.dispose() }
    for (const mat of this.turfMats) mat.dispose()
    this.treeMeshes = []
    this.treeGeos = []
    this.treeMats = []
    this.turfMeshes = []
    this.turfMats = []
  }

  update(cx: number, cz: number, mode: LightMode, active: boolean, snow = false) {
    if (!this.data || !this.atlas) return
    if (!active) {
      if (this.batch) this.batch.group.visible = false
      for (const m of this.treeMeshes) m.visible = false
      for (const m of this.turfMeshes) m.visible = false
      return
    }
    const key = `${Math.floor(cx / 600)},${Math.floor(cz / 600)}_${mode}_${snow ? 1 : 0}`
    if (key === this.lastKey) {
      if (this.batch) this.batch.group.visible = true
      for (const m of this.treeMeshes) m.visible = true
      for (const m of this.turfMeshes) m.visible = true
      return
    }
    this.lastKey = key
    this.batch?.dispose()
    this.clearDynamic()

    const b = this.batch = new Batch(this.c, this.kit, 'Seoul Corridor Roads & Parks')
    const night = mode === 'night' || mode === 'dusk'
    const rng = random(202603)
    const leaves: { m: T.Matrix4; color: T.Color }[][] = [[], [], [], []]
    const temp = new T.Object3D()
    const turfMat = makeTurfMaterial(night, snow)
    this.turfMats.push(turfMat)

    const frostCol = new T.Color(0xdbe6f2)
    const addTree = (tx: number, ty: number, tz: number, h: number, baseYaw: number) => {
      const w = h * (0.85 + 0.45 * rng())
      const type = Math.floor(rng() * 4)
      const pal = TREE_PALETTES[rng() < 0.08 ? 3 : Math.floor(rng() * 3)]
      const hex = pal[Math.floor(rng() * pal.length)]
      const shade = 0.72 + 0.36 * rng()
      const col = new T.Color(hex).multiplyScalar(shade)
      if (snow) col.lerp(frostCol, 0.42 + rng() * 0.28)
      // 3면 교차(0°, 60°, 120°)로 어느 각도에서도 입체적 볼륨 유지
      for (let k = 0; k < 3; k++) {
        temp.position.set(tx, ty + h * 0.46, tz)
        temp.rotation.set(0, baseYaw + k * 1.047 + (rng() - 0.5) * 0.25, 0)
        temp.scale.set(k === 2 ? w * 0.86 : w, h * (1 - k * 0.04), 1)
        temp.updateMatrix()
        leaves[type].push({ m: temp.matrix.clone(), color: col })
      }
    }

    // 1. 주요 간선도로 리본 및 야간 가로등 (Three.js +Z 축 기준 yaw = +atan2(dx, dz))
    const inRiver = (x: number, z: number, margin = 0) => {
      for (const [wa, wb] of this.c.track.water ?? []) {
        const mid = (wa + wb) * 0.5
        const half = Math.max(200, (wb - wa - 120) * 0.5) + margin
        const f = this.c.frame(mid)
        const along = (x - f.x) * f.dx + (z - f.z) * f.dz
        const side = Math.abs((x - f.x) * (-f.dz) + (z - f.z) * f.dx)
        if (Math.abs(along) < half && side < 2420) return true
      }
      return false
    }
    for (const [width, pts] of this.data.roads) {
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1]
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5
        if ((mx - cx) ** 2 + (mz - cz) ** 2 > 3600 ** 2) continue
        if (inRiver(mx, mz)) continue
        const len = Math.hypot(bx - ax, bz - az)
        if (len < 10) continue
        const yaw = Math.atan2(bx - ax, bz - az)
        const roadY = 1.24
        const env = this.envelope.floor(mx, mz, width + 10, len * 0.5 + 10, yaw)
        if (env > -4.0 && env < 12.5) continue

        // 아스팔트 노면 + 양측 보도 연석 + 황색 중앙선
        const nx = Math.cos(yaw), nz = -Math.sin(yaw)
        b.block('base', mx, roadY, mz, width, 0.14, len + 1.4, 0x363b42, yaw)
        b.block('paint', mx, roadY + 0.085, mz, 0.34, 0.02, len + 0.8, 0xd8a832, yaw)
        for (const s of [-1, 1]) {
          const off = s * (width * 0.5 + 0.9)
          b.block('cement', mx + nx * off, roadY + 0.04, mz + nz * off, 1.8, 0.20, len + 1.2, 0x8a8e92, yaw)
        }

        if (night) {
          const steps = Math.max(1, Math.floor(len / 65))
          for (let k = 0; k < steps; k++) {
            const t = (k + 0.5) / steps
            const lx = ax + (bx - ax) * t
            const lz = az + (bz - az) * t
            b.block('steel', lx, roadY + 4.5, lz, 0.25, 8.5, 0.25, 0x626970, yaw)
            b.block('lamp', lx, roadY + 8.8, lz, 1.8, 0.35, 0.5, 0xffd28a, yaw)
          }
        }
      }
    }

    // 2. 실제 공원 및 한강 녹지 (노이즈 잔디 지형 + 풍성한 3면 교차 나무)
    for (const [px, pz, pw, pl, yawMrad] of this.data.parks) {
      if ((px - cx) ** 2 + (pz - cz) ** 2 > 3400 ** 2) continue
      if (inRiver(px, pz, Math.max(pw, pl) * 0.35)) continue
      const yaw = -yawMrad * 0.001
      const parkEnv = this.envelope.floor(px, pz, pw + 10, pl + 10, yaw)
      if (parkEnv > -4.0 && parkEnv < 12.5) continue
      const turf = new T.Mesh(new T.PlaneGeometry(pw, pl), turfMat)
      turf.rotation.set(-Math.PI / 2, yaw, 0, 'YXZ')
      turf.position.set(px, 1.18, pz)
      this.scene.add(turf)
      this.turfMeshes.push(turf)

      const treeCount = Math.min(85, Math.floor((pw * pl) / 1100))
      for (let t = 0; t < treeCount; t++) {
        const tx = px + (rng() - 0.5) * pw * 0.88
        const tz = pz + (rng() - 0.5) * pl * 0.88
        if (inRiver(tx, tz, 18)) continue
        if (this.envelope.floor(tx, tz, 12, 12, 0) > 2) continue
        addTree(tx, 1.48, tz, 5.5 + rng() * 7.5, rng() * Math.PI)
      }
    }

    // 3. 한강 철교 양안 둔치 가로수 및 공원 수목 (수면·교량에서 충분히 후퇴 배치)
    for (const [a, z] of this.c.track.water ?? []) {
      const fMid = this.c.frame((a + z) * 0.5)
      if ((fMid.x - cx) ** 2 + (fMid.z - cz) ** 2 > 3200 ** 2) continue
      const spanLen = Math.max(400, z - a - 120)
      for (const o of [-1, 1]) {
        const bx = fMid.x + fMid.dx * o * (spanLen * 0.5 + 24)
        const bz = fMid.z + fMid.dz * o * (spanLen * 0.5 + 24)
        for (const side of [-1, 1]) {
          for (let d = 42; d < 640; d += 14 + rng() * 14) {
            const tx = bx - fMid.dz * d * side + fMid.dx * o * (rng() * 12)
            const tz = bz + fMid.dx * d * side + fMid.dz * o * (rng() * 12)
            if (inRiver(tx, tz, 16)) continue
            addTree(tx, 2.25, tz, 5.5 + rng() * 6.5, fMid.yaw)
          }
        }
      }
    }

    const sun = mode === 'day' ? 1.0 : mode === 'dusk' ? 0.52 : 0.22
    for (const [n, group] of leaves.entries()) {
      if (!group.length) continue
      const geometry = new T.PlaneGeometry(1, 1)
      const uv = geometry.getAttribute('uv')
      const split = n < 2 ? 0.51 : 0.552
      const left = n % 2 ? split : 0
      const right = n % 2 ? 1 : split
      for (let j = 0; j < uv.count; j++) {
        uv.setXY(j, left + (right - left) * uv.getX(j), n < 2 ? 0.48 + uv.getY(j) * 0.52 : uv.getY(j) * 0.478)
      }
      const mat = new T.MeshBasicMaterial({ map: this.atlas, color: 0xffffff, side: T.DoubleSide, alphaTest: 0.415 })
      mat.color.setScalar(sun)
      const mesh = new T.InstancedMesh(geometry, mat, group.length)
      for (const [j, item] of group.entries()) {
        mesh.setMatrixAt(j, item.m)
        mesh.setColorAt(j, item.color)
      }
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      this.scene.add(mesh)
      this.treeGeos.push(geometry)
      this.treeMats.push(mat)
      this.treeMeshes.push(mesh)
    }

    this.scene.add(b.finish().group)
    b.group.traverse(o => { o.castShadow = false; o.receiveShadow = false })
  }

  dispose() {
    this.batch?.dispose()
    this.clearDynamic()
  }
}
