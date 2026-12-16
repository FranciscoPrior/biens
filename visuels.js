// Petits graphiques de l'appli : colonnes par mois, barres par poste, anneau. Aucune donnée dans ce fichier.
const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Couleurs des biens : testées pour rester distinctes, y compris pour les daltoniens. Le vert et le rouge restent réservés à « bien » et « mal ».
export const COUL_BIENS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b"];

// Colonnes par mois : on touche une colonne pour lire son montant.
// L : [{ lettre, v, texte (« octobre 2026 : 98 € »), ton ("vert" | "rouge" | ""), du (fond, facultatif) }]
export function colonnes(L, { titre = "", legende = "", choisi = L.length - 1 } = {}) {
  const max = Math.max(...L.map((x) => Math.max(x.v, x.du || 0)), 1), ht = (v) => (v > 0 ? Math.max(3, 100 * v / max) : 0).toFixed(1);
  return `<div class="cols"><div class="ligne"><small>${h(titre)}</small><small class="cols-v" aria-live="polite">${h(legende || L[choisi]?.texte || "")}</small></div>
  <div class="cols-g" style="--n:${L.length}">${L.map((x, i) => `<button type="button" class="col${!legende && i === choisi ? " ici" : ""}" data-col="${h(x.texte)}" aria-label="${h(x.texte)}"><span class="col-p">${x.du ? `<i class="col-du${x.ton === "rouge" ? " manque" : ""}" style="height:${ht(x.du)}%"></i>` : ""}<i class="${x.ton || ""}" style="height:${ht(Math.max(0, x.v))}%"></i></span><em>${h(x.lettre)}</em></button>`).join("")}</div></div>`;
}
export function brancherVisuels(racine) {
  racine.querySelectorAll("[data-col]").forEach((b) => (b.onclick = (e) => {
    e.stopPropagation(); const c = b.closest(".cols");
    c.querySelectorAll(".col").forEach((x) => x.classList.toggle("ici", x === b)); c.querySelector(".cols-v").textContent = b.dataset.col;
  }));
}
// Jauge avec sa limite : le trait vertical montre le maximum conseillé (v et limite de 0 à 1)
export function jauge(nom, v, limite, texte) {
  const ton = v > limite ? "rouge" : v > limite * .9 ? "orange" : "vert";
  return `<div class="hb-l"><div class="ligne"><span>${h(nom)}</span><b>${h(texte)}</b></div><div class="hb-p"><i class="${ton}" style="width:${Math.max(1, Math.min(100, 100 * v)).toFixed(1)}%"></i><u style="left:${(100 * limite).toFixed(1)}%"></u></div><small class="gris">limite ${Math.round(100 * limite)} % · ${v > limite ? "dépassée" : "respectée"}</small></div>`;
}
// Barres horizontales : [{ nom, v, texte, sous, droite }], de la plus grande à la plus petite
export function barres(L, max = Math.max(...L.map((x) => Math.abs(x.v)), 1)) {
  return `<div class="hb">${L.map((x) => `<div class="hb-l"><div class="ligne"><span>${h(x.nom)}</span><b>${h(x.texte)}</b></div><div class="hb-p"><i class="${x.ton || ""}" style="width:${Math.max(1, 100 * Math.abs(x.v) / max).toFixed(1)}%"></i></div>${x.sous || x.droite ? `<div class="ligne sous"><small class="gris">${h(x.sous || "")}</small><small class="${x.alerte ? "neg" : "gris"}">${h(x.droite || "")}</small></div>` : ""}</div>`).join("")}</div>`;
}
// Résultats positifs et négatifs autour d'un zéro commun : [{ nom, v, texte, neutre }]
export function bascule(L) {
  const neg = Math.max(0, ...L.map((x) => -x.v)), pos = Math.max(0, ...L.map((x) => x.v)), tot = neg + pos || 1, zero = 100 * neg / tot;
  return `<div class="hb">${L.map((x) => { const w = 100 * Math.abs(x.v) / tot; return `<div class="hb-l"><div class="ligne"><span>${h(x.nom)}</span><b>${h(x.texte)}</b></div><div class="hb-p nu"><i class="${x.neutre ? "neutre" : x.v >= 0 ? "vert" : "rouge"}" style="width:${Math.max(0.8, w).toFixed(1)}%;margin-left:${(x.v >= 0 ? zero : zero - w).toFixed(1)}%"></i><u style="left:${zero.toFixed(1)}%"></u></div></div>`; }).join("")}</div>`;
}
// Anneau de progression (p de 0 à 1)
export function anneau(p, { taille = 58, ton = "", centre = "" } = {}) {
  const v = Math.max(0, Math.min(1, p || 0)), C = 2 * Math.PI * 15;
  return `<span class="anneau ${ton}" style="width:${taille}px;height:${taille}px"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15"/>${v > 0 ? `<circle class="plein" cx="18" cy="18" r="15" stroke-dasharray="${(v * C).toFixed(2)} ${C.toFixed(2)}" transform="rotate(-90 18 18)"/>` : ""}</svg><b>${h(centre)}</b></span>`;
}
