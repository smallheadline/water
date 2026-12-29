"use client";
import { PublicLanguage, PublicHeader, useLanguage } from "../../language";
function ErrorMessage({ reset }: { reset: () => void }) {
  const { t } = useLanguage();
  return (
    <>
      <PublicHeader />
      <div className="reading" role="alert">
        <p>
          {t(
            "Unable to check this listing.",
            "No se pudo consultar esta ficha.",
          )}
        </p>
        <button className="about" onClick={reset}>
          {t("Try again", "Reintentar")}
        </button>
      </div>
    </>
  );
}
export default function ErrorView({ reset }: { reset: () => void }) {
  return (
    <PublicLanguage>
      <ErrorMessage reset={reset} />
    </PublicLanguage>
  );
}
