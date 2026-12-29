"use client";
import { useEffect, useState } from "react";
import { Installation } from "../install";
import { saveDirectory } from "../../lib/offline";
import { type Site } from "../../lib/water";
import { searchSites, miles } from "../../lib/search";
import { type Origin, SearchBox } from "../search";
import { SiteDetails } from "../site-details";
import { PublicHeader, useLanguage, useOffline } from "../language";
export default function TextDirectory({
  sites,
  syncedAt,
}: {
  sites: Site[] | null;
  syncedAt: string;
}) {
  const { t, locale } = useLanguage();
  const offline = useOffline();
  const [saved, setSaved] = useState<boolean | null>(null);
  useEffect(() => {
    if (sites && process.env.NODE_ENV === "production") {
      void saveDirectory(sites, syncedAt)
        .then(setSaved)
        .catch(() => setSaved(false));
    }
  }, [sites, syncedAt]);
  const [query, change] = useState("");
  const [origin, near] = useState<Origin>();
  const matches = searchSites(sites ?? [], query, origin?.point);
  return (
    <>
      <PublicHeader />
      <div className="reading" role="main">
        <h1>{t("Water directory", "Directorio de agua")}</h1>
        {offline && sites && (
          <p role="status" className="offline-alert">
            {t(
              "Offline · Information may be outdated. Last synced",
              "Sin conexión · Los datos pueden estar desactualizados. Última actualización",
            )}{" "}
            {new Date(syncedAt).toLocaleString(locale)}
          </p>
        )}
        <p>
          {t(
            "Low data · No map tiles. Check the last reported status before visiting.",
            "Ahorro de datos · Sin mapa. Consulta el último estado antes de ir.",
          )}
        </p>
        <a href="/offline.html" className="saved-link">
          {t("Saved directory", "Directorio guardado")}
        </a>
        <Installation saved={sites ? saved : false} />
        {!sites ? (
          <p role="alert">
            {t(
              "Directory unavailable. Try again later.",
              "Directorio no disponible. Inténtalo más tarde.",
            )}
          </p>
        ) : (
          <>
            <SearchBox
              textOnly
              query={query}
              change={change}
              origin={origin}
              choose={(point) => {
                change("");
                near(point);
              }}
            />
            <p role="status">
              {matches.length
                ? t("Locations", "Lugares") + " · " + matches.length
                : t("No matching locations", "No hay lugares que coincidan")}
            </p>
            {matches.map((site) => (
              <article key={site.id}>
                <small>
                  {site.kind === "fountain"
                    ? t("Public fountain", "Fuente pública")
                    : t("Participating business", "Negocio participante")}
                  {origin &&
                    " · " +
                      miles(origin.point, site.coordinates).toFixed(2) +
                      t(" mi straight line", " mi en línea recta")}
                </small>
                <h2>{site.name}</h2>
                <SiteDetails site={site} compact offline={offline} />
              </article>
            ))}
          </>
        )}
      </div>
    </>
  );
}
