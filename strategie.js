// La règle commune de l'équipe : on n'achète que ce qui permet d'acheter le suivant.
// Quatre questions posées à chaque bien, les mêmes pour tous les agents (Thomas, Claire, le directeur et l'appli).
// Aucune donnée personnelle ici. Ce sont des estimations, pas un conseil d'investissement.
export const REGLE = { rendement: 10, cashflow_min: 100, choc_travaux: .2, choc_loyer: .1, ltv: .8, taux: .036, duree_ans: 25, part_frais: .25, part_impot: .12 }; // part_impot : impôt sur le bien loué, en part du loyer (estimé sur les biens actuels), retiré du cash de la deuxième question
const mens = (c, P) => { const t = P.taux / 12, n = P.duree_ans * 12; return c * t / (1 - (1 + t) ** -n); };

// Frais d'achat. Vente publique (Biddit) : barème officiel des conditions générales, dégressif, droits de 12,5 % compris. Vente classique : environ 15 %.
const BAREME = [[30, 28], [40, 21.85], [50, 20.05], [60, 18.9], [70, 18.1], [80, 17.45], [90, 16.9], [100, 16.5], [110, 16.2], [125, 15.9], [150, 15.6], [175, 15.2], [200, 14.9], [225, 14.7], [250, 14.55], [275, 14.4], [300, 14.25], [325, 14.15], [375, 14.05], [400, 13.85], [425, 13.8], [500, 13.75], [550, 13.6], [600, 13.5], [750, 13.45], [1000, 13.3], [2000, 13.15]];
// frais_bas : clause propre à certaines ventes sous 30 000 € (ex. 37,5 % avec un minimum), lue dans les conditions de vente.
export const tauxFrais = (b, prix = b.prix) => (b.vente_publique && b.frais_bas && prix > 0 && prix < 30000 ? Math.max(b.frais_bas.taux, b.frais_bas.min / prix) : b.vente_publique ? (BAREME.find(([max]) => prix <= max * 1000)?.[1] ?? 12.95) / 100 : .15);
export const coutAchat = (b, prix = b.prix) => prix * (1 + tauxFrais(b, prix)); // prix + frais, sans les travaux

// Revenu cadastral (RC) : il décide du précompte (environ 1,2 × le RC par an, constaté sur les biens actuels) et de l'impôt (RC × 2,3 × 1,4, taxé vers 47 %).
// Les 25 % de frais et 12 % d'impôt couvrent un RC normal ; seul ce qui dépasse est retiré, par mois. RC inconnu = rien de plus.
export function surplusRc(b, loyer = b.loyer, P = REGLE) {
  if (!b.rc || !loyer) return { avant: 0, impot: 0, total: 0 };
  const precompte = b.rc * 1.2 / 12, impots = b.rc * 2.3 * 1.4 * .47 / 12;
  return { avant: Math.max(0, precompte - .075 * loyer), impot: Math.max(0, impots - P.part_impot * loyer), total: Math.round(precompte + impots) };
}

// Le prix d'achat le plus haut (au millier) qui passe la règle, et la valeur après travaux qu'il faut alors faire confirmer.
// Valeur connue : le prix tient compte des quatre questions. Valeur inconnue : des trois premières seulement.
// Vente publique (Biddit) : aucune offre n'est acceptée sous la mise à prix. Si notre limite est en dessous, on ne peut pas enchérir
// (sauf si personne n'offre et que le notaire abaisse lui-même le prix de départ).
// Une vente de gré à gré « à partir de » n'est pas concernée : on peut y proposer moins, le vendeur accepte ou non.
export const sousMiseAPrix = (b, max) => !!b.vente_publique && b.prix > 0 && max < b.prix;
// Annonce presque vide : les estimations ne veulent rien dire, on n'affiche ni limite ni bénéfice.
export const flou = (b) => (b.alertes || []).some((a) => /très incertains/.test(a.texte || ""));
// Colocation : ce que le bien laisse (avant impôt) si on ne trouve pas de colocataires et qu'on le loue à une seule famille
export const repli = (b) => b.strategie === "colocation" ? (b.scenarios || []).find((x) => x.cle === "classique" && x.cashflow != null) || null : null;
export function prixRegle(b, reglages = {}) {
  const ok = (prix) => { const o = oeilPatrimoine({ ...b, prix, budget: null }, reglages); return !!o && !o.non.length; };
  if (!oeilPatrimoine({ ...b, prix: 1000, budget: null }, reglages)) return null;
  if (!ok(1000)) return { prix: 0, valeur: null }; // même presque gratuit, les travaux empêchent de passer
  const cherche = (bas, haut) => { while (haut - bas > 1) { const m = (bas + haut) >> 1; if (ok(1000 * m)) bas = m; else haut = m; } return bas; };
  let bas = cherche(1, 2000); if (bas < 31 && ok(31000)) bas = cherche(31, 2000); // aux enchères, 31 000 € coûte moins que 30 000 € (le taux de frais baisse)
  const P = { ...REGLE, ...reglages }, prix = 1000 * bas, travaux = b.a_creer?.travaux ?? b.travaux ?? 0, valeur = (p) => Math.ceil((coutAchat(b, p) + travaux) / P.ltv / 1000) * 1000;
  return { prix, valeur: valeur(prix), valeurAuPrix: b.prix ? valeur(b.prix) : null };
}

// b : { prix, loyer, travaux, budget, valeur_apres, a_creer }. Le cas prudent est retenu quand les logements sont encore à créer.
export function oeilPatrimoine(b, reglages = {}) {
  const P = { ...REGLE, ...reglages }, travaux = b.a_creer?.travaux ?? b.travaux, budget = b.a_creer && b.prix ? coutAchat(b) + travaux : b.budget || (b.prix && travaux != null ? coutAchat(b) + travaux : null);
  if (!b.loyer || !budget || b.surface_douteuse) return null;
  const rendement = Math.floor(12000 * b.loyer / budget) / 10, rc = surplusRc(b, b.loyer, P), cash = Math.round(b.loyer * (1 - P.part_frais) - rc.avant - mens(budget, P));
  const net = Math.round(b.loyer * (1 - P.part_frais - P.part_impot) - rc.avant - rc.impot - mens(budget, P)); // après impôt : c'est lui qui doit atteindre le seuil (décision du 17/12/2026)
  const choc = Math.round(b.loyer * (1 - P.choc_loyer) * (1 - P.part_frais) - rc.avant - mens(budget + P.choc_travaux * (travaux || 0), P));
  const garantie = b.valeur_apres ? Math.round(b.valeur_apres * P.ltv - budget) : null; // ce que la banque accepterait encore de prêter sur ce bien
  const questions = [
    { cle: "rentable", q: "Rentable", ok: rendement >= P.rendement, v: rendement.toFixed(1).replace(".", ",") + " % brut", but: `au moins ${P.rendement} % tout compris` },
    { cle: "cash", q: "Laisse du cash", ok: net >= P.cashflow_min, n: net, but: `au moins ${P.cashflow_min} € par mois après crédit, frais et impôt` },
    { cle: "resiste", q: "Résiste à un imprévu", ok: choc >= 0, n: choc, but: "encore positif avant impôt avec des travaux 20 % plus chers et un loyer 10 % plus bas" },
    { cle: "rebondir", q: "Permet de rebondir", ok: garantie == null ? null : garantie >= 0, marge: garantie, but: "après travaux, le bien vaut assez pour que la banque suive sur le suivant (dette à 80 % de la valeur au plus)" },
  ];
  const oui = questions.filter((x) => x.ok).length, non = questions.filter((x) => x.ok === false);
  return { questions, oui, non, inconnu: questions.filter((x) => x.ok == null), cash, net, choc, garantie, valide: oui === questions.length };
}

// Un bien n'est « urgent » que s'il rentre dans la capacité d'achat du moment, tout compris
export const urgentPour = (b, moyens) => !!b.urgent && !(moyens > 0 && (b.a_creer?.budget || b.budget || b.prix) > moyens);
