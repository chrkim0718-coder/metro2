import json
import math
import os
import struct
import gzip

# EPSG:5186 (Korea 2000 / Central Belt 2010, GRS80) -> WGS84 역투영 상수
A_ELL = 6378137.0
F_ELL = 1.0 / 298.257222101
E2 = F_ELL * (2.0 - F_ELL)
EP2 = E2 / (1.0 - E2)
K0 = 1.0
LAT0 = math.radians(38.0)
LON0 = math.radians(127.0)
FE = 200000.0
FN = 600000.0

def meridional_arc(phi):
    e4 = E2 * E2
    e6 = e4 * E2
    return A_ELL * (
        (1.0 - E2 / 4.0 - 3.0 * e4 / 64.0 - 5.0 * e6 / 256.0) * phi
        - (3.0 * E2 / 8.0 + 3.0 * e4 / 32.0 + 45.0 * e6 / 1024.0) * math.sin(2.0 * phi)
        + (15.0 * e4 / 256.0 + 45.0 * e6 / 1024.0) * math.sin(4.0 * phi)
        - (35.0 * e6 / 3072.0) * math.sin(6.0 * phi)
    )

M0 = meridional_arc(LAT0)

def epsg5186_to_wgs84(x, y):
    e1 = (1.0 - math.sqrt(1.0 - E2)) / (1.0 + math.sqrt(1.0 - E2))
    m = M0 + (y - FN) / K0
    mu = m / (A_ELL * (1.0 - E2 / 4.0 - 3.0 * E2 * E2 / 64.0 - 5.0 * (E2 ** 3) / 256.0))
    phi1 = (
        mu
        + (3.0 * e1 / 2.0 - 27.0 * (e1 ** 3) / 32.0) * math.sin(2.0 * mu)
        + (21.0 * e1 * e1 / 16.0 - 55.0 * (e1 ** 4) / 32.0) * math.sin(4.0 * mu)
        + (151.0 * (e1 ** 3) / 96.0) * math.sin(6.0 * mu)
        + (1097.0 * (e1 ** 4) / 512.0) * math.sin(8.0 * mu)
    )
    sin_p = math.sin(phi1)
    cos_p = math.cos(phi1)
    tan_p = math.tan(phi1)
    n1 = A_ELL / math.sqrt(1.0 - E2 * sin_p * sin_p)
    t1 = tan_p * tan_p
    c1 = EP2 * cos_p * cos_p
    r1 = A_ELL * (1.0 - E2) / ((1.0 - E2 * sin_p * sin_p) ** 1.5)
    d = (x - FE) / (n1 * K0)
    d2 = d * d
    d3 = d2 * d
    d4 = d3 * d
    d5 = d4 * d
    d6 = d5 * d

    lat = phi1 - (n1 * tan_p / r1) * (
        d2 / 2.0
        - (5.0 + 3.0 * t1 + 10.0 * c1 - 4.0 * c1 * c1 - 9.0 * EP2) * d4 / 24.0
        + (61.0 + 90.0 * t1 + 298.0 * c1 + 45.0 * t1 * t1 - 252.0 * EP2 - 3.0 * c1 * c1) * d6 / 720.0
    )
    lon = LON0 + (
        d
        - (1.0 + 2.0 * t1 + c1) * d3 / 6.0
        + (5.0 - 2.0 * c1 + 28.0 * t1 - 3.0 * c1 * c1 + 8.0 * EP2 + 24.0 * t1 * t1) * d5 / 120.0
    ) / cos_p
    return math.degrees(lat), math.degrees(lon)

# 시뮬레이터 로컬 좌표 변환 (원점: 37.5642°N, 126.9770°E)
REF_LAT = 37.5642
REF_LON = 126.9770
COS_REF = math.cos(math.radians(REF_LAT))

def wgs84_to_local(lat, lon):
    x = (lon - REF_LON) * (math.pi / 180.0) * A_ELL * COS_REF
    z = -(lat - REF_LAT) * (math.pi / 180.0) * A_ELL
    return x, z

def compute_obb(pts):
    n = len(pts)
    cx = sum(p[0] for p in pts) / n
    cz = sum(p[1] for p in pts) / n
    max_len = 0.0
    angle = 0.0
    for i in range(n):
        a = pts[i]
        b = pts[(i + 1) % n]
        dx = b[0] - a[0]
        dz = b[1] - a[1]
        l2 = dx * dx + dz * dz
        if l2 > max_len:
            max_len = l2
            angle = math.atan2(dz, dx)
    cs = math.cos(-angle)
    sn = math.sin(-angle)
    min_x = min_z = 1e18
    max_x = max_z = -1e18
    for px, pz in pts:
        rx = (px - cx) * cs - (pz - cz) * sn
        rz = (px - cx) * sn + (pz - cz) * cs
        if rx < min_x: min_x = rx
        if rx > max_x: max_x = rx
        if rz < min_z: min_z = rz
        if rz > max_z: max_z = rz
    w = max(3.0, round(max_x - min_x, 1))
    l = max(3.0, round(max_z - min_z, 1))
    mid_rx = 0.5 * (min_x + max_x)
    mid_rz = 0.5 * (min_z + max_z)
    wx = round(cx + mid_rx * math.cos(angle) - mid_rz * math.sin(angle), 1)
    wz = round(cz + mid_rx * math.sin(angle) + mid_rz * math.cos(angle), 1)
    yaw_mrad = int(round(angle * 1000.0))
    return wx, wz, w, l, yaw_mrad

def main():
    with open('public/data/rail.json', 'r', encoding='utf-8') as f:
        rail = json.load(f)
    with open('public/data/courses.json', 'r', encoding='utf-8') as f:
        courses = json.load(f)

    # 2호선 지상 구간 포인트 수집 (zones 중 tunnel==0 인 구간의 path 점들)
    f_track = courses['L2'][0]
    zones = f_track['zones']
    def is_surface(d):
        z_state = 1
        for zd, tun, _ in zones:
            if zd <= d:
                z_state = tun
            else:
                break
        return z_state == 0

    surface_pts = [(p[0], p[1]) for p in rail['L2']['path'] if is_surface(p[2])]
    all_track_pts = [(p[0], p[1]) for p in rail['L2']['path']]
    print(f'Surface track sample points: {len(surface_pts)}, Total track points: {len(all_track_pts)}')

    # 공간 그리드(300m)로 빠른 근접 여부 검사
    CELL = 300.0
    surface_cells = set()
    for sx, sz in surface_pts:
        gx, gz = int(math.floor(sx / CELL)), int(math.floor(sz / CELL))
        for dx in range(-3, 4):
            for dz in range(-3, 4):
                surface_cells.add((gx + dx, gz + dz))

    # 원거리 고층 스카이라인 대상 영역 (지상 구간 중심 ±4500m)
    SKY_CELL = 1000.0
    sky_cells = set()
    for sx, sz in surface_pts:
        gx, gz = int(math.floor(sx / SKY_CELL)), int(math.floor(sz / SKY_CELL))
        for dx in range(-4, 5):
            for dz in range(-4, 5):
                sky_cells.add((gx + dx, gz + dz))

    shp_path = 'AL_D010_11_20261209/AL_D010_11_20261209.shp'
    dbf_path = 'AL_D010_11_20261209/AL_D010_11_20261209.dbf'

    with open(dbf_path, 'rb') as fdbf:
        dh = fdbf.read(32)
        num_rec, hdr_len, rec_len = struct.unpack('<IHH', dh[4:12])
        fields = []
        pos = 32
        while pos < hdr_len - 1:
            fdesc = fdbf.read(32)
            if fdesc[0] == 0x0D:
                break
            name = fdesc[:11].split(b'\x00')[0].decode('ascii', errors='ignore')
            flen = fdesc[16]
            fields.append((name, flen))
            pos += 32

        # A16(높이), A26(지상층수), A9(용도) 오프셋 계산
        off = 1
        offsets = {}
        for name, flen in fields:
            offsets[name] = (off, flen)
            off += flen

        a16_off, a16_len = offsets['A16']
        a26_off, a26_len = offsets['A26']

        buildings = []
        sky = []

        with open(shp_path, 'rb') as fshp:
            fshp.seek(100)
            fdbf.seek(hdr_len)

            for idx in range(num_rec):
                dbf_rec = fdbf.read(rec_len)
                shp_hdr = fshp.read(8)
                if len(shp_hdr) < 8 or len(dbf_rec) < rec_len:
                    break
                _, content_words = struct.unpack('>ii', shp_hdr)
                content = fshp.read(content_words * 2)
                if len(content) < 4:
                    continue
                stype = struct.unpack('<i', content[0:4])[0]
                if stype != 5 or len(content) < 44:
                    continue

                bmin_x, bmin_y, bmax_x, bmax_y = struct.unpack('<4d', content[4:36])
                bcx_m = 0.5 * (bmin_x + bmax_x)
                bcy_m = 0.5 * (bmin_y + bmax_y)
                lat, lon = epsg5186_to_wgs84(bcx_m, bcy_m)
                lx, lz = wgs84_to_local(lat, lon)

                in_surface = (int(math.floor(lx / CELL)), int(math.floor(lz / CELL))) in surface_cells
                in_sky = (int(math.floor(lx / SKY_CELL)), int(math.floor(lz / SKY_CELL))) in sky_cells
                if not in_surface and not in_sky:
                    continue

                # 높이 / 층수 파싱
                h_str = dbf_rec[a16_off:a16_off + a16_len].decode('ascii', errors='ignore').strip()
                flr_str = dbf_rec[a26_off:a26_off + a26_len].decode('ascii', errors='ignore').strip()
                try:
                    h_val = float(h_str) if h_str else 0.0
                except ValueError:
                    h_val = 0.0
                try:
                    flr_val = int(float(flr_str)) if flr_str else 0
                except ValueError:
                    flr_val = 0

                height = h_val if h_val > 2.5 else (flr_val * 3.2 if flr_val > 0 else 9.0)
                height = min(560.0, round(height, 1))

                if not in_surface and height < 34.0:
                    continue

                num_parts, num_pts = struct.unpack('<ii', content[36:44])
                if num_pts < 3 or num_parts < 1:
                    continue
                # 외곽 링(part 0)의 점 개수
                parts = struct.unpack(f'<{num_parts}i', content[44:44 + 4 * num_parts])
                end_pt = parts[1] if num_parts > 1 else num_pts
                pts_off = 44 + 4 * num_parts
                ring = []
                # 점 수가 너무 많으면 간소화
                step = max(1, end_pt // 16)
                for k in range(0, end_pt, step):
                    px_m, py_m = struct.unpack('<2d', content[pts_off + k * 16:pts_off + (k + 1) * 16])
                    plat, plon = epsg5186_to_wgs84(px_m, py_m)
                    ring.append(wgs84_to_local(plat, plon))
                if len(ring) < 3:
                    continue

                wx, wz, bw, bl, yaw = compute_obb(ring)
                if bw > 260 or bl > 260:
                    continue

                if in_surface:
                    buildings.append([wx, wz, bw, bl, yaw, height])
                if in_sky and height >= 34.0:
                    sky.append([wx, wz, bw, bl, yaw, height, 1.5])

    os.makedirs('public/data', exist_ok=True)
    with gzip.open('public/data/seoul-buildings.bin', 'wb') as f:
        f.write(json.dumps(buildings, separators=(',', ':')).encode('utf-8'))
    with gzip.open('public/data/seoul-sky.bin', 'wb') as f:
        f.write(json.dumps(sky, separators=(',', ':')).encode('utf-8'))

    print(f'Extracted REAL Seoul GIS buildings: {len(buildings)} corridor buildings, {len(sky)} high-rise sky buildings.')
    print('seoul-buildings.bin bytes:', os.path.getsize('public/data/seoul-buildings.bin'))
    print('seoul-sky.bin bytes:', os.path.getsize('public/data/seoul-sky.bin'))

if __name__ == '__main__':
    main()
