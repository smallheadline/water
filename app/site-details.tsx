"use client";
import type { Site } from "../lib/water";
import { useLanguage, PublicHeader, useOffline } from "./language";
import { Share } from "./share";
import { Report } from "./report";
export function Directions({ site }: { site: Site }) {
  const { t } = useLanguage();
  return (
    <>
      <a
        className="directions"
        target="_blank"
        rel="noreferrer"
        href={
          "https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=" +
          site.coordinates[1] +
          "," +
          site.coordinates[0]
        }
      >
        {t("Walking directions ↗", "Indicaciones a pie ↗")}
      </a>
      <small>
        {t(
          "Opens Google Maps with only the destination. Google may ask for your starting location.",
          "Abre Google Maps solo con el destino. Google puede pedir tu punto de partida.",
        )}
      </small>
    </>
  );
}
export function SiteDetails({
  site,
  offline = false,
  compact = false,
}: {
  site: Site;
  offline?: boolean;
  compact?: boolean;
}) {
  const { es, t, status, locale } = useLanguage();
  const missing = t("Not recorded", "Sin datos");
  return (
    <div className="site-details">
      <p className="font-semibold">
        {offline &&
          t(
            "Offline · Last known status · ",
            "Sin conexión · Último estado · ",
          )}
        {status(site)}
      </p>
      <p>{site.address}</p>
      <p>
        <b>{t("Access", "Acceso")}</b> {site.directions}
      </p>
      <p>
        <b>{t("Hours", "Horario")}</b> {site.hours || missing}
      </p>
      <p>
        <b>{t("Accessibility", "Accesibilidad")}</b>{" "}
        {site.accessibility || missing}
      </p>
      {es && (
        <small>
          Las observaciones se muestran en el idioma original de la inspección.
        </small>
      )}
      <small>
        {t("Verified", "Verificado el")}{" "}
        {new Date(site.verifiedAt).toLocaleDateString(locale, {
          timeZone: "America/Chicago",
        })}{" "}
        · {t("Availability can change.", "La disponibilidad puede cambiar.")}
      </small>
      <Directions site={site} />
      {compact ? (
        <a className="saved-link" href={"/location/" + site.id}>
          {t("Details, sharing and reports", "Detalles, compartir e informar")}
        </a>
      ) : (
        <>
          <Share id={site.id} />
          {!offline && <Report key={site.id} site={site} />}
        </>
      )}
    </div>
  );
}
export function PublicSite({ site }: { site?: Site }) {
  const { t } = useLanguage();
  const offline = useOffline();
  return (
    <>
      <PublicHeader />
      <div className="reading" role="main">
        {site ? (
          <article>
            <small>
              {site.kind === "fountain"
                ? t("Public fountain", "Fuente pública")
                : t("Participating business", "Negocio participante")}
            </small>
            <h1>{site.name}</h1>
            <SiteDetails site={site} offline={offline} />
          </article>
        ) : (
          <article>
            <h1>{t("Listing unavailable", "Ficha no disponible")}</h1>
            <p>
              {t(
                "This location may be suspended, removed or no longer listed. Please check the current directory.",
                "Este lugar puede estar suspendido o ya no estar en la lista. Consulta el directorio actual.",
              )}
            </p>
          </article>
        )}
        <a className="saved-link" href="/directory">
          {t("All locations", "Todos los lugares")}
        </a>
      </div>
    </>
  );
}
