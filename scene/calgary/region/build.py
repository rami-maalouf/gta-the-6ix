# /// script
# requires-python = ">=3.12"
# dependencies = ["shapely==2.2.0", "pyogrio==0.13.0", "pyproj==3.8.0", "numpy==2.5.5"]
# ///
"""build the calgary atlas and its street, rail and airport connections."""

import csv
import gzip
import json
import sys
from itertools import pairwise
from math import atan2, dist, pi
from pathlib import Path

import numpy as np
from buildings import buildings, survey
from coordinates import BOUNDS, local
from shapely import MultiLineString, Point, line_merge

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from campus import SITE, STOPS, campus
from editions.network import connected, flat, road_segments

ROCKIES = "Rockies · Trans-Canada Highway"
FOOTHILLS = "Foothills · Highway 1A"
AIRPORT = "Calgary International"
PLACES = {
    ROCKIES: (51.088727, -114.33586),
    FOOTHILLS: (51.168524, -114.30675),
    "Scotsman’s Hill": (51.0365, -114.04762),
    "Crescent Heights": (51.06057, -114.07005),
    "Nose Hill Park": (51.10241, -114.09858),
    "Calgary Tower": (51.04457, -114.06312),
    "Peace Bridge": (51.05494, -114.07927),
    "Prince’s Island Park": (51.05242, -114.07021),
    "Olympic Plaza": (51.04599, -114.05985),
    "East Village": (51.04655, -114.04992),
    "Scotiabank Saddledome": (51.03729, -114.05228),
    "Stampede Park": (51.03473, -114.0532),
    "Inglewood": (51.03997, -114.02965),
    "Calgary Zoo": (51.04733, -114.02598),
    "Kensington": (51.05276, -114.08542),
    "McMahon Stadium": (51.07022, -114.12149),
    "University of Calgary": (51.07837, -114.12831),
    "Bowness Park": (51.09827, -114.22046),
    "Canada Olympic Park": (51.0804, -114.21504),
    "Tuscany": (51.13452, -114.23568),
    "Calaway Park": (51.08594, -114.35546),
    "Springbank Airport": (51.1058, -114.3709),
    "Mount Royal University": (51.01132, -114.13117),
    "Chinook Centre": (50.99752, -114.07436),
    "Heritage Park": (50.9823, -114.09758),
    "Fish Creek Provincial Park": (50.9344, -114.08455),
    "Saddletowne": (51.12524, -113.94834),
    "CrossIron Mills": (51.20258, -113.99445),
    "Chestermere": (51.05273, -113.82525),
    AIRPORT: (51.13069, -114.00803),
}
TARGETS = {key: local(*p) for key, p in PLACES.items()}


def yyc(cache, places):
    with (cache / "runways.csv").open() as file:
        rows = {
            row["le_ident"]: row
            for row in csv.DictReader(file)
            if row["airport_ident"] == "CYYC" and row["closed"] == "0"
        }
    strips = []
    # begin on runway 29 looking toward the front ranges.
    for key in ("11", "17R", "17L"):
        row = rows[key]
        first, last = ("he", "le") if key == "11" else ("le", "he")
        name = [row[side + "_ident"] for side in (first, last)]
        coords = [
            local(
                float(row[side + "_latitude_deg"]), float(row[side + "_longitude_deg"])
            )
            for side in (first, last)
        ]
        strips.append([*name, *flat(coords), round(float(row["width_ft"]) * 0.3048, 1)])
    return {
        "id": "YYC",
        "name": AIRPORT,
        "access": next(p[1:] for p in places if p[0] == AIRPORT),
        "runways": strips,
    }


def ctrain(cache, rails):
    lines = {
        "2653243": ("CTrain Red Line", "#d52139"),
        "1924533": ("CTrain Blue Line", "#1975ba"),
    }
    relations = json.loads((cache / "metro.json").read_text())
    routes, tracks, elevated = [], [], []
    for relation, (name, color) in lines.items():
        tags, ids = relations[relation]
        segments = [rails[way][1] for way in ids]
        track = line_merge(MultiLineString(segments))
        if track.geom_type != "LineString" or track.length < 24000:
            raise ValueError(f"check disconnected route {tags['name']}")
        tracks.append(track)
        routes.append([name, color, flat(track.simplify(0.9).coords)])
        for way in ids:
            tags, path = rails[way]
            if tags.get("bridge", "no") != "no":
                elevated.append(flat(path))
    stops = []
    for name, x, z in json.loads((cache / "stations.json").read_text()):
        if not any(line.dwithin(Point(x, z), 72) for line in tracks):
            continue
        if not any(name == label and dist((x, z), p) < 180 for label, *p in stops):
            stops.append([name, x, z])
    print("ctrain stations", len(stops), flush=True)
    return {"transit": routes, "stations": stops, "elevated": elevated}


def westbound(roads, places, pin, road):
    # put the car on the westbound carriageway rather than relying on the
    # nearest lane of the divided highway or the direction of the previous trip.
    point = next(p for p in places if p[0] == pin)
    _, x, z = point
    for name, width, layer, one, path in roads:
        if name != road or layer or not one:
            continue
        for i, (a, b) in enumerate(pairwise(zip(path[::2], path[1::2]))):
            if pin == ROCKIES and b == (x, z) and b[1] - a[1] > 450:
                # insert an approach node before the exit ramp separates.
                f = 380 / dist(a, b)
                a = tuple(round(q + f * (p - q), 1) for p, q in zip(a, b))
                path[2 * i + 2 : 2 * i + 2] = a
                point[1:] = a
                x, z = a
            if a == (x, z) and b[1] - z > 50:
                length = dist(a, b)
                dx, dz = (b[0] - x) / length, (b[1] - z) / length
                offset = 1.8
                return [
                    x + dx * 6 - dz * offset,
                    z + dz * 6 + dx * offset,
                    atan2(dx, -dz),
                ]
    raise ValueError("mountain viewpoint has lost its westbound road")


def build(cache):
    roads, rails = [], {}
    with (cache / "features.jsonl").open() as file:
        for row in file:
            ident, tags, path = json.loads(row)
            if "highway" in tags:
                if "name" in tags:
                    tags.setdefault("name:en", tags["name"])
                roads.extend(road_segments(tags, path, BOUNDS, TARGETS))
            if "railway" in tags:
                rails[ident] = tags, path
    # keep regional service-road selection independent of the campus stops.
    roads, places = connected(roads, TARGETS["Calgary Tower"], TARGETS | STOPS)
    print("connected roads", len(roads), flush=True)
    positions = {name: (x, z) for name, x, z in places}

    def downtown(name):
        x, z = positions[name]
        return atan2(-x, z)

    lots = np.concatenate(list(survey(cache / "lidar" / "Buildings_3D.gdb")))
    university = campus(cache, roads, lots)
    # remove generic boxes only after regional sampling, keeping nearby blocks stable.
    regional = [b for b in buildings(lots, roads) if not SITE.contains(Point(b[:2]))]
    # from the university court loop, look along the footbridge into taylor quad.
    x, z = positions["University of Calgary"]
    heading = atan2(-3376.4 - x, z - 4686.4)
    data = {
        "bounds": BOUNDS,
        "roads": roads,
        "places": places,
        "driveStarts": {
            "University of Calgary": [x, z, heading],
            "MacEwan Hall": [-3522.1, 4773.55, -0.14],
            "Olympic Oval": [-3347.8, 4917.4, -2.06],
            "Schulich School of Engineering": [-3747.2, 4591.3, pi],
            "Cascade Hall": [-3188.5, 5134.2, -1.77],
            "University Station": [-3586.5, 4231.9, -1.37],
            ROCKIES: westbound(roads, places, ROCKIES, "Trans-Canada Highway"),
            FOOTHILLS: westbound(roads, places, FOOTHILLS, "Highway 1A"),
        },
        "flyoverHeadings": {
            **{name: pi for name in STOPS},
            ROCKIES: pi,
            FOOTHILLS: pi,
            "Scotsman’s Hill": downtown("Scotsman’s Hill"),
            "Crescent Heights": downtown("Crescent Heights"),
            "Calgary Zoo": downtown("Calgary Zoo"),
            "Nose Hill Park": downtown("Nose Hill Park"),
        },
        "airports": [yyc(cache, places)],
        **ctrain(cache, rails),
        "buildings": regional,
        "campus": dict(university, stops=list(STOPS)),
        "flyoverLead": {name: 2900 for name in STOPS},
        "placeViews": {"University of Calgary": [-3900, 3990, -2980, 5820]},
    }
    raw = json.dumps(
        data, separators=(",", ":"), ensure_ascii=False, allow_nan=False
    ).encode()
    Path(__file__).with_name("world.json.gz").write_bytes(
        gzip.compress(raw, compresslevel=7, mtime=0)
    )


if __name__ == "__main__":
    build(Path(sys.argv[1]))
