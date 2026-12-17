import { repli, flou, sousMiseAPrix, oeilPatrimoine, prixRegle, urgentPour } from "./strategie.js";
import { rapportBilan } from "./bilan.js";
import { bascule } from "./visuels.js";
import { bloc } from "./ui.js";
// Onglet « Bureau » : rapports à imprimer ou enregistrer en PDF, courriers, export pour le comptable,
// et les blocs du chasseur et de l’archiviste (affichés dans leur fiche, onglet Société). Aucune donnée dans ce fichier : tout vient des données déchiffrées.
import { impotsBiens } from "./comptable.js";
import { eur, dateFr, nomMois, sansAccent, r2, enchereFinie } from "./calcul.js";

const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const somme = (l, f = (x) => x.montant) => r2(l.reduce((s, x) => s + (+f(x) || 0), 0));
const tableau = (entetes, lignes, total) =>
  `<table><tr>${entetes.map((e, i) => `<th${i ? ' class="n"' : ""}>${h(e)}</th>`).join("")}</tr>` +
  lignes.map((l) => `<tr>${l.map((c, i) => (i ? `<td class="n">${typeof c === "number" ? eur(c) : h(c)}</td>` : `<td>${Array.isArray(c) ? `<b>${h(c[0])}</b><small>${h(c[1])}</small>` : h(c)}</td>`)).join("")}</tr>`).join("") +
  (total ? `<tr class="tot">${total.map((c, i) => (i ? `<td class="n">${typeof c === "number" ? eur(c) : h(c)}</td>` : `<td>${h(c)}</td>`)).join("")}</tr>` : "") + "</table>";

// ---------- Calculs d'une année pour un bien ----------
function anneeBien(S, b, an) {
  const cles = new Set((b.chambres || []).map((c) => c.cle));
  const dansAn = (d) => d && d.slice(0, 4) === String(an);
  const pay = S.res.paiements.filter((p) => cles.has(p.bien) && dansAn(p.date));
  const loyers = pay.filter((p) => p.type === "loyer");
  const reguls = pay.filter((p) => p.type === "regul");
  const factures = S.res.factures.filter((f) => f.bien === b.id && dansAn(f.date));
  const credits = (b.credits || []).map((c) => {
    const ops = c.cherche ? S.res.operations.filter((o) => o.montant < 0 && dansAn(o.date) && o.texte.includes(sansAccent(c.cherche))) : [];
    return { nom: c.nom, ops, total: r2(-somme(ops)) };
  });
  const mois = Array.from({ length: 12 }, (_, i) => {
    const m = `${an}-${String(i + 1).padStart(2, "0")}`;
    const dm = (l) => l.filter((x) => x.date.slice(0, 7) === m);
    return { m, loyers: somme(dm(loyers)) + somme(dm(reguls)), factures: somme(dm(factures)), credits: r2(credits.reduce((s, c) => s - somme(dm(c.ops)), 0)) };
  });
  const postes = {};
  for (const f of factures) postes[f.poste || "Autre"] = r2((postes[f.poste || "Autre"] || 0) + f.montant);
  const tLoyers = somme(loyers), tRegul = somme(reguls), tFact = somme(factures), tCred = r2(credits.reduce((s, c) => s + c.total, 0));
  return { loyers, reguls, factures, credits, mois, postes, tLoyers, tRegul, tFact, tCred, resultat: r2(tLoyers + tRegul - tFact - tCred) };
}

const pied = (S) => `<p style="color:#666;font-size:9pt;margin-top:1cm">Établi le ${dateFr(S.res.AUJ)} à partir des comptes bancaires reliés (dernière opération : ${dateFr(S.res.derniereOperation)}) et des factures encodées. Les remboursements de crédit comprennent le capital et les intérêts.</p>`;

// Chiffres clés en tête d'un rapport : [libellé, montant, couleur ?]
const cles = (L) => `<div class="cles">${L.map(([t, v, c]) => `<div><small>${h(t)}</small><b class="${c ? (v >= 0 ? "pos" : "neg") : ""}">${eur(Math.round(v))}</b></div>`).join("")}</div>`;
function rapportAnnuel(S, an) {
  let html = `<h1 style="font-size:16pt">Bilan ${an} des biens</h1><p>${h(S.cfg.bailleur.noms)}</p>`;
  const resume = [];
  for (const b of S.res.biens) {
    const A = anneeBien(S, b, an);
    resume.push([b.nom, A.tLoyers + A.tRegul, A.tFact, A.tCred, A.resultat]);
    html += `<h2 style="font-size:13pt;margin-top:.8cm">${h(b.nom)}</h2>`;
    html += tableau(["", "Montant"], [
      ["Loyers reçus (provisions de charges comprises)", A.tLoyers],
      ...(A.tRegul ? [["Régularisations de charges reçues", A.tRegul]] : []),
      ...Object.entries(A.postes).sort().map(([p, m]) => [`Dépense : ${p}`, -m]),
      ...A.credits.map((c) => [`Crédit : ${c.nom}`, 0 - c.total]),
    ], ["Résultat de l'année (avant impôts)", A.resultat]);
    const reno = r2(somme((S.cfg.travaux || []).filter((x) => x.bien === b.id && x.statut === "Payé" && String(x.date || "").startsWith(String(an)))));
    if (reno) html += `<p style="color:#667;font-size:9pt">Rénovation payée en ${an} et pas comptée ci-dessus : ${eur(reno)} (crédit travaux ou vos économies ; détail dans Biens). Elle augmente le coût du bien, ce n'est pas une dépense courante.</p>`;
    if (A.tLoyers || A.tFact || A.tCred)
      html += tableau(["Mois", "Rentrées", "Dépenses", "Crédits", "Solde"],
        A.mois.filter((m) => m.loyers || m.factures || m.credits).map((m) => [nomMois(m.m), m.loyers, 0 - m.factures, 0 - m.credits, r2(m.loyers - m.factures - m.credits)]));
  }
  const locatifs = resume.filter((r, i) => !/principale/i.test(S.res.biens[i].type || ""));
  const t = locatifs.reduce((s, r) => s.map((x, i) => (i ? r2(x + r[i]) : x)), ["Total des biens à louer", 0, 0, 0, 0]);
  html = html.replace("</p>", `</p>${cles([["Loyers reçus", t[1]], ["Dépenses", t[2]], ["Crédits", t[3]], ["Résultat", t[4], true]])}<p style="color:#667;font-size:8.5pt">Biens à louer, sans la résidence principale.</p><h2 style="font-size:13pt">Résumé</h2>${tableau(["Bien", "Rentrées", "Dépenses", "Crédits", "Résultat"], resume.map((r) => [r[0], r[1], 0 - r[2], 0 - r[3], r[4]]), [t[0], t[1], 0 - t[2], 0 - t[3], t[4]])}`);
  return html + pied(S);
}

function rapportImpots(S, an) {
  const I = impotsBiens(S.res, an), c = (x) => String(x).replace(".", ",");
  let html = `<h1 style="font-size:16pt">Dossier impôts : biens à louer, revenus ${an}</h1><p>${h(S.cfg.bailleur.noms)} – déclaration à rentrer en ${an + 1} (exercice d'imposition ${an + 1})</p>`;
  if (I.manque.length) html += `<p><b>Revenu cadastral manquant :</b> ${I.manque.map((b) => h(b.nom)).join(", ")}. Il est sur l'avertissement-extrait de rôle du précompte immobilier (à noter dans Biens → Modifier).</p>`;
  html += `<h2 style="font-size:13pt">1. À déclarer au cadre III, code 1106 / 2106</h2>` + tableau(["Bien", "Revenu cadastral", "Jours", "À déclarer (ménage)"],
    I.lignes.map((l) => [l.bien.nom + (l.depuis ? ` (à vous depuis le ${dateFr(l.depuis)})` : ""), l.rc || "?", `${l.jours} / ${l.total}`, l.aDeclarer]), ["Total", "", "", I.aDeclarer]);
  html += `<p>Montants non indexés : l'administration les indexe elle-même. Mariés sous le régime légal : moitié chacun (1106 et 2106). En séparation de biens : chacun selon sa part de propriété.</p>
    <p>Les loyers eux-mêmes ne se déclarent pas tant que les locataires sont des particuliers qui n'utilisent pas le logement pour leur métier. Si une chambre est louée meublée, la part du loyer pour les meubles se déclare en plus, au cadre VII.</p>`;
  html += `<h2 style="font-size:13pt">2. Impôt estimé</h2>` + tableau(["Bien", "Montant imposable", "Tranche 45 %", "Tranche 50 %"], I.lignes.map((l) => [l.bien.nom, l.imposable, l.bas, l.haut]), ["Total", I.imposable, I.bas, I.haut]);
  html += `<p>Calcul : revenu cadastral × ${c(I.coef)}${I.connu ? "" : ` (coefficient ${I.dernier}, celui de ${an} n'est pas encore connu ici)`} × 1,4. La taxe communale s'ajoute à l'impôt. C'est une estimation : le montant exact dépend de toute votre déclaration.</p>
    <p>Depuis les revenus 2025, les intérêts d'emprunt des biens loués ne sont plus déductibles (circulaire 2026/C/2).</p>`;
  html += `<h2 style="font-size:13pt">3. Documents à rassembler</h2><ul><li>Avertissement-extrait de rôle du précompte immobilier de chaque bien.</li><li>Attestations fiscales des crédits (la banque les envoie au printemps).</li><li>Baux en cours pendant l'année.</li></ul>
    <h2 style="font-size:13pt">4. À demander au comptable ou au SPF Finances</h2><ul><li>Le capital remboursé sur les crédits de ces biens peut-il encore donner une réduction d'impôt (épargne à long terme, codes 1358 / 2358) ?</li><li>Les chambres comptent-elles comme louées meublées ?</li></ul>`;
  return html + `<p style="color:#666;font-size:9pt;margin-top:1cm">Établi le ${dateFr(S.res.AUJ)}. Règles vérifiées en décembre 2026 sur fin.belgium.be. Ce document aide à remplir la déclaration, il ne remplace pas l'avis d'un comptable.</p>`;
}

function rapportPatrimoine(S) {
  const R = S.res, t = R.total;
  const lignes = R.biens.map((b) => [b.nom, b.valeur, b.capital, b.totalCredits, b.loue ? b.loyerAttendu : b.loyer_prevu ? `${eur(b.loyer_prevu)} (prévu)` : "–", r2(b.valeur - b.capital)]);
  let html = `<h1 style="font-size:16pt">Situation du patrimoine immobilier au ${dateFr(R.AUJ)}</h1><p>${h(S.cfg.bailleur.noms)}</p>`;
  const pa = t.valeur > 0 ? Math.max(0, Math.min(100, 100 * (t.valeur - t.capital) / t.valeur)) : 0;
  html += cles([["Valeur des biens", t.valeur], ["Crédits restants", t.capital], ["Patrimoine net", t.valeur - t.capital, true]]) + `<div class="part2"><i style="width:${pa.toFixed(1)}%;background:#0f9d63"></i><i style="width:${(100 - pa).toFixed(1)}%;background:#c3c8d6"></i></div><div class="leg"><span>Part propre : <b>${Math.round(pa)} %</b></span><span>Financé par crédit : <b>${Math.round(100 - pa)} %</b></span></div><h2 style="font-size:13pt">Biens</h2>`;
  html += tableau(["Bien", "Valeur estimée", "Reste dû", "Mensualités", "Loyers / mois", "Net"], lignes, ["Total", t.valeur, t.capital, t.credits, t.attendu, r2(t.valeur - t.capital)]);
  // Pour la banque : tout est déclaré (prêt familial compris), avec taux, mensualité pleine après différé et origine du reste dû
  const credits = R.biens.flatMap((b) => b.credits.map((c) => ({ b, c })));
  html += `<h2 style="font-size:13pt">Crédits</h2>` + tableau(["Bien – crédit", "Montant emprunté", "Taux", "Mensualité", "Reste dû", "Fin"],
    credits.map(({ b, c }) => [[c.nom, `${b.nom}${c.enDiffere ? `, différé jusqu'au ${dateFr(c.interets_seuls_jusquau)}` : ""}`], c.montant_initial || "–",
      c.sans_interet ? "sans intérêt" : c.taux != null && c.taux !== "" ? String(c.taux).replace(".", ",") + " %" : "–",
      c.enDiffere && c.mensualite_pleine ? `${eur(c.mensuel || c.mensualite)} puis ${eur(c.mensualite_pleine)}` : c.mensuel || c.mensualite,
      c.capital_restant || 0, /^\d{4}-\d{2}/.test(c.fin || "") ? c.fin.slice(5, 7) + "/" + c.fin.slice(0, 4) : c.fin || "–"]), ["Total", "", "", t.credits, t.capital, ""]);
  const estimes = credits.filter(({ c }) => c.capitalEstime);
  if (estimes.length) html += `<p style="font-size:9pt">Reste dû : dernier relevé de la banque, diminué du capital des mensualités prélevées depuis (estimation au ${dateFr(R.AUJ)}). Capital remboursé chaque mois : environ ${eur(Math.round(t.principalMois || 0))}.</p>`;
  const cfLoues = R.biens.filter((b) => b.loue).reduce((x, b) => x + (b.cashflow || 0), 0), enTravaux = R.biens.filter((b) => !b.loue && b.loyer_prevu);
  html += `<p>Cash-flow mensuel des biens loués (loyers – crédits – ${R.biens.some((b) => b.chargesReelles != null) ? "frais réels moyens des 12 derniers mois" : "charges estimées"}) : <b>${eur(cfLoues)}</b>${enTravaux.length ? ` ; ${eur(t.cashflowLocatif)} en comptant les crédits du bien en rénovation (${enTravaux.map((b) => h(b.nom)).join(", ")}), pas encore loué` : ""}. Arriérés de loyers : ${eur(t.arriere)}.</p>`;
  return html + pied(S);
}

function rapportLocataires(S) {
  const actifs = S.res.baux.filter((b) => !b.termine);
  const lignes = actifs.map((b) => [[b.nom, b.bail.chambre || ""], b.loyerActuel, `${dateFr(b.bail.debut)} → ${dateFr(b.bail.fin)}`,
    b.cautionVersee ? b.cautionVersee : b.bail.caution ? `${eur(b.bail.caution)} pas retrouvée` : "–", b.dernierPaiement ? `${eur(b.dernierPaiement.montant)} le ${dateFr(b.dernierPaiement.date)}` : "–", b.totalDu]);
  let html = `<h1 style="font-size:16pt">État des locataires au ${dateFr(S.res.AUJ)}</h1>`;
  html += cles([["Loyers attendus par mois", somme(actifs, (b) => b.loyerActuel)], ["Reste dû", somme(actifs, (b) => b.totalDu)]]);
  html += tableau(["Locataire", "Loyer + charges", "Bail", "Caution", "Dernier paiement", "Reste dû"], lignes, ["Total", somme(actifs, (b) => b.loyerActuel), "", "", "", somme(actifs, (b) => b.totalDu)]);
  for (const b of actifs.filter((x) => x.impayes.length || x.dettes.some((d) => d.reste > 0)))
    html += `<h2 style="font-size:12pt">${h(b.nom)} : détail du reste dû</h2>` +
      tableau(["", "Montant"], [...b.impayes.map((m) => [nomMois(m.mois), r2(m.du - m.recu)]), ...b.dettes.filter((d) => d.reste > 0).map((d) => [d.libelle, d.reste])], ["Total", b.totalDu]);
  return html + pied(S);
}

// ---------- Export CSV (Excel) ----------
function exportCsv(S, an) {
  const L = [["Date", "Bien", "Type", "Libellé", "Montant"]];
  const nomCh = (cle) => { const b = S.cfg.biens.find((x) => (x.chambres || []).some((c) => c.cle === cle)); return b ? b.nom : cle; };
  for (const p of S.res.paiements) if (p.date.slice(0, 4) === String(an)) L.push([p.date, nomCh(p.bien), { loyer: "Loyer reçu", caution: "Caution reçue", regul: "Régularisation de charges" }[p.type] || p.type, p.locataire || "", p.montant]);
  for (const b of S.res.biens) {
    const A = anneeBien(S, b, an);
    for (const f of A.factures) L.push([f.date, b.nom, `Dépense : ${f.poste || "Autre"}`, f.libelle || "", -f.montant]);
    for (const c of A.credits) for (const o of c.ops) L.push([o.date, b.nom, "Crédit", c.nom, o.montant]);
  }
  const corps = [L[0], ...L.slice(1).sort((a, b) => a[0].localeCompare(b[0]))]
    .map((l) => l.map((x, i) => (i === 4 && typeof x === "number" ? String(r2(x)).replace(".", ",") : `"${String(x ?? "").replace(/"/g, '""')}"`)).join(";")).join("\r\n");
  const blob = new Blob(["﻿" + corps], { type: "text/csv;charset=utf-8" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `Biens - opérations ${an}.csv` });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---------- Vue ----------
export function vueBureau(S) {
  const anCourant = +S.res.AUJ.slice(0, 4);
  const ans = [];
  const premier = S.res.operations.reduce((m, o) => (o.date < m ? o.date : m), S.res.AUJ).slice(0, 4);
  for (let a = anCourant; a >= Math.max(+premier, anCourant - 5); a--) ans.push(a);
  S.anBureau = S.anBureau || (S.res.AUJ.slice(5, 7) <= "03" ? anCourant - 1 : anCourant);
  const actifs = S.res.baux.filter((b) => !b.termine);
  const A = S.res.biens.map((b) => ({ b, a: anneeBien(S, b, S.anBureau) }));
  const residence = (b) => /principale/i.test(b.type || "");
  const tot = r2(A.filter((x) => !residence(x.b)).reduce((s, x) => s + x.a.resultat, 0));
  return `<h2 style="margin-top:4px">Rapports</h2>
  <div class="carte">
    <div class="ligne"><label class="gris" for="anB">Année</label>
      <select id="anB" data-chg="anBureau" style="padding:6px 8px;border:1px solid var(--bord);border-radius:8px">${ans.map((a) => `<option ${a === S.anBureau ? "selected" : ""}>${a}</option>`).join("")}</select></div>
    <small class="gris">Résultat des biens à louer</small><div class="gros moyen ${tot >= 0 ? "pos" : "neg"}">${eur(Math.round(tot))}</div>
    ${bascule(A.map(({ b, a }) => ({ nom: b.nom.split(" – ")[0] + (residence(b) ? " (ta maison)" : ""), v: a.resultat, texte: eur(Math.round(a.resultat)), neutre: residence(b) })))}
    <p class="gris petit">Loyers reçus, moins les dépenses et les crédits${S.anBureau === anCourant ? ", jusqu'à aujourd'hui" : ""}.</p>
    <div class="menu-l">
      <button data-a="rapport" data-x="annuel"><b>Bilan ${S.anBureau} par bien</b><small>loyers, dépenses, résultat</small></button>
      <button data-a="rapport" data-x="patrimoine"><b>Situation du patrimoine</b><small>pour la banque</small></button>
      <button data-a="rapport" data-x="locataires"><b>État des locataires</b><small>baux et paiements</small></button>
      <button data-a="rapport" data-x="impots"><b>Dossier impôts ${S.anBureau}</b><small>pour la déclaration</small></button>
      <button data-a="exportCsv"><b>Export Excel ${S.anBureau}</b><small>pour le comptable</small></button>
    </div>
    ${bloc("aide-rapports", "Comment imprimer", "", `<p class="gris petit">Le rapport s'ouvre dans une nouvelle page : relis, corrige si besoin, puis « Imprimer / Enregistrer en PDF ».</p>`, { simple: true })}
  </div>
  <h2>Courriers</h2>
  <div class="carte">
    <div class="ligne"><label class="gris" for="locB">Locataire</label>
      <select id="locB" style="flex:1;padding:6px 8px;border:1px solid var(--bord);border-radius:8px">${actifs.map((b) => `<option>${h(b.nom)}</option>`).join("")}</select></div>
    <div class="menu-l">
      <button data-a="courrierBureau" data-x="quittance"><b>Quittance</b><small>loyer payé</small></button>
      <button data-a="courrierBureau" data-x="rappel"><b>Rappel de loyer</b><small>première relance</small></button>
      <button data-a="courrierBureau" data-x="demeure"><b>Mise en demeure</b><small>en recommandé</small></button>
      <button data-a="courrierBureau" data-x="decompte"><b>Décompte de charges</b><small>régularisation</small></button>
    </div>
    <p class="gris petit">Le courrier est préparé avec les vrais montants ; rien n'est envoyé au locataire : tu l'imprimes ou l'envoies toi-même.</p>
  </div>
  <h2>Bilans du mois</h2>
  <div class="carte">${(S.base.bilans || []).length ? `<div class="menu-l sans">${(S.base.bilans || []).slice().reverse().slice(0, 12).map((b) => { const n = nomMois(b.mois); return `<button data-a="ouvrirBilan" data-x="${b.mois}"><b>${n.charAt(0).toUpperCase() + n.slice(1)}</b><small class="${b.total.resultat >= 0 ? "pos" : "neg"}">${eur(Math.round(b.total.resultat))}</small></button>`; }).join("")}</div>` : `<p class="gris">Le premier bilan sera établi le 1er du mois prochain.</p>`}
  <p class="gris petit">Marc l'établit tout seul le 1er de chaque mois.</p></div>
`;
}
// Les points de l'archiviste regroupés par locataire ou par bien
function parSujet(L) {
  const g = new Map();
  for (const t of L) { const m = String(t).match(/^(.{4,60}?) : ([\s\S]+)$/), k = m ? m[1] : "Divers"; g.set(k, [...(g.get(k) || []), m ? m[2] : t]); }
  return [...g].map(([k, l]) => `<div class="sujet"><b>${h(k)}</b>${l.map((x) => `<div class="pr" tabindex="0"><span>${h(x.charAt(0).toUpperCase() + x.slice(1))}</span></div>`).join("")}</div>`).join("");
}
// Le dernier contrôle de l'archiviste, affiché dans sa fiche
export function blocArchiviste(ar) {
  return `<h2>Contrôle des dossiers</h2>
  <div class="carte">${ar && ar.date ? `<div class="ligne"><h4 style="margin:0">${dateFr(ar.date)}</h4>
      <span>${ar.rouge ? `<span class="badge rouge">${ar.rouge} urgent</span> ` : ""}${ar.orange ? `<span class="badge orange">${ar.orange} à voir</span> ` : ""}<span class="badge bleu">${ar.bleu} rangement</span></span></div>
      <p class="gris petit">${ar.fichiers} fichiers vérifiés${ar.nouveaux ? ` · ${ar.nouveaux} nouveau(x) depuis la dernière fois` : ""}. Rien n'a été déplacé ni supprimé.</p>
      ${ar.urgents?.length ? parSujet(ar.urgents) : `<p>Aucun point urgent.</p>`}
      <p class="gris petit">Touche une ligne pour tout lire. Le rapport complet reste sur le PC.</p>`
    : `<p class="gris">L'archiviste n'a pas encore fait de contrôle (chaque dimanche à 8 h).</p>`}</div>`;
}

export function actionsBureau(S, { rendre, toast, modifier }) {
  return {
    avisPepite: (x) => {
      // Avis donné à Thomas sur une pépite : « oui » = Intéressant, « non » = Pas pour nous (cliquer à nouveau annule)
      const i = String(x).lastIndexOf("|"), id = String(x).slice(0, i), avis = String(x).slice(i + 1);
      const p = (S.base.chasseur?.pepites || []).find((q) => String(q.id) === id);
      const deja = S.cfg.avis_chasseur?.[id]?.avis === avis;
      modifier([{ action: "definir", chemin: ["avis_chasseur", id], valeur: deja ? undefined : { avis, date: new Date().toISOString().slice(0, 10), signaux: p?.cles || [], prix: p?.prix ?? null } }],
        deja ? "Avis retiré" : avis === "oui" ? "Pépite jugée intéressante" : "Pépite écartée");
      toast(deja ? "Avis retiré" : "Thomas en tiendra compte demain matin");
    },
    anBureau: (v) => { S.anBureau = +v; rendre(); },
    rapport: (quoi) => {
      const titre = { annuel: `Bilan ${S.anBureau} des biens`, impots: `Dossier impôts ${S.anBureau}`, patrimoine: "Situation du patrimoine", locataires: "État des locataires" }[quoi];
      const corps = quoi === "annuel" ? rapportAnnuel(S, S.anBureau) : quoi === "impots" ? rapportImpots(S, S.anBureau) : quoi === "patrimoine" ? rapportPatrimoine(S) : rapportLocataires(S);
      window.Courriers.ouvrir(titre, corps, true);
    },
    ouvrirBilan: (m) => { const b = (S.base.bilans || []).find((x) => x.mois === m); if (b) window.Courriers.ouvrir(`Bilan de ${nomMois(m)}`, rapportBilan(b, S.cfg.bailleur?.noms), true); },
    exportCsv: () => { exportCsv(S, S.anBureau); toast("Fichier Excel (CSV) téléchargé"); },
    courrierBureau: (type) => { const nom = document.getElementById("locB")?.value; if (!nom) return toast("Aucun locataire actif."); window.courrier(type, nom); },
  };
}

// ---------- Chasseur de biens ----------
const nb = (n) => (n == null || n === "" || isNaN(n) ? "?" : new Intl.NumberFormat("fr-BE", { maximumFractionDigits: 1 }).format(+n));
const PETITS_MOTS = new Set(["l", "d", "sur", "sous", "lez", "lès", "les", "le", "la", "de", "du", "des", "en", "et", "à", "aux"]);
// « LINCENT » → « Lincent », « Rosoux-crenwick » → « Rosoux-Crenwick », « Saint-Georges-sur-Meuse » inchangé
const commune = (v) => String(v || "").toLowerCase().replace(/[a-zà-ÿ]+/g, (w, k) => (k > 0 && PETITS_MOTS.has(w) ? w : w[0].toUpperCase() + w.slice(1)));
const COULEUR = { GO: "vert", "À SURVEILLER": "orange", "À ESTIMER": "gris" };
const TYPES = { APARTMENT: "Appartement", HOUSE: "Maison", APARTMENT_BLOCK: "Immeuble de rapport", MIXED_USE_BUILDING: "Immeuble mixte", FLAT_STUDIO: "Studio", DUPLEX: "Duplex", TRIPLEX: "Triplex", PENTHOUSE: "Penthouse", GROUND_FLOOR: "Rez-de-chaussée", TOWN_HOUSE: "Maison de ville", VILLA: "Villa", FARMHOUSE: "Ferme", MANSION: "Maison de maître", BUILDING: "Immeuble" };
const pctB = (n) => (n == null ? "?" : String(n).replace(".", ",") + " %");
// Les quatre questions de la règle commune (strategie.js), avec la réponse pour ce bien
function quatreQuestions(b, regle) {
  const o = oeilPatrimoine(b, regle); if (!o) return b.rendement != null ? `<p class="petit gris">Rendement estimé ${pctB(b.rendement)}.</p>` : "";
  const rep = (x) => x.v || (x.n != null ? `${x.n > 0 ? "+" : ""}${eur(x.n)} / mois` : x.marge != null ? (x.marge >= 0 ? "la banque peut suivre" : `il manque ${eur(-x.marge)} de garantie`) : "valeur à faire estimer");
  return `<ul class="regles" title="Notre règle d'achat">${o.questions.map((x) => `<li class="${x.ok ? "oui" : x.ok === false ? "non" : "nsp"}"><b>${x.q}</b> : ${rep(x)}</li>`).join("")}</ul><p class="gris petit" style="margin:0 0 8px">Avant impôt : environ ${o.cash > 0 ? "+" : ""}${eur(o.cash)} / mois</p>`;
}
function carteBien(b, regle, moyens) {
  const o = oeilPatrimoine(b, regle), tout = b.a_creer?.budget || b.budget;
  const pr = prixRegle(b, regle), vague = flou(b), conseil = vague ? "Pas de limite possible tant qu'on n'en sait pas plus." : !pr ? "" : !pr.prix ? "Même à un prix très bas, les travaux empêchent de passer la règle." : b.prix > pr.prix ? `${sousMiseAPrix(b, pr.prix) ? `On n'enchérit pas : l'offre minimum est de ${eur(b.prix)}. À revoir seulement si le notaire baisse le prix de départ à ${eur(pr.prix)} ou moins` : `À négocier : ${eur(b.prix - pr.prix)} de moins`}${b.valeur_apres ? "" : `, et une valeur après travaux d'au moins ${eur(pr.valeur)}`}.` : b.vente_publique || b.mise_a_prix ? `C'est un prix de départ. Ne pas dépasser ${eur(pr.prix)}${b.valeur_apres ? "" : `, avec une valeur après travaux d'au moins ${eur(pr.valeur)}`}.` : b.valeur_apres ? "" : `À faire confirmer : une valeur après travaux d'au moins ${eur(pr.valeurAuPrix)}.`;
  return `<div class="carte"><div class="ligne"><h4>${h(commune(b.ville))} · ${h(b.precision?.quoi || TYPES[b.soustype] || TYPES[b.type] || b.soustype || "")}</h4><span class="badge ${COULEUR[b.verdict] || "gris"}">${h({ GO: "Go", "À SURVEILLER": "À surveiller", "À ESTIMER": "À estimer" }[b.verdict] || b.verdict)}</span></div>
    <div class="gris petit">${b.km != null ? `à ${nb(Math.round(b.km))} km · ` : ""}${h(b.titre || "")}</div>${b.hors_budget && b.budget ? `<div class="petit" style="color:var(--orange)">${eur(b.budget)} tout compris, au-dessus des 300 000 € de la banque</div>` : moyens && tout > moyens ? `<div class="petit" style="color:var(--orange)">${eur(tout)} tout compris, au-dessus de ta capacité actuelle (${eur(moyens)})</div>` : ""}
    <div class="kpis trois" style="margin-top:10px">
      <div><small>${b.mise_a_prix ? "Mise à prix" : "Prix"}</small><strong>${eur(b.prix)}</strong></div>
      <div><small>Prix max</small><strong>${vague ? "?" : pr ? (pr.prix && !sousMiseAPrix(b, pr.prix) ? eur(pr.prix) : "aucun") : b.prix_max ? eur(b.prix_max) : "?"}</strong></div>
      <div><small>Cash après impôt</small><strong class="${vague ? "" : (o?.net || 0) >= 0 ? "pos" : "neg"}">${o && !vague ? eur(o.net) : "?"}</strong></div>
    </div>
    ${vague ? "" : quatreQuestions(b, regle)}${conseil ? `<p class="petit" style="margin:4px 0 8px"><b>${conseil}</b></p>` : ""}${(() => { const r = repli(b); return r && r.cashflow < 0 ? `<p class="petit" style="margin:4px 0 8px;color:var(--orange)">Si la colocation ne prend pas : louée à une famille (${eur(r.loyer)}), il manquerait environ ${eur(-r.cashflow)} par mois.</p>` : ""; })()}${(b.alertes || []).map((x) => `<p class="petit" style="margin:4px 0 8px;color:var(--orange)">${h(x.texte)}</p>`).join("")}
    ${bloc("bien-" + b.id, "Le détail", "", `<p class="petit" style="margin-top:0">Loyer estimé <b>${b.loyer ? eur(b.loyer) : "?"}</b> / mois · travaux estimés <b>${b.travaux != null ? eur(b.travaux) : "?"}</b>${b.a_creer ? ` (<b>${eur(b.a_creer.travaux)}</b> si les logements sont à créer)` : ""}</p>
    <p class="gris petit">${nb(b.km)} km de chez toi · ${b.surface ? b.surface + " m²" : "surface ?"}${b.chambres ? " · " + b.chambres + " ch." : ""} · PEB ${h(b.peb || "?")} · vu le ${dateFr(b.vu)}${b.hors_budget && !b.budget ? " · au-dessus des 300 000 € tout compris" : ""}${b.vente_publique ? " · vente publique" : ""}${b.fin_enchere || b.enchere?.fin ? " · fin de l'enchère le " + dateFr(String(b.fin_enchere || b.enchere.fin).slice(0, 10)) : ""}${b.score != null ? " · score " + b.score : ""}</p>
    ${(b.scenarios || []).length > 1 ? `<p class="petit"><b>Façons de louer :</b> ${b.scenarios.map((x) => `${x.cle === b.strategie ? "<b>✓ " : ""}${h(x.nom)} ${pctB(x.rendement)} (${eur(x.loyer)}/mois)${x.cle === b.strategie ? "</b>" : ""}`).join(" · ")}</p>` : ""}
    ${b.precision?.note && !(b.faits || []).length ? `<p class="petit"><b>Confirmé :</b> ${h(b.precision.note)}.</p>` : ""}
    ${b.raison ? `<p class="petit"><b>Pourquoi :</b> ${h(b.raison)}</p>` : ""}
    ${(b.faits || []).length ? `<p class="petit"><b>Faits lus dans l'annonce :</b></p><ul class="petit">${b.faits.map((f) => `<li>${h(f)}</li>`).join("")}</ul>` : ""}
    ${(b.suppositions || []).length ? `<p class="petit gris"><b>Suppositions (à vérifier) :</b></p><ul class="petit gris">${b.suppositions.map((f) => `<li>${h(f)}</li>`).join("")}</ul>` : ""}`, { simple: true })}
    <div class="boutons">${(b.sources || [{ nom: b.source || "Immoweb", lien: b.lien }]).map((x) => `<a class="btn petit" href="${h(x.lien)}" target="_blank" rel="noopener">Voir sur ${h(x.nom || "le site")}</a>`).join(" ")}</div></div>`;
}
// La liste à prendre avec soi : seulement pour un bien marqué « Intéressant »
function listeVisite(b) {
  const a = (b.alertes || []).map((x) => x.texte).join(" "), L = [];
  if (/occup|habité/i.test(a)) L.push("Qui habite là, avec quel bail, et quand le bien sera libre ?");
  if (/encombr/i.test(a)) L.push("Qui vide le bien, et qui paie ?");
  if (/électricité/i.test(a)) L.push("Photo du tableau électrique et du compteur.");
  if (/humidité/i.test(a)) L.push("Plafonds, bas des murs et caves : taches, odeur, traces blanches.");
  L.push("Toiture : âge, fuites, isolation sous le toit.", /chauffage central/i.test(a) ? "Chauffage : gaz dans la rue, place pour une chaudière." : "Chauffage : âge de la chaudière, dernier entretien.", "Châssis : simple ou double vitrage.", "Fissures, sols qui penchent, évacuation des eaux.", "Surface et hauteur des chambres : mesure-les.");
  if (!b.rc) L.push("Revenu cadastral exact.");
  if (b.vente_publique) L.push("Montant de frais à payer en plus du prix, et délais pour payer.");
  L.push("Une photo de chaque pièce, à m'envoyer pour affiner les travaux.");
  return bloc("visite-" + b.id, "À vérifier pendant la visite", `${L.length} points`, `<ul class="petit" style="margin:0">${L.map((x) => `<li>${h(x)}</li>`).join("")}</ul>`, { simple: true });
}
function cartePepite(b, cfg, moyens) {
  const avis = cfg?.avis_chasseur?.[String(b.id)]?.avis;
  const carte = carteBien(b, cfg?.regle_achat, moyens), visite = avis === "oui" ? listeVisite(b) : "";
  const boutons = `<div class="boutons" style="margin-top:6px"><button class="btn petit${avis === "oui" ? " principal" : ""}" data-a="avisPepite" data-x="${h(b.id)}|oui">${avis === "oui" ? "✓ " : ""}Intéressant</button> <button class="btn petit${avis === "non" ? " danger" : ""}" data-a="avisPepite" data-x="${h(b.id)}|non">${avis === "non" ? "✓ " : ""}Pas pour nous</button></div>`;
  const urgent = b.urgent ? `<p class="petit" style="color:var(--rouge);font-weight:bold;margin:0 0 6px">🔴 URGENT${b.jours_fin != null ? ` : fin de l'enchère ${b.jours_fin === 0 ? "aujourd'hui" : "dans " + b.jours_fin + (b.jours_fin > 1 ? " jours" : " jour")}` : ` : score très élevé (${b.score})`}</p>` : "";
  return carte.replace('<div class="carte">', `<div class="carte"${b.urgent ? ' style="border:2px solid var(--rouge)"' : ""}>${urgent}`).replace(/<\/div>$/, () => `${visite}${boutons}</div>`);
}
export function blocChasseur(c, cfg, moyens) {
  if (!c || !c.date) return `<h2>Chasseur de biens</h2><div class="carte"><p class="gris">Le chasseur n'a pas encore tourné (chaque matin).</p></div>`;
  const encore = (L) => (L || []).filter((b) => !enchereFinie(b)); // ventes publiques clôturées : on ne les montre plus
  c = { ...c, pepites: encore(c.pepites).map((p) => ({ ...p, urgent: urgentPour(p, moyens) })), go: encore(c.go), surveiller: encore(c.surveiller) };
  // Les plus proches de la règle d'abord ; les autres tiennent sur une ligne, à toucher pour ouvrir
  const vus = new Set(c.pepites.map((p) => String(p.id))), avecOeil = c.go.concat(c.surveiller).filter((b) => !vus.has(String(b.id))).map((b) => ({ b, o: oeilPatrimoine(b, cfg?.regle_achat) })).sort((x, y) => (x.b.alertes || []).some((a) => a.bloque) - (y.b.alertes || []).some((a) => a.bloque) || (y.o?.oui ?? -1) - (x.o?.oui ?? -1) || (y.o?.net ?? -1e9) - (x.o?.net ?? -1e9));
  const liste = avecOeil.map((x) => x.b), premiers = liste.slice(0, 5), suite = avecOeil.slice(5), carte = (b) => carteBien(b, cfg?.regle_achat, moyens);
  return `<h2>Ses annonces</h2>
  <div class="carte"><div class="trio tete"><div><strong>${nb(c.nouveaux || 0)}</strong><small>${c.nouveaux > 1 ? "nouvelles" : "nouvelle"} dans ta zone</small></div><div><strong class="${c.go.length ? "pos" : ""}">${c.go.length}</strong><small>passent la règle</small></div><div><strong>${c.surveiller.length}</strong><small>à surveiller</small></div></div>
  ${bloc("chasse-aide", "Comment il cherche", "", `<p class="gris petit">${nb(c.lus)} annonces lues le ${dateFr(c.date)} sur ${(c.sources || []).length ? c.sources.map((x) => h(x.nom)).join(", ") : "Immoweb"}. Les biens restent affichés 45 jours.</p><p class="gris petit">Loyers et travaux sont des estimations automatiques. Avant toute offre, demande l'analyse complète du bien.</p>`, { simple: true })}</div>
  ${(c.pepites || []).length ? `<h3>Pépites du jour${c.pepites.some((p) => p.urgent) ? ` <span class="badge rouge">${c.pepites.filter((p) => p.urgent).length} ${c.pepites.filter((p) => p.urgent).length > 1 ? "urgentes" : "urgente"}</span>` : ""}</h3><p class="gris petit">Dis à Thomas ce que tu en penses : il en tient compte dès le lendemain.</p><div class="grille">${[...c.pepites].sort((x, y) => (y.urgent ? 1 : 0) - (x.urgent ? 1 : 0)).map((p) => cartePepite(p, cfg, moyens)).join("")}</div>` : ""}
  ${liste.length || (c.estimer || []).length || (c.abandonnees || []).length ? `<div class="carte groupe" style="margin-top:12px">` : ""}${liste.length ? bloc("surveiller", "À surveiller", String(liste.length), `<div class="grille">${premiers.map(carte).join("")}</div>${suite.length ? `<h4 style="margin:14px 0 4px">Plus loin de la règle</h4>${suite.map(({ b, o }) => bloc("suite-" + b.id, `${commune(b.ville)} · ${eur(b.prix)}`, o ? `${o.net > 0 ? "+" : ""}${eur(o.net)}/mois` : "", carte(b), { simple: true })).join("")}` : ""}`) : ""}
  ${(c.abandonnees || []).length ? `${bloc("sources", "Sites non lus, et pourquoi", String(c.abandonnees.length), `<ul class="petit" style="margin-top:0">${c.abandonnees.map((a) => `<li><b>${h(a.nom)}</b> : ${h(a.raison)}</li>`).join("")}</ul>`)}` : ""}
  ${(c.estimer || []).length ? `${bloc("estimer", "À estimer à la main", String(c.estimer.length), `<div class="grille">${c.estimer.map(carte).join("")}</div>`)}` : ""}${liste.length || (c.estimer || []).length || (c.abandonnees || []).length ? "</div>" : ""}`;
}
