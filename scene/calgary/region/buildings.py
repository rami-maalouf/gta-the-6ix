"""derive oriented regional buildings from calgary's multipatch survey."""

import numpy as np
import pyogrio
import shapely
from coordinates import BOUNDS, CORE, EAST, LAT, LON, SOUTH
from pyogrio.raw import read
from pyproj import Transformer


def survey(source):
    # each multipatch contains walls and roof faces in the city's 3tm projection.
    # find the footprint in projected metres before moving it into game space.
    to_geo = Transformer.from_crs(3776, 4326, always_xy=True)
    batch = 20000
    for start in range(0, pyogrio.read_info(source)["features"], batch):
        _, _, wkb, (ground, roof) = read(
            source,
            columns=["GRD_ELEV_MIN_Z", "ROOFTOP_ELEV_Z"],
            skip_features=start,
            max_features=batch,
        )
        h = roof - ground
        # unsupported surfaces and missing lidar samples have no reliable box.
        valid = (h > 3) & (h < 250)
        shapes = shapely.from_wkb(wkb[valid], on_invalid="ignore")
        hulls = shapely.convex_hull(shapely.force_2d(shapes))
        with np.errstate(invalid="ignore", divide="ignore"):
            rectangles = shapely.oriented_envelope(hulls)
        ok = shapely.get_num_coordinates(rectangles) == 5
        corners = shapely.get_coordinates(rectangles[ok]).reshape(-1, 5, 2)
        lon, lat = to_geo.transform(corners[:, :4, 0], corners[:, :4, 1])
        x, z = (LAT - lat) * SOUTH, (LON - lon) * EAST
        w = np.hypot(x[:, 1] - x[:, 0], z[:, 1] - z[:, 0])
        d = np.hypot(x[:, 2] - x[:, 1], z[:, 2] - z[:, 1])
        angle = np.arctan2(z[:, 1] - z[:, 0], x[:, 1] - x[:, 0]) % np.pi
        rows = np.column_stack(
            (x.mean(1), z.mean(1), w * 0.95, d * 0.95, h[valid][ok], angle)
        )
        yield rows[(np.minimum(w, d) > 4) & (np.maximum(w, d) < 400)]


def buildings(lots, roads):
    lots[:, :5] = lots[:, :5].round(1)
    lots[:, 5] = lots[:, 5].round(4)
    x, z, w, d, _, angle = lots.T
    # use the final rounded boxes for both the visible geometry and physics.
    a = np.array([-0.5, -0.5, 0.5, 0.5]) * w[:, None]
    b = np.array([-0.5, 0.5, 0.5, -0.5]) * d[:, None]
    c, s = np.cos(angle[:, None]), np.sin(angle[:, None])
    boxes = shapely.polygons(
        np.stack((x[:, None] + a * c - b * s, z[:, None] + a * s + b * c), axis=-1)
    )
    clear = shapely.within(boxes, shapely.box(*BOUNDS))
    clear &= ~shapely.intersects(boxes, shapely.box(*CORE))
    # a rectangle around a u-shaped complex can span a public road. reserve
    # the entire carriageway and shoulder before thinning the distant suburbs.
    centre = [shapely.LineString(list(zip(p[::2], p[1::2]))) for *_, p in roads]
    widths = [width / 2 + 0.7 for _, width, *_ in roads]
    _, blocked = shapely.STRtree(boxes).query(
        centre, predicate="dwithin", distance=widths
    )
    clear[blocked] = False
    selected = {}
    for i, lot in enumerate(lots[clear].tolist()):
        x, z, w, d, height, _ = lot
        radius = max(abs(x), abs(z))
        spacing = 23 if radius < 4000 else 54 if radius < 10500 else 80
        key = i if height > 20 else (spacing, x // spacing, z // spacing)
        volume = w * d * height
        if key not in selected or volume > selected[key][0]:
            selected[key] = volume, lot
    print(
        "surveyed lots, clear of roads, retained", len(lots), clear.sum(), len(selected)
    )
    return [lot for _, lot in selected.values()]
