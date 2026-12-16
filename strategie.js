// La règle commune de l'équipe : on n'achète que ce qui permet d'acheter le suivant.
// Quatre questions posées à chaque bien, les mêmes pour tous les agents (Thomas, Claire, le directeur et l'appli).
// Aucune donnée personnelle ici. Ce sont des estimations, pas un conseil d'investissement.
export const REGLE = { rendement: 10, cashflow_min: 100, choc_travaux: .2, choc_loyer: .1, ltv: .8, taux: .036, duree_ans: 25, part_frais: .25 };
const mens = (c, P) => { const t = P.taux / 12, n = P.duree_ans * 12; return c * t / (1 - (1 + t) ** -n); };

// b : { prix, loyer, travaux, budget, valeur_apres, a_creer }. Le cas prudent est retenu quand les logements sont encore à créer.
export function oeilPatrimoine(b, reglages = {}) {
  const P = { ...REGLE, ...reglages }, travaux = b.a_creer?.travaux ?? b.travaux, budget = b.a_creer && b.prix ? b.prix * 1.15 + travaux : b.budget || (b.prix && travaux != null ? b.prix * 1.15 + travaux : null);
  if (!b.loyer || !budget || b.surface_douteuse) return null;
  const rendement = 1200 * b.loyer / budget, cash = Math.round(b.loyer * (1 - P.part_frais) - mens(budget, P));
  const choc = Math.round(b.loyer * (1 - P.choc_loyer) * (1 - P.part_frais) - mens(budget + P.choc_travaux * (travaux || 0), P));
  const garantie = b.valeur_apres ? Math.round(b.valeur_apres * P.ltv - budget) : null; // ce que la banque accepterait encore de prêter sur ce bien
  const questions = [
    { cle: "rentable", q: "Rentable", ok: Math.round(rendement * 10) / 10 >= P.rendement, v: rendement.toFixed(1).replace(".", ",") + " % brut", but: `au moins ${P.rendement} % tout compris` },
    { cle: "cash", q: "Laisse du cash", ok: cash >= P.cashflow_min, n: cash, but: `au moins ${P.cashflow_min} € par mois après crédit et frais` },
    { cle: "resiste", q: "Résiste à un imprévu", ok: choc >= 0, n: choc, but: "encore positif avec des travaux 20 % plus chers et un loyer 10 % plus bas" },
    { cle: "rebondir", q: "Permet de rebondir", ok: garantie == null ? null : garantie >= 0, marge: garantie, but: "après travaux, le bien vaut assez pour que la banque suive sur le suivant (dette à 80 % de la valeur au plus)" },
  ];
  const oui = questions.filter((x) => x.ok).length, non = questions.filter((x) => x.ok === false);
  return { questions, oui, non, inconnu: questions.filter((x) => x.ok == null), cash, choc, garantie, valide: oui === questions.length };
}
