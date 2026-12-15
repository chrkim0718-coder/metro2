"""Build a single moquette seat for the rolling-stock evaluation.

Blender 5.3 --background --factory-startup --python-exit-code 2
  --python scripts/train/cushion.py -- --blend

The modelling axes in Blender are X along the bench, Y from wall towards
aisle, Z above saloon floor. The TS adapter is responsible for axis changes.
This writes to the inspection cache unless --out explicitly names another
file. No operator settings or source-scene files are loaded or changed.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "tests/train/.cache/cushion"
PITCH = 0.45725
WIDTH = PITCH - 0.0018
STATIONS = [0.0, 0.32, 0.62, 0.853, 0.94, 0.984, 1.0]
# Limits are based on the extant carriage geometry including the small roll
# at the lip, not on an unverified factory dimension. Each profile winds in YZ.
SHAPES = {
    "pan": {
        "bounds": (0.15, 0.607, 0.362, 0.462),
        "profile": [
            (0.15, 0.372), (0.197, 0.363), (0.489, 0.363),
            (0.55, 0.371), (0.589, 0.385), (0.604, 0.402),
            (0.609, 0.423), (0.601, 0.441), (0.583, 0.453),
            (0.533, 0.456), (0.459, 0.447), (0.34, 0.432),
            (0.245, 0.425), (0.196, 0.429), (0.151, 0.418),
        ],
    },
    "back": {
        "bounds": (0.1165, 0.255, 0.398, 0.814),
        "profile": [
            (0.117, 0.403), (0.177, 0.398), (0.211, 0.408),
            (0.241, 0.432), (0.254, 0.475), (0.246, 0.523),
            (0.217, 0.625), (0.197, 0.713), (0.19, 0.765),
            (0.178, 0.795), (0.161, 0.811), (0.136, 0.814),
            (0.118, 0.803), (0.116, 0.763), (0.116, 0.475),
        ],
    },
}


def parse_cli():
    args = argparse.ArgumentParser()
    args.add_argument("--budget", type=int, default=232, help="Triangle budget for each half of the seat")
    args.add_argument("--out", type=Path, default=CACHE / "data.ts")
    args.add_argument("--blend", action="store_true", help="Save the isolated modelling study in the test cache")
    return args.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])


def cage_point(part, u, d, h):
    """Padded shoulders, relaxed center, rounded nose and a restrained seam."""
    q = abs(u)
    seam = q**23
    shoulder = math.exp(-((q - 0.773) / 0.255) ** 2)
    if part == "pan":
        # The rise at the shoulders is only a few millimetres. The waterfall
        # bend remains taut whilst the centre of the sitting surface settles.
        crown = 0.0092 * shoulder - 0.0041 * (1 - q*q)
        rise = min(1.0, max(0.0, (h - 0.381) / 0.051))
        support = math.exp(-((d - 0.441) / 0.181) ** 2)
        h += rise * (0.002 + support * crown)
        h = 0.41 + (h - 0.41) * (1 - 0.28 * seam)
        d = 0.39 + (d - 0.39) * (1 - 0.031 * seam)
    else:
        # The slight lumbar bulge does not carry through the narrow top and
        # bottom hems. The rear stays flat on the window-side lining.
        pad = min(1.0, max(0.0, (d - 0.122) / 0.055))
        d += pad * (0.009 * shoulder - 0.005 * (1 - q*q) - 0.014 * seam)
        h = 0.57 + (h - 0.57) * (1 - 0.062 * seam)
    return WIDTH * 0.5 * u, d, h


def make_cage(name, spec):
    contour = spec["profile"]
    k = len(contour)
    rings = [-u for u in STATIONS[:0:-1]] + STATIONS
    coords = [cage_point(name, u, d, h) for u in rings for d, h in contour]
    faces = []
    for i in range(len(rings) - 1):
        for j in range(k):
            a, b = i*k + j, i*k + (j + 1) % k
            faces.append((a, b, b+k, a+k))
    faces += [tuple(reversed(range(k))), tuple(range(len(coords)-k, len(coords)))]
    mesh = bpy.data.meshes.new("Pad cage / " + name)
    mesh.from_pydata(coords, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if not all(edge.is_manifold for edge in bm.edges):
        raise ValueError("Open control cage")
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    obj = bpy.data.objects.new("Ginza seat / " + name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    surface = obj.modifiers.new("Pressed upholstery", "SUBSURF")
    surface.subdivision_type = "CATMULL_CLARK"
    surface.levels = surface.render_levels = 2
    surface.quality = 4
    return obj


def evaluate(obj, bounds):
    bpy.context.view_layer.update()
    source = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = source.to_mesh()
    try:
        mesh.calc_loop_triangles()
        verts = [v.co.copy() for v in mesh.vertices]
        normals = [v.normal.copy() for v in mesh.vertices]
        for axis, (start, end) in enumerate([(-WIDTH/2, WIDTH/2), bounds[:2], bounds[2:]]):
            lo, hi = min(v[axis] for v in verts), max(v[axis] for v in verts)
            scale = (end-start)/(hi-lo)
            for v, n in zip(verts, normals):
                v[axis] = start + scale * (v[axis]-lo)
                n[axis] /= scale
        for n in normals:
            n.normalize()
        triangles = [tuple(t.vertices) for t in mesh.loop_triangles]
        return verts, normals, triangles
    finally:
        source.to_mesh_clear()


def array_bvh(sources):
    all_vertices, all_faces = [], []
    for dx in (-PITCH, 0, PITCH):
        for coords, _, faces in sources.values():
            k = len(all_vertices)
            all_vertices.extend((v.x+dx, v.y, v.z) for v in coords)
            all_faces.extend(tuple(i+k for i in face) for face in faces)
    k = len(all_vertices)
    # Window liner behind the backrest and support tray below the pad.
    all_vertices.extend([(-1, .114, .356), (1, .114, .356), (1, .114, .86), (-1, .114, .86),
                         (-1, .548, .356), (1, .548, .356)])
    all_faces.extend([(k, k+1, k+2), (k+2, k+3, k), (k, k+4, k+5), (k+5, k+1, k)])
    return BVHTree.FromPolygons(all_vertices, all_faces, all_triangles=True)


def fibonacci_sphere(count=112):
    angle = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(count):
        z = (i+0.5)*2/count-1
        r = math.sqrt(1-z*z)
        yield Vector((r*math.cos(angle*i), r*math.sin(angle*i), z))


RAYS = tuple(fibonacci_sphere())


def ambient(vertex, normal, colliders):
    total = seen = 0
    for ray in RAYS:
        projected = normal.dot(ray)
        if projected <= 0:
            continue
        total += projected
        _, _, _, distance = colliders.ray_cast(vertex + normal*.0016, ray, .108)
        if distance is not None:
            seen += projected * (1.0-distance/.108)**1.3
    return round(255 * (1.0 - .46 * seen / max(total, 1e-7)))


def compact(part, obj, high, occlusion, budget):
    control, smooth, faces = high
    tree = BVHTree.FromPolygons(control, faces, all_triangles=True)
    modifier = obj.modifiers.new("Browser mesh", "DECIMATE")
    modifier.decimate_type = "COLLAPSE"
    modifier.ratio = min(1, budget/len(faces))
    modifier.use_symmetry = False
    modifier.symmetry_axis = 'X'
    modifier.use_collapse_triangulate = True
    coords, _, triangles = evaluate(obj, SHAPES[part]["bounds"])
    packed = []
    for vertex in coords:
        p, _, idx, _ = tree.find_nearest(vertex)
        i, j, k = faces[idx]
        normal = barycentric_transform(p, control[i], control[j], control[k],
                                       smooth[i], smooth[j], smooth[k]).normalized()
        assert normal.length > .99
        ao = ambient(p, normal, occlusion)
        packed.extend([round(vertex.x/PITCH*2048), round(vertex.y*2000), round(vertex.z*2000),
                       *(round(n*127) for n in normal), ao])
    indices = [v for t in triangles for v in t]
    assert len(coords) < 256 and min(indices) == 0 and max(indices) == len(coords)-1
    # Reject quantisation that collapses an edge or creates an open volume.
    vertices = [Vector((packed[i]*PITCH/2048,packed[i+1]*.0005,packed[i+2]*.0005))
                for i in range(0, len(packed), 7)]
    normals = [Vector(packed[i+3:i+6]) for i in range(0, len(packed), 7)]
    for i, j, k in triangles:
        face=(vertices[j]-vertices[i]).cross(vertices[k]-vertices[i])
        assert face.length > 1e-9
        if face.normalized().dot((normals[i]+normals[j]+normals[k]).normalized()) < .2:
            raise ValueError(f"Folded triangle in {part} at {i}, {j}, {k}. Try a nearby triangle budget.")
    assert len(triangles) == 2*len(coords)-4
    print(part, len(control), "smooth vertices →", len(coords), "indexed vertices,",
          len(triangles), "triangles, minimum occlusion multiplier", min(packed[6::7])/255)
    return packed, indices


def main():
    args = parse_cli()
    assert bpy.app.background and bpy.app.version[:2] == (5, 3)
    if bpy.data.filepath:
        raise ValueError("Start from the factory configuration, not a saved scene")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.length_unit = 'METERS'
    objects = {name:make_cage(name, spec) for name, spec in SHAPES.items()}
    high = {name:evaluate(objects[name], spec["bounds"]) for name, spec in SHAPES.items()}
    surroundings = array_bvh(high)
    lines = [
        "// Generated by scripts/train/cushion.py using Blender 5.3. One sitting position.",
        "// Each vertex packs width/2048, depth and height in 0.5 mm, normal/127, AO/255.",
        "export type CushionData = readonly [number[], number[]]",
    ]
    for name, obj in objects.items():
        pts, faces = compact(name, obj, high[name], surroundings, args.budget)
        lines += ["export const " + name + ":CushionData=[",
                  "  " + json.dumps(pts, separators=(',', ':')) + ",",
                  "  " + json.dumps(faces, separators=(',', ':')), "]"]
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text("\n".join(lines)+"\n", encoding="utf-8", newline="\n")
    print("Wrote", args.out, args.out.stat().st_size, "bytes")
    if args.blend:
        CACHE.mkdir(parents=True,exist_ok=True)
        if hasattr(bpy.context.preferences.filepaths, "file_preview_type"):
            bpy.context.preferences.filepaths.file_preview_type = 'NONE'
        bpy.ops.wm.save_as_mainfile(filepath=str(CACHE/f"Ginza-seat-{args.budget}.blend"),compress=True)


if __name__ == "__main__":
    main()
