// Bilan du mois : photo de la société le 1er de chaque mois (calculée sur le PC, gardée, affichée dans Bureau).
// Aucune donnée dans ce fichier.
import { paiementRecu, eur, dateFr, nomMois, r2, sansAccent } from "./calcul.js";
import { capacite } from "./comptable.js";

const somme = (l) => r2(l.reduce((s, x) => s + (+x.montant || 0), 0));
const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function bilanMois(res, base, mois) {
  const dans = (d) => d && d.slice(0, 7) === mois;
  const biens = res.biens.map((b) => {
    const cles = new Set((b.chambres || []).map((c) => c.cle));
    const pay = res.paiements.filter((p) => cles.has(p.bien) && dans(p.date) && p.type !== "caution");
    const factures = res.factures.filter((f) => f.bien === b.id && dans(f.date));
    const travaux = (res.cfg.travaux || []).filter((t) => t.bien === b.id && t.statut === "Payé" && dans(t.date));
    const credits = r2((b.credits || []).reduce((s, c) => s - somme(c.cherche ? res.operations.filter((o) => o.montant < 0 && dans(o.date) && o.texte.includes(sansAccent(c.cherche))) : []), 0));
    const loyers = somme(pay), fact = somme(factures), trav = somme(travaux);
    return { id: b.id, nom: b.nom, residence: /principale/i.test(b.type || ""), loyers, attendu: r2(b.loyerAttendu || 0), factures: fact, travaux: trav, credits, resultat: r2(loyers - fact - credits) };
  });
  const loc = biens.filter((b) => !b.residence);
  const t = (k) => r2(loc.reduce((s, b) => s + b[k], 0));
  const cap = capacite(res, base);
  const b64 = res.biens.find((b) => b.chantier);
  const L = res.biens.find((b) => b.location && !b.loue);
  // Ce qui n'est pas un loyer du mois : régularisations de charges et versements d'anciens locataires
  const partis = new Set((res.baux || []).filter((b) => b.termine).map((b) => b.nom)), autres = somme(res.paiements.filter((p) => dans(p.date) && (p.type === "regul" || (p.type === "loyer" && partis.has(p.locataire)))));
  const ch = base.chasseur;
  return {
    mois, genere: res.AUJ,
    biens, total: { loyers: t("loyers"), attendu: t("attendu"), factures: t("factures"), credits: t("credits"), travaux: t("travaux"), resultat: t("resultat"), autres },
    impayes: r2(res.total.arriere),
    patrimoine: { valeur: res.total.valeur, dettes: r2(res.total.capital), net: r2(res.total.valeur - res.total.capital) },
    capacite: { feu: cap.feu, budget: cap.maintenant.budget, apres: cap.apres.budget, endettement: cap.tauxActuel, bloque: cap.regles.filter((r) => !r.ok).map((r) => r.texte) },
    chantier: b64 && b64.chantier ? { nom: b64.nom, budget: b64.chantier.budget, paye: b64.chantier.paye, reste: r2(b64.chantier.resteBudget - (b64.chantier.aFaire || 0)), aFaire: b64.chantier.aFaire || 0 } : null,
    location: L ? { nom: L.nom, etapes: (L.location.etapes || []).length, faites: (L.location.etapes || []).filter((e) => e.fait).length, fin: L.location.fin_travaux_prevue, candidats: (L.location.candidats || []).length } : null,
    chasseur: ch ? { go: (ch.go || []).length, surveiller: (ch.surveiller || []).length, meilleur: (ch.go || [])[0] ? { ville: ch.go[0].ville, prix: ch.go[0].prix, rendement: ch.go[0].rendement } : null } : null,
    suivis: (res.cfg.suivis || []).filter((s) => s.statut === "attente" && !paiementRecu(s, res.baux, res.cfg)).length,
  };
}

export function rapportBilan(B, bailleur) {
  const pct = (x) => (x == null ? "–" : (x * 100).toFixed(1).replace(".", ",") + " %");
  const ligne = (cells, gras) => `<tr${gras ? ' style="font-weight:bold;border-top:1px solid #333"' : ""}>${cells.map((c, i) => `<td style="padding:3px 6px;${i ? "text-align:right" : ""}">${typeof c === "number" ? eur(c) : h(c)}</td>`).join("")}</tr>`;
  const tab = (tete, lignes, total) => `<table style="width:100%;border-collapse:collapse;font-size:10pt;margin:6px 0 14px"><tr>${tete.map((x, i) => `<th style="padding:3px 6px;border-bottom:1px solid #333;${i ? "text-align:right" : "text-align:left"}">${h(x)}</th>`).join("")}</tr>${lignes.map((l) => ligne(l)).join("")}${total ? ligne(total, true) : ""}</table>`;
  const T = B.total;
  return `<h1 style="font-size:16pt">Bilan de ${nomMois(B.mois)}</h1><p>${h(bailleur || "")}</p>
  <div class="cles">${[["Résultat", T.resultat, true], ["Loyers reçus", T.loyers - (T.autres || 0)], ["Impayés", B.impayes], ["Patrimoine net", B.patrimoine.net]].map(([t, v, c]) => `<div><small>${t}</small><b class="${c ? (v >= 0 ? "pos" : "neg") : ""}">${eur(Math.round(v))}</b></div>`).join("")}</div>
  <h2 style="font-size:13pt">L'essentiel</h2>
  <ul>
    <li>Résultat des biens loués : <b>${eur(T.resultat)}</b> (${T.autres ? `loyers reçus ${eur(r2(T.loyers - T.autres))} sur ${eur(T.attendu)} attendus, ${eur(T.autres)} de régularisations et d'anciens locataires` : `loyers reçus ${eur(T.loyers)} sur ${eur(T.attendu)} attendus`}, dépenses ${eur(T.factures)}, crédits ${eur(T.credits)}).</li>
    <li>Impayés en cours : <b>${eur(B.impayes)}</b>.</li>
    ${T.travaux ? `<li>Travaux payés ce mois : ${eur(T.travaux)}.</li>` : ""}
    <li>Patrimoine : valeur ${eur(B.patrimoine.valeur)}, dettes ${eur(B.patrimoine.dettes)}, net <b>${eur(B.patrimoine.net)}</b>.</li>
    <li>Capacité d'achat : ${B.capacite.feu === "vert" ? `<b>feu vert</b>, jusqu'à ${eur(B.capacite.budget)}` : `en pause (${eur(B.capacite.budget)} aujourd'hui, ~${eur(B.capacite.apres)} quand les loyers prévus arrivent)`} · endettement ${pct(B.capacite.endettement)}.</li>
    ${B.chantier ? `<li>Chantier ${h(B.chantier.nom)} : ${eur(B.chantier.paye)} payés sur ${eur(B.chantier.budget)} (${B.chantier.reste >= 0 ? `reste ${eur(B.chantier.reste)}` : `${B.chantier.aFaire != null ? "dépassera" : "dépassé"} de ${eur(-B.chantier.reste)} avec ce qui est commandé${B.chantier.aFaire ? " et encore à acheter" : ""}`}).</li>` : ""}
    ${B.location ? `<li>Mise en location ${h(B.location.nom)} : ${B.location.faites}/${B.location.etapes} étapes${B.location.fin ? `, fin des travaux prévue le ${dateFr(B.location.fin)}` : ""}, ${B.location.candidats} ${B.location.candidats > 1 ? "candidats" : "candidat"}.</li>` : ""}
    ${B.chasseur ? `<li>Chasseur : ${B.chasseur.go} ${B.chasseur.go > 1 ? "biens" : "bien"} à 10 % ou plus, ${B.chasseur.surveiller} à surveiller${B.chasseur.meilleur ? ` (meilleur : ${h(B.chasseur.meilleur.ville)}, ${eur(B.chasseur.meilleur.prix)}, ${String(B.chasseur.meilleur.rendement).replace(".", ",")} %)` : ""}.</li>` : ""}
    <li>Réponses attendues : ${B.suivis}.</li>
  </ul>
  ${B.capacite.bloque.length ? `<p style="font-size:10pt">Ce qui bloque un nouvel achat : ${B.capacite.bloque.map(h).join(" ")}</p>` : ""}
  <h2 style="font-size:13pt">Par bien</h2>
  ${tab(["Bien", "Encaissé", "Loyers attendus", "Dépenses", "Crédits", "Résultat"], B.biens.map((b) => [b.nom + (b.residence ? " (résidence)" : ""), b.loyers, b.attendu, -b.factures, -b.credits, b.resultat]), ["Total des biens loués", T.loyers, T.attendu, -T.factures, -T.credits, T.resultat])}
  <p style="color:#666;font-size:9pt">Bilan établi le ${dateFr(B.genere)} à partir des comptes reliés et des factures encodées. Les crédits comprennent capital et intérêts ; les travaux du chantier sont financés par le crédit travaux et ne sont pas comptés dans le résultat. Estimations, pas une comptabilité officielle.</p>`;
}
