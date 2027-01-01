"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import * as gl from "maplibre-gl";
import type { Pin } from "../../../lib/inspection";
export default function PinMap({
  initial,
  measured,
  readOnly = false,
  onMove,
}: {
  initial: Pin;
  measured?: Pin;
  readOnly?: boolean;
  onMove: (p: Pin) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let map: gl.Map | undefined;
    try {
      gl.setWorkerUrl(
        new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url)
          .href,
      );
      const center: [number, number] = [initial.longitude, initial.latitude];
      const m = new gl.Map({
        container: root.current!,
        center,
        zoom: 17,
        maxZoom: 18,
        dragRotate: false,
        attributionControl: { compact: false },
        style: {
          version: 8,
          sources: {
            osm: {
              type: "raster",
              tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
              tileSize: 256,
              maxzoom: 19,
              attribution:
                '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            },
          },
          layers: [{ id: "streets", type: "raster", source: "osm" }],
        },
      });
      map = m;
      m.on("error", () => setError(true));
      m.addControl(new gl.NavigationControl({ showCompass: false }));
      new gl.Marker({ color: "#66758b", scale: 0.7 })
        .setLngLat(center)
        .addTo(m);
      if (measured) {
        const raw: [number, number] = [measured.longitude, measured.latitude];
        new gl.Marker({ color: "#b44908", scale: 0.85 })
          .setLngLat(raw)
          .addTo(m);
        m.fitBounds(new gl.LngLatBounds(center, center).extend(raw), {
          padding: 55,
          maxZoom: 18,
          duration: 0,
        });
      }
      const marker = new gl.Marker({ draggable: !readOnly, color: "#095fcc" })
        .setLngLat(center)
        .addTo(m);
      const update = () => {
        const point = marker.getLngLat().wrap();
        onMove({ latitude: point.lat, longitude: point.lng });
      };
      if (readOnly) return () => m.remove();
      marker.on("dragend", update);
      m.on("click", (e) => {
        marker.setLngLat(e.lngLat);
        update();
      });
      const el = marker.getElement();
      el.tabIndex = 0;
      el.setAttribute("aria-label", "Site pin. Use arrow keys to move.");
      el.onkeydown = (e) => {
        const delta: Record<string, [number, number]> = {
          ArrowUp: [0, -2],
          ArrowDown: [0, 2],
          ArrowLeft: [-2, 0],
          ArrowRight: [2, 0],
        };
        if (!delta[e.key]) return;
        e.preventDefault();
        e.stopPropagation();
        const p = m.project(marker.getLngLat()),
          [x, y] = delta[e.key];
        marker.setLngLat(m.unproject([p.x + x, p.y + y]));
        update();
      };
    } catch {
      setError(true);
    }
    return () => map?.remove();
  }, [initial, measured, readOnly, onMove]);
  return (
    <>
      {error && (
        <p role="alert">
          Map unavailable or incomplete. Check your connection or use the
          measured point.
        </p>
      )}
      <div className="pin-canvas h-72" ref={root} />
    </>
  );
}
