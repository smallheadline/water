"use client";
import { useEffect, useState } from "react";
import { useLanguage } from "./language";
import { Smartphone } from "lucide-react";

export function Installation({ saved }: { saved: boolean | null }) {
  const { t } = useLanguage();
  const [shell, setShell] = useState<boolean | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const update = () =>
      setInstalled(
        standalone.matches ||
          Boolean(
            (navigator as Navigator & { standalone?: boolean }).standalone,
          ),
      );
    update();
    standalone.addEventListener("change", update);
    if (
      process.env.NODE_ENV === "production" &&
      window.isSecureContext &&
      "serviceWorker" in navigator
    ) {
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then(() => navigator.serviceWorker.ready)
        .then(() => setShell(true))
        .catch(() => setShell(false));
    } else setShell(false);
    return () => standalone.removeEventListener("change", update);
  }, []);
  return (
    <details className="installation">
      <summary>
        <Smartphone size={17} aria-hidden="true" />
        {installed
          ? t("Offline access", "Acceso sin conexión")
          : t("Install FS Water", "Instalar FS Water")}
      </summary>
      {!installed && (
        <>
          <p>
            <b>iPhone / iPad</b> ·{" "}
            {t(
              "In Safari, open Share, then Add to Home Screen. Enable Open as Web App if shown and tap Add.",
              "En Safari, abre Compartir y elige Agregar a inicio. Si aparece, activa Abrir como app web y toca Agregar.",
            )}
          </p>
          <p>
            <b>Android</b> ·{" "}
            {t(
              "In Chrome, open the ⋮ menu, choose Add to Home screen, then Install if offered.",
              "En Chrome, abre el menú ⋮, elige Agregar a la pantalla principal y luego Instalar si aparece.",
            )}
          </p>
        </>
      )}
      <p>
        {t(
          "Open the installed app online once. Only the public text directory is available offline. Maps and volunteer tools require a connection.",
          "Abre la aplicación instalada con conexión una vez. Solo el directorio público de texto funciona sin conexión. Los mapas y las herramientas del voluntariado requieren conexión.",
        )}
      </p>
      <p role="status">
        {shell === false || saved === false
          ? t(
              "Offline saving unavailable.",
              "No se puede guardar sin conexión.",
            )
          : shell && saved
            ? t(
                "Public directory saved for offline use.",
                "Directorio público guardado para usar sin conexión.",
              )
            : t(
                "Waiting for a successful sync.",
                "Esperando la sincronización.",
              )}
      </p>
    </details>
  );
}
