// Petits morceaux d'affichage partagés par les écrans. Aucune donnée dans ce fichier.
const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ouverts = {}; // sections dépliées : elles le restent quand l'écran se redessine
// Section à déplier : un titre, un résumé à droite, et le détail seulement si on la touche.
export const bloc = (cle, titre, resume, corps, { ouvert = false, simple = false } = {}) =>
  `<details class="bloc${simple ? " simple" : ""}" data-o="${h(cle)}"${(ouverts[cle] ?? ouvert) ? " open" : ""}><summary><span class="bloc-t">${h(titre)}</span><span class="bloc-r">${resume || ""}</span></summary><div class="bloc-c">${corps}</div></details>`;
export function retenirBlocs(racine) {
  racine.querySelectorAll("details[data-o]").forEach((d) => d.addEventListener("toggle", () => { ouverts[d.dataset.o] = d.open; }));
}
// ---------- Titres courts : une ligne à l'écran, le texte complet au toucher. Les données ne sont jamais raccourcies ----------
const maj = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const brutDe = (t) => String(t || "").replace(/^Décidé le [^:]+:\s*/i, "").trim(), sujetDe = (t) => t.match(/^([^:]{4,70}?)\s*: ([\s\S]+)$/);
// « Sujet : détail » → { titre, detail }. Sans sujet : le début de la phrase, et le texte entier dans le détail.
export function titreCourt(texte, sansSujet = false) {
  const t = brutDe(texte), m = sujetDe(t); if (m && !sansSujet) return { titre: maj(m[1]), detail: maj(m[2]) };
  const base = (m ? m[2] : t).replace(/(^|[\s(])(\p{L}{1,2})\. /gu, "$1$2.\u00a0"), debut = (base.match(/^[\s\S]{18,}?(?= \(|[.;,] | : )/) || [base.replace(/\.$/, "")])[0], titre = debut.length > 90 ? debut.slice(0, 89).replace(/\s+\S*$/, "") + "…" : debut;
  return { titre: maj(titre), detail: titre === t.replace(/\.$/, "") ? "" : maj(t) };
}
// Rappel : si plusieurs rappels ouverts ont le même sujet (une copropriété…), le titre dit plutôt ce qu'il y a à faire
export function titreRappel(e, evenements) {
  const t = brutDe(e.texte), m = sujetDe(t), double = m && (evenements || []).filter((x) => x.rappel && !x.fait && sujetDe(brutDe(x.texte))?.[1] === m[1]).length > 1;
  return double && e.a_payer_nom ? { titre: "À payer : " + e.a_payer_nom, detail: maj(t) } : titreCourt(t, double);
}
// Une ligne à déplier : le titre, le début du détail en gris s'il reste de la place (sauf s'il répète le titre), et tout au toucher
export const ligne1 = (cle, { titre, detail }, corps) => corps ? `<details class="une" data-o="${h(cle)}"${ouverts[cle] ? " open" : ""}><summary><b>${h(titre)}${detail && detail.slice(0, 5) !== titre.slice(0, 5) ? `<i><span class="sep"> · </span>${h(detail.slice(0, 70))}</i>` : ""}</b></summary><div class="une-c">${corps}</div></details>` : `<div class="une"><b>${h(titre)}</b></div>`;
