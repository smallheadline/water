"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { Globe } from "lucide-react";
import { Brand } from "./ui";
import {
  classification,
  statuses,
  overdue,
  conditions,
  type Site,
} from "../lib/water";
const key = "fs-water-language";
export function useOffline() {
  const [offline, set] = useState(false);
  useEffect(() => {
    const update = () => set(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return offline;
}
const Language = createContext({ es: false, choose: (_es: boolean) => {} });
export function PublicLanguage({ children }: { children: React.ReactNode }) {
  const [es, set] = useState(false);
  useEffect(() => {
    try {
      set(localStorage.getItem(key) === "es");
    } catch {}
  }, []);
  useEffect(() => {
    document.documentElement.lang = es ? "es" : "en";
    return () => {
      document.documentElement.lang = "en";
    };
  }, [es]);
  function choose(spanish: boolean) {
    set(spanish);
    try {
      localStorage.setItem(key, spanish ? "es" : "en");
    } catch {}
  }
  return (
    <Language.Provider value={{ es, choose }}>{children}</Language.Provider>
  );
}
export function useLanguage() {
  const { es } = useContext(Language);
  const t = (en: string, spanish: string) => (es ? spanish : en);
  function operation(site: Site) {
    if (
      site.operationalStatus === "seasonal_unavailable" &&
      !site.seasonalConfirmed
    )
      return t("Suspected seasonal closure", "Posible cierre estacional");
    const translated = {
      working: "En servicio",
      broken: "Fuera de servicio",
      seasonal_unavailable: "No disponible por temporada",
      unknown: "Estado desconocido",
    };
    return t(
      conditions[site.operationalStatus],
      translated[site.operationalStatus],
    );
  }
  function status(site: Site) {
    const label = statuses[classification(site)][es ? 1 : 0];
    return [
      label,
      site.operationalStatus === "seasonal_unavailable" &&
        !site.seasonalConfirmed &&
        operation(site),
      site.nonpotable && t("Do not drink", "No beber"),
      overdue(site) && t("Reinspection due", "Reinspección pendiente"),
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return { es, t, status, operation, locale: es ? "es-US" : "en-US" };
}
export function LanguagePicker() {
  const { es, choose } = useContext(Language);
  return (
    <label className="language">
      <Globe aria-hidden="true" size={17} />
      <select
        aria-label="Language / Idioma"
        value={es ? "es" : "en"}
        onChange={(e) => choose(e.target.value === "es")}
      >
        <option lang="en" value="en">
          English
        </option>
        <option lang="es" value="es">
          Español
        </option>
      </select>
    </label>
  );
}
export function PublicHeader() {
  const { t } = useLanguage();
  return (
    <>
      <header className="public-header">
        <a href="/">
          <Brand />
        </a>
        <LanguagePicker />
      </header>
      <nav className="public-links" aria-label={t("Navigation", "Navegación")}>
        <a href="/">{t("Map", "Mapa")}</a>
        <a href="/directory">{t("List view", "Lista")}</a>
        <a href="/about">{t("About", "Información")}</a>
        <a href="/volunteer/apply">
          {t("Become a volunteer", "Solicitar voluntariado")}
        </a>
      </nav>
    </>
  );
}

export function Bilingual({ en, es }: { en: string; es: string }) {
  return useLanguage().t(en, es);
}
