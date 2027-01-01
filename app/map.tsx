"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibre from "maplibre-gl";
import { useState, useRef, useEffect } from "react";
import { LocateFixed, Plus, Minus, House } from "lucide-react";
import { LoadingWater } from "./ui";
import { useLanguage } from "./language";
import { classification, statuses, type Site } from "../lib/water";
const center: [number, number] = [-94.4205, 35.375];
export default function WaterMap({
  sites,
  select,
  selected,
  place,
  device,
  onLocate,
}: {
  sites: Site[];
  select: (site: Site) => void;
  selected?: Site;
  place?: [number, number];
  device?: [number, number];
  onLocate?: (point?: [number, number]) => void;
}) {
  const { t, status, es } = useLanguage();
  const root = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibre.Map>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [drawing, setDrawing] = useState(true);
  const user = useRef<maplibre.Marker | null>(null);
  useEffect(() => {
    const point = user.current?.getLngLat();
    if (point && (point.lng !== device?.[0] || point.lat !== device?.[1])) {
      user.current?.remove();
      user.current = null;
      setNotice("");
    }
  }, [device]);
  useEffect(() => {
    let m: maplibre.Map;
    try {
      // Make Webpack emit the matching standalone worker from the installed package.
      maplibre.setWorkerUrl(
        new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url)
          .href,
      );
      m = new maplibre.Map({
        container: root.current!,
        center,
        zoom: 12,
        maxZoom: 19,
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
      m.on("movestart", () => setDrawing(true));
      m.on("idle", () => setDrawing(false));
      m.on("error", ({ error }) => {
        setDrawing(false);
        const worker = /worker/i.test(error.message);
        setNotice(
          worker
            ? "Map failed to start. Reload this page."
            : "The map could not display this area. Try zooming out or reloading.",
        );
      });
      setMap(m);
    } catch {
      setDrawing(false);
      setNotice("Map unavailable. Check browser WebGL support.");
    }
    return () => m?.remove();
  }, []);
  useEffect(() => {
    if (!map) return;
    const markers = sites.map((site) => {
      const element = document.createElement("button");
      element.className = "pin";
      const state = classification(site);
      element.dataset.water = state;
      element.ariaLabel = [
        site.name,
        site.kind === "business"
          ? t("Business", "Negocio")
          : t("Fountain", "Fuente"),
        status(site),
      ].join(", ");
      const ns = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("viewBox", "0 0 24 24");
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", statuses[state][2]);
      svg.append(path);
      element.append(svg);
      element.onclick = () => select(site);
      return new maplibre.Marker({ element })
        .setLngLat(site.coordinates)
        .addTo(map);
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [sites, map, select, es]);
  useEffect(() => {
    if (place && map) {
      const marker = new maplibre.Marker({ color: "#803bbb" })
        .setLngLat(place)
        .addTo(map);
      map.easeTo({ center: place, zoom: 14 });
      return () => {
        marker.remove();
      };
    }
  }, [map, place]);
  useEffect(() => {
    if (selected) map?.easeTo({ center: selected.coordinates, zoom: 16 });
  }, [selected, map]);
  function locate() {
    if (!map || !navigator.geolocation)
      return setNotice("Location unavailable in this browser.");
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setBusy(false);
        if (!root.current) return;
        const point: [number, number] = [coords.longitude, coords.latitude];
        onLocate?.(point);
        user.current?.remove();
        const dot = document.createElement("div");
        dot.className = "dot";
        user.current = new maplibre.Marker({ element: dot })
          .setLngLat(point)
          .addTo(map);
        map.easeTo({ center: point, zoom: 15 });
        setNotice("Your location is marked in blue.");
      },
      (error) => {
        setBusy(false);
        setNotice(
          error.code === 1
            ? "Location access denied. You can still browse the map."
            : "Unable to find your location. Try again.",
        );
      },
      { timeout: 12000 },
    );
  }
  const translated: Record<string, string> = {
    "Map failed to start. Reload this page.":
      "No se inició el mapa. Actualiza la página.",
    "The map could not display this area. Try zooming out or reloading.":
      "No se pudo mostrar esta zona. Aleja el mapa o actualiza la página.",
    "Map unavailable. Check browser WebGL support.":
      "Mapa no disponible. Revisa la compatibilidad con WebGL.",
    "Location unavailable in this browser.":
      "Ubicación no disponible en este navegador.",
    "Your location is marked in blue.": "Tu ubicación está marcada en azul.",
    "Location access denied. You can still browse the map.":
      "Permiso de ubicación denegado. Puedes explorar el mapa.",
    "Unable to find your location. Try again.":
      "No se pudo determinar tu ubicación. Inténtalo de nuevo.",
  };
  return (
    <section
      className="map"
      aria-label={t("Water access map", "Mapa de acceso al agua")}
    >
      <div className="map-surface" ref={root} />
      {drawing && !notice && (
        <div className="map-feedback">
          <LoadingWater>{t("Loading map…", "Cargando mapa…")}</LoadingWater>
        </div>
      )}
      <div className="controls">
        <button
          aria-label={t("Zoom in", "Acercar")}
          onClick={() => map?.zoomIn()}
        >
          <Plus />
        </button>
        <button
          aria-label={t("Zoom out", "Alejar")}
          onClick={() => map?.zoomOut()}
        >
          <Minus />
        </button>
        <button
          aria-label={t("Return to Fort Smith", "Volver a Fort Smith")}
          onClick={() => {
            user.current?.remove();
            onLocate?.();
            setNotice("");
            map?.easeTo({ center, zoom: 12, bearing: 0, pitch: 0 });
          }}
        >
          <House size={20} />
        </button>
      </div>
      <button className="locate" onClick={locate} disabled={busy}>
        {busy ? (
          <LoadingWater inline>{t("Locating…", "Localizando…")}</LoadingWater>
        ) : (
          <>
            <LocateFixed size={21} />
            {t("My location", "Mi ubicación")}
          </>
        )}
      </button>
      {notice && (
        <button role="status" className="notice" onClick={() => setNotice("")}>
          {t(notice, translated[notice] ?? notice)} ×
        </button>
      )}
    </section>
  );
}
