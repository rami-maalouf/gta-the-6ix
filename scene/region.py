# /// script
# requires-python = ">=3.12"
# dependencies = ["osmium==4.2.0", "shapely>=2.1,<3", "pillow>=11", "numpy>=2"]
# ///
"""draw a lightweight flight backdrop directly from the bbbike toronto extract."""

import itertools
import json
import math
import random
import sys
from pathlib import Path

import numpy as np
import osmium
import shapely
from area import BOUNDS
from island_ground import IslandGround
from PIL import Image, ImageDraw, ImageFilter
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import linemerge

root = Path(__file__).resolve().parents[1] / "deck"
north, west = -22000, 33000
step = 8
rng = random.Random(8174)
size = (6144, 4608)
land = Image.new("RGB", size, (107, 123, 93))
ctx = ImageDraw.Draw(land)
alpha = Image.new("L", size, 255)
shore = ImageDraw.Draw(alpha)
green = {
    "forest",
    "wood",
    "park",
    "nature_reserve",
    "golf_course",
    "grass",
    "pitch",
    "wetland",
}
industry = {"industrial", "commercial", "retail"}
roads = {
    "motorway": 4,
    "trunk": 3,
    "primary": 2,
    "secondary": 2,
    "tertiary": 1,
    "motorway_link": 1,
    "rail": 1,
    "residential": 1,
    "trunk_link": 1,
}
airports = [
    Polygon(s["outline"]).buffer(0)
    for s in json.loads((root / "airports.json").read_text())
]
for p in airports:
    shapely.prepare(p)


def local(n):
    return round((43.6407061 - n.lat) * 111100, 1), round(
        (-79.3915229 - n.lon) * 80500, 1
    )


def uv(p):
    return ((west - p[1]) / step, (p[0] - north) / step)


# the islands sit south of downtown, between billy bishop and the eastern gap.
island_ground = IslandGround(uv((0, 3000)), uv((4000, -7000)))


def collect(file):
    # coast ways in the lake relation are often untagged, so resolve them by id.
    coast = {}
    for r in osmium.FileProcessor(file, osmium.osm.RELATION):
        if r.id == 1206310:
            coast = {m.ref: m.role for m in r.members if m.type == "w"}
            break
    lines = {"outer": [], "inner": []}
    paths = []
    structures = []
    mode = osmium.osm.WAY | osmium.osm.NODE
    for w in (
        osmium.FileProcessor(file, mode)
        .with_locations("flex_mem")
        .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
    ):
        if not w.nodes:
            continue
        first = local(w.nodes[0])
        if w.id in coast:
            if -32000 < first[0] < 30500 and -26000 < first[1] < 45000:
                lines[coast[w.id]].append(LineString([local(n) for n in w.nodes]))
            continue
        u, v = uv(first)
        if not (-100 < u < size[0] + 100 and -100 < v < size[1] + 100):
            continue
        t = w.tags
        if island_ground.contains((u, v), margin=40):
            island_ground.collect(w, (uv(local(n)) for n in w.nodes))
        if "building" in t:
            if len(w.nodes) < 4:
                continue
            pts = [local(n) for n in w.nodes]
            x, z = zip(*pts)
            dx, dz = max(x) - min(x), max(z) - min(z)
            if dx * dz < 580 or dx > 500 or dz > 500:
                ctx.point((u, v), rng.choice(["#8c857d", "#90928a", "#676157"]))
                continue
            corners = [uv(p) for p in pts]
            ctx.polygon(corners, rng.choice(["#9c9993", "#8c847a", "#afa99b"]))
            x, z = (min(x) + max(x)) / 2, (min(z) + max(z)) / 2
            if (
                BOUNDS[0] - 40 < x < BOUNDS[2] + 40
                and -BOUNDS[3] - 40 < z < -BOUNDS[1] + 40
            ):
                continue
            if -400 < x < 700 and -3300 < z < 1550:
                continue
            try:
                h = (
                    float(t["height"].split()[0])
                    if "height" in t
                    else float(t.get("building:levels", "0")) * 3.3
                )
            except ValueError:
                h = 0
            if h < 21 and dx * dz < (1700 if abs(z) > 3500 or abs(x) > 5000 else 800):
                continue
            if any(shapely.contains_xy(site, x, z) for site in airports):
                continue
            if not h:
                h = 10 if dx * dz > 5000 else rng.randint(5, 15)
            # fit a rotated block to the longest wall of the footprint.
            a, b = max(itertools.pairwise(pts), key=lambda pair: math.dist(*pair))
            angle = math.atan2(a[1] - b[1], b[0] - a[0])
            s, c = math.sin(angle), math.cos(angle)
            wx, wz = zip(*[(px * c - pz * s, px * s + pz * c) for px, pz in pts])
            structures.append(
                [
                    round(x),
                    round(z),
                    round((max(wx) - min(wx)) * 0.92),
                    round(h),
                    round((max(wz) - min(wz)) * 0.92),
                    round(angle, 3),
                ]
            )
        else:
            way = t.get("highway") or t.get("railway")
            if way in roads and len(w.nodes) > 1:
                paths.append((way, [uv(local(n)) for n in w.nodes]))
                continue
            kind = t.get("natural") or t.get("landuse") or t.get("leisure")
            if kind not in green | industry | {"water"} or len(w.nodes) < 3:
                continue
            pts = [uv(local(n)) for n in w.nodes]
            if kind == "water":
                ctx.polygon(pts, "#285863")
            elif kind in green:
                ctx.polygon(
                    pts, rng.choice(["#4c643e", "#466040", "#617649", "#557246"])
                )
            else:
                ctx.polygon(pts, rng.choice(["#8b877d", "#757572", "#8b8983"]))
    return lines, paths, structures


lines, paths, structures = collect(sys.argv[1])
edges = list(getattr(linemerge(lines["outer"]), "geoms", [])) or [
    linemerge(lines["outer"])
]
main = min(edges, key=lambda l: l.distance(Point(0, 0)))
assert main.length > 42000 and main.distance(Point(0, 0)) < 1000, main.bounds
pts = min([list(main.coords), list(main.coords)[::-1]], key=lambda p: p[0][1])
shore.polygon([uv(p) for p in pts] + [(-600, 6000), (7600, 6000), (7600, -2000)], 0)
islands = [p for p in linemerge(lines["inner"]).geoms if p.is_ring]
for p in islands:
    pts = [uv(q) for q in p.coords]
    shore.polygon(pts, 255)
    if island_ground.contains(pts[0]):
        island_ground.coasts.append(pts)
    # keep the original coastal fringe where the filtered island meets water.
    ctx.polygon(pts, "#597744")
    ctx.line(pts, "#b1a989", width=1)
for way, pts in sorted(paths, key=lambda row: roads[row[0]]):
    w = roads[way]
    ctx.line(
        pts, "#645f60" if way == "rail" else "#827f79" if w == 1 else "#aca394", width=w
    )
    if w > 2:
        ctx.line(pts, "#655f59", width=w - 2)
# leave land underneath the outer two texels of the precise airport mesh.
# filtering the coarse mask right at the fence exposed slivers of lake inland.
for airport in airports:
    inset = airport.buffer(-2 * step)
    for part in shapely.get_parts(inset):
        shore.polygon([uv(p) for p in part.exterior.coords], 0)
shore.rectangle([uv((BOUNDS[0], -BOUNDS[1])), uv((BOUNDS[2], -BOUNDS[3]))], 0)
assert alpha.getpixel(tuple(map(int, uv((2800, 2100))))) == 0
assert alpha.getpixel(tuple(map(int, uv((-3930, 9300))))) == 255

# bake soft contact shading into the ground beneath the regional buildings.
# the flight view extends well beyond the moving street shadow map.
contact = Image.new("L", size)
footprints = ImageDraw.Draw(contact)
for x, z, w, h, d, angle in structures:
    s, c = math.sin(angle), math.cos(angle)
    footprint = [
        uv((x + a * c + b * s, z - a * s + b * c))
        for a, b in ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2))
    ]
    footprints.polygon(footprint, min(130, 72 + round(h)))
land.paste((25, 29, 34), mask=contact.filter(ImageFilter.GaussianBlur(1.1)))
island_ground.paint(land)

# split into two tiles for mobile gpus with smaller texture limits.
for index in range(2):
    box = (3072 * index, 0, 3072 * (index + 1), size[1])
    rgb = np.array(land.crop(box), dtype=np.int16)
    # trade a little random grain for the mapped detail on the eastern tile.
    grain = 6.5 if index == 1 else 7
    jitter = (
        np.random.default_rng(index).normal(0, grain, rgb.shape[:2]).astype(np.int16)
    )
    tex = Image.fromarray(np.clip(rgb + jitter[:, :, None], 0, 255).astype(np.uint8))
    tex.putalpha(alpha.crop(box))
    tex.save(root / f"region-{index}.webp", quality=78, method=4 if index == 1 else 3)
print(
    len(paths),
    "roads",
    len(structures),
    "buildings",
    len(islands),
    "islands",
    main.bounds,
)
(root / "region.json").write_text(
    json.dumps(
        {
            "north": north,
            "west": west,
            "step": step,
            "width": size[0],
            "height": size[1],
            "buildings": structures,
        },
        separators=(",", ":"),
    )
)
