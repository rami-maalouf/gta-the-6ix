"""bake the toronto islands into the flight map without changing its shoreline."""

import itertools
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SCALE = 4
SURFACES = {
    "park": (99, 127, 71),
    "garden": (94, 125, 72),
    "residential": (90, 108, 73),
    "grass": (127, 146, 79),
    "grassland": (139, 149, 83),
    "forest": (54, 85, 55),
    "wood": (52, 83, 54),
    "scrub": (71, 99, 60),
    "wetland": (65, 91, 68),
    "sand": (196, 178, 134),
    "beach": (202, 183, 141),
    "water": (39, 84, 94),
    "pitch": (109, 139, 77),
    "parking": (126, 124, 115),
    "playground": (144, 125, 92),
    "swimming_pool": (61, 129, 146),
    "flowerbed": (116, 98, 65),
    "golf_course": (119, 143, 76),
    "allotments": (96, 109, 64),
}
ROOFS = ("#756b62", "#b3aaa0", "#9e6953", "#86898a", "#5b5650", "#7e7d77")
CANOPY = {"forest": 235, "wood": 235, "garden": 140, "scrub": 140}
PIERS = {"pier", "breakwater", "groyne"}
TRAILS = {"path", "footway", "pedestrian", "steps", "track", "cycleway"}
TAGS = (
    "building",
    "natural",
    "landuse",
    "leisure",
    "amenity",
    "man_made",
    "railway",
    "highway",
)


class IslandGround:
    def __init__(self, northwest, southeast):
        self.left, self.top = map(int, northwest)
        self.right, self.bottom = map(int, southeast)
        self.areas = []
        self.paths = []
        self.roofs = []
        self.coasts = []

    def contains(self, point, margin=0):
        x, y = point
        return (
            self.left - margin <= x <= self.right + margin
            and self.top - margin <= y <= self.bottom + margin
        )

    def project(self, points):
        return [((x - self.left) * SCALE, (y - self.top) * SCALE) for x, y in points]

    def collect(self, way, points):
        # keep a separate list so the regional building survey and its random
        # sequence are independent of these purely visual details.
        key = next((key for key in TAGS if key in way.tags), None)
        if not key or len(way.nodes) < 2:
            return
        kind = way.tags[key]
        if key == "building" and len(way.nodes) >= 3:
            self.roofs.append((self.project(points), way.id))
        elif key == "highway" or kind in PIERS or kind == "tree_row":
            self.paths.append((kind, self.project(points)))
        elif kind in SURFACES and len(way.nodes) >= 3:
            polygon = self.project(points)
            area = abs(
                sum(x * v - y * u for (x, y), (u, v) in itertools.pairwise(polygon))
            )
            self.areas.append((area, kind, polygon, way.id))

    def paint(self, land):
        # draw at two metres per pixel, then filter back into the existing map.
        size = (self.right - self.left, self.bottom - self.top)
        detail = Image.new("RGB", tuple(n * SCALE for n in size), (93, 119, 70))
        canopy = Image.new("L", detail.size)
        mask = Image.new("L", size)
        shore = ImageDraw.Draw(mask)
        ground = ImageDraw.Draw(detail)
        trees = ImageDraw.Draw(canopy)
        for points in self.coasts:
            shore.polygon([(x - self.left, y - self.top) for x, y in points], 255)
            ground.line(self.project(points), "#b9a77e", width=4)

        # draw small clearings, pitches and beaches over larger parks.
        for _, kind, points, seed in sorted(self.areas, reverse=True):
            tint = random.Random(seed).randint(-8, 8)
            ground.polygon(points, tuple(c + tint for c in SURFACES[kind]))
            trees.polygon(points, CANOPY.get(kind, 50))
        for kind, points in self.paths:
            if kind == "tree_row":
                ground.line(points, "#335838", width=3)
                trees.line(points, 235, width=4)
            elif kind in PIERS:
                ground.line(points, "#99897a", width=2)
            elif kind in TRAILS:
                ground.line(
                    points, "#b7ab8a", width=1 if kind in {"path", "steps"} else 2
                )
            else:
                ground.line(points, "#ac9d83", width=4)
                ground.line(points, "#8d8a7e", width=2)

        shadow = Image.new("L", detail.size)
        footprints = ImageDraw.Draw(shadow)
        for points, _ in self.roofs:
            footprints.polygon(points, 155)
        detail.paste((27, 39, 37), mask=shadow.filter(ImageFilter.GaussianBlur(2.3)))
        for points, seed in self.roofs:
            ground.polygon(points, random.Random(seed).choice(ROOFS))

        # vary canopy tones in clusters, with quieter grain on open grass.
        rng = np.random.default_rng(606)

        def tones(span):
            grid = rng.normal(0, 1, (size[1] // span, size[0] // span)).astype(
                np.float32
            )
            return np.asarray(
                Image.fromarray(grid).resize(size, Image.Resampling.BICUBIC)
            )

        cover = (
            np.asarray(canopy.resize(size, Image.Resampling.BILINEAR), dtype=np.float32)
            / 255
        )
        variation = (
            tones(15) * 5
            + tones(5) * 6
            + tones(2) * (5 + 9 * cover)
            + tones(1) * (4 + 6 * cover)
        )
        rgb = np.asarray(
            detail.resize(size, Image.Resampling.LANCZOS), dtype=np.float32
        )
        pixels = np.clip(rgb + variation[:, :, None], 0, 255).astype(np.uint8)
        land.paste(Image.fromarray(pixels), (self.left, self.top), mask)
