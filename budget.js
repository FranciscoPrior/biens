// Est-ce qu'on verse assez ? Pour chaque compte qui paie un crédit ou reçoit un loyer, sur les derniers mois complets :
//   besoins  = ce que le compte paie (crédits, factures, cartes, virement fixe vers l'autre compte commun)
//   recettes = ce qui y arrive tout seul (loyers, allocations, remboursements)
//   à mettre = besoins − recettes ; mis = ce que le ménage y a réellement laissé (versements moins reprises, épargne comprise)
// Les mouvements de 4 000 € et plus (achat, travaux, transferts) sont à part : ils ne reviennent pas tous les mois.
import { sansAccent, r2, ajoutMois, joursEntre } from "./calcul.js";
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
