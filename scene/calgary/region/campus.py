"""build the main campus from mapped walls, paths, courts and planted areas."""

import json
from math import atan2, cos, sin

import numpy as np
import shapely
from editions.network import flat, number
from shapely import LineString, Point, Polygon, STRtree, get_parts, union_all
from shapely.affinity import rotate

# follow 32 avenue, crowchild, 24 avenue and the edge of university district.
SITE = Polygon(
    [
        (-3832, 5668),
        (-3832, 4530),
        (-3880, 4440),
        (-3720, 4100),
        (-3650, 4065),
        (-3510, 4145),
        (-3390, 4110),
        (-3130, 4120),
        (-3130, 4260),
        (-3043, 4520),
        (-3043, 5510),
        (-3010, 5668),
        (-3300, 5668),
        (-3300, 5420),
        (-3595, 5420),
        (-3595, 5668),
    ]
)
STOPS = {
    "University of Calgary": (-3331.3, 4699.9),
    "MacEwan Hall": (-3541.3, 4753.4),
    "Olympic Oval": (-3343.8, 4915.3),
    "Schulich School of Engineering": (-3740, 4658.3),
    "University Station": (-3643.9, 4239.1),
    "Cascade Hall": (-3204.4, 5146.6),
}
WALKS = {"path": 2.2, "footway": 2.4, "pedestrian": 4, "steps": 2, "cycleway": 3.5}
SHORT = {
    "Energy Environment Experiential Learning Building (EEEL)": "EEEL",
    "Information and Communications Technology (ICT) Building": "ICT",
    "Calgary Centre for Innovative Technology": "CCIT",
    "Taylor Institute for Teaching and Learning": "Taylor Institute",
    "University": "University Station",
}


def rings(p):
    return [flat(list(r.coords)[:-1]) for r in (p.exterior, *p.interiors)]


def blocks(shape, height):
    # rasterise in the building's own axes, then merge equal runs on adjacent
    # scanlines. a single bounding box would seal the quad and residence courts.
    a, b, *_ = shape.oriented_envelope.exterior.coords
    angle = atan2(b[1] - a[1], b[0] - a[0])
    local = rotate(shape, -angle, origin=(0, 0), use_radians=True)
    x0, z0, x1, z1 = local.bounds
    step = 1.0
    x = np.arange(x0 + step / 2, x1, step)
    z = np.arange(z0 + step / 2, z1, step)
    mask = shapely.contains_xy(local, x[None, :], z[:, None])
    active = {}
    for j, row in enumerate([*mask, np.zeros(len(x), dtype=bool)]):
        edges = np.flatnonzero(np.diff(row, prepend=False, append=False))
        runs = {tuple(pair): j for pair in edges.reshape(-1, 2).tolist()}
        for (left, right), start in active.items():
            if (left, right) in runs:
                runs[left, right] = start
                continue
            u = x0 + (left + right) * step / 2
            v = z0 + (start + j) * step / 2
            yield [
                round(u * cos(angle) - v * sin(angle), 2),
                round(u * sin(angle) + v * cos(angle), 2),
                (right - left) * step,
                (j - start) * step,
                height,
                round(angle, 5),
            ]
        active = runs


def surface(t):
    if t.get("leisure") == "pitch":
        return t.get("sport", "field")
    if t.get("amenity") == "parking" and t.get("parking") not in (
        "underground",
        "multi-storey",
    ):
        return "parking"
    if t.get("natural") in ("water", "wetland"):
        return "water"
    if t.get("landuse") == "forest" or t.get("natural") == "wood":
        return "wood"
    if t.get("landuse") in ("grass", "meadow") or t.get("leisure") in (
        "garden",
        "park",
    ):
        return "grass"
    if t.get("highway") == "pedestrian":
        return "plaza"


def campus(cache, roads, survey):
    source = json.loads((cache / "campus.json").read_text())
    detail = {
        "buildings": [],
        "lots": [],
        "paths": [],
        "land": [],
        "trees": [],
        "links": [],
    }
    pavement = []
    planting = []
    for i, (_, width, layer, _, line) in enumerate(roads):
        if layer or not any(
            -4200 < x < -2700 and 3700 < z < 6000 for x, z in zip(line[::2], line[1::2])
        ):
            continue
        road = LineString(zip(line[::2], line[1::2]))
        if road.intersects(SITE):
            if width <= 10 and SITE.contains(road.centroid):
                detail["links"].append(i)
            pavement.append(road.buffer(width / 2 + 1.5))
    streets = union_all(pavement)
    lots = survey[shapely.contains_xy(SITE, survey[:, 0], survey[:, 1])]
    points = STRtree(shapely.points(lots[:, :2]))
    shapes = []
    parts = []
    for t, coords in source["areas"]:
        if not t.get("building:part") and not t.get("building") and not surface(t):
            continue
        g = Polygon(coords[0], coords[1:]).buffer(0)
        for p in get_parts(g):
            if p.area < 6 or not SITE.contains(p.centroid):
                continue
            if t.get("building:part"):
                if t["building:part"] == "yes" and p.area > 70:
                    parts.append((p, t))
            elif t.get("building"):
                if p.area >= 25 and t["building"] != "roof":
                    shapes.append((p, t))
            else:
                for land in get_parts(p.intersection(SITE)):
                    if land.area > 5:
                        if surface(t) in ("wood", "grass"):
                            planting.append((land, surface(t)))
                        detail["land"].append(
                            [surface(t), t.get("name", ""), rings(land.simplify(0.3))]
                        )

    # preserve the overhead links but leave the ground beneath them open.
    solids = []
    for p, t in shapes:
        name = t.get("name", "")
        name = SHORT.get(name, name.removeprefix("University of Calgary "))
        raised = t.get("bridge") == "yes" or t["building"] == "train_station"
        base = max(5.5, number(t, "min_height")) if raised else 0
        h = number(t, "height")
        if not h:
            samples = [
                lots[i, 4]
                for i in points.query(p, predicate="contains")
                if 0.3 * p.area < lots[i, 2] * lots[i, 3] < 2.8 * p.area
            ]
            h = (
                round(float(max(samples)), 1)
                if samples
                else 4 * number(t, "building:levels", 2)
            )
        if raised:
            h = max(h, base + 3.8)
        # retain steps in the skyline where parts divide a mapped footprint.
        sections = []
        for part, tags in parts:
            if not p.contains(part.representative_point()):
                continue
            top = number(tags, "height") or 4 * number(tags, "building:levels")
            if top and part.area < p.area * 1.05:
                sections.append((part, top))
        remaining = p if raised else p.difference(streets)
        pieces = []
        for part, top in sorted(sections, key=lambda s: -s[1]):
            pieces.append((remaining.intersection(part), top))
            remaining = remaining.difference(part)
        pieces.append((remaining, h))
        volumes = []
        for shape, top in pieces:
            for part in get_parts(shapely.set_precision(shape, 0.1)):
                if part.area < 3:
                    continue
                wall = part.simplify(0.22)
                volumes.append([top, rings(wall)])
                if not raised:
                    solids.append(wall)
                    detail["lots"].extend(blocks(wall, top))
        if volumes:
            x, z = p.representative_point().coords[0]
            detail["buildings"].append(
                [name, round(x, 1), round(z, 1), t["building"], base, volumes]
            )

    # stone entrance sign by the university court drop-off.
    detail["entry"] = [-3347.5, 4706, 8.4, 0.94, 2.72, -1.26]
    detail["lots"].append(detail["entry"])
    footprints = union_all(solids)
    open_space = SITE.difference(footprints)
    keep_clear = [streets, footprints.buffer(2)]
    for t, coords in source["lines"]:
        kind = t["highway"]
        if (
            kind not in WALKS
            or t.get("area") == "yes"
            or t.get("indoor") == "yes"
            or t.get("level", "0") != "0"
            or (t.get("bridge") == "yes" and t.get("layer", "0") != "0")
            or t.get("tunnel")
            or t.get("access") in ("no", "private")
        ):
            continue
        width = min(8, max(1.5, number(t, "width", WALKS[kind])))
        for path in get_parts(
            LineString(coords).simplify(0.2).intersection(open_space)
        ):
            if path.length < 1:
                continue
            path = shapely.set_precision(path, 0.1)
            detail["paths"].append([width, flat(path.coords)])
            keep_clear.append(path.buffer(width / 2 + 0.6, quad_segs=2))
    clear = SITE.difference(union_all(keep_clear))
    detail["trees"] = [p for p in source["trees"] if clear.contains(Point(p))]
    # fill mapped groves and the margins of larger lawns. retain open fields,
    # clear paths and the two long sight lines through the quad and swann mall.
    rng = np.random.default_rng(1966)
    trees = detail["trees"]
    pitch = union_all(
        [
            Polygon(zip(r[0][::2], r[0][1::2]))
            for k, _, r in detail["land"]
            if k in ("tennis", "soccer", "field", "field_hockey", "water", "parking")
        ]
    )
    clear = clear.difference(pitch.buffer(2))
    shapely.prepare(clear)
    for land, kind in planting:
        ring = land.buffer(-1.6)
        if ring.is_empty:
            continue
        for _ in range(round(land.area / (38 if kind == "wood" else 210))):
            a, b, c, d = ring.bounds
            x, z = round(rng.uniform(a, c), 1), round(rng.uniform(b, d), 1)
            point = Point(x, z)
            if not ring.contains(point) or not clear.contains(point):
                continue
            if kind == "grass" and land.boundary.distance(point) > 6:
                continue
            if any((x - u) ** 2 + (z - v) ** 2 < 30 for u, v in trees):
                continue
            trees.append([x, z])
    print("campus", {key: len(values) for key, values in detail.items()})
    return detail
