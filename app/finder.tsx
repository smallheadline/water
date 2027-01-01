"use client";
import { localized } from "../lib/urls";
import { StatusFilter, useDeadlines } from "./status-filter";
import type { Filter } from "../lib/water";
import { useEffect, useMemo, useState, useRef } from "react";
import { Brand, LoadingWater, Skeleton } from "./ui";
import { SearchBox, Impact, type Origin } from "./search";
import { LanguagePicker, useLanguage } from "./language";
import { SiteDetails } from "./site-details";
import { Installation } from "./install";
import { saveDirectory } from "../lib/offline";
import { miles, searchSites } from "../lib/search";
import dynamic from "next/dynamic";
import {
  Droplet,
  Store,
  Info,
  X,
  Check,
  List,
  ArrowLeft,
  LogIn,
} from "lucide-react";
import { filterSites, type Site, type Kind } from "../lib/water";
function MapLabel() {
  const { t } = useLanguage();
  return t("Loading map…", "Cargando mapa…");
}
const WaterMap = dynamic(() => import("./map"), {
  ssr: false,
  loading: () => (
    <div className="map map-loading">
      <LoadingWater>
        <MapLabel />
      </LoadingWater>
    </div>
  ),
});
export default function Finder() {
  const { es, t, status, locale } = useLanguage();
  const labels = {
    fountain: t("Fountains", "Fuentes"),
    business: t("Businesses", "Negocios"),
  };
  const [sites, setSites] = useState<Site[]>([]);
  const [selected, select] = useState<Site>();
  const [saved, setSaved] = useState<boolean | null>(null);
  const [synced, setSynced] = useState<string>();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const disconnect = () => setOffline(true);
    const reconnect = () => {
      setOffline(false);
      select(undefined);
      setSites([]);
      setState("loading");
    };
    setOffline(!navigator.onLine);
    window.addEventListener("offline", disconnect);
    window.addEventListener("online", reconnect);
    return () => {
      window.removeEventListener("offline", disconnect);
      window.removeEventListener("online", reconnect);
    };
  }, []);
  const lastRefresh = useRef(0);
  const [refresh, reload] = useState(0);
  useEffect(() => {
    const update = () => reload((n) => n + 1);
    window.addEventListener("directory-refresh", update);
    return () => window.removeEventListener("directory-refresh", update);
  }, []);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    if (state !== "loading" && lastRefresh.current === refresh) return;
    lastRefresh.current = refresh;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/v2/locations", {
          signal: controller.signal,
          credentials: "omit",
          redirect: "error",
          cache: "no-store",
          referrerPolicy: "no-referrer",
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data) || controller.signal.aborted)
          return setFailure();
        setSites(data);
        select(
          (current) => current && data.find((s: Site) => s.id === current.id),
        );
        setState("ready");
        const time = response.headers.get("X-FSSP-Public-Sync");
        if (time && Number.isFinite(Date.parse(time))) {
          setSynced(time);
          if (process.env.NODE_ENV === "production") {
            void saveDirectory(data, time)
              .then(setSaved)
              .catch(() => setSaved(false));
          }
        }
      } catch {
        setFailure();
      }
    }
    function setFailure() {
      if (!controller.signal.aborted) {
        setSites([]);
        select(undefined);
        setState("error");
      }
    }
    void load();
    return () => controller.abort();
  }, [state, refresh]);
  const about = useRef<HTMLDialogElement>(null);
  const [kinds, setKinds] = useState<Kind[]>(["fountain", "business"]);
  const details = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!selected) return;
    details.current?.focus({ preventScroll: true });
    details.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  const [origin, near] = useState<Origin>();
  const [filter, setFilter] = useState<Filter>("all");
  const tick = useDeadlines(sites);
  const [query, change] = useState("");
  const visible = useMemo(
    () => searchSites(filterSites(sites, kinds), query, origin?.point, filter),
    [sites, kinds, origin, query, filter, tick],
  );
  const distance = (site: Site) =>
    origin && (
      <small>
        {miles(origin.point, site.coordinates).toFixed(2)}{" "}
        {t("mi straight line", "mi en línea recta")}
      </small>
    );
  return (
    <>
      <header className="flex items-center justify-between">
        <Brand />
        <a className="register-link" href="/login/register">
          {t("Volunteer", "Participar")}
        </a>
        <button className="about" onClick={() => about.current?.showModal()}>
          <Info size={18} />
          {t("About", "Información")}
        </button>
      </header>
      <main>
        <aside>
          <div className="filters">
            <div className="public-bar">
              <a className="text-mode" href={localized("/directory", es)}>
                <List size={17} />
                {t("List view · Low data", "Lista · Menos datos")}
              </a>
              <LanguagePicker />
            </div>
            <h1>{t("Find drinking water", "Buscar agua potable")}</h1>
            <noscript>
              <a className="saved-link" href={localized("/directory", es)}>
                {t(
                  "Browse water locations without the interactive map",
                  "Consulta los lugares sin el mapa interactivo",
                )}
              </a>
            </noscript>
            {offline && (
              <div className="offline-alert" role="status">
                <strong>
                  {t(
                    "Offline · Information may be outdated",
                    "Sin conexión · La información puede estar desactualizada",
                  )}
                </strong>
                {synced && (
                  <p>
                    {t("Last synced", "Última actualización")}{" "}
                    {new Date(synced).toLocaleString(locale)}
                  </p>
                )}
                <a href={t("/offline.html#en", "/offline.html#es")}>
                  {t("Open saved text directory", "Abrir directorio guardado")}
                </a>
              </div>
            )}
            <SearchBox
              query={query}
              origin={origin}
              change={(text) => {
                select(undefined);
                change(text);
              }}
              choose={(place) => {
                select(undefined);
                change("");
                setFilter(place ? "available" : "all");
                near(place);
              }}
            />

            <div
              role="group"
              aria-label={t("Location types", "Tipos de lugar")}
              className="flex gap-2 mt-3"
            >
              {(["fountain", "business"] as const).map((kind) => {
                const Icon = kind === "business" ? Store : Droplet;
                const on = kinds.includes(kind);
                return (
                  <button
                    key={kind}
                    aria-pressed={on}
                    onClick={() => {
                      select(undefined);
                      setKinds(
                        on ? kinds.filter((k) => k !== kind) : [...kinds, kind],
                      );
                    }}
                  >
                    <Icon size={18} />
                    {labels[kind]}
                    {on && <Check size={15} />}
                  </button>
                );
              })}
            </div>
            <StatusFilter
              legend
              value={filter}
              change={(v) => {
                select(undefined);
                near(undefined);
                setFilter(v);
              }}
            />
          </div>
          <section className="results" aria-live="polite">
            {state === "loading" ? (
              <>
                <LoadingWater>
                  {t("Loading locations…", "Cargando lugares…")}
                </LoadingWater>
                <Skeleton />
              </>
            ) : state === "error" ? (
              <div role="alert">
                <h2>{t("Locations unavailable", "Lugares no disponibles")}</h2>
                {!offline && (
                  <a
                    className="saved-link"
                    href={t("/offline.html#en", "/offline.html#es")}
                  >
                    {t(
                      "Check saved text directory",
                      "Consultar el directorio guardado",
                    )}
                  </a>
                )}
                <p>
                  {t(
                    "Check your connection and try again.",
                    "Comprueba tu conexión e inténtalo de nuevo.",
                  )}
                </p>
                <button
                  className="about mt-3"
                  onClick={() => setState("loading")}
                >
                  {t("Try again", "Reintentar")}
                </button>
              </div>
            ) : selected && visible.includes(selected) ? (
              <>
                <button
                  className="flex gap-2 text-blue-700 mb-5"
                  onClick={() => select(undefined)}
                >
                  <ArrowLeft />
                  {t("All locations", "Todos los lugares")}
                </button>
                <small>{labels[selected.kind]}</small>
                <h2 ref={details} tabIndex={-1}>
                  {selected.name}
                </h2>
                {distance(selected)}
                <SiteDetails site={selected} offline={offline} />
              </>
            ) : (
              <>
                {visible.length > 0 && (
                  <div className="flex items-center gap-2 font-bold">
                    {t("Locations", "Lugares")}{" "}
                    <span className="count">{visible.length}</span>
                  </div>
                )}
                {visible.map((site) => (
                  <button
                    className="site-row"
                    key={site.id}
                    onClick={() => select(site)}
                  >
                    {site.name}
                    {distance(site)}
                    <small>{site.address}</small>
                    <small>
                      {offline &&
                        t(
                          "Offline · Last known status · ",
                          "Sin conexión · Último estado · ",
                        )}
                      {status(site)}
                    </small>
                  </button>
                ))}
                {!visible.length && (
                  <div className="empty">
                    <svg viewBox="0 0 180 110" width="172" aria-hidden="true">
                      <circle cx="92" cy="54" r="51" fill="#eef7ff" />
                      <path
                        d="M12 89 36 44 76 54 111 39 149 47 169 91 122 102 70 93Z"
                        fill="#cfe7ff"
                      />
                      <path d="M76 54 111 39 122 102 70 93Z" fill="#a8d3ff" />
                      <path
                        d="M27 61 73 76 115 60 157 68M47 97 53 70 43 45M138 45 134 65 149 97"
                        stroke="white"
                        strokeWidth="5"
                        fill="none"
                      />
                      <path
                        d="M42 84 Q66 60 80 80 T118 83 139 78"
                        stroke="#2672dc"
                        strokeDasharray="3 5"
                        strokeLinecap="round"
                        strokeWidth="2.5"
                        fill="none"
                      />
                      <path
                        d="M91 76Q62 46 62 32A29 29 0 1 1 120 32Q120 46 91 76"
                        fill="#1063d9"
                        stroke="white"
                        strokeWidth="3"
                      />
                      <Droplet
                        x={77}
                        y={17}
                        size={28}
                        color="white"
                        fill="white"
                      />
                    </svg>
                    <div>
                      <h2>
                        {!kinds.length
                          ? t(
                              "Choose a location type",
                              "Elige un tipo de lugar",
                            )
                          : sites.length
                            ? t(
                                "No matching locations",
                                "No hay lugares que coincidan",
                              )
                            : t(
                                "No locations listed",
                                "No hay lugares registrados",
                              )}
                      </h2>
                      {sites.length > 0 && (
                        <p>
                          {t(
                            "Check your filters or search again.",
                            "Revisa los filtros o busca de nuevo.",
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
          <footer>
            <section className="map-guide">
              <h2>
                {t(
                  "Water access in Fort Smith, Arkansas",
                  "Acceso al agua en Fort Smith, Arkansas",
                )}
              </h2>
              <p>
                {t(
                  "ARWater lists public drinking fountains and businesses offering free water bottle refills without a purchase. Fort Smith Students for Progress runs this independent directory. ARWater does not handle utility accounts or water bills.",
                  "ARWater incluye fuentes públicas y negocios donde puedes rellenar tu botella gratis sin comprar nada. Fort Smith Students for Progress gestiona este directorio independiente. ARWater no gestiona cuentas ni facturas del servicio de agua.",
                )}
              </p>
              <p>
                {t(
                  "Volunteers check sites in person. Administrators review the evidence. “Available” means a recent inspection confirmed the source was working and the water was potable. “Seasonally unavailable” marks a confirmed closure. “Out of service” means a malfunction. “Unconfirmed” includes overdue checks and suspected closures.",
                  "El voluntariado visita cada lugar y la administración revisa las pruebas. Solo Disponible indica que en la última inspección se confirmó el suministro de agua potable. Los cierres de temporada están confirmados. Fuera de servicio indica una avería. Sin confirmar incluye revisiones vencidas y posibles cierres.",
                )}
              </p>
              <a className="saved-link" href={localized("/about", es)}>
                {t("Verification and reporting", "Verificación e informes")}
              </a>
            </section>
            {!offline && <Impact key={tick} />}
            <div className="water-tools">
              <Installation saved={saved} />
              <a
                className="saved-link"
                href={t("/offline.html#en", "/offline.html#es")}
              >
                {t("Saved directory", "Directorio guardado")}
              </a>
            </div>
            <div className="credit">
              <a href={localized("/about", es)}>
                {t("Founded by FSSP", "Fundado por FSSP")}
              </a>
              <a href="/login/register">
                {t("Register as a volunteer", "Registrarme como voluntario")}
              </a>
              <a href="/login" className="inline-flex items-center gap-1">
                <LogIn size={16} />{" "}
                {t("Volunteer portal", "Portal de voluntariado")}
              </a>
            </div>
          </footer>
        </aside>
        <WaterMap
          sites={visible}
          select={select}
          selected={selected}
          place={origin?.device ? undefined : origin?.point}
          device={origin?.device ? origin.point : undefined}
          onLocate={(point) => {
            select(undefined);
            change("");
            setFilter(point ? "available" : "all");
            near(
              point
                ? { label: "your position", point, device: true }
                : undefined,
            );
          }}
        />
      </main>
      <dialog ref={about} aria-label={t("About ARWater", "Sobre ARWater")}>
        <button
          className="float-right p-2"
          aria-label={t("Close", "Cerrar")}
          onClick={() => about.current?.close()}
        >
          <X />
        </button>
        <h2>{t("About ARWater", "Sobre ARWater")}</h2>
        <p>
          {t(
            "Fort Smith Students for Progress (FSSP) founded ARWater with the Fort Smith Water Access Project. The directory currently covers Fort Smith, Arkansas.",
            "Fort Smith Students for Progress (FSSP) fundó ARWater con el proyecto Fort Smith Water Access Project. El directorio cubre Fort Smith, Arkansas.",
          )}
        </p>
        <a href={localized("/about", es)} className="saved-link">
          {t(
            "Verification, privacy and business participation →",
            "Verificación, privacidad y participación de negocios →",
          )}
        </a>
      </dialog>
    </>
  );
}
