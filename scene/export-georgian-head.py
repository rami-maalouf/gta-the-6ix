"""Bake the CC0 Blender Human Base Meshes v1.4.1 head for the optional office.

blender -b --factory-startup --disable-autoexec human_base_meshes_bundle.blend \
    --python-exit-code 1 --python scene/export-georgian-head.py
"""
from math import atan2, cos, sin, sqrt, tau
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from struct import pack
import bpy

# Only the exterior head and the two sclerae are needed, not the bust or rig.
name = "GEO-head_animation_realistic"
head = bpy.data.objects[name]
head.modifiers["Multires"].levels = 1
deps = bpy.context.evaluated_depsgraph_get()
vertices, indices = [], []


def append_surface(obj):
    surface = obj.evaluated_get(deps)
    mesh = surface.data
    coords = [surface.matrix_world @ v.co for v in mesh.vertices]
    used = {}
    mesh.calc_loop_triangles()
    for triangle in mesh.loop_triangles:
        if min(coords[i].z for i in triangle.vertices) < 0.639:
            continue
        for i in triangle.vertices:
            if i not in used:
                x, y, z = coords[i]
                # Right-handed, +Z forward, origin near the ear canal.
                point = (x - head.location.x, z - 0.767, -y - 0.050)
                used[i] = len(vertices)
                vertices.append(tuple(round(c * 10000) for c in point))
            indices.append(used[i])


def neck_join():
    # Walk the single open boundary at the cut. Put it on a smooth ellipse,
    # then zip it to the shirt-side ring (48 samples, as in georgian-opponent).
    boundary = set()
    for j in range(0, len(indices), 3):
        a, b, c = indices[j:j + 3]
        for u, v in ((a, b), (b, c), (c, a)):
            if (v, u) in boundary:
                boundary.remove((v, u))
            else:
                boundary.add((u, v))
    following = {u: v for u, v in boundary}
    start = min(following, key=lambda j: abs(atan2(vertices[j][0], vertices[j][2]+190)))
    ring = [start]
    while following[ring[-1]] != start:
        ring.append(following[ring[-1]])
    assert len(ring) == len(boundary) and all(vertices[i][1] < -1100 for i in ring)
    # Preserve angular spacing around the larynx. The clipped triangle edges
    # may turn back a little along the contour, so smooth in arc length.
    dist = [0]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        delta = Vector(vertices[b])-Vector(vertices[a])
        dist.append(dist[-1] + max(9, sqrt(delta.x**2+delta.z**2)))
    first = len(vertices)
    for i, j in enumerate(ring):
        t = tau * dist[i] / dist[-1]
        vertices[j] = (round(531*sin(t)), -1240, round(588*cos(t)-90))
    for i in range(48):
        t = tau*i/48
        vertices.append((round(550*sin(t)), -1400, round(610*cos(t)-70)))
    i = j = 0
    while i < len(ring) or j < 48:
        indices.extend([ring[i % len(ring)], first + j % 48])
        if i < len(ring) and (j == 48 or dist[i+1] / dist[-1] < (j+1) / 48):
            i += 1
            indices.append(ring[i % len(ring)])
        else:
            j += 1
            indices.append(first + j % 48)
    # Verify that the two ends of each interior edge have opposite winding.
    ends = set()
    for j in range(0,len(indices),3):
        a,b,c=indices[j:j+3]
        for u,v in ((a,b),(b,c),(c,a)):
            if (v,u) in ends:
                ends.remove((v,u))
            else:
                assert (u,v) not in ends
                ends.add((u,v))
    assert len(ends)==48


def occlusion():
    # Bake only short-range visibility. Ambient and key lights remain dynamic.
    points = [Vector(v) * 0.0001 for v in vertices]
    tris = [indices[i:i+3] for i in range(0, len(indices), 3)]
    bvh = BVHTree.FromPolygons(points, tris, all_triangles=True)
    normals = [Vector((0, 0, 0)) for _ in vertices]
    for a, b, c in tris:
        n = (points[b]-points[a]).cross(points[c]-points[a])
        for i in (a, b, c):
            normals[i] += n
    # Cosine-weighted Fibonacci hemisphere.
    samples = []
    for j in range(64):
        r = sqrt((j+.5)/64)
        phi = 2.39996323*j
        samples.append(Vector((r*cos(phi), r*sin(phi), sqrt(1-r*r))))
    for p, n in zip(points, normals):
        n.normalize()
        origin = p + n*0.00024
        rotation = n.to_track_quat('Z', 'Y')
        blocked = 0
        for d in samples:
            hit = bvh.ray_cast(origin, rotation @ d, 0.027)[3]
            if hit is not None:
                blocked += 1 - (hit / 0.027)**2
        yield round(255 * (1 - blocked/len(samples)))


append_surface(head)
neck_join()
skin = len(vertices)
for side in ("L", "R"):
    append_surface(bpy.data.objects[f"{name}.sclera.{side}"])
assert skin < len(vertices) < 65536
out = Path(__file__).resolve().parents[1] / "deck" / "georgian-head.bin"
with out.open("wb") as f:
    f.write(pack("<HHI", len(vertices), skin, len(indices)))
    for vertex in vertices:
        f.write(pack("<hhh", *vertex))
    f.write(pack(f"<{len(indices)}H", *indices))
    f.write(bytes(occlusion()))
print(out, len(vertices), skin, len(indices)//3, [tuple(map(f, zip(*vertices))) for f in (min, max)])
