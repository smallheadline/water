"use client";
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
  MapPin,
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
  const { t, status, locale } = useLanguage();
  const labels = {
    fountain: t("Public fountains", "Fuentes públicas"),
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
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    if (state !== "loading") return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/locations", {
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
      if (!controller.signal.aborted) setState("error");
    }
    void load();
    return () => controller.abort();
  }, [state]);
  const about = useRef<HTMLDialogElement>(null);
  const [kinds, setKinds] = useState<Kind[]>(["fountain", "business"]);
  const details = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!selected) return;
    details.current?.focus({ preventScroll: true });
    details.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  const [origin, near] = useState<Origin>();
  const [query, change] = useState("");
  const visible = useMemo(
    () => searchSites(filterSites(sites, kinds), query, origin?.point),
    [sites, kinds, origin, query],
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
        <button className="about" onClick={() => about.current?.showModal()}>
          <Info size={18} />
          {t("About", "Información")}
        </button>
      </header>
      <main>
        <aside>
          <div className="filters">
            <div className="public-bar">
              <div className="city">
                <MapPin size={16} />
                Fort Smith, AR
              </div>
              <LanguagePicker />
            </div>
            <a className="text-mode" href="/directory">
              {t(
                "Low data · Text directory",
                "Ahorro de datos · Directorio sin mapa",
              )}
            </a>
            <h1>{t("Find free water", "Encuentra agua gratis")}</h1>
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
                <a href="/offline.html">
                  {t("Open saved text directory", "Abrir directorio guardado")}
                </a>
              </div>
            )}
            <p>
              {t(
                "Free drinking water. No purchase required.",
                "Agua potable gratuita. No se requiere compra.",
              )}
            </p>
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
                near(place);
              }}
            />
            <small>
              {t(
                "My location loads OpenStreetMap tiles for your area. GPS is never saved.",
                "Mi ubicación carga mapas de OpenStreetMap de tu zona. No se guarda tu GPS.",
              )}
            </small>
            <div
              role="group"
              aria-label={t("Location types", "Tipos de lugar")}
              className="flex gap-2 mt-5"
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
          </div>
          <section className="results" aria-live="polite">
            {state === "loading" ? (
              <>
                <LoadingWater>
                  {t("Loading water locations…", "Cargando lugares con agua…")}
                </LoadingWater>
                <Skeleton />
              </>
            ) : state === "error" ? (
              <div role="alert">
                <h2>{t("Locations unavailable", "Lugares no disponibles")}</h2>
                {!offline && (
                  <a className="saved-link" href="/offline.html">
                    {t(
                      "Check saved text directory",
                      "Consultar el directorio guardado",
                    )}
                  </a>
                )}
                <p>
                  {t(
                    "We couldn’t load the directory. You can still browse the map.",
                    "No se pudo cargar el directorio. Puedes explorar el mapa.",
                  )}
                </p>
                <button
                  className="about mt-3"
                  onClick={() => setState("loading")}
                >
                  {t("Try again", "Reintentar")}
                </button>
              </div>
            ) : selected ? (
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
                <div className="flex items-center gap-2 font-bold">
                  {t("Locations", "Lugares")}{" "}
                  <span className="count">{visible.length}</span>
                </div>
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
                                "No verified locations yet",
                                "Aún no hay lugares verificados",
                              )}
                      </h2>
                      <p>
                        {!kinds.length || sites.length
                          ? t(
                              "Clear your search or change the filters to see more results.",
                              "Borra la búsqueda o cambia los filtros para ver más resultados.",
                            )
                          : t(
                              "We’ll add fountains and businesses here as we verify free water access.",
                              "Añadiremos fuentes y negocios a medida que verifiquemos el acceso gratuito.",
                            )}
                      </p>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
          <footer>
            {!offline && <Impact />}
            <div className="water-tools">
              <Installation saved={saved} />
              <a className="saved-link" href="/offline.html">
                {t("Saved directory", "Directorio guardado")}
              </a>
            </div>
            <div className="credit">
              <span>
                {t("A community project by", "Un proyecto comunitario de")}{" "}
                <b>FSSP</b>
              </span>
              <a href="/login" className="inline-flex items-center gap-1">
                <LogIn size={16} />{" "}
                {t("Volunteer sign in", "Acceso para voluntarios")}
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
            near(
              point
                ? { label: "your position", point, device: true }
                : undefined,
            );
          }}
        />
      </main>
      <dialog
        ref={about}
        aria-label={t("About this project", "Sobre el proyecto")}
      >
        <button
          className="float-right p-2"
          aria-label={t("Close", "Cerrar")}
          onClick={() => about.current?.close()}
        >
          <X />
        </button>
        <h2>{t("About this project", "Sobre el proyecto")}</h2>
        <p>
          {t(
            "Fort Smith Students for Progress (FSSP) helps residents find free drinking water without an account. Only directory listings are verified.",
            "Fort Smith Students for Progress (FSSP) ayuda a encontrar agua potable gratuita sin registrarse. Solo se verifican los lugares del directorio.",
          )}
        </p>
        <a href="/about" className="saved-link">
          {t(
            "Verification, privacy and business participation →",
            "Verificación, privacidad y participación de negocios →",
          )}
        </a>
      </dialog>
    </>
  );
}
