// Les 30 prochains jours de chaque compte qui paie un crédit ou reçoit un loyer.
// On ne compte que ce qui revient tous les mois : crédits, loyers, domiciliations, ordres permanents.
// Les salaires, les virements faits à la main entre comptes et les achats par carte n'y sont pas : le manque annoncé est donc « ce qui manquera si rien d'autre n'arrive ».
import { sansAccent, r2, ajoutJours, joursEntre } from "./calcul.js";

// Même jour le mois suivant (31 janvier -> 28 février)
export function moisSuivant(d) {
  const a = +d.slice(0, 4), m = +d.slice(5, 7), j = +d.slice(8), fin = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m, Math.min(j, fin))).toISOString().slice(0, 10);
}
const cleNom = (o) => sansAccent(o.contrepartie).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((x) => x.length > 1).sort().join(" ") || sansAccent(o.communication).split(/ reference banque| date valeur/)[0].slice(0, 45);
const joli = (s) => { const t = String(s || "").trim(); return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (x) => x.toUpperCase()) : t; };

export function prevision(R, soldes, jours = 30) {
  const AUJ = R.AUJ, fin = ajoutJours(AUJ, jours), depuis = ajoutJours(AUJ, -125), ops = R.operations.filter((o) => o.date >= depuis && o.date <= AUJ && o.montant);
  const prises = new Set(), items = [], memeOp = (date, montant) => ops.find((o) => o.date === date && Math.abs(o.montant - montant) < .01 && !prises.has(o.id));
  // Une échéance pas encore passée à sa date habituelle est attendue dans les prochains jours ; après 5 jours de retard, on ne la compte plus
  const prochaine = (derniere) => { const d = moisSuivant(derniere); return d > AUJ ? d : joursEntre(d, AUJ) <= 5 ? ajoutJours(AUJ, 1) : null; };
  const ajoute = (x) => { for (let d = prochaine(x.derniere); d && d <= fin; d = moisSuivant(d)) items.push({ ...x, date: d }); };
  for (const b of R.biens) for (const c of b.credits) {
    const o = c.dernier && memeOp(c.dernier.date, c.dernier.montant); if (!o) continue;
    for (const x of ops) if (x.compte === o.compte && cleNom(x) === cleNom(o) && x.montant < 0) prises.add(x.id);
    ajoute({ compte: o.compte, nom: c.nom, detail: b.nom.split(" – ")[0], montant: !c.enDiffere && c.mensualite > 0 ? -c.mensualite : o.montant, derniere: o.date, genre: "credit" });
  }
  for (const b of R.baux) {
    // un ancien locataire qui rembourse : le plan finit un jour, on ne compte pas dessus
    if (b.termine) { for (const p of b.paiements) { const o = ops.find((x) => x.date === p.date && Math.abs(x.montant - p.montant) < .01); if (o) for (const x of ops) if (cleNom(x) === cleNom(o) && x.montant > 0) prises.add(x.id); } continue; }
    const p = b.paiements.find((x) => x.type === "loyer"), o = p && R.operations.find((x) => x.date === p.date && Math.abs(x.montant - p.montant) < .01); if (!o) continue;
    for (const x of ops) if (cleNom(x) === cleNom(o) && x.montant > 0) prises.add(x.id);
    const incertain = b.impayes.length > 0;
    const d = incertain ? ajoutJours(AUJ.slice(0, 8) + "01", 31).slice(0, 8) + "05" : null;
    if (incertain) { if (d <= fin) items.push({ compte: o.compte, nom: b.nom, detail: "loyer incertain, pas compté", montant: 0, espere: b.loyerActuel, date: d, genre: "loyer", incertain }); }
    else if (b.avance < b.loyerActuel * .9) ajoute({ compte: o.compte, nom: b.nom, detail: "loyer", montant: b.loyerActuel, derniere: o.date, genre: "loyer" });
  }
  const miens = new Set(R.operations.map((o) => o.compte).concat(R.cfg.comptes_internes || []).map((c) => String(c).slice(-4)));
  const noms = [].concat(R.cfg.bailleur?.noms || []).flatMap((n) => sansAccent(n).split(/\s+/)).filter((x) => x.length > 4);
  const interne = (o) => miens.has(o.cpte) || noms.some((n) => sansAccent(o.contrepartie).includes(n));
  // Entre comptes du ménage : seulement les ordres permanents (un virement fait à la main n'est jamais sûr)
  const permanents = ops.filter((o) => o.montant < 0 && /ordre permanent/.test(o.texte)), auto = (o) => (o.montant < 0 ? /ordre permanent/.test(o.texte) : permanents.some((x) => x.compte !== o.compte && Math.abs(x.montant + o.montant) < .01));
  const G = {};
  for (const o of ops) if (!prises.has(o.id) && Math.abs(o.montant) >= 1 && (!interne(o) || auto(o)) && !/bancontact|mastercard|\bvisa\b|retrait|carburant/.test(o.texte)) (G[o.compte + (o.montant > 0 ? "+" : "-") + cleNom(o)] ||= []).push(o);
  for (const L of Object.values(G)) {
    const paquets = [];
    for (const o of L.sort((a, b) => b.date.localeCompare(a.date))) {
      const tol = o.montant < 0 && !interne(o) ? .03 : .003, q = paquets.find((p) => Math.abs(p[0].montant - o.montant) <= Math.abs(p[0].montant) * tol + .005);
      q ? q.push(o) : paquets.push([o]);
    }
    for (const p of paquets) {
      // vu 3 fois au moins, à un mois d'intervalle (± une semaine)
      const serie = [p[0]]; for (const o of p) { const e = joursEntre(o.date, serie.at(-1).date); if (e >= 22 && e <= 40) serie.push(o); }
      if (serie.length < 3) continue;
      const o = p[0], fois = p.filter((x) => x.date === o.date).length, f = R.factures.find((x) => x.id === o.id);
      ajoute({ compte: o.compte, nom: joli(o.contrepartie || o.communication.slice(0, 30)), detail: f ? f.poste : interne(o) ? "ordre permanent" : "", montant: r2(o.montant * fois), derniere: o.date, genre: o.montant > 0 ? "entree" : "sortie" });
    }
  }
  return soldes.filter((s) => s.type !== "ESTIME" && items.some((x) => x.compte === s.compte && (x.genre === "credit" || x.genre === "loyer"))).map((s) => {
    const L = items.filter((x) => x.compte === s.compte).sort((a, b) => a.date.localeCompare(b.date) || a.montant - b.montant);
    let v = s.solde, min = v, minDate = AUJ, manque = v < 0 ? AUJ : null; const courbe = [{ date: AUJ, v }];
    for (const x of L) { v = r2(v + x.montant); x.apres = v; courbe.push({ date: x.date, v }); if (v < min) { min = v; minDate = x.date; } if (v < 0 && !manque) manque = x.date; }
    return { compte: s.compte, banque: s.banque, solde: s.solde, date: s.date, lignes: L, courbe, fin, min, minDate, manque, besoin: min < 0 ? Math.ceil(-min / 10) * 10 : 0,
      entrees: r2(L.reduce((t, x) => t + Math.max(0, x.montant), 0)), sorties: r2(L.reduce((t, x) => t + Math.min(0, x.montant), 0)) };
  });
}
