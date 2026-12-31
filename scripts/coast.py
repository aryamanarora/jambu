#!/usr/bin/env python3
"""Cut the land and the rivers of South Asia out of Natural Earth, for the maps that the app draws itself.

This makes ``src/lib/coast.json``: a list of closed shapes in the units of ``src/lib/coast.ts`` (Web
Mercator, a world 16,384 wide, counted from the top left corner of the region) times four, each written
as its first point followed by the steps from one point to the next. Where the land goes on beyond the
region, the shape is closed along a frame a little outside of it, which no map shows. Points that change
a line by less than half a unit are left out. ``src/lib/rivers.json`` has the larger rivers of South Asia
in the same form, as lines. Natural Earth is in the public domain; fetch it only to run this again::

    # both from https://github.com/nvkelso/natural-earth-vector (folder geojson)
    python3 scripts/coast.py ne_10m_land.geojson ne_10m_rivers_lake_centerlines.geojson
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

WORLD, LEFT, TOP, WIDTH, HEIGHT = 16384, 10149, 6113, 3260, 1897  # as in src/lib/coast.ts
MARGIN = 40
TOLERANCE = 0.45
SCALE = 4
SHORTEST = 7  # points; smaller islands would only be specks
SMALLEST_RIVER = 9  # Natural Earth ranks rivers from 1, the largest, to 12
# those of South Asia as far as the Helmand, the Amu Darya, the Tsangpo and the Irrawaddy
RIVERS_IN = [(60, 5), (60, 39), (75, 39), (79, 35.4), (83, 32.2), (96.4, 32.2), (97.6, 5)]

Point = tuple[float, float]


def project(lon: float, lat: float) -> Point:
    lat = max(-80.0, min(83.0, lat))
    return (
        (lon + 180) / 360 * WORLD - LEFT,
        (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * WORLD - TOP,
    )


def simplify(line: list[Point], tolerance: float = TOLERANCE) -> list[Point]:
    """Douglas and Peucker's way of dropping points that hardly change a line."""
    keep = {0, len(line) - 1}
    spans = [(0, len(line) - 1)]
    while spans:
        a, b = spans.pop()
        (ax, ay), (bx, by) = line[a], line[b]
        length = math.hypot(bx - ax, by - ay)
        farthest, distance = None, tolerance
        for i in range(a + 1, b):
            x, y = line[i]
            off = abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length if length else math.hypot(x - ax, y - ay)
            if off > distance:
                farthest, distance = i, off
        if farthest is not None:
            keep.add(farthest)
            spans += [(a, farthest), (farthest, b)]
    return [line[i] for i in sorted(keep)]


def cut(ring: list[Point]) -> list[Point]:
    """What a closed shape has inside the frame, one side of the frame after the other."""
    low, right, bottom = -MARGIN, WIDTH + MARGIN, HEIGHT + MARGIN
    for axis, limit, sign in ((0, low, 1), (0, right, -1), (1, low, 1), (1, bottom, -1)):
        kept: list[Point] = []
        for a, b in zip(ring[-1:] + ring[:-1], ring):
            before, after = (a[axis] - limit) * sign, (b[axis] - limit) * sign
            if (before < 0) != (after < 0):
                t = before / (before - after)
                kept.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
            if after >= 0:
                kept.append(b)
        ring = kept
        if not ring:
            break
    return ring


def pack(line: list[Point]) -> list[int]:
    points = [(round(x * SCALE), round(y * SCALE)) for x, y in line]
    return [*points[0], *(value for a, b in zip(points, points[1:]) for value in (b[0] - a[0], b[1] - a[1]))]


def write(name: str, packed: list[list[int]]) -> None:
    target = Path(__file__).parents[1] / "src/lib" / name
    target.write_text(json.dumps(packed, separators=(",", ":")) + "\n", encoding="utf-8")
    points = sum(len(line) // 2 for line in packed)
    print(f"{name}: {len(packed)} lines, {points} points, {target.stat().st_size // 1024} KB")


def in_south_asia(lon: float, lat: float) -> bool:
    inside = False
    for (x1, y1), (x2, y2) in zip(RIVERS_IN, RIVERS_IN[1:] + RIVERS_IN[:1]):
        if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def rivers(file: str) -> list[list[int]]:
    packed = []
    for feature in json.loads(Path(file).read_text(encoding="utf-8"))["features"]:
        geometry = feature["geometry"]
        if not geometry or feature["properties"]["scalerank"] > SMALLEST_RIVER:
            continue
        for line in [geometry["coordinates"]] if geometry["type"] == "LineString" else geometry["coordinates"]:
            # a river is there as a whole, or not at all
            if sum(in_south_asia(*position[:2]) for position in line) > len(line) * 0.7:
                packed.append(pack(simplify([project(*position[:2]) for position in line], 2 * TOLERANCE)))
    return packed


def land(file: str) -> list[list[int]]:
    packed = []
    for feature in json.loads(Path(file).read_text(encoding="utf-8"))["features"]:
        geometry = feature["geometry"]
        for polygon in [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]:
            for ring in polygon:
                shape = cut([project(*position[:2]) for position in ring[:-1]])
                if len(shape) < 3:
                    continue
                shape = simplify([*shape, shape[0]])[:-1]
                if len(shape) < SHORTEST:
                    continue
                packed.append(pack(shape))
    return packed


def main() -> None:
    write("coast.json", land(sys.argv[1]))
    write("rivers.json", rivers(sys.argv[2]))


if __name__ == "__main__":
    main()
