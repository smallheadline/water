"use client";
import { useDeadlines } from "./status-filter";
import { classification, type Site } from "../lib/water";
import { useLanguage, PublicHeader, useOffline } from "./language";
import { localized, locationPath } from "../lib/urls";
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
          "Google Maps receives only the destination.",
          "Google Maps solo recibe el destino.",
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
  const { es, t, status, operation, locale } = useLanguage();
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
      <p>
        {t("Last reported", "Último informe")} · {operation(site)} ·{" "}
        {site.nonpotable
          ? t("Nonpotable water", "Agua no potable")
          : site.potableWaterConfirmed
            ? t("Potable water confirmed", "Agua potable confirmada")
            : t("Potability unconfirmed", "Potabilidad sin confirmar")}
      </p>
      <p>{site.address}</p>
      <p>
        <b>{t("Access", "Acceso")}</b> {site.directions}
      </p>
      <p>
        <b>{t("Opening hours", "Horario")}</b> {site.hours || missing}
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
        {t("Last verified", "Última verificación")}{" "}
        {new Date(site.verifiedAt).toLocaleDateString(locale, {
          timeZone: "America/Chicago",
        })}{" "}
        · {t("Availability can change.", "La disponibilidad puede cambiar.")}
      </small>
      {!offline && classification(site) === "available" && (
        <Directions site={site} />
      )}
      {compact ? (
        <a
          className="saved-link"
          aria-label={
            t("Details and reports for ", "Detalles e informes de ") + site.name
          }
          href={localized(locationPath(site.id), es)}
        >
          {t("Details and reports", "Detalles e informes")}
        </a>
      ) : (
        <>
          {!offline && <Report key={site.id} site={site} />}
          <Share id={site.id} />
        </>
      )}
    </div>
  );
}
export function PublicSite({ site }: { site?: Site }) {
  const { t } = useLanguage();
  const offline = useOffline();
  useDeadlines(site ? [site] : null);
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
                "This location may be suspended, removed or no longer listed. Check the directory.",
                "Este lugar puede estar suspendido o ya no estar en la lista. Consulta el directorio actual.",
              )}
            </p>
          </article>
        )}
        <a className="saved-link" href={t("/directory", "/es/directory")}>
          {t("All locations", "Todos los lugares")}
        </a>
      </div>
    </>
  );
}
