// Le patrimoine dans le temps : valeur des biens, reste dû et patrimoine net, année par année, selon le rythme d'achat.
// Simulation simple : les prix montent de « hausse » par an, les crédits en cours suivent leur échéancier,
// et chaque achat ressemble au dernier bien acheté (même valeur après travaux, même part payée), entièrement à crédit.
import { echeancierCredits } from "./comptable.js";

export function avenirPatrimoine(R, { parAn = 0, hausse = .02, ans = 60 } = {}) {
  const apres = (b) => (b.expertise?.apres_travaux || b.valeur || 0), an0 = +R.AUJ.slice(0, 4), E = echeancierCredits(R), finE = E.at(-1);
  const dette = (an) => E.find((x) => x.an === an)?.reste ?? 0;
  const quand = (b) => b.proprietaire_depuis || (b.achat?.annee ? b.achat.annee + "-06-01" : ""), dates = R.biens.map(quand).filter(Boolean).sort();
  const pas = dates.length > 1 ? (Date.parse(dates.at(-1)) - Date.parse(dates[0])) / 31557600000 / (dates.length - 1) : 0; // années entre deux achats, jusqu'ici
  const loues = R.biens.filter((b) => b.coutTotal && apres(b) && !/principale/i.test(b.type || "")).sort((a, b) => quand(b).localeCompare(quand(a))), modele = loues[0];
  const val = modele ? apres(modele) : 0, part = modele ? Math.min(1, (modele.coutPrevu || modele.coutTotal) / val) : 1, P = { taux: .036, duree_ans: 25, ...(R.cfg.capacite || {}) }, t = P.taux > 1 ? P.taux / 100 : P.taux, r = t / 12, n = 12 * P.duree_ans;
  const V0 = R.biens.reduce((s, b) => s + apres(b), 0), A = [], L = [{ an: an0, valeur: R.total.valeur, net: R.total.valeur - R.total.capital, achats: 0 }]; let faits = 0;
  for (let i = 1; i <= ans; i++) {
    const f = (1 + hausse) ** i, voulu = parAn && i >= 2 ? Math.floor((i - 2) * parAn + 1e-9) + Math.max(1, Math.round(parAn)) : 0; // premier achat dans deux ans
    for (; faits < voulu; faits++) A.push({ i, v: val * f, d: val * f * part });
    let valeur = V0 * f, du = an0 + i > finE?.an ? 0 : dette(an0 + i);
    for (const a of A) { valeur += a.v * (1 + hausse) ** (i - a.i); const k = 12 * (i - a.i); du += k >= n ? 0 : a.d * ((1 + r) ** n - (1 + r) ** k) / ((1 + r) ** n - 1); }
    L.push({ an: an0 + i, valeur, net: valeur - du, achats: A.length });
  }
  const passe = (cle, s) => L.find((x) => x[cle] >= s) || null;
  return { lignes: L, pas, val, part, taux: t, duree: P.duree_ans, passe };
}
