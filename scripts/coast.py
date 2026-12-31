#!/usr/bin/env python3
"""Cut the land of South Asia out of Natural Earth, for the maps that the app draws itself.

This makes ``src/lib/coast.json``: a list of closed shapes in the units of ``src/lib/coast.ts`` (Web
Mercator, a world 16,384 wide, counted from the top left corner of the region) times four, each written
as its first point followed by the steps from one point to the next. Where the land goes on beyond the
region, the shape is closed along a frame a little outside of it, which no map shows. Points that change
a line by less than half a unit are left out. Natural Earth is in the public domain; fetch it only to
run this again::

    # ne_10m_land.geojson from https://github.com/nvkelso/natural-earth-vector (folder geojson)
    python3 scripts/coast.py ne_10m_land.geojson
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

Point = tuple[float, float]


def project(lon: float, lat: float) -> Point:
    lat = max(-80.0, min(83.0, lat))
    return (
        (lon + 180) / 360 * WORLD - LEFT,
        (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * WORLD - TOP,
    )


def simplify(line: list[Point]) -> list[Point]:
    """Douglas and Peucker's way of dropping points that hardly change a line."""
    keep = {0, len(line) - 1}
    spans = [(0, len(line) - 1)]
    while spans:
        a, b = spans.pop()
        (ax, ay), (bx, by) = line[a], line[b]
        length = math.hypot(bx - ax, by - ay)
        farthest, distance = None, TOLERANCE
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


def main() -> None:
    packed = []
    for feature in json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))["features"]:
        geometry = feature["geometry"]
        for polygon in [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]:
            for ring in polygon:
                shape = cut([project(*position[:2]) for position in ring[:-1]])
                if len(shape) < 3:
                    continue
                shape = simplify([*shape, shape[0]])[:-1]
                if len(shape) < SHORTEST:
                    continue
                points = [(round(x * SCALE), round(y * SCALE)) for x, y in shape]
                steps = [value for a, b in zip(points, points[1:]) for value in (b[0] - a[0], b[1] - a[1])]
                packed.append([*points[0], *steps])
    target = Path(__file__).parents[1] / "src/lib/coast.json"
    target.write_text(json.dumps(packed, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(packed)} shapes, {sum(len(line) // 2 for line in packed)} points, {target.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
