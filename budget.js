// Est-ce qu'on verse assez ? Pour chaque compte qui paie un crédit ou reçoit un loyer, sur les derniers mois complets :
//   besoins  = ce que le compte paie (crédits, factures, cartes, virement fixe vers l'autre compte commun)
//   recettes = ce qui y arrive tout seul (loyers, allocations, remboursements)
//   à mettre = besoins − recettes ; mis = ce que le ménage y a réellement laissé (versements moins reprises, épargne comprise)
// Les mouvements de 4 000 € et plus (achat, travaux, transferts) sont à part : ils ne reviennent pas tous les mois.
import { sansAccent, r2, ajoutMois, joursEntre } from "./calcul.js";
import { prevision } from "./prevision.js";
import { tenueProjet } from "./tenue.js";
import { depensesAVenir } from "./comptable.js";
const GROS = 4000, SALAIRE = 1000;

export function budgetComptes(R, soldes, n = 12) {
  const fin = ajoutMois(R.AUJ.slice(0, 7), -1), mois = Array.from({ length: n }, (_, i) => ajoutMois(fin, i - n + 1)), ops = R.operations.filter((o) => o.montant);
  const suivis = [...new Set(R.baux.flatMap((b) => b.paiements.map((p) => ops.find((o) => o.date === p.date && Math.abs(o.montant - p.montant) < .01)?.compte))
    .concat(R.biens.flatMap((b) => b.credits.map((c) => c.dernier && ops.find((o) => o.date === c.dernier.date && Math.abs(o.montant - c.dernier.montant) < .01)?.compte))).filter(Boolean))];
  const miens = new Set(ops.map((o) => o.compte).concat(soldes.map((s) => s.compte), R.cfg.comptes_internes || []).map((c) => String(c).slice(-4)));
  const noms = [].concat(R.cfg.bailleur?.noms || []).flatMap((x) => sansAccent(x).split(/\s+/)).filter((x) => x.length > 4);
  const interne = (o) => (o.cpte !== o.compte && miens.has(o.cpte)) || noms.some((x) => sansAccent(o.contrepartie).includes(x));
  const locataires = new Set(R.paiements.map((p) => ops.find((o) => o.date === p.date && Math.abs(o.montant - p.montant) < .01)).filter(Boolean).map((o) => sansAccent(o.contrepartie)));
  return soldes.filter((s) => s.type !== "ESTIME" && suivis.includes(s.compte)).map((s) => {
    const L = ops.filter((o) => o.compte === s.compte);
    // l'autre moitié d'un virement entre deux comptes suivis : même montant, signe inverse, à trois jours près
    // (seul un ordre permanent est une charge fixe ; un virement fait à la main est un versement du ménage)
    const fixe = (o) => /ordre permanent/.test(o.texte), miroir = (o) => ops.some((x) => x.compte !== o.compte && suivis.includes(x.compte) && Math.abs(x.montant + o.montant) < .01 && Math.abs(joursEntre(x.date, o.date)) <= 5 && (fixe(o) || fixe(x)));
    const salaires = new Set(L.filter((o) => o.montant >= SALAIRE && !interne(o) && !locataires.has(sansAccent(o.contrepartie))).map((o) => sansAccent(o.contrepartie)));
    const M = new Map(mois.map((m) => [m, { mois: m, besoins: 0, recettes: 0, mis: 0 }])), postes = { credits: 0, cartes: 0, factures: 0, virements: 0 };
    for (const o of L) {
      const m = M.get(o.date.slice(0, 7)); if (!m || Math.abs(o.montant) >= GROS) continue;
      const entre = interne(o) && miroir(o);
      if (o.montant < 0 && (!interne(o) || entre)) { m.besoins -= o.montant; postes[entre ? "virements" : /credit|hypothec/.test(o.texte) && !/mastercard|bancontact/.test(o.texte) ? "credits" : /bancontact|mastercard|\bvisa\b|retrait/.test(o.texte) ? "cartes" : "factures"] -= o.montant; }
      else if (o.montant > 0 && (entre || (!interne(o) && !salaires.has(sansAccent(o.contrepartie))))) m.recettes += o.montant;
      else m.mis += o.montant;
    }
    const T = [...M.values()], moy = (k) => r2(T.reduce((t, x) => t + x[k], 0) / n);
    // solde le plus bas de chaque mois, en remontant depuis le solde d'aujourd'hui
    let v = s.solde; const bas = {}; const J = {};
    for (const o of [...L].sort((a, b) => b.date.localeCompare(a.date))) { if (!(o.date in J)) J[o.date] = v; v = r2(v - o.montant); }
    for (const [d, x] of Object.entries(J)) { const k = d.slice(0, 7); bas[k] = Math.min(bas[k] ?? Infinity, x); }
    const besoins = moy("besoins"), recettes = moy("recettes"), mis = moy("mis");
    return { compte: s.compte, banque: s.banque, n, besoins, recettes, mis, aMettre: r2(besoins - recettes), ecart: r2(mis - besoins + recettes), prevu: (R.cfg.versements_mensuels || []).filter((x) => x.compte === s.compte).reduce((t, x) => t + (+x.montant || 0), 0),
      postes: Object.fromEntries(Object.entries(postes).map(([k, x]) => [k, r2(x / n)])), mois: T.map((x) => ({ ...x, bas: bas[x.mois] })), moisBas: T.filter((x) => bas[x.mois] < 100).length };
  }).sort((a, b) => b.besoins - a.besoins);
}

// Tous les comptes suivis ensemble : ce qu'il faut y mettre chaque mois, face aux versements prévus
export function comptesEnsemble(R, soldes, n = 12) {
  const C = budgetComptes(R, soldes, n), P = prevision(R, soldes, 30); let besoin = 0, retard = 0;
  for (const c of C) { const p = P.find((x) => x.compte === c.compte), l = p?.lignes.filter((x) => x.genre === "loyer") || []; besoin += l.length ? -p.sorties - p.entrees : c.aMettre; retard += l.reduce((t, x) => t + (x.incertain ? x.espere : 0), 0); }
  return { comptes: C, prevu: C.reduce((t, c) => t + c.prevu, 0), besoin: r2(besoin), retard: r2(retard) };
}

// L'épargne tient-elle ? Mois par mois : les versements prévus moins les besoins, et les gros paiements connus.
// Prudent : le loyer en retard ne revient qu'un mois après la fin du bail, et le crédit travaux encore disponible n'est pas compté.
// Précompte et décomptes annuels : déjà dans la moyenne des besoins.
export function epargneAVenir(R, soldes, { nbMois = 6, decalage = 0 } = {}) {
  const epargne = r2(soldes.filter((s) => s.type === "ESTIME").reduce((t, s) => t + s.solde, 0)), E = comptesEnsemble(R, soldes), T = tenueProjet(R), mois = R.AUJ.slice(0, 7);
  if (!epargne || !E.prevu || !E.comptes.length) return null;
  const finRetard = R.baux.filter((b) => !b.termine && b.totalDu > (b.loyerActuel || 0)).map((b) => (b.bail.fin || "").slice(0, 7)).sort().pop() || "", gros = depensesAVenir(R.cfg, R.AUJ, 31 * nbMois).filter((x) => !/pr[ée]compte|d[ée]compte/i.test(x.quoi));
  // Étapes du chantier pas encore faites : leur prix s'il est noté, sinon la liste de ce qui manque au calcul
  const sansPrix = [], premier = ajoutMois(mois, 1);
  for (const b of R.biens.filter((x) => !x.loue && x.location)) (b.location.etapes || []).forEach((e, j) => {
    if (e.fait || e.groupe !== "Travaux") return; const nom = e.libelle.split(" (")[0], mot = sansAccent(nom).split(" ")[0];
    if (e.cout > 0) { const q = e.prevu || b.location.fin_travaux_prevue || premier + "-01"; gros.push({ montant: +e.cout, quand: q.slice(0, 7) < premier ? premier + "-01" : q, quoi: nom }); }
    else if (e.cout == null && !(R.cfg.travaux || []).some((t) => t.bien === b.id && t.statut !== "Payé" && sansAccent([t.libelle, t.nom, t.poste].filter(Boolean).join(" ")).includes(mot))) sansPrix.push({ cle: b.id + ":" + j, nom });
  });
  let solde = epargne; const L = [];
  for (let i = 1; i <= nbMois; i++) {
    const m = ajoutMois(mois, i), neufs = (T?.futurs || []).filter((x) => x.des && ajoutMois(x.des.slice(0, 7), decalage) <= m).reduce((t, x) => t + x.loyer - x.frais, 0);
    const courant = r2(E.prevu - E.besoin + neufs + (finRetard && m > ajoutMois(finRetard, 1) ? E.retard : 0)), G = gros.filter((x) => x.quand.slice(0, 7) === m);
    solde = r2(solde + courant - G.reduce((t, x) => t + x.montant, 0)); L.push({ mois: m, courant, gros: G, solde });
  }
  return { epargne, sansPrix, lignes: L, bas: L.reduce((a, x) => (x.solde < a.solde ? x : a), L[0]), futurs: T?.futurs || [] };
}
