"use client";
import { useState } from "react";
import { LoadingWater } from "./ui";
import { useLanguage } from "./language";
import type { Site } from "../lib/water";
import { sendReport } from "./report-action";

export function Report({ site }: { site: Site }) {
  const { t } = useLanguage();
  const [state, set] = useState("");
  return (
    <details className="problem">
      <summary>{t("Report a problem", "Informar de un problema")}</summary>
      <p>
        {t(
          "Reports go to FSSP for review. No personal details needed.",
          "FSSP revisa los informes. No se requieren datos personales.",
        )}
      </p>
      {state === "sent" ? (
        <p role="status">
          {t(
            "Thank you. Your report is awaiting review.",
            "Gracias. Tu informe está pendiente de revisión.",
          )}
        </p>
      ) : (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const issue = String(
              new FormData(event.currentTarget).get("issue"),
            );
            set("sending");
            try {
              set(await sendReport(site.id, issue));
            } catch {
              set("error");
            }
          }}
        >
          <label>
            {t("Problem", "Problema")}
            <select name="issue">
              {site.kind === "fountain" && (
                <option value="Broken fountain">
                  {t("Broken fountain", "Fuente averiada")}
                </option>
              )}
              <option value="Water unavailable">
                {t("Water unavailable", "Agua no disponible")}
              </option>
              <option value="Incorrect location">
                {t("Incorrect location", "Ubicación incorrecta")}
              </option>
              <option value="Access changed">
                {t("Access changed", "Cambió el acceso")}
              </option>
            </select>
          </label>
          <button className="about" disabled={state === "sending"}>
            {state === "sending" ? (
              <LoadingWater inline>{t("Sending…", "Enviando…")}</LoadingWater>
            ) : (
              t("Send report", "Enviar informe")
            )}
          </button>
          {state && state !== "sending" && (
            <p role="alert">
              {state === "limited"
                ? t(
                    "Similar report received or limit reached. Try later.",
                    "Se recibió un informe similar o se alcanzó el límite. Inténtalo más tarde.",
                  )
                : t(
                    "Unable to report. Refresh and try again.",
                    "No se pudo enviar. Actualiza e inténtalo de nuevo.",
                  )}
            </p>
          )}
        </form>
      )}
    </details>
  );
}
