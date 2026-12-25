# /// script
# requires-python = ">=3.12"
# dependencies = ["shapely>=2.0", "pyproj>=3.6"]
# ///
"""
What a listing never says about the town it is in: outline, commute, flood risk.

    uv run scripts/fetch_town_context.py [--cache DIR]

Writes two committed files, so neither the pipeline nor the site depends on five
public servers being up:

    transform/seeds/town_context.csv   one row per town (ADR-0017)
    geo/towns.geojson                  simplified outlines, WGS84

Everything comes from open data. Run it again when a railway timetable changes or
the flood plan is revised; none of it moves week to week.

    outlines      Institut Cartogràfic Valencià, WFS 0105_Delimitaciones
    flood hazard  PATRICOVA (Generalitat Valenciana), levels 1–6 + geomorphological
    homes         OpenStreetMap landuse=residential (ODbL)
    trains        Metrovalencia (FGV) and Renfe Cercanías GTFS

Two measuring choices matter:

* **Flood share is of residential land, not of the municipality.** Orchards and
  riverbeds flood by design; what a buyer needs is how much of where people live
  lies inside a mapped hazard zone. It describes the town, never one address.
* **Commute is the direct train**, median of weekday departures 07:00–09:30 from
  the station nearest the town centre to the first central València stop. No walking,
  waiting or changes. A town with no direct train says so; it gets no estimate.
"""
from __future__ import annotations

import argparse
from collections import defaultdict
import csv
from datetime import date, datetime, timedelta
import io
import json
from pathlib import Path
import statistics
import time
import unicodedata
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

from pyproj import Transformer
from shapely import make_valid, transform_coordseq
from shapely.geometry import LineString, Point, Polygon, mapping
from shapely.ops import polygonize, unary_union

ROOT = Path(__file__).resolve().parent.parent
TOWNS_SEED = ROOT / "transform" / "seeds" / "ccaa_by_municipality.csv"
OUT_CSV = ROOT / "transform" / "seeds" / "town_context.csv"
OUT_GEO = ROOT / "geo" / "towns.geojson"

BBOX = (690000, 4364000, 745000, 4412000)            # EPSG:25830, l'Horta + Camp de Túria
WFS = ("https://terramapas.icv.gva.es/0105_Delimitaciones?service=WFS&version=2.0.0"
       "&request=GetFeature&typeNames=ms:ICV.Municipios&bbox="
       + ",".join(map(str, BBOX)) + ",urn:ogc:def:crs:EPSG::25830")
PATRICOVA = ("https://carto.icv.gva.es/arcgis/rest/services/tm_infraestructuras/"
             "ordenacion_territorial/MapServer/{layer}/query")
HAZARD_LAYERS = {4: 1, 5: 2, 6: 3, 7: 4, 8: 5, 9: 6}  # ArcGIS layer → hazard level
GEOMORPHOLOGICAL_LAYER = 10
OVERPASS = ("https://overpass-api.de/api/interpreter",
            "https://overpass.kumi.systems/api/interpreter")
GTFS = {
    "metrovalencia": "https://www.metrovalencia.es/google_transit_feed/google_transit.zip",
    "cercanias": "https://ssl.renfe.com/ftransit/Fichero_CER_FOMENTO/fomento_transit.zip",
}
CENTRAL = {"angel guimera", "xativa", "colon", "pl. espanya", "pont de fusta",
           "valencia-estacio del nord"}
CORE_RADIUS_M = 400   # a town centre that OSM may not have mapped as residential
WALK_M = 1500         # a station just over the boundary still serves the town
PEAK = (7 * 60, 9 * 60 + 30)
CITY_HALL = (-0.3763, 39.4699)
# The seed's names where they differ from the ICV's by more than accents.
ALIASES = {"benisanó": "benissanó"}

to_wgs = Transformer.from_crs(25830, 4326, always_xy=True).transform
to_utm = Transformer.from_crs(4326, 25830, always_xy=True).transform


def project(fn: object, geom: object) -> object:
    return transform_coordseq(geom, fn, interleaved=False)


def key(name: str) -> str:
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return " ".join(plain.lower().replace("’", "'").split())


class Fetcher:
    def __init__(self, cache: Path | None) -> None:
        self.cache = cache
        if cache:
            cache.mkdir(parents=True, exist_ok=True)

    def get(self, name: str, *urls: str, data: bytes | None = None) -> bytes:
        path = self.cache / name if self.cache else None
        if path and path.exists():
            return path.read_bytes()
        last: Exception | None = None
        for url in urls * 2:
            try:
                req = urllib.request.Request(  # noqa: S310 - fixed https hosts above
                    url, data=data, headers={"User-Agent": "housing-radar-script/1.0"})
                with urllib.request.urlopen(req, timeout=90) as r:  # noqa: S310
                    body = r.read()
                if path:
                    path.write_bytes(body)
                return body
            except OSError as exc:
                last = exc
                time.sleep(2)
        raise RuntimeError(f"{name}: every source failed") from last


# ── Geometry sources ──────────────────────────────────────────────────────────
def load_outlines(f: Fetcher) -> list[dict]:
    root = ET.fromstring(f.get("municipalities.gml", WFS))  # noqa: S314 - official WFS
    ms, gml = "{http://mapserver.gis.umn.edu/mapserver}", "{http://www.opengis.net/gml/3.2}"

    def ring(el: ET.Element) -> list[tuple[float, float]]:
        v = [float(x) for x in el.find(f".//{gml}posList").text.split()]
        return list(zip(v[::2], v[1::2], strict=True))

    out = []
    for feat in root.iter(f"{ms}ICV.Municipios"):
        polys = [Polygon(ring(p.find(f"{gml}exterior")),
                         [ring(h) for h in p.findall(f"{gml}interior")])
                 for p in feat.iter(f"{gml}Polygon")]
        text = {c.tag.removeprefix(ms): (c.text or "").strip() for c in feat}
        out.append({"names": {key(text.get(k, "")) for k in
                              ("nom_mun", "nom_mun_cas", "nom_mun_val")} - {""},
                    "ine": text.get("cod_ine_mun", ""), "geom": make_valid(unary_union(polys))})
    return out


def esri_polygon(rings: list) -> object:
    """Even-odd assembly: ArcGIS returns outer rings and holes in one flat list."""
    geom = Polygon()
    for r in sorted((make_valid(Polygon(r)) for r in rings if len(r) > 3),
                    key=lambda p: -p.area):
        geom = geom.symmetric_difference(r)
    return geom


def load_hazard(f: Fetcher, layer: int) -> object:
    query = urllib.parse.urlencode({
        "where": "1=1", "geometry": ",".join(map(str, BBOX)),
        "geometryType": "esriGeometryEnvelope", "inSR": 25830, "outSR": 25830,
        "maxAllowableOffset": 5, "f": "json"})
    body = json.loads(f.get(f"hazard_{layer}.json", f"{PATRICOVA.format(layer=layer)}?{query}"))
    if "error" in body or body.get("exceededTransferLimit"):
        raise RuntimeError(f"PATRICOVA layer {layer}: incomplete answer")
    return unary_union([esri_polygon(x["geometry"]["rings"]) for x in body["features"]
                        if x.get("geometry", {}).get("rings")])


def load_osm(f: Fetcher) -> tuple[object, dict[str, Point]]:
    """Residential land, and where OSM puts each town's centre."""
    box = "(39.40,-0.90,39.90,-0.15)"
    q = (f'[out:json][timeout:80];node["place"~"^(city|town|village)$"]{box};out;'
         f'way["landuse"="residential"]{box};out geom;'
         f'relation["landuse"="residential"]{box};out geom;')
    body = json.loads(f.get("osm.json", *OVERPASS,
                            data=urllib.parse.urlencode({"data": q}).encode()))
    polys, centres = [], {}
    for e in body["elements"]:
        if e["type"] == "node":
            for tag in ("name", "name:ca", "name:es"):
                if tag in e["tags"]:
                    centres.setdefault(key(e["tags"][tag]), Point(e["lon"], e["lat"]))
            continue
        ways = [e] if e["type"] == "way" else [m for m in e["members"] if m["role"] == "outer"]
        lines = [LineString([(p["lon"], p["lat"]) for p in w["geometry"]])
                 for w in ways if len(w.get("geometry", [])) > 1]
        # A relation's outer ring often comes as several open ways end to end.
        polys += [make_valid(project(to_utm, p)) for p in polygonize(unary_union(lines))]
    return unary_union(polys), centres


# ── Trains ────────────────────────────────────────────────────────────────────
def rows(z: zipfile.ZipFile, name: str) -> list[dict[str, str]]:
    with z.open(name) as fh:
        text = io.TextIOWrapper(fh, encoding="utf-8-sig")
        return [{k.strip(): (v or "").strip() for k, v in r.items() if k}
                for r in csv.DictReader(text)]


def minutes(t: str) -> float:
    h, m, s = t.split(":")
    return int(h) * 60 + int(m) + int(s) / 60


def busiest_weekday(z: zipfile.ZipFile, trips: list[dict]) -> set[str]:
    """
    Service ids of the Tue–Thu with most trips in the next 60 days. "Most" is what
    dodges a public holiday or a summer timetable without a calendar of either.
    """
    per_service: dict[str, int] = defaultdict(int)
    for t in trips:
        per_service[t["service_id"]] += 1
    cal = rows(z, "calendar.txt") if "calendar.txt" in z.namelist() else []
    exc: dict[str, dict[str, set[str]]] = defaultdict(lambda: {"1": set(), "2": set()})
    if "calendar_dates.txt" in z.namelist():
        for r in rows(z, "calendar_dates.txt"):
            exc[r["date"]][r["exception_type"]].add(r["service_id"])
    best: tuple[int, set[str]] = (0, set())
    names = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    for i in range(60):
        d = date.today() + timedelta(days=i)  # noqa: DTZ011 - a local timetable date
        if d.weekday() not in (1, 2, 3):
            continue
        s = d.strftime("%Y%m%d")
        on = {c["service_id"] for c in cal
              if c[names[d.weekday()]] == "1" and c["start_date"] <= s <= c["end_date"]}
        on = (on | exc[s]["1"]) - exc[s]["2"]
        n = sum(per_service[x] for x in on)
        if n > best[0]:
            best = (n, on)
    return best[1]


def load_departures(f: Fetcher) -> dict[tuple[str, str], tuple[Point, list[float]]]:
    """(feed, station) → its position and peak-hour minutes to central València."""
    out: dict[tuple[str, str], tuple[Point, list[float]]] = {}
    for feed, url in GTFS.items():
        z = zipfile.ZipFile(io.BytesIO(f.get(f"{feed}.zip", url)))
        stops = {s["stop_id"]: s for s in rows(z, "stops.txt")
                 if 39.3 < float(s["stop_lat"]) < 40.0 and -1.0 < float(s["stop_lon"]) < 0.0}
        trips = rows(z, "trips.txt")
        on = busiest_weekday(z, trips)
        running = {t["trip_id"] for t in trips if t["service_id"] in on}
        by_trip: dict[str, list[tuple[int, str, float, float]]] = defaultdict(list)
        for r in rows(z, "stop_times.txt"):
            if r["trip_id"] in running and r["stop_id"] in stops:
                by_trip[r["trip_id"]].append((int(r["stop_sequence"]), r["stop_id"],
                                              minutes(r["arrival_time"]),
                                              minutes(r["departure_time"])))
        seen: set[tuple] = set()
        for calls in by_trip.values():
            calls.sort()
            arrive = {i: c[2] for i, c in enumerate(calls)
                      if key(stops[c[1]]["stop_name"]) in CENTRAL}
            for i, (_, stop, _, dep) in enumerate(calls):
                later = [a for j, a in arrive.items() if j > i]
                if not later or not PEAK[0] <= dep <= PEAK[1]:
                    continue
                ride = min(later) - dep
                name = stops[stop]["stop_name"]
                if (feed, name, dep, ride) in seen:
                    continue  # the same train published under two services
                seen.add((feed, name, dep, ride))
                p = Point(float(stops[stop]["stop_lon"]), float(stops[stop]["stop_lat"]))
                out.setdefault((feed, name), (p, []))[1].append(ride)
    return out


# ── Assembly ──────────────────────────────────────────────────────────────────
def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    ap.add_argument("--cache", type=Path, help="Keep downloads here and reuse them.")
    f = Fetcher(ap.parse_args().cache)

    with TOWNS_SEED.open(encoding="utf-8") as fh:
        wanted = {r["municipality"]: r["comarca"] for r in csv.DictReader(fh)
                  if r["comarca"] or r["municipality"] == "valència"}
    outlines = load_outlines(f)
    residential, centres = load_osm(f)
    hazard = unary_union([load_hazard(f, layer) for layer in HAZARD_LAYERS])
    severe = unary_union([load_hazard(f, layer) for layer, lvl in HAZARD_LAYERS.items()
                          if lvl <= 3])
    geomorph = load_hazard(f, GEOMORPHOLOGICAL_LAYER)
    stations = {k: (project(to_utm, p), t) for k, (p, t) in load_departures(f).items()}
    centre = project(to_utm, Point(CITY_HALL))

    records, features, missing = [], [], []
    for town, comarca in sorted(wanted.items()):
        k = key(ALIASES.get(town, town))
        hit = next((o for o in outlines if k in o["names"]
                    or any(k in n.split("/") for n in o["names"])), None)
        if hit is None:
            missing.append(town)
            continue
        geom, mapped = hit["geom"], hit["geom"].intersection(residential)
        spot = centres.get(k)
        spot = project(to_utm, spot) if spot else None
        if spot is None or not geom.buffer(300).contains(spot):
            spot = (mapped if not mapped.is_empty else geom).representative_point()
        # OSM has no residential land for a few small towns (Vinalesa, Tavernes
        # Blanques), so the streets around the centre always count.
        homes = mapped.union(spot.buffer(CORE_RADIUS_M)).intersection(geom)
        lon, lat = to_wgs(spot.x, spot.y)

        # The station nearest the centre, not the fastest: the fastest is usually
        # on the far edge, beside the next town.
        near = [(p.distance(spot), statistics.median(t), name, feed, len(t))
                for (feed, name), (p, t) in stations.items()
                if town != "valència" and len(t) >= 2
                and (geom.contains(p) or p.distance(spot) <= WALK_M)]
        away, ride, station, feed, n = min(near) if near else (None, None, None, None, 0)

        def share(zone: object, homes: object = homes) -> float | None:
            return round(homes.intersection(zone).area / homes.area, 3) if homes.area else None

        records.append({
            "municipality": town, "ine_code": hit["ine"], "comarca": comarca,
            "lat": round(lat, 5), "lon": round(lon, 5),
            "km_to_valencia": round(spot.distance(centre) / 1000, 1),
            "rail_station": station, "rail_network": feed,
            "rail_km_from_centre": None if away is None else round(away / 1000, 1),
            "rail_minutes": None if ride is None else round(ride),
            "rail_per_hour": round(n / ((PEAK[1] - PEAK[0]) / 60), 1) if n else None,
            "residential_ha": round(homes.area / 1e4),
            "flood_share": share(hazard), "flood_share_severe": share(severe),
            "flood_share_geomorphological": share(geomorph.difference(hazard)),
            "fetched_on": datetime.now().date().isoformat(),  # noqa: DTZ005
        })
        simple = project(to_wgs, geom.simplify(60))
        shape = mapping(simple)
        shape = json.loads(json.dumps(shape), parse_float=lambda x: round(float(x), 5))
        features.append({"type": "Feature", "properties": {"municipality": town},
                         "geometry": shape})

    if missing:
        raise SystemExit(f"No outline found for: {', '.join(missing)}")
    with OUT_CSV.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(records[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(records)
    OUT_GEO.parent.mkdir(exist_ok=True)
    OUT_GEO.write_text(json.dumps({"type": "FeatureCollection", "features": features},
                                  ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(records)} towns → {OUT_CSV.relative_to(ROOT)}, {OUT_GEO.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
