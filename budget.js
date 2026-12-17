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

// Le budget par nature, quel que soit le compte qui paie : d'un côté la maison et la famille, de l'autre les biens loués.
// Le virement entre les deux comptes ne compte pas : il rembourse des frais des biens loués payés par le compte commun.
export function comptesEnsemble(R, soldes, n = 12) {
  const T = tenueProjet(R), V = R.cfg.versements_mensuels || [], comptes = [...new Set(V.map((x) => x.compte))], prevu = V.reduce((t, x) => t + (+x.montant || 0), 0);
  if (!T || !prevu) return { prevu: 0 };
  const fin = ajoutMois(R.AUJ.slice(0, 7), -1), debut = ajoutMois(fin, 1 - n), loues = R.biens.filter((b) => !/principale/i.test(b.type || ""));
  const ids = new Set(R.factures.filter((f) => loues.some((b) => b.id === f.bien)).map((f) => f.id)), credits = loues.flatMap((b) => b.credits.map((c) => c.cherche).filter(Boolean)), gens = R.baux.map((b) => sansAccent(b.nom));
  const miens = new Set(R.operations.map((o) => o.compte).concat(soldes.map((s) => s.compte), R.cfg.comptes_internes || []).map((c) => String(c).slice(-4)));
  const noms = [].concat(R.cfg.bailleur?.noms || []).flatMap((x) => sansAccent(x).split(/\s+/)).filter((x) => x.length > 4);
  const interne = (o) => (o.cpte !== o.compte && miens.has(o.cpte)) || noms.some((x) => sansAccent(o.contrepartie).includes(x)) || /^compte (courant|epargne)/.test(sansAccent(o.contrepartie));
  const L = R.operations.filter((o) => comptes.includes(o.compte) && o.montant && o.date.slice(0, 7) >= debut && o.date.slice(0, 7) <= fin && Math.abs(o.montant) < GROS && !interne(o) && !/transaction d.investissement/.test(o.texte));
  const loue = (o) => ids.has(o.id) || credits.some((c) => o.texte.includes(c)) || gens.some((g) => sansAccent(o.contrepartie).includes(g));
  // Une dépense mensuelle fixe qui a cessé (plus vue depuis 45 jours) ne reviendra pas : on ne la garde pas dans la moyenne
  const cle = (o) => sansAccent(o.contrepartie).replace(/[^a-z]/g, "").slice(0, 6) + o.montant, vues = {};
  for (const o of R.operations) if (comptes.includes(o.compte) && o.montant <= -100 && !interne(o) && o.date >= ajoutMois(debut, -6)) (vues[cle(o)] ||= []).push(o);
  const finies = new Map(Object.entries(vues).filter(([, v]) => new Set(v.map((o) => o.date.slice(0, 7))).size >= 3 && joursEntre(v.map((o) => o.date).sort().pop(), R.AUJ) > 45 && !loue(v[0])
    && !R.operations.some((o) => comptes.includes(o.compte) && cle(o).slice(0, 6) === cle(v[0]).slice(0, 6) && o.montant <= .6 * v[0].montant && joursEntre(o.date, R.AUJ) <= 45)).map(([k, v]) => [k, v.sort((a, b) => b.date.localeCompare(a.date))[0]]));
  const M = L.filter((o) => !loue(o) && !finies.has(cle(o))), s = (l, f) => r2(l.filter(f).reduce((t, o) => t + o.montant, 0) / n), carte = (o) => /bancontact|mastercard|\bvisa\b|retrait/.test(o.texte), credit = (o) => /hypothec/.test(o.texte) && !carte(o);
  const maison = { cout: -s(M, (o) => o.montant < 0), credit: -s(M, (o) => o.montant < 0 && credit(o)), cartes: -s(M, (o) => o.montant < 0 && carte(o)), recettes: s(M, (o) => o.montant > 0) };
  maison.factures = r2(maison.cout - maison.credit - maison.cartes); maison.aMettre = r2(maison.cout - maison.recettes);
  const now = T.etapes[0], biens = { loyers: now.loyers, credits: now.credits, frais: now.frais, aMettre: r2(now.credits + now.frais - now.loyers), payesIci: -s(L, loue) };
  return { prevu, maison, biens, retard: T.retard, besoin: r2(maison.aMettre + biens.aMettre), futurs: T.futurs, finies: [...finies.values()].filter((o) => o.date.slice(0, 7) >= debut).map((o) => ({ nom: o.contrepartie, montant: -o.montant, depuis: o.date })) };
}

// L'épargne tient-elle ? Mois par mois : les versements prévus moins les besoins, et les gros paiements connus.
// Prudent : le loyer en retard ne revient qu'un mois après la fin du bail, et le crédit travaux encore disponible arrive à la fin du chantier (la banque verse sur factures : seuls les travaux facturés comptent, pas tout le solde du crédit), avec ses intérêts ensuite.
// Précompte et décomptes annuels : déjà dans la moyenne des besoins.
export function epargneAVenir(R, soldes, { nbMois = 6, decalage = 0, credit = true } = {}) {
  const epargne = r2(soldes.filter((s) => s.type === "ESTIME").reduce((t, s) => t + s.solde, 0)), E = comptesEnsemble(R, soldes), T = tenueProjet(R), mois = R.AUJ.slice(0, 7);
  if (!epargne || !E.prevu) return null;
  const finRetard = R.baux.filter((b) => !b.termine && b.totalDu > (b.loyerActuel || 0)).map((b) => (b.bail.fin || "").slice(0, 7)).sort().pop() || "", gros = depensesAVenir(R.cfg, R.AUJ, 31 * nbMois).filter((x) => !/pr[ée]compte|d[ée]compte/i.test(x.quoi));
  // Étapes du chantier pas encore faites : leur prix s'il est noté, sinon la liste de ce qui manque au calcul
  const sansPrix = [], premier = ajoutMois(mois, 1);
  for (const b of R.biens.filter((x) => !x.loue && x.location)) (b.location.etapes || []).forEach((e, j) => {
    if (e.fait || e.groupe !== "Travaux") return; const nom = e.libelle.split(" (")[0], mot = sansAccent(nom).split(" ")[0];
    if (e.cout > 0) { const q = e.prevu || b.location.fin_travaux_prevue || premier + "-01"; gros.push({ montant: +e.cout, quand: q.slice(0, 7) < premier ? premier + "-01" : q, quoi: nom }); }
    else if (e.cout == null && !(R.cfg.travaux || []).some((t) => t.bien === b.id && t.statut !== "Payé" && sansAccent([t.libelle, t.nom, t.poste].filter(Boolean).join(" ")).includes(mot))) sansPrix.push({ cle: b.id + ":" + j, nom });
  });
  const aRecevoir = credit ? R.biens.filter((b) => b.chantier?.prelevable > 0).map((b) => { const fin = ajoutMois((b.location?.fin_travaux_prevue || "").slice(0, 7) || premier, decalage), c = (b.credits || []).find((x) => x.montant_initial > x.capital_restant + 1 && x.taux);
    return { bien: b.nom.split(" – ")[0], montant: b.chantier.prelevable, mois: fin < premier ? premier : fin, interets: c ? r2(b.chantier.prelevable * c.taux / 1200) : 0 }; }) : [];
  for (const x of aRecevoir) gros.push({ montant: -x.montant, quand: x.mois + "-28", quoi: "Crédit travaux versé" });
  let solde = epargne; const L = [];
  for (let i = 1; i <= nbMois; i++) {
    const m = ajoutMois(mois, i), neufs = (T?.futurs || []).filter((x) => x.des && ajoutMois(x.des.slice(0, 7), decalage) <= m).reduce((t, x) => t + x.loyer - x.plus(m), 0);
    const courant = r2(E.prevu - E.besoin + neufs - aRecevoir.filter((x) => m > x.mois).reduce((t, x) => t + x.interets, 0) + (finRetard && m > ajoutMois(finRetard, 1) ? E.retard : 0)), G = gros.filter((x) => x.quand.slice(0, 7) === m);
    solde = r2(solde + courant - G.reduce((t, x) => t + x.montant, 0)); L.push({ mois: m, courant, gros: G, solde });
  }
  return { epargne, sansPrix, credit: aRecevoir, lignes: L, bas: L.reduce((a, x) => (x.solde < a.solde ? x : a), L[0]), futurs: T?.futurs || [] };
}

// Quand pourra-t-on racheter ? Trois conditions : tout est loué, les retards sont réglés, la réserve d'épargne est refaite.
// Deux cas : le crédit travaux encore disponible vient renforcer l'épargne, ou les travaux restants le mangent entièrement. Impôt compté chaque mois.
export function prochainAchat(R, soldes, cap, { effort = 200 } = {}) {
  const T = tenueProjet(R), E = epargneAVenir(R, soldes, { nbMois: 72 }), X = epargneAVenir(R, soldes, { nbMois: 72, credit: false }); if (!T || !E) return null;
  const refaite = (P, parMois) => { let k = -1; P.lignes.forEach((l, i) => { if (l.solde + parMois * (i + 1) < cap.reserve) k = i; }); return k + 1 < P.lignes.length ? { mois: k < 0 ? R.AUJ.slice(0, 7) : P.lignes[k + 1].mois, n: k < 0 ? 0 : k + 2 } : null; };
  const loue = T.futurs.map((x) => x.des).filter(Boolean).sort().pop() || null, retard = R.baux.filter((b) => !b.termine && b.totalDu > (b.loyerActuel || 0)).map((b) => b.bail.fin || "").sort().pop() || null;
  const tenu = [R.AUJ.slice(0, 7), (loue || "").slice(0, 7), retard ? ajoutMois(retard.slice(0, 7), 1) : ""].sort().pop(), fin = (x) => (x ? { mois: x.mois > tenu ? x.mois : tenu, reserve: x.mois, n: x.n } : null);
  const avec = fin(refaite(E, -T.impot)), sans = fin(refaite(X, -T.impot)), mieux = refaite(X, effort - T.impot);
  // Ce que les travaux encore sans prix peuvent coûter sans repousser la date
  const marge = avec ? Math.min(...E.lignes.map((l, i) => (l.mois >= avec.reserve ? l.solde - T.impot * (i + 1) - cap.reserve : Infinity))) : 0, credit = r2(E.credit.reduce((t, x) => t + x.montant, 0)), interets = r2(E.credit.reduce((t, x) => t + x.interets, 0));
  return { loue, biens: T.futurs.map((x) => x.nom), cash: T.avantImpot, cashApres: r2(T.avantImpot + T.futurs.reduce((t, x) => t + x.loyer - x.plus(), 0) - interets), retard, bas: E.bas, basSans: X.bas, avec, sans, marge: r2(marge), credit, quandCredit: E.credit[0]?.mois || null, interets, effort, gagne: sans && mieux ? sans.n - mieux.n : 0, sansPrix: E.sansPrix.map((x) => x.nom) };
}
