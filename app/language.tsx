"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { spanishPath } from "./document-language";
import { localized } from "../lib/urls";
import { Globe } from "lucide-react";
import { Brand } from "./ui";
import { publicStatus } from "../lib/listing";
import { conditions, type Site } from "../lib/water";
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
const Language = createContext({
  alternate: "",
  es: false,
  selected: false,
  choose: (_es: boolean) => {},
});
export function PublicLanguage({
  children,
  initialLanguage,
}: {
  children: React.ReactNode;
  initialLanguage?: "en" | "es";
}) {
  const path = usePathname();
  const router = useRouter();
  const spanish = spanishPath(path);
  const base = spanish ? path.slice(3) || "/" : path;
  const routed =
    base === "/" ||
    base === "/about" ||
    base === "/directory" ||
    base.startsWith("/location/");
  // Public pages are dynamic. Revalidate on reconnect and return from a background tab.
  useEffect(() => {
    if (!routed || base === "/about") return;
    const refresh = () => {
      if (document.hidden || !navigator.onLine) return;
      if (base === "/") window.dispatchEvent(new Event("directory-refresh"));
      else router.refresh();
    };
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) refresh();
    };
    const timer = setInterval(refresh, 120000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", restored);
    if (base !== "/") window.addEventListener("online", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("pageshow", restored);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [base, routed, router]);
  const [preference, set] = useState<boolean>();
  const [offlineChoice, setOfflineChoice] = useState<boolean>();
  const es = routed
    ? (offlineChoice ?? spanish)
    : (preference ?? initialLanguage === "es");
  useEffect(() => {
    if (offlineChoice === undefined) return;
    function reconnect() {
      setOfflineChoice(undefined);
      router.replace(localized(base, offlineChoice), { scroll: false });
    }
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [offlineChoice, router, base]);
  useEffect(() => {
    if (routed) return;
    try {
      const stored = localStorage.getItem(key);
      if (stored === "en" || stored === "es") set(stored === "es");
    } catch {}
  }, [routed]);
  useEffect(() => {
    if (routed && offlineChoice === undefined) return;
    document.documentElement.lang = es ? "es" : "en";
    return () => {
      document.documentElement.lang = spanish ? "es" : "en";
    };
  }, [es, routed, spanish, offlineChoice]);
  function choose(spanish: boolean) {
    try {
      localStorage.setItem(key, spanish ? "es" : "en");
    } catch {}
    if (routed) {
      if (!navigator.onLine) return setOfflineChoice(spanish);
      router.push(localized(base, spanish), { scroll: false });
    } else set(spanish);
  }
  return (
    <Language.Provider
      value={{
        es,
        selected: preference !== undefined,
        choose,
        alternate: routed ? localized(base, !es) : "",
      }}
    >
      {children}
    </Language.Provider>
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
    return publicStatus(site, es);
  }
  return { es, t, status, operation, locale: es ? "es-US" : "en-US" };
}
// A browser with no saved choice must not reset an existing account to English.
export function EmailLanguage({
  onlySelected = false,
}: {
  onlySelected?: boolean;
}) {
  const { es, selected } = useContext(Language);
  if (onlySelected && !selected) return null;
  return <input type="hidden" name="language" value={es ? "es" : "en"} />;
}

export function LanguagePicker() {
  const { es, choose, alternate } = useContext(Language);
  return (
    <>
      {alternate && (
        <noscript>
          <a className="saved-link" lang={es ? "en" : "es"} href={alternate}>
            {es ? "English" : "Español"}
          </a>
        </noscript>
      )}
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
    </>
  );
}
export function PublicHeader() {
  const { t, es } = useLanguage();
  return (
    <>
      <header className="public-header">
        <a href={localized("/", es)}>
          <Brand />
        </a>
        <LanguagePicker />
      </header>
      <nav className="public-links" aria-label={t("Navigation", "Navegación")}>
        <a href={localized("/", es)}>{t("Map", "Mapa")}</a>
        <a href={localized("/directory", es)}>{t("List view", "Lista")}</a>
        <a href={localized("/about", es)}>{t("About", "Información")}</a>
        <a href="/login/register">
          {t("Register as a volunteer", "Registrarme como voluntario")}
        </a>
      </nav>
    </>
  );
}

export function Bilingual({ en, es }: { en: string; es: string }) {
  return useLanguage().t(en, es);
}
