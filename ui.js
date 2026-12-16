// Petits morceaux d'affichage partagés par les écrans. Aucune donnée dans ce fichier.
const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ouverts = {}; // sections dépliées : elles le restent quand l'écran se redessine
// Section à déplier : un titre, un résumé à droite, et le détail seulement si on la touche.
export const bloc = (cle, titre, resume, corps, { ouvert = false, simple = false } = {}) =>
  `<details class="bloc${simple ? " simple" : ""}" data-o="${h(cle)}"${(ouverts[cle] ?? ouvert) ? " open" : ""}><summary><span class="bloc-t">${h(titre)}</span><span class="bloc-r">${resume || ""}</span></summary><div class="bloc-c">${corps}</div></details>`;
export function retenirBlocs(racine) {
  racine.querySelectorAll("details[data-o]").forEach((d) => d.addEventListener("toggle", () => { ouverts[d.dataset.o] = d.open; }));
}
