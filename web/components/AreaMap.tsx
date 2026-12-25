"use client";
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import type { GeoJSONSource, Map as GlMap, StyleSpecification } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { BASE, dataUrl } from "@/lib/data";

type Shapes = FeatureCollection<Polygon | MultiPolygon, { area: string }>;

export interface Paint { color: string; label?: string; tip: string }

interface Props {
  /** "homes" splits València into its barrios; "towns" keeps it whole. */
  shapes: "homes" | "towns";
  paint: Record<string, Paint>;
  selected: string[];
  onPick: (area: string) => void;
  label: string;
}

const STYLE = "https://tiles.openfreemap.org/styles/positron";
const BLANK: StyleSpecification = {
  version: 8, sources: {},
  layers: [{ id: "paper", type: "background", paint: { "background-color": "#F5EFE3" } }],
};

const json = async <T,>(url: string): Promise<T> => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json() as Promise<T>;
};

async function loadShapes(kind: Props["shapes"]): Promise<Shapes> {
  type Raw = FeatureCollection<Polygon | MultiPolygon, { municipality?: string; name?: string }>;
  const [towns, barrios] = await Promise.all([
    json<Raw>(dataUrl("towns.geojson")),
    kind === "homes" ? json<Raw>(dataUrl("barrios.geojson")) : undefined,
  ]);
  const tag = (f: Raw["features"][number], area: string) => ({ ...f, properties: { area } });
  return {
    type: "FeatureCollection",
    features: [
      ...towns.features.filter((f) => !barrios || f.properties.municipality !== "valència")
        .map((f) => tag(f, f.properties.municipality!)),
      ...(barrios?.features ?? []).map((f) => tag(f, `valència/${f.properties.name}`)),
    ],
  };
}

/** Opening views. Loriguilla's exclave, 40 km west, would shrink everything else. */
const VIEW: Record<Props["shapes"], [number, number, number, number]> = {
  homes: [-0.6, 39.41, -0.27, 39.66],
  towns: [-0.78, 39.41, -0.2, 39.78],
};

/** Middle of the largest part, so a label never lands between two of them. */
function labelPoint(f: Shapes["features"][number]): [number, number] {
  const parts = f.geometry.type === "Polygon" ? [f.geometry.coordinates[0]!]
    : f.geometry.coordinates.map((p) => p[0]!);
  const largest = parts.map((pts) => {
    const xs = pts.map((p) => p[0]!), ys = pts.map((p) => p[1]!);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return { at: [(x0 + x1) / 2, (y0 + y1) / 2] as [number, number], size: (x1 - x0) * (y1 - y0) };
  }).sort((a, b) => b.size - a.size)[0]!;
  return largest.at;
}

export default function AreaMap({ shapes: kind, paint, selected, onPick, label }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<GlMap>(null);
  const shapes = useRef<Shapes>(null);
  const [ready, setReady] = useState(false);
  const [tip, setTip] = useState<{ x: number; y: number; text: string }>();
  // The map outlives renders; its handlers read the latest props through this.
  const latest = useRef({ paint, onPick });
  latest.current = { paint, onPick };

  useEffect(() => {
    let gone = false;
    (async () => {
      const [gl, geo, style] = await Promise.all([
        import("maplibre-gl"),
        loadShapes(kind),
        // Our own outlines still work when the free basemap is down.
        json<StyleSpecification>(STYLE).catch(() => BLANK),
      ]);
      if (gone || !box.current) return;
      // MapLibre 6 keeps its worker in a separate file that bundlers do not follow.
      gl.setWorkerUrl(`${BASE}/maplibre-gl-worker.mjs`);
      shapes.current = geo;
      const m = new gl.Map({
        container: box.current, style, bounds: VIEW[kind],
        attributionControl: { compact: true },
        dragRotate: false, pitchWithRotate: false,
      });
      map.current = m;
      m.touchZoomRotate.disableRotation();
      m.addControl(new gl.NavigationControl({ showCompass: false }), "top-right");
      m.on("load", () => {
        const under = m.getStyle().layers.find((l) => l.type === "symbol")?.id;
        m.addSource("areas", { type: "geojson", data: geo, promoteId: "area" });
        m.addLayer({
          id: "fill", type: "fill", source: "areas",
          paint: { "fill-color": ["to-color", ["feature-state", "color"], "rgba(0,0,0,0)"],
                   "fill-opacity": 0.72 },
        }, under);
        m.addLayer({
          id: "line", type: "line", source: "areas",
          paint: { "line-color": ["case", ["boolean", ["feature-state", "on"], false], "#A8501F", "#5C7480"],
                   "line-width": ["case", ["boolean", ["feature-state", "on"], false], 3, 0.6] },
        }, under);
        if (style.glyphs) {
          m.addSource("labels", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          m.addLayer({
            id: "labels", type: "symbol", source: "labels",
            layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": 12 },
            paint: { "text-color": "#274C56", "text-halo-color": "#FDFAF4", "text-halo-width": 1.6 },
          });
        }
        // Credits start folded behind their "i", clear of the buttons on a phone.
        box.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
        setReady(true);
      });
      m.on("click", "fill", (e) => {
        const area = e.features?.[0]?.properties.area as string | undefined;
        if (area) latest.current.onPick(area);
      });
      m.on("mousemove", "fill", (e) => {
        const area = e.features?.[0]?.properties.area as string;
        const text = latest.current.paint[area]?.tip;
        m.getCanvas().style.cursor = "pointer";
        setTip(text ? { x: e.point.x, y: e.point.y, text } : undefined);
      });
      m.on("mouseleave", "fill", () => { m.getCanvas().style.cursor = ""; setTip(undefined); });
    })().catch((e: unknown) => console.error("map", e));
    return () => { gone = true; map.current?.remove(); map.current = null; setReady(false); };
  }, [kind]);

  useEffect(() => {
    const m = map.current, geo = shapes.current;
    if (!ready || !m || !geo) return;
    const points: Feature<Point>[] = [];
    for (const f of geo.features) {
      const { area } = f.properties;
      const p = paint[area];
      m.setFeatureState({ source: "areas", id: area }, {
        color: p?.color ?? "rgba(0,0,0,0)",
        on: selected.includes(area) || (area.startsWith("valència/") && selected.includes("valència")),
      });
      if (p?.label) {
        points.push({ type: "Feature", properties: { label: p.label },
          geometry: { type: "Point", coordinates: labelPoint(f) } });
      }
    }
    m.getSource<GeoJSONSource>("labels")?.setData({ type: "FeatureCollection", features: points });
  }, [ready, paint, selected]);

  return (
    <div className="map" role="region" aria-label={label}>
      <div ref={box} className="map-canvas" />
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  );
}
