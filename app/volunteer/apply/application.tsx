"use client";
import { useActionState } from "react";
import { EmailLanguage, PublicHeader, useLanguage } from "../../language";
import { apply } from "./action";
export default function Application({ ticket }: { ticket: string }) {
  const { t } = useLanguage();
  const [status, submit, pending] = useActionState(apply, "");
  return (
    <>
      <PublicHeader />
      <div className="field" role="main">
        <div className="field-wrap">
          <h1>{t("Invitation request", "Solicitud de invitación")}</h1>
          <a href="/login/register">
            {t(
              "Register directly without an invitation",
              "Regístrate sin invitación",
            )}
          </a>
          {!ticket ? (
            <p role="alert">
              {t(
                "Applications are temporarily closed.",
                "Las solicitudes están cerradas temporalmente.",
              )}
            </p>
          ) : status === "sent" ? (
            <p role="status">
              {t(
                "Thank you. FSSP reviews new applications and follows up by email. You don't need to apply again.",
                "Gracias. FSSP revisa las solicitudes nuevas y responde por correo electrónico. No necesitas volver a solicitarlo.",
              )}
            </p>
          ) : (
            <form action={submit}>
              <EmailLanguage />
              <input type="hidden" name="ticket" value={ticket} />
              <p>
                {t(
                  "Help check drinking water locations in Fort Smith. FSSP membership is optional.",
                  "Ayuda a revisar lugares con agua potable en Fort Smith. No necesitas pertenecer a FSSP.",
                )}
              </p>
              <fieldset>
                <legend>{t("Application", "Solicitud")}</legend>
                <label>
                  {t("Preferred name", "Nombre preferido")}
                  <input
                    required
                    name="preferred"
                    maxLength={70}
                    autoComplete="given-name"
                  />
                </label>
                <label>
                  {t("Email", "Correo electrónico")}
                  <input
                    required
                    name="email"
                    maxLength={254}
                    type="email"
                    autoComplete="email"
                  />
                </label>
                <label>
                  {t("Service area", "Zona de servicio")}
                  <select name="area">
                    <option value="Fort Smith">Fort Smith, Arkansas</option>
                  </select>
                </label>
                <label>
                  {t("FSSP member (optional)", "Miembro de FSSP (opcional)")}
                  <select name="membership">
                    <option value="">—</option>
                    <option value="yes">{t("Yes", "Sí")}</option>
                    <option value="no">No</option>
                  </select>
                </label>
                <label>
                  {t(
                    "School or organization (optional)",
                    "Escuela u organización (opcional)",
                  )}
                  <input name="affiliation" maxLength={100} />
                </label>
                <label>
                  {t(
                    "Why would you like to volunteer? (10–600 characters)",
                    "¿Por qué quieres participar? (10 a 600 caracteres)",
                  )}
                  <textarea
                    name="reason"
                    required
                    minLength={10}
                    maxLength={600}
                  />
                </label>
                <p>
                  {t(
                    "Leave out addresses, birth dates, IDs and other sensitive details.",
                    "No incluyas direcciones, fechas de nacimiento, identificaciones ni otros datos sensibles.",
                  )}
                </p>
                <label hidden aria-hidden="true">
                  Website
                  <input tabIndex={-1} name="website" autoComplete="off" />
                </label>
              </fieldset>
              <fieldset>
                <legend>
                  {t("Guidelines and privacy", "Normas y privacidad")}
                </legend>
                <p>
                  {t(
                    "Visit only safe, permitted areas. Respect staff and visitors. Record real observations and keep people out of photos. Never invent visits or submit for points alone.",
                    "Visita solo zonas seguras y permitidas. Respeta al personal y a los visitantes. Registra observaciones reales sin fotografiar personas. No inventes visitas ni envíes informes solo por puntos.",
                  )}
                </p>
                <p>
                  {t(
                    "FSSP administrators use this information for review, email contact and onboarding. Applications are private and scheduled for deletion after 90 days of inactivity. Account and service records are separate.",
                    "Los administradores de FSSP usan estos datos para revisar la solicitud, contactarte por correo y orientarte. Las solicitudes son privadas y se prevé su eliminación tras 90 días de inactividad. Los registros de cuenta y servicio se mantienen aparte.",
                  )}
                </p>
                <label className="tick">
                  <input type="checkbox" required name="agree" />
                  {t(
                    "I agree to these guidelines and privacy terms.",
                    "Acepto estas normas y condiciones de privacidad.",
                  )}
                </label>
              </fieldset>
              {status && (
                <p role="alert">
                  {status === "invalid"
                    ? t(
                        "Check the required fields.",
                        "Revisa los campos obligatorios.",
                      )
                    : t(
                        "Reload the form and try again later.",
                        "Vuelve a cargar el formulario e inténtalo más tarde.",
                      )}
                </p>
              )}
              <button className="save" disabled={pending}>
                {pending
                  ? t("Sending…", "Enviando…")
                  : t("Submit application", "Enviar solicitud")}
              </button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
