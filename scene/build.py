# /// script
# requires-python = "==3.13.*"
# dependencies = ["bpy==5.3.1", "mapbox-earcut==2.0.0", "numpy", "shapely==2.2.0"]
# ///
"""build the local bremner meshes in blender. x is south, y east and z up."""

import itertools
import json
import math
import random
import sys
from collections import defaultdict

import bpy
import district as city
import mapbox_earcut
import numpy as np
from district import ROOT, add_obstacle, features, parts, pose
from mathutils import Vector
from shapely import (
    LineString,
    MultiLineString,
    Point,
    Polygon,
    line_merge,
    union_all,
)
from shapely import box as rectangle
from shapely.ops import substring

rng = random.Random(647)
tau = math.tau
up = Vector((0, 0, 1))
batches = defaultdict(list)


def point(xy, h=0):
    return Vector((xy[0], xy[1], h))


def radial(a):
    return Vector((math.cos(a), math.sin(a), 0))


def quad(mat, a, b, c, d, scale=1, fit=False, uv=None):
    if uv is None:
        u = 1 if fit else (b - a).length / scale
        v = 1 if fit else (d - a).length / scale
        uv = [(0, 0), (u, 0), (u, v), (0, v)]
    batches[mat].append(((a, b, c, d), uv))


def wall(mat, a, b, low, high, scale=1, fit=False):
    quad(mat, point(a, low), point(b, low), point(b, high), point(a, high), scale, fit)


def box(mat, centre, width, depth, height, angle=0, scale=1):
    x = radial(angle) * (width / 2)
    y = radial(angle + tau / 4) * (depth / 2)
    z = up * (height / 2)
    o = Vector(centre)
    corners = [o - x - y, o + x - y, o + x + y, o - x + y]
    for a, b in zip(corners, corners[1:] + corners[:1]):
        quad(mat, a - z, b - z, b + z, a + z, scale)
    quad(mat, *(p + z for p in corners), scale=scale)
    quad(mat, *(p - z for p in reversed(corners)), scale=scale)


def tube(mat, start, end, radius, count=8, top=None):
    a, b = Vector(start), Vector(end)
    axis = (b - a).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    r = radius if top is None else top
    last = u
    for i in range(1, count + 1):
        angle = tau * i / count
        new = u * math.cos(angle) + v * math.sin(angle)
        quad(mat, a + last * radius, a + new * radius, b + new * r, b + last * r)
        last = new


def revolved(centre, profile, steps=80):
    for (z, radius, mat), (end, r, _) in itertools.pairwise(profile):
        for i in range(steps):
            a, b = radial(tau * i / steps), radial(tau * (i + 1) / steps)
            quad(
                mat,
                centre + a * radius + up * z,
                centre + b * radius + up * z,
                centre + b * r + up * end,
                centre + a * r + up * end,
                4,
            )


def surface(mat, shape, height, scale=4):
    # triangulate with interior rings, so streets, traffic islands and water never overlap
    for poly in parts(shape):
        rings = [list(loop.coords)[:-1] for loop in [poly.exterior, *poly.interiors]]
        points = np.array(list(itertools.chain.from_iterable(rings)), dtype=np.float64)
        ends = np.cumsum([len(r) for r in rings], dtype=np.uint32)
        indices = mapbox_earcut.triangulate_float64(points, ends)
        vertices = [point(p, height) for p in points]
        uv = [(p.x / scale, p.y / scale) for p in vertices]
        for tri in indices.reshape((-1, 3)):
            batches[mat].append((tuple(vertices[i] for i in tri), [uv[i] for i in tri]))


def edges(mat, shape, bottom, top, scale=3):
    for poly in parts(shape):
        for ring in (poly.exterior, *poly.interiors):
            for a, b in itertools.pairwise(ring.coords):
                wall(mat, a, b, bottom, top, scale)


def polygon(mat, pts, height, scale=4):
    surface(mat, Polygon([p[:2] for p in pts]), height, scale)


def footprint(key):
    return [point(p) for p in features[str(key)][:-1]]


def extrude(pts, mat, height, scale=4, bottom=0, roof="stone"):
    for a, b in zip(pts, pts[1:] + pts[:1]):
        wall(mat, a, b, bottom, height, scale)
    polygon(roof, pts, height)


def stadium():
    centre = point((-92, 192))
    # closed roof with longitudinal metal ribs and the sliding panel seams
    for i in range(120):
        a, b = radial(tau * i / 120), radial(tau * (i + 1) / 120)
        for j in range(18):

            def dome(dir, step):
                theta = (step + 0.1) / 18.1 * math.pi / 2
                return (
                    centre
                    + Vector((dir.x * 98, dir.y * 113, 0)) * math.sin(theta)
                    + up * (32 + 53 * math.cos(theta))
                )

            quad("roof", dome(a, j + 1), dome(b, j + 1), dome(b, j), dome(a, j), 6)
            if i % 3 == 0:
                tube("roofedge", dome(a, j), dome(a, j + 1), 0.13, 5)
    for x in [-58, -22, 18, 52]:
        s = math.sqrt(1 - (x / 98) ** 2)

        def rail(i, x=x, s=s):
            return centre + Vector(
                (
                    x,
                    113 * s * math.sin(i * tau / 96),
                    32.2 + 53 * s * math.cos(i * tau / 96),
                )
            )

        for i in range(-24, 24):
            tube("rim", rail(i), rail(i + 1), 0.72, 6)
    for i in range(88):
        a, b = i * tau / 88, (i + 1) * tau / 88

        def rim(angle, extra=0):
            return centre + Vector(
                ((104 + extra) * math.cos(angle), (117 + extra) * math.sin(angle), 0)
            )

        for low, high, mat, offset in [
            (0, 5.8, "entryglass", 0),
            (5.8, 8.5, "concrete", 0),
            (8.5, 9.1, "navy", 0.15),
            (9.1, 18.8, "stadiumglass", 0),
            (18.8, 20.2, "stone", 0.15),
            (20.2, 21.4, "dark", 0),
            (21.4, 25, "concrete", 0.4),
            (25, 26.3, "dark", 0),
            (26.3, 32.4, "concrete", 0.4),
            (32.4, 33.2, "rim", 0.65),
        ]:
            wall(mat, rim(a, offset), rim(b, offset), low, high, 5)
        p = rim(a, 0.7)
        box("stone", p + up * 15.5, 1.3, 0.72, 31, a, 4)
        if i % 2 == 0:
            box("steel", p + up * 4.75, 6.6, 1, 0.36, a)
        for h in (10, 14.2, 18.7, 23.8):
            wall("steel", rim(a, 0.18), rim(b, 0.18), h, h + 0.18)
        for h in (2, 4, 6):
            quad(
                "navy",
                rim(a, h) + up * 5.2,
                rim(b, h) + up * 5.2,
                rim(b, h + 1.9) + up * 5.2,
                rim(a, h + 1.9) + up * 5.2,
            )
        wall("rim", rim(a, 7.9), rim(b, 7.9), 4.7, 5.2)
        for j in range(4):
            p1 = rim(a + (b - a) * (j + 0.5) / 4, 0.16)
            box("steel", p1 + up * 13.8, 0.17, 0.09, 9.8, a)
            box("steel", p1 + up * 2.4, 0.17, 0.09, 4.8, a)
        if i % 2:
            c = rim(a, 6.25)
            tube("steel", c, c + up * 5.23, 0.19, 12)
            tube(
                "steel", c + up * 3.4, c + up * 5.2 + radial(a + tau / 4) * 1.85, 0.1, 8
            )
            tube(
                "steel", c + up * 3.4, c + up * 5.2 - radial(a + tau / 4) * 1.85, 0.1, 8
            )
        for j in range(3):
            v = a + (b - a) * (j + 0.5) / 3
            p1, tan = rim(v, 0.22), radial(v + tau / 4)
            wall("door", p1 - tan * 1.17, p1 + tan * 1.17, 0.04, 2.8, fit=True)
            for sign in [-1, 1]:
                handle = p1 + tan * sign * 0.13 + radial(v) * 0.067
                tube("rim", handle + up * 0.8, handle + up * 1.49, 0.027, 6)
    for key in [1104121988, 1104121989, 1104121990]:
        pts = footprint(key)
        extrude(pts, "concrete", 21)
        for a, b in zip(pts, pts[1:] + pts[:1]):
            if (a - b).length > 8:
                v = (b - a).normalized()
                for h in [3.5, 8.5, 13.5, 18.5]:
                    wall("vent", a + v, b - v, h, h + 1.4, 2)
        if key == 1104121990:
            # the two straight south bays face the bremner bend. follow the
            # surveyed footprint, leaving the canopy and louvers uncovered.
            for i in (7, 5):
                a, b = pts[i], pts[i - 1]
                along = (b - a).normalized()
                out = along.cross(up)
                left, right = a + along * 0.8, b - along * 0.8
                for height in (2.65, 7.67, 12.68, 17.65):
                    tube("steel", left + up * height, right + up * height, 0.12, 8)
                for n in range(5):
                    base = left.lerp(right, n / 4) + out * 0.13
                    tube("rim", base, base + up * 20.8, 0.11, 8)
                wall(
                    "stadiumstrip",
                    left + out * 0.31,
                    right + out * 0.31,
                    5.0,
                    8.1,
                    fit=True,
                )
                for n in range(4):
                    begin = left.lerp(right, (n + 0.09) / 4) + out * 0.3
                    end = left.lerp(right, (n + 0.91) / 4) + out * 0.3
                    wall("pennant", begin, end, 8.8, 19.5, fit=True)
                    for h in (8.78, 19.52):
                        tube("steel", begin + up * h, end + up * h, 0.075, 6)
    for a in [-0.23, 0.72, 1.47]:
        for j in range(18):
            start, end = j / 18, (j + 1) / 18
            v1, v2 = (
                rim(a + (start - 0.5) * 0.348, 1.6),
                rim(a + (end - 0.5) * 0.348, 1.6),
            )
            quad(
                "rogers",
                v1 + up * 26.5,
                v2 + up * 26.5,
                v2 + up * 32,
                v1 + up * 32,
                uv=[(start, 0), (end, 0), (end, 1), (start, 1)],
            )
            for h in (26.44, 32.06):
                tube("steel", v1 + up * h, v2 + up * h, 0.075, 4)
    for i, a in enumerate([1.1, 0.72, 0.33, -0.09, -0.46]):
        p = rim(a, 2.1)
        t = radial(a + tau / 4)
        wall("gate" + str(5 + i), p - t * 5.7, p + t * 5.7, 5.7, 8.2, fit=True)


# first storeys are a single connected shell. on top, the individual wings
# start at its roof to avoid drawing overlapping coplanar faces.
landmark_bases = {
    198500761: ("city_hall", 8),
    4942687: ("museum", 6),
    15089986: ("legislature", 20),
    330718925: ("convocation", 6.5),
    300884214: ("gooderham", 18),
    24626769: ("market", 19),
    177879879: ("royal_york", 25),
    43417400: ("commerce_north", 32),
    35154281: ("st_james", 4),
}


def masonry_faces(shape):
    # merge survey nodes on a straight wall before spacing bays along it.
    ring = shape.simplify(0.16).exterior
    for start, end in itertools.pairwise(ring.coords):
        a, b = point(start), point(end)
        length = (b - a).length
        if length < 4.5:
            continue
        axis = (b - a) / length
        out = axis.cross(up) if ring.is_ccw else up.cross(axis)
        yield a, axis, out, length


def stone_course(shape, top, depth=0.32):
    # carry the moulding continuously around corners and projecting wings.
    outer = shape.buffer(depth, join_style="mitre")
    lip = outer.difference(shape)
    edges("concrete", outer, top - 0.42, top)
    surface("concrete", lip, top)
    surface("stone", lip, top - 0.42)


def lancet(centre, axis, out, width, bottom, top):
    # a pair of curved shoulders meet at a pointed head above a stone mullion.
    sill = centre + out * 0.19
    half = axis * (width / 2)
    spring = top - width * 0.92
    for side in (-1, 1):
        a = sill + half * side
        b = sill + half * (side * 0.72)
        quad(
            "glass",
            point(a, bottom),
            point(b, bottom),
            point(b, top - width * 0.4),
            point(a, spring),
        )
        quad(
            "glass",
            point(b, bottom),
            point(sill, bottom),
            point(sill, top),
            point(b, top - width * 0.4),
        )
    mid = sill + out * 0.06
    wall("concrete", mid - axis * 0.07, mid + axis * 0.07, bottom, top - 0.1, 3)
    wall("stone", mid - half, mid + half, bottom - 0.2, bottom, 3)


def cathedral_clock(shape):
    for h in (19.4, 32, 39, 47):
        stone_course(shape, h)
    for a, axis, out, width in masonry_faces(shape):
        mid = a + axis * (width / 2)
        for side in (-1, 1):
            bay = mid + axis * (side * 1.28)
            lancet(bay, axis, out, 1.85, 21, 30.6)
            lancet(bay, axis, out, 1.85, 40, 45.8)
        dial = mid + out * 0.21 + up * 35.5
        right = up.cross(out)
        rim = [
            right * math.sin(tau * i / 24) + up * math.cos(tau * i / 24)
            for i in range(25)
        ]
        for i, (u, v) in enumerate(itertools.pairwise(rim)):
            p, q = dial + u * 2.04, dial + v * 2.04
            quad("bronze", p, q, dial + v * 2.32, dial + u * 2.32)
            batches["dark"].append(((dial, p, q), [(0, 0), (1, 0), (0, 1)]))
            if i % 2 == 0:
                origin = dial + out * 0.06
                tube("ivory", origin + u * 1.6, origin + u * 1.94, 0.08, 4)
        origin = dial + out * 0.13
        for i, length in [(20, 1.12), (4, 1.54)]:
            tube("ivory", origin, origin + rim[i] * length, 0.1, 4)


def masonry_windows(shape, low, high, spacing):
    # fit whole rows to the setbacks so a cornice never cuts through a window.
    floors = max(1, round((high - low) / 3.65))
    for start, end in itertools.pairwise(shape.exterior.coords):
        a, b = point(start), point(end)
        length = (b - a).length
        if length < 1.95:
            wall("limestone", a, b, low, high, 4)
            continue
        u, v = max(1, round(length / spacing)) / 8, floors / 8
        quad(
            "masonry",
            point(a, low),
            point(b, low),
            point(b, high),
            point(a, high),
            uv=[(0, 0), (u, 0), (u, v), (0, v)],
        )


def landmark_frontage(name, shape, h):
    if name == "st_james":
        edges("buffstone", shape, 0, h, 5)
        surface("stone", shape, h)
        stone_course(shape, 1.1, 0.21)
        for a, axis, out, width in masonry_faces(shape):
            # the small north annex sits below the aisle windows.
            if (a + axis * (width / 2)).x < -1108:
                continue
            count = max(1, round(width / 4.7))
            for i in range(count):
                centre = a + axis * ((i + 0.5) * width / count)
                lancet(centre, axis, out, 2.28, 2.3, 9.7)
                if i:
                    pier = a + axis * (i * width / count) + out * 0.25
                    box(
                        "buffstone",
                        pier + up * 5,
                        0.72,
                        0.88,
                        10,
                        math.atan2(axis.y, axis.x),
                        4,
                    )
        # the south porch faces king street, between the two stone gables.
        out = radial(math.radians(16))
        axis = up.cross(out)
        entrance = point((-1057.68, 1421.13)) + out * 0.2
        lancet(entrance, axis, out, 4.1, 0.1, 8.2)
        mid = entrance + out * 0.28
        wall("wood", mid - axis * 1.88, mid + axis * 1.88, 0.1, 4.3, 3)
        return

    # cut stone at street level, punched windows above the entrance cornice.
    edges("concrete", shape, 0, 8)
    masonry_windows(shape, 8, h, 3.3)
    surface("roof", shape, h)
    for height in (1.1, 8, h):
        stone_course(shape, height)
    for a, axis, out, width in masonry_faces(shape):
        count = max(1, round(width / 4.3))
        for i in range(count):
            mid = a + axis * ((i + 0.5) * width / count) + out * 0.19
            span = axis * (0.33 * width / count)
            wall("glass", mid - span, mid + span, 0.6, 7.2)
            for z in (4.4, 6.4):
                front = mid + out * 0.06
                wall("bronze", front - span, front + span, z, z + 0.14)
    if name == "royal_york":
        # centre the marquee on the mapped front street entrance.
        angle = math.radians(16)
        out = radial(angle)
        canopy = point((-544, 793.21), 5.4) + out * 1.75
        box("dark", canopy, 4, 20, 0.58, angle)
        box("bronze", canopy + up * 0.32, 4.2, 20.2, 0.17, angle)
        lightbox("royalyork", canopy + out * 2 + up * 0.1, out, 12, 1.35)


def landmark_roofs():
    # the street outline drives ground collision. the individual osm building
    # parts control the skyline, including the two city hall crescents.
    bases = dict(landmark_bases.values())
    for part in city.data.get("details", []):
        footprint = Polygon(part["points"])
        if not footprint.is_valid or footprint.area < 0.1:
            continue
        name = part["landmark"]
        if name == "city_hall":
            # nathan_phillips builds both the towers and the council chamber.
            continue
        low, high = max(part["base"], bases[name]), part["height"]
        if high <= low:
            continue
        roof = part["roof"]
        eaves = max(low, high - part["rise"])
        material = {
            "legislature": "brick",
            "convocation": "stone",
            "market": "brick",
            "gooderham": "brick",
            "st_james": "buffstone",
        }.get(name, "sand")
        if name in ("royal_york", "commerce_north") and high - low < 12:
            material = "concrete"
        if part["material"] == "glass":
            material = "slate"
        if part["material"] == "metal":
            material = "cladding"
        cap = {
            "museum": "rim",
            "legislature": "lift",
            "convocation": "steel",
            "gooderham": "cladding",
            "market": "bronze",
            "st_james": "patina" if roof != "flat" else "stone",
        }.get(name, "roof")
        if part["id"] in (231977103, 306196014):
            cap = "patina"
        elif part["id"] in (946205464, 946205465):
            cap = "buffstone"
        elif part["id"] == 231977104:
            cap = "dark"
        pts = [point(p) for p in part["points"]]
        centre = point(footprint.centroid.coords[0])
        if roof == "skillion":
            # roof direction is the downhill bearing measured clockwise from north.
            slope = radial(-math.radians(part["direction"]))
            along = [p.dot(slope) for p in pts]
            length = max(along) - min(along)
            if length < 0.01:
                continue
            top = [
                p + up * (eaves + (high - eaves) * (s - min(along)) / length)
                for p, s in zip(pts, along)
            ]
            for i, p in enumerate(pts):
                a, b = top[i - 1], top[i]
                quad(material, pts[i - 1] + up * low, p + up * low, b, a, 5)
                if name == "museum" and (b - a).length > 4:
                    tube("glass", a, b, 0.27, 4)
            points = np.array(part["points"], dtype=np.float64)
            indices = mapbox_earcut.triangulate_float64(
                points, np.array([len(pts)], np.uint32)
            )
            for tri in indices.reshape((-1, 3)):
                batches[cap].append(
                    (tuple(top[i] for i in tri), [(0, 0), (1, 0), (1, 1)])
                )
            continue
        if (
            low < eaves
            and name in ("royal_york", "commerce_north")
            and material == "sand"
        ):
            masonry_windows(
                footprint, low, eaves, 4 if name == "commerce_north" else 3.3
            )
        elif low < eaves:
            edges(
                material,
                footprint,
                low,
                eaves,
                30 if material in ("sand", "slate") else 5,
            )
        if part["id"] == 945326995:
            cathedral_clock(footprint)
        elif name in ("royal_york", "commerce_north"):
            stone_course(footprint, eaves)
            if part["id"] == 231977103:
                for a, axis, out, length in masonry_faces(footprint):
                    if out.x > 0.9:
                        lightbox(
                            "royalyork",
                            a + axis * (length / 2) + out * 0.4 + up * 97.3,
                            out,
                            25.2,
                            2.8,
                        )
            if name == "commerce_north":
                # art deco piers extend up each tier, stopping at the setbacks.
                for a, axis, out, length in masonry_faces(footprint):
                    count = max(1, round(length / 4))
                    for i in range(count + 1):
                        p = a + axis * (i * length / count) + out * 0.09
                        box(
                            "concrete",
                            p + up * ((low + eaves) / 2),
                            0.67,
                            0.6,
                            eaves - low,
                            math.atan2(axis.y, axis.x),
                            4,
                        )
                    if part["id"] == 306196016:
                        for i in range(count):
                            p = a + axis * ((i + 0.5) * length / count) + out * 0.2
                            span = axis * 1.2
                            wall("dark", p - span, p + span, low + 1, eaves - 2)
        if roof == "dome":
            radius = math.sqrt(footprint.area / math.pi)
            rise = high - eaves
            revolved(
                centre,
                [
                    (eaves + rise * math.sin(a), radius * math.cos(a), cap)
                    for a in [i * math.pi / 16 for i in range(9)]
                ],
                32,
            )
        elif roof == "pyramidal":
            peak = centre + up * high
            for i, p in enumerate(pts):
                batches[cap].append(
                    (
                        (pts[i - 1] + up * eaves, p + up * eaves, peak),
                        [(0, 0), (1, 0), (0.5, 1)],
                    )
                )
        elif roof in ("gabled", "hipped"):
            a, b, c = [
                point(p)
                for p in footprint.minimum_rotated_rectangle.exterior.coords[:3]
            ]
            u, v = b - a, c - b
            if u.length < v.length:
                u, v = v, u
            if part["id"] == 945326994:
                # the porch has its gable facing the street, over the wide side.
                u, v = v, u
            ridge = centre + up * high
            half = u / 2
            if roof == "hipped":
                # equal pitch on all four slopes shortens the ridge at each end.
                half = u.normalized() * ((u.length - v.length) / 2)
            for side in (-1, 1):
                edge = centre + up * eaves + v * (side * 0.5)
                quad(cap, edge - u / 2, edge + u / 2, ridge + half, ridge - half)
                end = centre + u * (side * 0.5)
                batches[cap if roof == "hipped" else material].append(
                    (
                        (
                            end - v / 2 + up * eaves,
                            end + v / 2 + up * eaves,
                            ridge + half * side,
                        ),
                        [(0, 0), (1, 0), (0.5, 1)],
                    )
                )
        else:
            polygon(cap, pts, high)


def district(custom=()):
    profiles = {}
    if city.midtown:
        from nyc.setbacks import towers

        profiles = towers(city.data)
    # a stable per-building palette keeps the view deterministic after extending the map
    for shape, h, key in city.buildings:
        if key in custom or (not city.midtown and key == 4321312):
            continue
        pts = [point(p) for p in shape.exterior.coords[:-1]]
        kind = random.Random(key).choice(
            ["facade", "slate", "balcony", "sand", "slate"]
        )
        central = city.core.intersects(shape)
        # mill street and the former distillery have red masonry street fronts.
        historic = not city.midtown and (
            (h < 21 and -1150 < pts[0].x < -875 and 2340 < pts[0].y < 2710)
            or key in (24626769, 300884214, 15089986)
        )
        if key in (4942687, 330718925, 198500761):
            kind = "sand"
        if key in landmark_bases and city.data.get("details"):
            name, h = landmark_bases[key]
            if name in ("royal_york", "commerce_north", "st_james"):
                landmark_frontage(name, shape, h)
                continue
        if city.midtown:
            kind = city.layout.facade(h, key, kind)
        if key in profiles:
            h = profiles[key][0][1]
            for polygon, top in profiles[key][1:]:
                edges(kind, polygon, h, top, 30)
                surface("stone", polygon, top)
        if h < 6 or historic:
            kind = "brick"
        extrude(pts, kind, h, 5 if kind == "brick" else 30)
        if historic:
            for a, b in zip(pts, pts[1:] + pts[:1]):
                axis = (b - a).normalized()
                out = Vector((axis.y, -axis.x, 0)) * (
                    1 if shape.exterior.is_ccw else -1
                )
                count = int((b - a).length / 3.4)
                for level in range(1, int(h) - 2, 4):
                    for j in range(count):
                        mid = a + (b - a) * ((j + 0.5) / count) + out * 0.12
                        wall(
                            "entryglass",
                            mid - axis * 0.93,
                            mid + axis * 0.93,
                            level,
                            level + 2.34,
                            fit=True,
                        )
                wall("stone", a + out * 0.1, b + out * 0.1, h - 0.45, h)
            continue
        if h < 9 or not city.extent.intersects(shape):
            continue
        centre = point(shape.representative_point().coords[0])
        detail = (
            h > 40
            and (centre - point((0, 0) if city.midtown else (-95, 408))).length < 425
        )
        for a, b in zip(pts, pts[1:] + pts[:1]):
            length = (b - a).length
            if length < 7:
                continue
            n = (b - a).normalized()
            out = Vector((n.y, -n.x, 0))
            if not shape.exterior.is_ccw:
                out = -out
            edge = LineString([a[:2], b[:2]])
            if not central:
                if length > 9 and city.roadway.dwithin(edge, 15):
                    wall("entryglass", a + out * 0.17, b + out * 0.17, 0.3, 4, 5)
                continue
            near_street = city.roadway.dwithin(edge, 26)
            if detail and near_street:
                # projecting slab edges and setbacks on the closest towers
                depth = {"balcony": 1.5, "slate": 0.35, "facade": 0.72, "sand": 0.9}[
                    kind
                ]
                interval = (
                    10 if kind == "slate" else 20 / 3 if kind == "facade" else 10 / 3
                )
                for level in range(3, int(h / interval) + 1):
                    y = level * interval
                    v1, v2 = a + out * depth, b + out * depth
                    wall(
                        "rim" if kind in ("balcony", "sand") else "steel",
                        v1,
                        v2,
                        y - 0.26,
                        y,
                    )
                    quad(
                        "dark",
                        point(a, y - 0.26),
                        point(b, y - 0.26),
                        point(v2, y - 0.26),
                        point(v1, y - 0.26),
                    )
            if near_street:
                for j in range(min(12, int(length / 7))):
                    pos = a + n * (j + 0.3) * 7 + out * 0.31
                    wall("steel", pos - n * 0.2, pos + n * 0.2, 0, 7.5)
                wall("entryglass", a + out * 0.21, b + out * 0.21, 0.3, 7.5, 5)
                quad(
                    "dark",
                    a + up * 6,
                    b + up * 6,
                    b + up * 6 + out * 2,
                    a + up * 6 + out * 2,
                )
                wall("rim", a + out * 2, b + out * 2, 6, 6.4)
        if h > 40 and key not in profiles and (central or h > 85):
            inner = [centre + (p - centre) * 0.54 for p in pts]
            extrude(inner, "stone", h + 5, 4, h)
            for v in pts:
                if detail and (v - centre).length > 12:
                    box("steel", v + up * h * 0.5, 0.38, 0.38, h)
    if city.midtown:
        return
    # roundhouse brickwork and the sand and coaling tower
    pts = footprint(24008403)
    extrude(pts, "brick", 8, 5, roof="dark")
    for a, b in zip(pts, pts[1:] + pts[:1]):
        axis = (b - a).normalized()
        for k in range(int((b - a).length / 4)):
            middle = a + axis * (k + 0.5) * 4
            for side in [-1, 1]:
                p = middle + Vector((axis.y, -axis.x, 0)) * side * 0.12
                wall("entryglass", p - axis * 1.48, p + axis * 1.48, 1.4, 5.6, 3)
        wall("dark", a, b, 8, 8.5)
    extrude(footprint(33296458), "brick", 6, 5)
    centre = point((-72, 398))
    a = -0.55
    u, v = radial(a), radial(a + tau / 4)
    for i in (-1, 1):
        for j in (-1, 1):
            p = centre + u * i * 3.1 + v * j * 6.2
            box("concrete", p + up * 6, 1.1, 1.2, 12, a, 4)
    for z, w, d, h, mat in [
        (11, 8, 14, 2, "stone"),
        (15, 8.2, 14.2, 7, "brick"),
        (19, 9, 15, 1, "rim"),
        (21, 5, 11, 3.5, "brick"),
        (23, 5.8, 11.7, 0.55, "dark"),
    ]:
        box(mat, centre + up * z, w, d, h, a, 4)
    for side in (-1, 1):
        for k in (-1, 0, 1):
            box(
                "vent",
                centre + up * 21 + v * k * 3 + u * 2.53 * side,
                0.12,
                1.9,
                1.6,
                a,
            )
    # ripley's aquarium, folded zinc cladding over sloping glass
    pts = footprint(197447638)
    extrude(pts, "cladding", 12, 5)
    for a, b in zip(pts, pts[1:] + pts[:1]):
        n = (b - a).normalized()
        out = Vector((n.y, -n.x, 0))
        for side in (-1, 1):
            wall("entryglass", a + out * side * 0.2, b + out * side * 0.2, 0.45, 5.6, 5)
            wall("rim", a + out * side * 0.27, b + out * side * 0.27, 5.6, 6)
    a, b = point((-163, 380)), point((-146, 396))
    quad("cladding", a + up * 6, b + up * 6, b + up * 14.5, a + up * 18, 5)
    wall(
        "aquarium",
        a + Vector((0.2, -0.2, 0)),
        b + Vector((0.2, -0.2, 0)),
        8,
        12,
        fit=True,
    )
    for j in range(7):
        base = point((-156 - j * 2.8, 421 + j * 8))
        box("steel", base + up * 4, 1.1, 1.1, 8, 0.26)
    extrude(footprint(34320520), "entryglass", 14, 6)


def lightbox(mat, centre, normal, width, height):
    # face lettering outwards with a recessed frame and a solid back
    normal = normal.normalized()
    across = up.cross(normal)
    angle = math.atan2(across.y, across.x)
    box("dark", centre, width + 0.24, 0.32, height + 0.24, angle)
    a = centre + normal * 0.182
    wall(
        mat,
        a - across * width / 2,
        a + across * width / 2,
        a.z - height / 2,
        a.z + height / 2,
        fit=True,
    )


def queen_bridge():
    # the adlaf bridge transitions from the old, arched department store
    # opening to the rectangular mall entrance with alternating bronze ribs
    b, a = [point(p) for p in city.data["mall"]["bridge"]]
    axis = (b - a).normalized()
    side = up.cross(axis)

    def section(t, angle):
        sine, cosine = math.sin(angle), math.cos(angle)
        w = math.copysign(abs(cosine) ** (0.86 - 0.57 * t), cosine)
        h = math.copysign(abs(sine) ** (0.84 - 0.55 * t), sine)
        twist = 0.55 * math.sin(math.pi * t)
        x = w * 2.52 * math.cos(twist) - h * 2.4 * math.sin(twist)
        y = w * 2.52 * math.sin(twist) + h * 2.4 * math.cos(twist)
        return a.lerp(b, t) + side * x + up * (10.7 + y + t * 0.28)

    for i in range(26):
        t = i / 26
        for j in range(16):
            v, w = tau * j / 16, tau * (j + 1) / 16
            u = t + (0.76 - 0.6 * t) / 26
            for mat, l, r in [("bronze", t, u), ("skylight", u, (i + 1) / 26)]:
                quad(mat, section(l, v), section(l, w), section(r, w), section(r, v))
    for sign in [-1, 1]:
        p = a + side * (1.65 * sign)
        q = b + side * (1.65 * sign)
        tube("bronze", p + up * 9.28, q + up * 9.56, 0.106, 6)
    quad(
        "stone",
        a - side * 1.85 + up * 8.94,
        a + side * 1.85 + up * 8.94,
        b + side * 1.85 + up * 9.22,
        b - side * 1.85 + up * 9.22,
    )


def eaton_centre():
    # the long axis of the mall follows yonge, about seventeen degrees off north
    mall = city.data["mall"]
    origin = point((-1301.68, 987.07))
    north = Vector((-0.957, -0.29, 0)).normalized()
    west = up.cross(north)
    angle = math.atan2(north.y, north.x)

    def at_mall(s, w, h=0):
        return origin + north * s + west * w + up * h

    def showcase(p, n, width, display=None):
        # sill, upper rail and side stiles frame the illuminated display
        tangent = up.cross(n)
        a = math.atan2(tangent.y, tangent.x)
        c = p + n * 0.22
        left, right = c - tangent * width / 2, c + tangent * width / 2
        if display is None:
            wall("mallwindow", left, right, 0.59, 3.64, fit=True)
        else:
            # crop either side of the shop door to frame a single display case.
            tile, side = display
            u = (tile % 4 + (0.64 if side else 0.01)) / 4
            v = 1 - (tile // 4 + 0.955) / 4
            w, h = 0.35 / 4, 0.72 / 4
            quad(
                "shopfront",
                point(left, 0.59),
                point(right, 0.59),
                point(right, 3.64),
                point(left, 3.64),
                uv=[(u, v), (u + w, v), (u + w, v + h), (u, v + h)],
            )
        for h in (0.48, 3.73):
            box("bronze", c + up * h, width + 0.16, 0.19, 0.16, a)
        for sign in (-1, 1):
            box(
                "rim", c + tangent * width * 0.5 * sign + up * 2.1, 0.085, 0.16, 3.25, a
            )

    body = Polygon(mall["outline"])
    edges("entryglass", body, 0, 6.25, 6)
    edges("rim", body, 6.25, 6.53)
    edges("stadiumglass", body, 6.53, 13.5, 8)
    edges("cladding", body, 13.5, 19.6)
    edges("rim", body, 19.6, 20.2)
    # open a light well under the glazed barrel roof
    court = Polygon(
        [at_mall(s, w)[:2] for s, w in ((21, 42), (391, 42), (391, 65), (21, 65))]
    )
    surface("stone", body.difference(court), 20.2)
    surface("path", court, 0.03)
    edges("entryglass", court, 0, 20.2, 8)
    for floor in (5.2, 10.4, 15.6):
        surface("ivory", court.difference(court.buffer(-2.7)), floor)
        edges("steel", court.buffer(-2.7), floor - 0.15, floor + 0.05)
        edges("skylight", court.buffer(-2.7), floor + 0.05, floor + 1.15)

    def vault(s, j, h=0):
        a = math.pi * j / 14
        return at_mall(s, 53.5 + 11.5 * math.cos(a), 20.2 + 10.2 * math.sin(a) + h)

    for j in range(14):
        quad(
            "skylight", vault(21, j), vault(391, j), vault(391, j + 1), vault(21, j + 1)
        )
        quad(
            "steel",
            vault(21, j, -0.1),
            vault(391, j, -0.1),
            vault(391, j, 0.12),
            vault(21, j, 0.12),
        )
        for s in range(21, 392, 8):
            quad(
                "rim",
                vault(s, j, 0.09),
                vault(s + 0.28, j, 0.09),
                vault(s + 0.28, j + 1, 0.09),
                vault(s, j + 1, 0.09),
            )
        for s in (21, 391):
            a, b = vault(s, j), vault(s, j + 1)
            quad("skylight", point(a, 20.1), point(b, 20.1), b, a)
            tube("rim", a, b, 0.16, 5)

    # the three mapped office towers rise independently above the podium
    for tower in mall["towers"]:
        pts = [point(p) for p in tower["points"][:-1]]
        h = tower["height"]
        extrude(pts, "slate" if h == 111 else "facade", h, 31, 20.15)
        centre = sum(pts, Vector()) / len(pts)
        for a, b in zip(pts, pts[1:] + pts[:1]):
            v = (b - a).normalized()
            n = up.cross(v)
            if n.dot(a - centre) < 0:
                n = -n
            wall("steel", a + n * 0.24 - v * 0.09, a + n * 0.24 + v * 0.09, 20.2, h)
            for z in range(24, int(h), 9):
                wall(
                    "rim" if h == 142 else "dark",
                    a + n * 0.18,
                    b + n * 0.18,
                    z,
                    z + 0.32,
                )
        extrude([centre + (p - centre) * 0.72 for p in pts], "steel", h + 3.6, 4, h)

    # metal spandrels and recessed storefront bays follow the real irregular outline
    outline = [point(p) for p in mall["outline"]]
    for a, b in itertools.pairwise(outline):
        v = (b - a).normalized()
        n = up.cross(v) * (-1 if body.exterior.is_ccw else 1)
        distance = (b - a).length
        count = max(1, round(distance / 3.1))
        for j in range(count):
            p = a.lerp(b, j / count) + n * 0.18
            wall("steel", p - v * 0.075, p + v * 0.075, 0.1, 19.62)
        for h in (1.1, 5.35, 10.1, 14.7, 17.9):
            wall("steel", a + n * 0.12, b + n * 0.12, h, h + 0.12)
        if distance > 8:
            if n.dot(-west) > 0.65 or n.dot(-north) > 0.68 or n.dot(north) > 0.74:
                for i in range(4, int(distance) - 2, 10):
                    mid = a + v * i
                    if all((mid - point(xy)).length > 8 for xy in mall["entrances"]):
                        showcase(mid, n, 4.85)
            quad(
                "skylight",
                a + up * 4.8,
                b + up * 4.8,
                b + n * 2.5 + up * 5.2,
                a + n * 2.5 + up * 5.2,
            )
            wall("rim", a + n * 2.5, b + n * 2.5, 5.09, 5.28)
            for j in range(count):
                p = a.lerp(b, j / count)
                tube("steel", p + up * 6.1, p + n * 2.5 + up * 5.2, 0.048, 4)

    # street-level bank of doors at each of the six mapped mall entrances
    for xy in mall["entrances"]:
        p = point(xy)
        s, w = (p - origin).dot(north), (p - origin).dot(west)
        normal = -north if s < 40 or 30 < w < 50 else west if w > 70 else -west
        tangent = up.cross(normal)
        a = math.atan2(tangent.y, tangent.x)
        count = 6 if s > 400 else 4
        for i in range(count):
            q = p + tangent * (i - (count - 1) / 2) * 1.65 + normal * 0.32
            wall("door", q - tangent * 0.79, q + tangent * 0.79, 0.14, 3.63, fit=True)
            # brass kick plates, stainless lintels and ceiling strip lights
            box("bronze", q + normal * 0.04 + up * 0.245, 1.59, 0.045, 0.17, a)
            box("rim", q + normal * 0.07 + up * 2.57, 1.64, 0.115, 0.078, a)
            box("ivory", q + normal * 0.14 + up * 3.53, 1.48, 0.22, 0.05, a)
            box("steel", q + normal * 0.03 + up * 1.39, 0.035, 0.08, 2.42, a)
            box("steel", q + normal * 0.04 + up * 3.14, 0.042, 0.09, 1.05, a)
            for side in (-1, 1):
                handle = q + tangent * side * 0.12 + normal * 0.08
                tube("rim", handle + up * 0.93, handle + up * 1.65, 0.038, 5)
            box("steel", q + tangent * 0.81 + up * 1.91, 0.08, 0.13, 3.52, a)
        door_width = count * 1.65
        box("stone", p + normal * 0.28 + up * 0.071, door_width + 0.55, 1.42, 0.156, a)
        box("dark", p + normal * 0.18 + up * 4.06, door_width + 0.2, 0.42, 1.04, a)
        for side in [-1, 1]:
            jamb = p + normal * 0.29 + tangent * side * (door_width / 2 + 0.11)
            box("rim", jamb + up * 2.36, 0.19, 0.22, 4.51, a)
            box("ivory", jamb + normal * 0.12 + up * 2.4, 0.038, 0.035, 4.12, a)
        lightbox("eatonentry", p + normal * 0.42 + up * 4.02, normal, 3.95, 0.78)
        if s < 390:
            lightbox("eaton", p + normal * 0.51 + up * 7.45, normal, 13.55, 1.52)
            box("bronze", p + normal * 1.48 + up * 4.77, 9.2, 3.4, 0.32, a)
        if s < 40:
            for j in range(-4, 5):
                base = p + tangent * j * 2.85 + normal * 0.18
                tube("rim", base + up * 13.8, base + up * 20.4, 0.086, 5)

    # sweeping crystal canopy and a curved marquee at the yonge/dundas rotunda
    curve = outline[65:72]
    centre = at_mall(412, 31)
    for j, (a, b) in enumerate(itertools.pairwise(curve)):
        n1, n2 = (a - centre).normalized(), (b - centre).normalized()
        for base, h, rise, mat in [
            (4.9, 0.43, 3.86, "skylight"),
            (11.1, 0.21, 0.92, "rim"),
            (20.2, 0.28, 1.17, "rim"),
        ]:
            c, d = a + n1 * rise, b + n2 * rise
            quad(
                mat,
                a + up * base,
                b + up * base,
                d + up * (base + h),
                c + up * (base + h),
            )
            wall("rim", c, d, base + h - 0.17, base + h + 0.04)
        for k in range(4):
            u = k / 4
            v = a.lerp(b, u)
            axis = (v - centre).normalized()
            tube("steel", v + up * 5, v + axis * 3.86 + up * 5.32, 0.065, 5)
            tube("steel", v + up * 7.3, v + axis * 3.86 + up * 5.32, 0.047, 4)
        if j in [0, 1, 4, 5]:
            showcase(
                (a + b) / 2,
                (n1 + n2).normalized(),
                (b - a).length - 0.36,
                {0: (6, 0), 1: (9, 1), 4: (8, 0), 5: (14, 1)}[j],
            )
        wall("ivory", a + n1 * 3.79, b + n2 * 3.79, 5.095, 5.14)
    import yonge_dundas

    yonge_dundas.build(sys.modules[__name__], city, at_mall, north, west, curve)
    lightbox("eaton", at_mall(437.45, 41, 7.9), north, 26.4, 2.92)
    lightbox("eatoncf", at_mall(10.2, 11.55, 9.1), -north - west, 5.3, 5.3)

    # the older masonry façade across queen frames the bronze skybridge
    displays = [(6, 0), (14, 1), None, (8, 1), (13, 0), (10, 1), (11, 0), None, (9, 0)]
    for i, t in enumerate(range(16, 142, 6)):
        p = at_mall(-9.2, t)
        box("concrete", p + up * 13.1, 0.85, 0.86, 26.2, angle, 4)
        box("stone", p + up * 25.6, 1.05, 1.39, 0.85, angle, 3)
        if t < 136:
            # deep bronze-framed show windows on the department store side.
            showcase(at_mall(-9.05, t + 3), north, 4.84, displays[i % len(displays)])
    for h in (5.1, 8.4, 22.6, 24.5):
        box("stone", at_mall(-9.1, 77.3, h), 1.5, 132, 0.43, angle, 4)
    queen_bridge()


def at(s, offset=0, z=0):
    return point(pose(city.bremner, s, offset, 9)[0], z)


def bearing(s):
    return pose(city.bremner, s, span=9)[1]


def strip(mat, start, end, left, right, z, scale=4, drop=0):
    # shared positions between adjacent strips prevent cracks around the bends
    a = start
    while a < end:
        b = min(a + 2, end)
        quad(
            mat,
            at(a, left, z),
            at(a, right, z + drop),
            at(b, right, z + drop),
            at(b, left, z),
            uv=[
                (left / scale, a / scale),
                (right / scale, a / scale),
                (right / scale, b / scale),
                (left / scale, b / scale),
            ],
        )
        a = b


tram_tracks = MultiLineString(
    [line for kind, line in city.data.get("rails", []) if kind == "tram"]
)


def track_clear(p):
    return not tram_tracks.dwithin(Point(p[0], p[1]), 1.95)


def lamp(p, angle, side, detailed=False):
    if not city.clear(p, 0.28) or not track_clear(p):
        return
    city.prop("lamp", p, angle, side, detailed)


signal_sites = []


def signals(base, angle, street):
    if not city.clear(base, 0.3) or not track_clear(base):
        return
    detailed = (-245 < base.x < 95 and -60 < base.y < 640) or (
        abs(base.y - 910) <= 120 and -1785 < base.x < -1230
    )
    if not city.midtown:
        signal_sites.append((base, angle, street, detailed))
        return

    # other city exports use their own street label materials.
    add_obstacle(base, 0.2)
    across = -radial(angle)
    forward = radial(angle + tau / 4)
    if not detailed:
        tube("steel", base, base + up * 7.45, 0.145, 5, 0.08)
        tube("steel", base + up * 7.18, base + up * 7.1 + across * 7.3, 0.11, 4, 0.065)
        p = base + across * 6.6 + up * 6.25 - forward * 0.22
        box("dark", p, 0.74, 0.26, 1.69, angle)
        box("amber", p - forward * 0.16, 0.43, 0.12, 1.33, angle)
        c = p - up * 0.43 - forward * 0.25
        tube("green", c, c - forward * 0.01, 0.15, 6, 0.002)
        p = base - forward * 0.25
        u = radial(angle)
        box("steel", p + forward * 0.043 + up * 5.92, 2.81, 0.065, 0.65, angle)
        wall(street, p - u * 1.38, p + u * 1.38, 5.62, 6.22, fit=True)
        return
    tube("steel", base, base + up * 7.45, 0.145, 10, 0.08)
    tube("steel", base + up * 6.1, base + up * 7.18 + across * 4.5, 0.075)
    tube("steel", base + up * 7.32, base + up * 7.1 + across * 7.3, 0.11, 10, 0.065)
    for d, h in [(0, 4.6), (6.6, 6.25)]:
        p = base + across * d + up * h - forward * 0.22
        box("dark", p, 0.74, 0.26, 1.69, angle)
        box("amber", p - forward * 0.16, 0.43, 0.12, 1.33, angle)
        for j in range(3):
            c = p + up * (0.43 - j * 0.43) - forward * 0.24
            tube("dark", c, c - forward * 0.18, 0.194, 8)
            tube(
                "green" if j == 2 else "dark",
                c - forward * 0.18,
                c - forward * 0.19,
                0.149,
                8,
                0.002,
            )
    p = base - forward * 0.25
    u = radial(angle)
    # solid aluminium panel behind the face prevents mirror lettering from the back
    box("steel", p + forward * 0.043 + up * 5.92, 2.81, 0.065, 0.65, angle)
    wall(street, p - u * 1.38, p + u * 1.38, 5.62, 6.22, fit=True)


def promenade():
    def curb(s):
        return 5 + max(
            max(0, min(2.55, (s - a) * 0.72, (b - s) * 0.72)) for a, b in city.bays
        )

    for s in city.parking:
        for offset in [5.15, 7.27]:
            strip("white", s - 2.88, s - 2.8, offset - 0.08, offset + 0.08, 0.018)

    # recover the low, mountable traffic islands between the divided lanes
    for poly in parts(city.roadway):
        for ring in poly.interiors:
            p = Polygon(ring)
            if p.area < 35 or p.area / p.length > 1.8:
                continue
            island = p.buffer(-0.36, quad_segs=2).buffer(0.25, quad_segs=2)
            surface("path", island, 0.125, 2.5)
            edges("stone", island, 0, 0.125)
            surface("rim", island.difference(island.buffer(-0.15)), 0.129)
    # inset amber reflectors trace the centre curb without obstructing the driving lane
    for s in range(154, 310, 6):
        p = at(s, -5.45, 0.144)
        if not city.roadway.dwithin(Point(p[:2]), 0.24):
            box("amber", p, 0.11, 0.25, 0.046, bearing(s))
    for s in range(30, 581, 31):
        right = 270 if s == 278 else s
        lamp(at(right, curb(right) + 1.05), bearing(right), 1, True)
        lamp(at(s + 7, -18 if s < 346 else -6.1), bearing(s + 7), -1, True)
    for s in range(50, 580, 24):
        p = at(s, 4.57, 0.025)
        box("drain", p, 0.57, 0.86, 0.021, bearing(s))
        for k in range(8):
            box(
                "steel",
                at(s + k * 0.1 - 0.35, 4.57, 0.039),
                0.55,
                0.025,
                0.014,
                bearing(s),
            )
    for s in range(362, 542, 5):
        p = at(s, -5.83, 0.16)
        if not city.clear(p, 0.16):
            continue
        city.prop("bollard", p, bearing(s))
    for s in (223, 259, 287, 324, 390, 423, 459, 502, 553):
        p = at(s, curb(s) + 0.7, 0.15)
        if not city.clear(p, 0.12):
            continue
        city.prop("parking", p, bearing(s))
    for s in [203, 219, 267, 322, 338, 377, 422, 446, 471, 520, 566]:
        # slatted timber benches and waste bins
        angle = bearing(s)
        v = radial(angle)
        t = radial(angle + tau / 4)
        p = at(s, 9.38, 0.15)
        if not city.clear(p, 0.65):
            continue
        for k in (-0.58, 0, 0.58):
            add_obstacle(p + t * k, 0.38)
        for j in range(5):
            box("wood", p + v * (j - 2) * 0.107 + up * 0.462, 0.098, 1.92, 0.062, angle)
        for j in range(3):
            box(
                "wood",
                p + v * (0.22 + j * 0.022) + up * (0.64 + j * 0.12),
                0.06,
                1.92,
                0.104,
                angle,
            )
        for side in [-1, 1]:
            q = p + t * side * 0.7
            box("dark", q + up * 0.213, 0.44, 0.064, 0.42, angle)
            tube("dark", q + up * 0.37 + v * 0.17, q + up * 0.96 + v * 0.27, 0.029)
            box("dark", q + up * 0.65, 0.47, 0.045, 0.05, angle)
            tube("dark", q + up * 0.4 - v * 0.21, q + up * 0.65 - v * 0.21, 0.029)
        p = at(s + 2.2, 8.8, 0.15)
        if not city.clear(p, 0.52):
            continue
        add_obstacle(p, 0.5)
        box("dark", p + up * 0.51, 0.57, 0.95, 1.02, angle)
        box("steel", p + up * 1.04, 0.61, 1, 0.065, angle)
        for side in [-1, 1]:
            q = p - v * 0.293 + t * side * 0.226
            box(
                "steel" if side == -1 else "navy",
                q + up * 0.84,
                0.026,
                0.39,
                0.24,
                angle,
            )
            box("dark", q - v * 0.02 + up * 0.84, 0.026, 0.31, 0.15, angle)
    for s in [246, 266, 282, 299, 318, 334, 382, 401, 418, 439, 462, 485]:
        offset = -20 if s < 350 else -10.8
        angle = bearing(s)
        v = radial(angle)
        t = radial(angle + tau / 4)
        p = at(s, offset, 0.15)
        if not city.clear(p, 0.9):
            continue
        for k in (-1.15, 0, 1.15):
            add_obstacle(p + t * k, 0.65)
        box("concrete", p + up * 0.33, 1.1, 3.7, 0.66, angle, 3)
        box("stone", p + up * 0.685, 1.18, 3.76, 0.065, angle)
        box("grass", p + up * 0.74, 0.94, 3.5, 0.09, angle)
        for i in range(19):
            q = p + t * rng.uniform(-1.6, 1.6) + v * rng.uniform(-0.4, 0.4) + up * 0.78
            r = rng.uniform(0.17, 0.31)
            q.z += rng.uniform(0, 0.16)
            revolved(
                q,
                [
                    (-0.08, r * 0.5, "hedge"),
                    (0, r, "hedge"),
                    (r * 0.6, r * 0.85, "hedge"),
                    (r, 0.01, "hedge"),
                ],
                6,
            )
    # metal fencing on the park side
    for s in range(378, 550, 3):
        p = at(s, 10)
        for k in (0, 1, 2):
            add_obstacle(at(s + k, 10), 0.1)
        tube("dark", p, p + up * 1.14, 0.053, 6)
        for h in [0.28, 1.07]:
            tube("dark", p + up * h, at(s + 3, 10, h), 0.041, 6)
        for i in range(1, 15):
            p = at(s + i * 0.2, 10)
            tube("dark", p + up * 0.25, p + up * 1.08, 0.014, 4)


def export():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name, faces in batches.items():
        mesh = bpy.data.meshes.new(name)
        verts, polys, coords = [], [], []
        # adjacent pavement triangles share positions. keep each loop's uv and
        # face normal so walls and the tops of curbs retain a hard edge.
        shared = {}
        triangles = set()
        for vs, uv in faces:
            if len(vs) == 3:
                indices = []
                for vertex in vs:
                    index = shared.setdefault(tuple(vertex), len(verts))
                    if index == len(verts):
                        verts.append(vertex)
                    indices.append(index)
                # adjoining survey volumes sometimes repeat the same roof.
                # discard duplicate faces before blender validates the mesh.
                face = tuple(sorted(indices))
                if len(set(indices)) < 3 or face in triangles:
                    continue
                triangles.add(face)
                polys.append(indices)
            else:
                polys.append(tuple(range(len(verts), len(verts) + len(vs))))
                verts.extend(vs)
            coords.extend(uv)
        mesh.from_pydata(verts, [], polys)
        layer = mesh.uv_layers.new(name="uv")
        layer.data.foreach_set("uv", np.asarray(coords, dtype=np.float32).ravel())
        faces.clear()
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        if name == "grass":
            obj["trees"] = json.dumps(trees)
            obj["parking"] = json.dumps(
                [[*city.local(p), angle] for p, angle in city.cars]
            )
        bpy.context.collection.objects.link(obj)
        mesh.materials.append(bpy.data.materials.new(name))
    bpy.ops.export_scene.gltf(
        filepath=str(ROOT / "deck" / "bremner.glb"),
        export_format="GLB",
        export_extras=True,
        export_yup=True,
        export_cameras=False,
        export_lights=False,
    )


signs = {
    "Bremner Boulevard": "bremner",
    "Lower Simcoe Street": "simcoe",
    "Rees Street": "rees",
    "Front Street West": "front",
    "Spadina Avenue": "spadina",
    "Lower Spadina Avenue": "spadina",
    "York Street": "york",
    "Queens Quay West": "quay",
    "Blue Jays Way": "bluejays",
    "Lake Shore Boulevard West": "lakeshore",
    "Navy Wharf Court": "navywharf",
    "Harbour Street": "harbour",
    "Yonge Street": "yonge",
    "Bay Street": "bay",
    "University Avenue": "university",
    "Church Street": "church",
    "College Street": "college",
    "Bloor Street West": "bloor",
    "Bathurst Street": "bathurst",
    "Parliament Street": "parliament",
    "Carlton Street": "carlton",
    "Sherbourne Street": "sherbourne",
    "Jarvis Street": "jarvis",
    **{
        f"{n} Street {d}": n.lower()
        for n in (
            "King",
            "Queen",
            "Dundas",
            "Wellington",
            "Richmond",
            "Adelaide",
            "Wellesley",
            "Gerrard",
        )
        for d in ("East", "West")
    },
}


def paint(line, offset, width, mat, height, dashed=False):
    # take the offset once so the two ends of adjoining curve sections coincide
    centre = line.offset_curve(-offset, join_style="bevel") if offset else line
    for piece in parts(centre, LineString):
        lines = [piece]
        if dashed:
            lines = [
                substring(piece, s, s + 3.2)
                for s in range(0, int(piece.length) - 2, 10)
            ]
        for seg in lines:
            for a, b in itertools.pairwise(seg.coords):
                v = (point(b) - point(a)).normalized()
                d = Vector((v.y, -v.x, 0)) * (0.5 * width)
                p, q = point(a, height), point(b, height)
                quad(mat, p - d, p + d, q + d, q - d, 3)


def crosswalk(line, width, one, s, direction, street):
    p, angle = pose(line, s)
    angle += 0 if direction > 0 else math.pi
    across, toward = radial(angle), radial(angle + tau / 4)
    stripes = round(width)
    for i in range(stripes):
        middle = point(p, 0.02) + across * (
            (i + 0.5 - stripes / 2) * (width - 0.3) / stripes
        )
        u, v = across * 0.23, toward * 1.85
        quad("white", middle - u - v, middle + u - v, middle + u + v, middle - u + v, 2)
    if one and direction < 0:
        return
    left, right = (-width / 2 if one else 0) + 0.17, width / 2 - 0.17
    a, b = (point(p, 0.02) + across * x - toward * 3.0 for x in [left, right])
    quad("white", a, b, b + toward * 0.46, a + toward * 0.46)
    if street in signs:
        signals(point(p) + across * (width / 2 + 1.02), angle, signs[street])


def rounded(line):
    # short quadratic corners keep the paint smooth on sparsely sampled bends
    pts = [point(p) for p in line.coords]
    result = [pts[0][:2]]
    for a, b, c in zip(pts, pts[1:], pts[2:]):
        left, right = a - b, c - b
        d = min(6, 0.4 * left.length, 0.4 * right.length)
        if d < 0.5:
            result.append(b[:2])
            continue
        left, right = left.normalized() * d, right.normalized() * d
        result.extend(
            (b + left * (1 - t) ** 2 + right * t * t)[:2] for t in (0, 0.5, 1)
        )
    return LineString([*result, pts[-1][:2]])


def markings(name, width, one, line):
    gaps = []
    for xy in line.coords:
        if xy not in city.junctions:
            continue
        others = city.junctions[xy].copy()
        others.pop(name, None)
        street = max(others, key=others.get)
        centre = line.project(Point(xy))
        radius = others[street] / 2 + 3.4
        gaps.append((centre - radius, centre + radius, street))
    intervals = []
    start = 0
    for i, (a, b, street) in enumerate(gaps):
        prev = gaps[i - 1][1] if i else -10
        next_start = gaps[i + 1][0] if i + 1 < len(gaps) else line.length + 10
        if a >= 3.2 and a - prev > 9:
            crosswalk(line, width, one, a, 1, street)
        if b <= line.length - 3.2 and next_start - b > 9:
            crosswalk(line, width, one, b, -1, street)
        if a - 4.2 > start:
            intervals.append((start, a - 4.2))
        start = max(start, b + 4.2)
    if start < line.length:
        intervals.append((start, line.length))

    for start, end in intervals:
        if end - start < 1.5:
            continue
        part = substring(line, start, end)
        if name == "Bremner Boulevard":
            part = rounded(part)
        for side in [-1, 1]:
            mat = "yellow" if side < 0 and one else "white"
            paint(part, side * (width / 2 - 0.52), 0.105, mat, 0.016)
        if not one:
            for offset in (-0.11, 0.11):
                paint(part, offset, 0.105, "yellow", 0.019)
        lanes = round(width / 3.6) if one else (4 if width > 13 else 2)
        for lane in range(1, lanes):
            if not one and lane * 2 == lanes:
                continue
            paint(part, width * (lane / lanes - 0.5), 0.13, "white", 0.014, True)


def street_end(line, width, s):
    p, angle = pose(line, s)
    if not city.area.boundary.dwithin(Point(p), 0.02):
        return
    # construction markers at exits give the player a reason to turn
    u, v = radial(angle), radial(angle + tau / 4)
    centre = point(p) + v * (0.45 if s == 0 else -0.45)
    count = max(2, round(width / 2))
    for i in range(count):
        q = centre + u * ((i + 0.5 - count / 2) * width / count)
        box("concrete", q + up * 0.23, width / count - 0.04, 0.62, 0.46, angle)
        box(
            "ivory" if i % 2 else "red",
            q + up * 0.71,
            width / count - 0.04,
            0.27,
            0.5,
            angle,
        )
        if i % 2 == 0:
            tube("amber", q + up * 0.96, q + up * 1.15, 0.105)


def streets():
    if city.midtown:
        signs.update({name: "nyroad_" + name for name, *_ in city.roads})
    road = city.asphalt
    surface("asphalt", road, 0, 8.2)
    surface("path", city.walk, 0.145, 3)
    edges("stone", road, -0.08, 0.145)
    surface("gutter", road.difference(road.buffer(-0.32, quad_segs=1)), 0.008, 1.6)
    surface("rim", road.buffer(0.105, quad_segs=1).difference(road), 0.149)
    for name, width, one, line in city.roads:
        markings(name, width, one, line)
        street_end(line, width, 0)
        street_end(line, width, line.length)
        for s in range(20, int(line.length) - 8, 35):
            if name == "Bremner Boulevard" and city.bremner.dwithin(
                line.interpolate(s), 20
            ):
                continue
            side = 1 if one or (s // 35) % 2 else -1
            p, angle = pose(line, s, side * (width / 2 + 1.08))
            if not city.near_crossing(Point(p), 14):
                lamp(point(p), angle, side)
        for side in [-1, 1]:
            if one and side < 0:
                continue
            # expansion joints along each run of sidewalk, stopping at the crossing
            spacing = 5 if name in ("Yonge Street", "Bremner Boulevard") else 10
            for s in range(spacing, int(line.length), spacing):
                p, angle = pose(line, s, side * (width / 2 + 0.15))
                q = point(p, 0.152)
                axis = radial(angle) * side
                end = q + axis * 4.6
                if city.walk.contains(LineString([p, end[:2]])):
                    t = radial(angle + tau / 4) * 0.021
                    quad("seam", q, q + t, end + t, end)


def waterfront():
    # the street base must end where the shore survey ends. beyond it the
    # regional map already supplies land, open water and the toronto islands.
    ground = rectangle(-4800, city.shore[0][1], 2100, city.shore[-1][1])
    surface("path", ground.difference(city.lake), -0.055, 3.5)
    surface("lake", ground.intersection(city.lake), -1.22)
    quay = LineString(city.shore).intersection(city.extent.buffer(60))
    surface("stone", quay.buffer(1.1, quad_segs=2), 0.067)
    for line in parts(quay, LineString):
        for a, b in itertools.pairwise(line.coords):
            wall("concrete", a, b, -1.25, 0.08)
        for s in range(8, int(line.length), 9):
            p = point(line.interpolate(s).coords[0])
            if city.area.contains(Point(p[:2])) and not city.roadway.dwithin(
                Point(p[:2]), 6
            ):
                tube("dark", p, p + up * 0.72, 0.16)
                tube("steel", p + up * 0.72, p + up * 0.84, 0.2)
                add_obstacle(p, 0.2)
    docks = union_all(
        [LineString(p).buffer(0.72, cap_style="flat") for p in city.data["piers"]]
    )
    surface("wood", docks, -0.39, 4)
    edges("dark", docks, -0.87, -0.39)
    for line in city.data["piers"]:
        for p in (line[0], line[-1]):
            tube("wood", point(p, -1.25), point(p, 0.18), 0.15, 6)

    surface("grass", city.parks.difference(city.asphalt), 0.009, 6)
    paths = union_all(
        [LineString(p).buffer(1.22, quad_segs=2) for p in city.data["paths"]]
    )
    surface(
        "path",
        paths.intersection(city.parks).difference(city.asphalt).simplify(0.18),
        0.025,
        3,
    )


def parking_lots():
    # orient bays to each surveyed lot and leave its access aisles unstriped
    lots = union_all([Polygon(p).buffer(0) for p in city.data["lots"]])
    lots = (
        lots.intersection(city.area)
        .difference(city.structures)
        .difference(city.asphalt)
    )
    surface("asphalt", lots, 0.006, 5)
    aisles = MultiLineString(city.data["aisles"]).buffer(3.1, quad_segs=2)
    for lot in parts(lots):
        if lot.area < 120:
            continue
        perimeter = lot.minimum_rotated_rectangle.exterior.coords
        a, b, c = [point(p) for p in perimeter[:3]]
        u, v = b - a, c - b
        if u.length < v.length:
            u, v = v, u
        width, depth = u.length, v.length
        u, v = u.normalized(), v.normalized()
        cut = lot.buffer(-0.42).difference(aisles)
        strips = []
        rows = max(1, round(depth / 16.8))
        for row in range(rows):
            for side in [1, -1]:
                if side == -1 and depth < 13:
                    continue
                t = (
                    0.75 + row * depth / rows
                    if side > 0
                    else (row + 1) * depth / rows - 0.75
                )
                for bay in range(1, int(width / 2.67)):
                    p = a + u * bay * 2.67 + v * t
                    strips.append([p[:2], (p + v * side * 5.2)[:2]])
        if strips:
            for mark in parts(MultiLineString(strips).intersection(cut), LineString):
                if mark.length > 2.1:
                    paint(mark, 0, 0.095, "white", 0.022)


def waterfront_details():
    green = union_all([Polygon(p).buffer(0) for p in city.data["gardens"]])
    green = (
        green.intersection(city.extent)
        .difference(city.asphalt)
        .difference(city.structures)
    )
    surface("grass", green.simplify(0.15), 0.016, 5)
    trails = MultiLineString(city.data["trails"]).intersection(city.extent)
    pavement = (
        trails.buffer(1.35, quad_segs=2).difference(city.asphalt).difference(city.lake)
    )
    surface("asphalt", pavement, 0.151, 4)
    edges("gutter", pavement, -0.06, 0.151)
    for track in parts(trails.difference(city.asphalt), LineString):
        paint(track, 0, 0.08, "yellow", 0.157, True)
        for side in (-1, 1):
            paint(track, side * 1.22, 0.08, "white", 0.157)
    platforms = union_all([Polygon(p).buffer(0) for p in city.data["platforms"]])
    platforms = platforms.intersection(city.extent).difference(city.asphalt)
    surface("path", platforms, 0.215, 3)
    edges("stone", platforms, 0.03, 0.215)
    surface("yellow", platforms.difference(platforms.buffer(-0.13)), 0.223)


def railway():
    for kind in ("rail", "tram", "miniature"):
        raw = [p for r, p in city.data["rails"] if r == kind]
        tracks = MultiLineString(raw).intersection(city.extent)
        if kind == "tram":
            # the dedicated streetcar corridor is above the surrounding sidewalk
            bed = tracks.buffer(1.62, quad_segs=2).difference(city.asphalt)
            surface("concrete", bed, 0.153, 2.5)
            edges("stone", bed, -0.055, 0.153)
            # grooved rails set into the street at the ttc's 1,495 mm gauge.
            for track in parts(tracks.intersection(city.asphalt), LineString):
                for side in [-1, 1]:
                    paint(track, side * 0.7475, 0.178, "dark", 0.024)
                    paint(track, side * 0.7475, 0.083, "rim", 0.029)
            for track in parts(tracks.difference(city.asphalt), LineString):
                for side in [-1, 1]:
                    paint(track, side * 0.7475, 0.19, "dark", 0.161)
                    paint(track, side * 0.7475, 0.085, "rim", 0.167)
            continue
        if kind == "rail":
            surface(
                "gutter",
                tracks.buffer(1.8, quad_segs=1).difference(city.asphalt).simplify(0.24),
                0.021,
            )
        # the physical play surface remains level at bridges and crossings
        for track in parts(tracks.difference(city.asphalt), LineString):
            for d in (-1, 1):
                paint(
                    track,
                    (0.19 if kind == "miniature" else 0.73) * d,
                    0.1,
                    "steel",
                    0.05,
                )


def gardiner():
    # keep the elevated expressway distinct from the surface streets below
    decks = line_merge(MultiLineString(city.data["elevated"])).intersection(city.extent)
    shape = decks.buffer(6.9, quad_segs=3).simplify(0.12)
    surface("asphalt", shape, 11.2, 8.2)
    surface("concrete", shape, 9.6)
    edges("concrete", shape, 9.6, 11.2)
    import gardiner as expressway

    expressway.build(sys.modules[__name__], city.data)
    for line in parts(decks, LineString):
        for s in range(12, int(line.length), 32):
            p, angle = pose(line, s)
            box("stone", point(p, 8.9), 13.5, 2.8, 1.4, angle, 3)
            for offset in (-3.9, 3.9):
                q = point(p) + radial(angle) * offset
                if city.clear(q, 1.5):
                    box("concrete", q + up * 4.15, 1.85, 1.95, 8.3, angle, 4)
                    add_obstacle(q, 1.15)
        for d in [-1, 1]:
            paint(line, d * 2.05, 0.16, "white", 11.22, True)
            paint(line, d * 6.15, 0.12, "white", 11.22)


def tree_positions():
    # use mapped trees first, then fill the gaps along the signature promenade
    trees = []
    keep_clear = city.obstacles.copy()
    keep_clear.extend((p["x"], p["z"], 0.2) for p in city.props)
    occupied = defaultdict(list)

    def key(x, z):
        return math.floor(x / 8), math.floor(z / 8)

    for x, z, r in keep_clear:
        occupied[key(x, z)].append((x, z, r + 0.35))

    def plant(p, spacing):
        if not city.clear(p, 0.55) or not track_clear(p):
            return
        x, z = city.local(p)
        a, b = key(x, z)
        for i in range(a - 1, a + 2):
            for j in range(b - 1, b + 2):
                for u, v, r in occupied[(i, j)]:
                    if math.hypot(x - u, z - v) < (r or spacing):
                        return
        occupied[(a, b)].append((x, z, None))
        trees.append([x, z])
        add_obstacle(p, 0.22)

    for p in city.data["trees"]:
        if city.midtown and math.hypot(*p) < 150:
            continue
        plant(p, 3.8)
    if city.midtown:
        city.layout.trees(city, plant)
        return trees
    distillery.trees(plant)
    destinations.trees(plant)
    for s in range(156, 567, 9):
        plant(at(s, 9.1), 5)
    return trees


if city.midtown:
    from nyc import landmarks

    builder = sys.modules[__name__]
    district(landmarks.custom_ids(city.data))
    city.layout.ground(builder, city)
    landmarks.build(builder, city)
    streets()
else:
    import bitondos
    import cn_tower
    import destinations
    import distillery
    import nathan_phillips
    import sankofa
    import skyline
    import storefronts
    import union_station
    import waterfront as harbour

    builder = sys.modules[__name__]
    cn_tower.build(builder)
    stadium()
    district(
        {
            bitondos.SHOP,
            *destinations.CUSTOM,
            union_station.STATION,
            1105572885,
            1105572886,
            366547307,
            25822671,
            *harbour.CUSTOM,
            *distillery.CUSTOM,
            *skyline.CUSTOM,
        }
    )
    distillery.build(builder, city)
    bitondos.build(builder, city)
    destinations.build(builder, city)
    union_station.build(builder, city)
    skyline.build(builder, city)
    storefronts.build(
        builder,
        city,
        exclude=set(landmark_bases) | {
            4321312, 14744491, bitondos.SHOP, *destinations.CUSTOM, *distillery.CUSTOM, *skyline.CUSTOM,
        },
    )
    landmark_roofs()
    nathan_phillips.build(builder, city)
    eaton_centre()
    sankofa.build(builder, city)
    waterfront()
    parking_lots()
    waterfront_details()
    harbour.build(builder, city)
    railway()
    gardiner()
    streets()
    promenade()


# append after the other props to preserve their ids in saved replays.
for base, angle, street, detailed in signal_sites:
    city.prop("signal", base, angle, detailed=detailed, sign=street)

for p, angle in city.cars:
    for d in (-1.27, 0, 1.27):
        add_obstacle(point(p) + radial(angle + tau / 4) * d, 0.99)
trees = tree_positions()
print(f"{len(trees)} trees, {len(city.cars)} parked cars")
city.report()
city.write_map()
export()
