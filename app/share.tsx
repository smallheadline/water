"use client";
import { useState } from "react";
import { Share2, QrCode } from "lucide-react";
import { useLanguage } from "./language";
import { origin, localized, locationPath } from "../lib/urls";
export function Share({ id }: { id: string }) {
  const { t, es } = useLanguage();
  const [manual, setManual] = useState("");
  const [message, set] = useState("");
  const [busy, wait] = useState(false);
  const path = localized(locationPath(id), es);
  const url = () => new URL(path, origin ?? location.origin).href;
  async function share() {
    set("");
    setManual("");
    if (navigator.share) {
      try {
        await navigator.share({ url: url() });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url());
      set(t("Link copied.", "Enlace copiado."));
    } catch {
      setManual(url());
    }
  }
  async function download() {
    wait(true);
    set("");
    try {
      const { default: create } = await import("qrcode-generator");
      const code = create(0, "Q");
      code.addData(url());
      code.make();
      const svg = code.createSvgTag({ cellSize: 10, margin: 40 });
      const source = URL.createObjectURL(
        new Blob([svg], { type: "image/svg+xml" }),
      );
      const link = document.createElement("a");
      link.href = source;
      link.download = "fs-water-" + id + ".svg";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(source), 30000);
      set(
        t(
          "QR code prepared. Check the destination before printing.",
          "Código QR preparado. Comprueba el destino antes de imprimir.",
        ),
      );
    } catch {
      set(t("Unable to generate QR code.", "No se pudo crear el código QR."));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="sharing">
      <a href={path}>{t("Location link", "Enlace del lugar")}</a>
      <div>
        <button className="about" onClick={share}>
          <Share2 size={16} />
          {t("Share", "Compartir")}
        </button>
        <button className="about" disabled={busy} onClick={download}>
          <QrCode size={16} />
          {busy
            ? t("Preparing…", "Preparando…")
            : t("Download QR", "Descargar QR")}
        </button>
      </div>
      {manual && (
        <label>
          {t("Copy this link", "Copia este enlace")}
          <input readOnly value={manual} onFocus={(e) => e.target.select()} />
        </label>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
