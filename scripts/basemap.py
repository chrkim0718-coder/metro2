"""Build the offline looking-glass map. OSM data under ODbL, OpenMapTiles schema."""
from concurrent.futures import ThreadPoolExecutor
from collections import defaultdict
import os, sys, struct, time, gzip, requests
from pathlib import Path
import mapbox_vector_tile

cache = Path(os.getenv('RAIL_CACHE', str(Path(__file__).resolve().parents[1]/'.cache'/'rail'))) / 'ofm'
cache.mkdir(parents=True, exist_ok=True)
template = os.getenv('OFM_TILES') or requests.get('https://tiles.openfreemap.org/planet', timeout=30).json()['tiles'][0]
root = Path(__file__).resolve().parents[1] / 'public' / 'data'
root.mkdir(parents=True, exist_ok=True)

# 4096 units per tile. The higher resolution tiles only cover greater Tokyo.
tiles = [(13,x,y) for x in range(7272,7282) for y in range(3222,3230)]
tiles += [(11,x,y) for x in range(1815,1824) for y in range(804,809)]
def download(t):
    z,x,y = t
    name = cache / f'{z}_{x}_{y}.pbf'
    if not name.exists():
        for i in range(4):
            try:
                r = requests.get(template.format(z=z,x=x,y=y), timeout=35)
                if r.status_code == 429:
                    time.sleep(int(r.headers.get('Retry-After',20)))
                r.raise_for_status()
                name.write_bytes(r.content)
                break
            except requests.RequestException:
                if i==3: raise
                time.sleep((i+1)*2)
    return name
def classify(layer, properties, geo):
    c=properties.get('class','')
    if layer=='transportation' and 'LineString' in geo:
        if c=='rail' and properties.get('brunnel')!='tunnel':return 7
        if c in ['minor','service','path','track','unclassified']:return 8
        if c in ['tertiary','secondary']:return 9
        if c in ['primary','trunk']:return 10
        if c=='motorway':return 11
    if layer=='water' and c!='swimming_pool':return 5
    if layer=='waterway' and c in ['river','canal']:return 6
    if layer in ['park','landcover'] or c in ['park','wood','grass','cemetery','pitch','stadium']:return 2
    if layer=='landuse':
        if c in ['school','commercial','railway','university','industrial','hospital','retail']:return 1
    if layer=='building':return 3
    if layer=='boundary' and properties.get('admin_level',10)<=8: return 4
    return 0
def encode(t):
    z,x,y=t
    tile=mapbox_vector_tile.decode(download(t).read_bytes(),default_options={'y_coord_down':True})
    layers=defaultdict(list)
    for key,layer in tile.items():
        if key not in ['landcover','building','park','landuse','road','transportation','water','waterway','boundary']:continue
        for f in layer['features']:
            geo=f['geometry']['type']
            kind=classify(key,f['properties'],geo)
            if not kind:continue
            coords=f['geometry']['coordinates']
            if geo=='LineString': coords=[coords]
            elif geo=='MultiPolygon': coords=[points for polygon in coords for points in polygon]
            elif geo not in ['MultiLineString','Polygon']:continue
            for path in coords:
                if len(path)<2:continue
                if kind==3 and len(path)<5: continue
                if kind in (1,2,3,5) and path[0]==path[-1]:path=path[:-1]
                p=[len(path)]
                for a,b in path: p.extend((a,b))
                layers[kind].append(struct.pack(f'<{len(p)}h',*p))
    parts=[struct.pack('<4H',z,x,y,len(layers))]
    for k in sorted(layers):
        paths=layers[k]
        parts.extend((struct.pack('<2H',k,len(paths)),*paths))
    return b''.join(parts)
if __name__=='__main__':
    print('Using',template,flush=True)
    with ThreadPoolExecutor(4) as pool:
        for i,path in enumerate(pool.map(download, tiles)):
            if i%20==0:print('tile',i,path,flush=True)
    for z in (11,13):
        name=root/f'city{z}.bin'
        blob=b''.join(encode(t) for t in tiles if t[0]==z)
        name.write_bytes(gzip.compress(blob,compresslevel=9,mtime=0))
        print(name,len(blob),name.stat().st_size,flush=True)
