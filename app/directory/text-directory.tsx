"use client";
import { StatusFilter, useDeadlines } from "../status-filter";
import type { Filter } from "../../lib/water";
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
  const [filter, setFilter] = useState<Filter>("all");
  useDeadlines(sites);
  const matches = searchSites(sites ?? [], query, origin?.point, filter);
  return (
    <>
      <PublicHeader />
      <div className="reading" role="main">
        <h1>
          {t(
            "Water directory for Fort Smith",
            "Directorio de agua de Fort Smith",
          )}
        </h1>
        <p>
          {t(
            "Check availability before setting out. Choose “Available” for free drinking water confirmed at a recent inspection.",
            "Consulta la disponibilidad antes de salir. Solo los lugares marcados como Disponible tenían agua potable gratuita en la última inspección vigente.",
          )}
        </p>
        {offline && sites && (
          <p role="status" className="offline-alert">
            {t(
              "Offline · Information may be outdated. Last synced",
              "Sin conexión · Los datos pueden estar desactualizados. Última actualización",
            )}{" "}
            {new Date(syncedAt).toLocaleString(locale)}
          </p>
        )}
        <a
          href={t("/offline.html#en", "/offline.html#es")}
          className="saved-link"
        >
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
                setFilter(point ? "available" : "all");
                near(point);
              }}
            />
            <StatusFilter
              value={filter}
              change={(v) => {
                near(undefined);
                setFilter(v);
              }}
            />
            <p role="status">
              {matches.length
                ? t("Locations", "Lugares") + " · " + matches.length
                : sites.length
                  ? t("No matching locations", "Sin resultados")
                  : t("No locations listed", "No hay lugares registrados")}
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
