# /// script
# requires-python = ">=3.12"
# dependencies = ["shapely==2.2.0", "numpy==2.5.5"]
# ///
"""verify the packed survey, including both west-facing drives and rail transfers."""

import gzip
import json
import sys
from collections import defaultdict
from itertools import pairwise
from math import cos, dist, pi, sin
from pathlib import Path

import numpy as np
import shapely
from coordinates import BOUNDS, CORE
from shapely import LineString, Point, box

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from editions.network import reach

with gzip.open(Path(__file__).with_name("world.json.gz")) as file:
    world = json.load(file)
assert tuple(world["bounds"]) == BOUNDS
places = {name: (x, z) for name, x, z in world["places"]}
outbound, inbound = defaultdict(list), defaultdict(list)
paths, setbacks = [], []
for name, width, layer, one, path in world["roads"]:
    points = list(zip(path[::2], path[1::2]))
    assert name and 4.5 <= width <= 31 and layer in (-1, 0, 1) and one in (0, 1)
    paths.append(LineString(points))
    setbacks.append(width / 2 + 0.65)
    for a, b in pairwise(points):
        assert a != b
        outbound[a].append(b)
        inbound[b].append(a)
        if not one:
            outbound[b].append(a)
            inbound[a].append(b)
origin = places["Calgary Tower"]
reachable = reach(outbound, origin) & reach(inbound, origin)
assert len(reachable) > 100000 and len(places) >= 30
assert set(places.values()).issubset(reachable)
assert shapely.covered_by(paths, box(*BOUNDS)).all()

# every visible footprint must leave room for the mapped road and both shoulders.
campus = world["campus"]
x, z, w, d, h, angle = np.array(world["buildings"] + campus["lots"]).T
assert len(x) >= 90000 and (h > 55).sum() >= 20
assert np.isfinite([x, z, w, d, h, angle]).all() and min(w.min(), d.min(), h.min()) > 0
u = w[:, None] * np.array([-0.5, 0.5, 0.5, -0.5])
v = d[:, None] * np.array([-0.5, -0.5, 0.5, 0.5])
c, s = np.cos(angle[:, None]), np.sin(angle[:, None])
corners = np.stack((x[:, None] + u * c - v * s, z[:, None] + v * c + u * s), axis=-1)
lots = shapely.polygons(corners)
assert shapely.within(lots, box(*BOUNDS)).all()
assert not shapely.intersects(lots, box(*CORE)).any()
blocked = shapely.STRtree(lots).query(paths, predicate="dwithin", distance=setbacks)
assert blocked.size == 0

# keep the drop-offs on connected pavement and the quad walk clear of walls.
street_index = shapely.STRtree(paths)
obstacles = shapely.STRtree(lots)
for pin in campus["stops"]:
    x0, z0, heading = world["driveStarts"][pin]
    start = Point(x0, z0)
    assert start.distance(Point(places[pin])) < 90
    assert any(
        paths[i].distance(start) <= world["roads"][i][1] / 2 - 1.2
        for i in street_index.query(start, predicate="dwithin", distance=12)
    ), pin
    assert not obstacles.query(start, predicate="dwithin", distance=3).size, pin
a, b, heading = world["driveStarts"]["University of Calgary"]
walk = LineString([(a, b), (a + 93 * sin(heading), b - 93 * cos(heading))])
assert not obstacles.query(walk, predicate="dwithin", distance=2).size
assert walk.distance(Point(-3376.4, 4686.4)) < 0.1

for pin in ("Rockies · Trans-Canada Highway", "Foothills · Highway 1A"):
    a, b, heading = world["driveStarts"][pin]
    assert -cos(heading) > 0.95 and world["flyoverHeadings"][pin] == pi
    road = pin.split(" · ")[1]
    for name, width, layer, one, path in world["roads"]:
        if name != road or layer != 0 or not one:
            continue
        vertices = zip(path[::2], path[1::2])
        end = next((q for p, q in pairwise(vertices) if p == places[pin]), None)
        if end:
            lane = LineString([places[pin], end])
            for t in (0, 45):
                point = Point(a + sin(heading) * t, b - cos(heading) * t)
                assert lane.distance(point) <= width / 2 - 1.2
            break
    else:
        raise AssertionError(f"no connected start at {pin}")

(airport,) = world["airports"]
assert airport["id"] == "YYC" and tuple(airport["access"]) in reachable
assert any(
    name == "Airport Road NE" and path.distance(Point(airport["access"])) < 1
    for (name, *_), path in zip(world["roads"], paths)
)
assert [strip[:2] for strip in airport["runways"]] == [
    ["29", "11"],
    ["17R", "35L"],
    ["17L", "35R"],
]
for _, _, a, b, u, v, width in airport["runways"]:
    assert 2400 < dist((a, b), (u, v)) < 4300 and 60 <= width <= 62

tracks = [LineString(zip(p[::2], p[1::2])) for _, _, p in world["transit"]]
assert len(tracks) == 2 and 58000 < sum(line.length for line in tracks) < 60000
stops = {name: Point(x, z) for name, x, z in world["stations"]}
assert len(stops) == 45
for point in stops.values():
    assert any(line.dwithin(point, 90) for line in tracks)
assert all(line.dwithin(stops["City Hall/Bow Valley College"], 90) for line in tracks)
print(
    len(reachable),
    "round-trip nodes,",
    len(lots),
    "clear lots, both scenic drives, YYC and CTrain passed",
)
