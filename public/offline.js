// Runs independently of the Next.js runtime. Never send a search or fetch a map.
const element = (id) => document.getElementById(id);

const language = element("language");
try {
  if (localStorage.getItem("fs-water-language") === "es") language.value = "es";
} catch {
  language.value = location.hash === "#es" ? "es" : "en";
}
if (location.pathname.startsWith("/es")) language.value = "es";
if (["#en", "#es"].includes(location.hash))
  language.value = location.hash.slice(1);
const es = language.value === "es";
const directory = location.pathname.endsWith("/directory");
element("refresh").href = directory
  ? es
    ? "/es/directory"
    : "/directory"
  : es
    ? "/es"
    : "/";
const t = (en, spanish) => (es ? spanish : en);
language.addEventListener("change", () => {
  try {
    localStorage.setItem("fs-water-language", language.value);
  } catch {}
  location.hash = language.value;
  location.reload();
});
if (es) {
  document.documentElement.lang = "es";
  document.title = "Directorio guardado | ARWater";
  document.querySelector("h1").textContent = "Directorio de agua guardado";
  element("sync").textContent = "Buscando lugares guardados…";
  document.querySelector(".warning p").textContent =
    "Los datos pueden estar desactualizados. El acceso al agua, el horario y el estado pueden haber cambiado. Las observaciones están en el idioma original. Los mapas e informes requieren conexión.";
  element("refresh").textContent = "Consultar el directorio en línea";
  document.querySelector("label[for=filter]").textContent =
    "Buscar en lugares guardados";
  element("filter").placeholder = "Nombre, calle o referencia";
  element("list").setAttribute("aria-label", "Lugares guardados");
  document.querySelector("footer").textContent =
    "Información sobre agua gratuita de FSSP · Fort Smith, Arkansas";
}
const conditions = {
  working: t("Water flowed", "Salía agua"),
  broken: t("Out of service", "Fuera de servicio"),
  seasonal_unavailable: t(
    "Seasonally unavailable",
    "No disponible por temporada",
  ),
  unknown: t("Unknown", "Desconocido"),
};
const format = (value) =>
  new Date(value).toLocaleDateString(t("en-US", "es-US"), {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

function connection() {
  element("connection").textContent = navigator.onLine
    ? t(
        "Saved copy · Live status unavailable",
        "Copia guardada · Estado actual no disponible",
      )
    : t("Offline · Saved copy", "Sin conexión · Copia guardada");
}
window.addEventListener("online", () => {
  connection();
  // Some browsers briefly report connectivity while restoring a saved page.
  setTimeout(async () => {
    if (!navigator.onLine) return;
    try {
      const live = await fetch("/api/v2/locations", {
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
      });
      if (live.ok && navigator.onLine)
        location.replace(es ? "/es/directory" : "/directory");
    } catch {
      /* Keep the timestamped directory until the next retry. */
    }
  }, 600);
});
window.addEventListener("offline", connection);
connection();

function line(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
}
function render(items) {
  const query = element("filter").value.trim().toLowerCase().split(/\s+/);
  const list = element("list");
  list.replaceChildren();
  let matches = 0;
  for (const site of items) {
    const text = [site.name, site.address, site.directions]
      .join(" ")
      .toLowerCase();
    if (!query.every((word) => text.includes(word))) continue;
    matches++;
    const card = document.createElement("article");
    line(
      card,
      "small",
      site.kind === "business"
        ? t("Participating business", "Negocio participante")
        : t("Public fountain", "Fuente pública"),
    );
    line(card, "h2", site.name);
    line(card, "p", site.address);
    line(
      card,
      "strong",
      t("Last reported · ", "Último informe · ") +
        (site.operationalStatus === "seasonal_unavailable" &&
        !site.seasonalConfirmed
          ? t(
              "Suspected seasonal closure · Unconfirmed",
              "Posible cierre estacional · Sin confirmar",
            )
          : conditions[site.operationalStatus] || conditions.unknown) +
        " · " +
        (site.nonpotable
          ? t("Nonpotable · Do not drink", "Agua no potable · No beber")
          : site.potableWaterConfirmed
            ? t(
                "Potability previously confirmed",
                "Potabilidad confirmada anteriormente",
              )
            : t("Potability unconfirmed", "Potabilidad sin confirmar")),
    );
    line(card, "p", t("Access · ", "Acceso · ") + site.directions);
    line(
      card,
      "p",
      t("Opening hours · ", "Horario · ") +
        (site.hours || t("Not recorded", "Sin datos")),
    );
    line(
      card,
      "p",
      t("Accessibility · ", "Accesibilidad · ") +
        (site.accessibility || t("Not recorded", "Sin datos")),
    );
    line(
      card,
      "small",
      t("Last verified ", "Última verificación ") +
        format(site.verifiedAt) +
        " · " +
        (Date.now() >= Date.parse(site.dueAt)
          ? t("Reinspection overdue", "Reinspección pendiente")
          : t("Reinspection due ", "Próxima revisión el ") +
            format(site.dueAt)),
    );
    list.append(card);
  }
  element("count").textContent = !items.length
    ? t(
        "No locations were published at the last sync.",
        "No había lugares publicados en la última actualización.",
      )
    : matches
      ? matches +
        (matches === 1
          ? t(" saved listing", " lugar guardado")
          : t(" saved listings", " lugares guardados"))
      : t(
          "No matches. Try another street or clear your search.",
          "Sin resultados. Prueba otra calle o borra la búsqueda.",
        );
}
async function showDirectory() {
  try {
    const snapshot = await caches.match("/offline-directory-v2.json", {
      cacheName: "fs-water-directory-v2",
    });
    if (!snapshot) throw Error();
    const { items, syncedAt } = await snapshot.json();
    if (
      !Array.isArray(items) ||
      !Number.isFinite(Date.parse(syncedAt)) ||
      items.some(
        (site) =>
          ![
            site.nonpotable,
            site.potableWaterConfirmed,
            site.seasonalConfirmed,
          ].every((flag) => typeof flag === "boolean"),
      )
    )
      throw Error();
    element("sync").textContent =
      t("Last synced ", "Última actualización ") +
      new Date(syncedAt).toLocaleString(t("en-US", "es-US"), {
        timeZone: "America/Chicago",
        dateStyle: "medium",
        timeStyle: "short",
      }) +
      " CT";
    element("tools").hidden = !items.length;
    element("filter").addEventListener("input", () => render(items));
    render(items);
  } catch {
    element("sync").textContent = t(
      "No saved directory available.",
      "No hay un directorio guardado.",
    );
    element("count").textContent = t(
      "Open the live map while connected to save a copy on this device.",
      "Abre el mapa con conexión para guardar una copia en este dispositivo.",
    );
  }
}
showDirectory();
