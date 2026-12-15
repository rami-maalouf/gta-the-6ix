"""retain campus multipolygons, including courtyards missing from the way extract."""

import json

import osmium
from coordinates import local


def collect(source, cache):
    def xy(node):
        return local(node.lat, node.lon)

    def nearby(node):
        return 51.071 < node.lat < 51.086 and -114.151 < node.lon < -114.120

    survey = {"areas": [], "lines": [], "trees": []}
    keys = (
        "building",
        "building:part",
        "highway",
        "natural",
        "leisure",
        "landuse",
        "amenity",
    )
    source = (
        osmium.FileProcessor(source)
        .with_locations("flex_mem")
        .with_areas()
        .with_filter(osmium.filter.KeyFilter(*keys))
    )
    for item in source:
        if item.is_node():
            if item.tags.get("natural") == "tree" and nearby(item):
                survey["trees"].append(xy(item))
        elif item.is_way():
            if (
                "highway" in item.tags
                and len(item.nodes) >= 2
                and nearby(item.nodes[0])
            ):
                survey["lines"].append([dict(item.tags), [xy(n) for n in item.nodes]])
        elif item.is_area():
            for outer in item.outer_rings():
                if nearby(outer[0]):
                    rings = [outer, *item.inner_rings(outer)]
                    survey["areas"].append(
                        [dict(item.tags), [[xy(n) for n in ring] for ring in rings]]
                    )
    (cache / "campus.json").write_text(json.dumps(survey, separators=(",", ":")))
