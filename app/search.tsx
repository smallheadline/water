"use client";
import { useEffect, useState } from "react";
import { useLanguage } from "./language";
import { Search, Navigation } from "lucide-react";
import { LoadingWater } from "./ui";
import type { Point } from "../lib/search";
export type Origin = { label: string; point: Point; device?: boolean };

export function SearchBox({
  query,
  change,
  origin,
  choose,
  textOnly = false,
}: {
  textOnly?: boolean;
  query: string;
  change: (text: string) => void;
  origin?: Origin;
  choose: (place?: Origin) => void;
}) {
  const { t, es } = useLanguage();
  const [results, set] = useState<Origin[]>([]);
  const [message, say] = useState("");
  const [operation, wait] = useState<"device" | "place" | null>(null);
  const busy = operation !== null;
  return (
    <div className="lookup">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          wait("place");
          set([]);
          say("");
          try {
            const r = await fetch("/api/place", {
              method: "POST",
              headers: { "X-Water-Search": "place" },
              body: query,
            });
            if (!r.ok) {
              say(
                r.status === 429
                  ? t(
                      "Place search limit reached. Try later or search listings locally.",
                      "Se alcanzó el límite de búsquedas. Prueba más tarde o busca en el directorio.",
                    )
                  : t(
                      "Enter a public Fort Smith address or landmark. If unavailable, use local listings.",
                      "Escribe una dirección pública o referencia de Fort Smith. Si no funciona, usa el directorio.",
                    ),
              );
              return;
            }
            const places = await r.json();
            set(places);
            if (!places.length)
              say(
                t(
                  "No nearby place found. Try a street or landmark.",
                  "No se encontraron lugares cercanos. Prueba otra calle o referencia.",
                ),
              );
          } catch {
            say(
              t(
                "Place lookup unavailable. Local search still works.",
                "Búsqueda externa no disponible. Puedes buscar en el directorio.",
              ),
            );
          } finally {
            wait(null);
          }
        }}
      >
        <label htmlFor="find">
          {t("Search water listings", "Buscar en el directorio")}
        </label>
        <input
          id="find"
          type="search"
          autoComplete="off"
          maxLength={100}
          disabled={busy}
          value={query}
          placeholder={t(
            "Name, street, address or landmark",
            "Nombre, calle, dirección o referencia",
          )}
          onChange={(e) => {
            set([]);
            say("");
            change(e.target.value);
          }}
        />
        <div className="search-actions">
          <button className="about" disabled={busy || query.trim().length < 3}>
            {operation === "place" ? (
              <LoadingWater inline>{t("Searching…", "Buscando…")}</LoadingWater>
            ) : (
              <>
                <Search size={16} />
                {t("Find place", "Buscar lugar")}{" "}
              </>
            )}
          </button>
          <button
            type="button"
            className="about"
            disabled={busy}
            onClick={() => {
              if (!navigator.geolocation)
                return say(
                  t("Location unavailable.", "Ubicación no disponible."),
                );
              wait("device");
              say("");
              set([]);
              navigator.geolocation.getCurrentPosition(
                ({ coords }) => {
                  choose({
                    label: "your position",
                    device: true,
                    point: [coords.longitude, coords.latitude],
                  });
                  say("");
                  wait(null);
                },
                () => {
                  say(
                    t(
                      "Location unavailable. Check permissions or enter a place.",
                      "Ubicación no disponible. Revisa los permisos o escribe un lugar.",
                    ),
                  );
                  wait(null);
                },
                { timeout: 12000 },
              );
            }}
          >
            {operation === "device" ? (
              <LoadingWater inline>
                {t("Locating…", "Localizando…")}
              </LoadingWater>
            ) : (
              <>
                <Navigation size={16} />
                {t("Nearest water", "Agua más cercana")}{" "}
              </>
            )}
          </button>
        </div>
        <small>
          {t(
            "Find place sends typed text to Photon",
            "Buscar lugar envía el texto a Photon",
          )}{" "}
          (©{" "}
          <a href="https://www.openstreetmap.org/copyright" rel="noreferrer">
            OpenStreetMap
          </a>
          ).{" "}
          {t(
            "Public places only. Nearest water sorts locally.",
            "Solo lugares públicos. La distancia se calcula en tu dispositivo.",
          )}
        </small>
      </form>
      {message && <p role="status">{message}</p>}
      {results.map((p, i) => (
        <button
          className="about"
          key={i}
          onClick={() => {
            choose(p);
            set([]);
          }}
        >
          {t("Near", "Cerca de")} {p.label}
        </button>
      ))}
      {origin && (
        <p>
          {es
            ? "Distancia en línea recta desde " +
              (origin.device ? "tu posición" : origin.label) +
              ", no a pie."
            : "Sorted by straight-line distance from " +
              origin.label +
              ", not walking distance."}{" "}
          {origin.device || textOnly
            ? t("Check availability.", "Comprueba la disponibilidad.")
            : t(
                "Purple marks the search point, not a water source.",
                "El punto morado indica tu búsqueda, no una fuente de agua.",
              )}
        </p>
      )}
      {(query || origin) && (
        <button
          className="clear"
          onClick={() => {
            choose();
            set([]);
            say("");
          }}
          disabled={busy}
        >
          {t("Clear search and distance", "Borrar búsqueda y distancia")}
        </button>
      )}
    </div>
  );
}
export function Impact() {
  const { es } = useLanguage();
  const [data, set] = useState<Record<string, number>>();
  useEffect(() => {
    void fetch("/api/impact")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Number.isInteger(d?.working)) set(d);
      })
      .catch(() => {});
  }, []);
  if (!data) return null;
  if (es)
    return (
      <details className="impact">
        <summary>
          Impacto · {data.working} en servicio según la verificación
        </summary>
        <p>
          {data.sources} lugares verificados · {data.fountains} fuentes ·{" "}
          {data.businesses} negocios
        </p>
        <p>
          {data.broken} fuera de servicio · {data.seasonal} no disponibles por
          temporada · {data.unknown} sin estado conocido
        </p>
        <p>
          {data.overdue} lugares adicionales pendientes de reinspección.
          Comprueba el horario y el acceso.
        </p>
        <p>
          {data.visits} reinspecciones · {data.contributors} colaboradores
          activos
        </p>
      </details>
    );
  return (
    <details className="impact">
      <summary>Project impact · {data.working} verified working</summary>
      <p>
        {data.sources} currently verified · {data.fountains} fountains ·{" "}
        {data.businesses} businesses
      </p>
      <p>
        {data.broken} broken · {data.seasonal} seasonally unavailable ·{" "}
        {data.unknown} status unknown
      </p>
      <p>
        {data.overdue} additional listings due for reinspection. Check hours and
        access before visiting.
      </p>
      <p>
        {data.visits} completed reinspections · {data.contributors} active
        contributors
      </p>
    </details>
  );
}
