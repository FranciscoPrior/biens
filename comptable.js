// Le Comptable : capacité d'emprunt et feu vert pour un nouvel achat.
// Aucune donnée ici : tout vient des données déchiffrées (cfg.capacite pour les réglages).
// Estimation à la manière d'une banque : deux plafonds, on garde le plus bas.
//  1. Endettement : toutes les mensualités ≤ X % des revenus (salaires + une part des loyers, y compris le loyer du futur bien).
//  2. Garantie : toutes les dettes ≤ Y % de la valeur de tous les biens (y compris le futur bien).
// Puis budget tout compris = emprunt possible + épargne disponible (au-delà d'une réserve de sécurité).
import { r2, ajoutMois } from "./calcul.js";

export const DEFAUT = { revenus_motifs: [], mois_revenus: 12, taux_endettement_max: 0.4, part_loyers: 0.8, ltv_max: 0.8, reserve_mois: 6, taux: 0.036, duree_ans: 25, rendement_nouveau: 0.1, frais_achat: 0.15, part_frais_loyer: 0.25 };

export const mensualite = (capital, P) => { const t = P.taux / 12, n = P.duree_ans * 12; return capital * t / (1 - (1 + t) ** -n); };

export function capacite(res, entrees) {
  const P = { ...DEFAUT, ...(res.cfg.capacite || {}) };
  const AUJ = res.AUJ, mois = AUJ.slice(0, 7);
  // Revenus du travail, par personne : moyenne mensuelle sur les N derniers mois complets (primes et 13e mois compris),
  // comptée seulement depuis le premier salaire vu sur ce compte (un salaire qui a changé de banque n'est pas sous-estimé).
  // Les virements entre vous et les dons de la famille ne sont jamais des revenus (seuls les motifs listés comptent).
  const debut = ajoutMois(mois, -P.mois_revenus);
  const sources = P.revenus_sources?.length ? P.revenus_sources : [{ nom: "Revenus", motifs: P.revenus_motifs, comptes: [] }];
  const exclus = (P.revenus_exclus || []).map((m) => m.toLowerCase());
  const parPersonne = sources.map((src) => {
    const motifs = (src.motifs || []).map((m) => m.toLowerCase());
    const ops = res.operations.filter((o) => o.montant > 0 && o.date.slice(0, 7) >= debut && o.date.slice(0, 7) < mois
      && (!src.comptes?.length || src.comptes.includes(o.compte)) && motifs.some((m) => o.texte.includes(m)) && !exclus.some((m) => o.texte.includes(m)));
    const premier = ops.reduce((m2, o) => (o.date.slice(0, 7) < m2 ? o.date.slice(0, 7) : m2), mois);
    let n = 0; for (let x = premier; x < mois; x = ajoutMois(x, 1)) n++;
    return { nom: src.nom, moyenne: n ? r2(ops.reduce((s, o) => s + o.montant, 0) / n) : 0, mois: n, depuis: premier };
  });
  const moisVus = Math.max(0, ...parPersonne.map((p) => p.mois));
  const revenus = r2(parPersonne.reduce((s, p) => s + p.moyenne, 0));
  // Loyers actuels (hors provisions de charges) et loyers prévus des biens pas encore loués
  const loyers = r2(res.biens.reduce((s, b) => s + (b.loue ? b.loyerHorsCharges : 0), 0));
  const loyersPrevus = r2(res.biens.reduce((s, b) => s + (!b.loue && b.loyer_prevu ? b.loyer_prevu : 0), 0));
  // Mensualités : la mensualité « pleine » quand un crédit est encore en différé
  const credits = res.biens.flatMap((b) => b.credits.map((c) => ({ bien: b.nom, nom: c.nom, mens: c.mensualite_pleine || c.mensuel || 0, capital: c.capital_restant || 0 })));
  const mensualites = r2(credits.reduce((s, c) => s + c.mens, 0));
  const dettes = r2(credits.reduce((s, c) => s + c.capital, 0));
  const valeur = res.biens.reduce((s, b) => s + (b.valeur || 0), 0);
  const valeurApres = res.biens.reduce((s, b) => s + (b.expertise?.apres_travaux && b.chantier && !b.loue ? b.expertise.apres_travaux : (b.valeur || 0)), 0);
  // Épargne : comptes d'épargne (dernier solde connu) moins une réserve de N mois de mensualités
  const soldes = entrees.soldes || [];
  const epargne = r2(soldes.filter((x) => x.type === "ESTIME").reduce((s, x) => s + x.solde, 0));
  const reserve = r2(mensualites * P.reserve_mois);
  const epargneDispo = Math.max(0, r2(epargne - reserve));

  const a = mensualite(1, P);                     // mensualité pour 1 € emprunté
  const loyerParEuro = P.rendement_nouveau / 12;  // loyer mensuel du futur bien, par € emprunté
  function plafonds(avecPrevus) {
    const base = revenus + P.part_loyers * (loyers + (avecPrevus ? loyersPrevus : 0));
    const dsti = (P.taux_endettement_max * base - mensualites) / (a - P.taux_endettement_max * P.part_loyers * loyerParEuro);
    const ltv = (P.ltv_max * (avecPrevus ? valeurApres : valeur) - dettes) / (1 - P.ltv_max / (1 + P.frais_achat));
    const emprunt = Math.max(0, Math.floor(Math.min(dsti, ltv) / 1000) * 1000);
    return { base: r2(base), dsti: Math.round(dsti), ltv: Math.round(ltv), emprunt, budget: Math.floor((emprunt + epargneDispo) / 1000) * 1000, limite: dsti <= ltv ? "endettement" : "garantie" };
  }
  const maintenant = plafonds(false), apres = plafonds(true);
  const tauxActuel = revenus + loyers ? mensualites / (revenus + P.part_loyers * loyers) : null;

  // Les autres règles de la société
  const chantiers = res.biens.filter((b) => !b.loue && (b.chantier || b.loyer_prevu));
  const loyersMois = res.biens.reduce((s, b) => s + b.loyerAttendu, 0);
  const regles = [
    { ok: !chantiers.length, texte: chantiers.length ? `Chantier en cours sans loyer : ${chantiers.map((b) => b.nom).join(", ")}.` : "Aucun chantier en cours sans loyer." },
    { ok: res.total.arriere <= loyersMois, texte: res.total.arriere <= loyersMois ? "Arriérés de loyer sous un mois de loyers." : `Arriérés de loyer (${Math.round(res.total.arriere)} €) au-dessus d'un mois de loyers.` },
    { ok: res.total.cashflowLocatif >= 0, texte: res.total.cashflowLocatif >= 0 ? "Cash-flow des biens positif." : `Cash-flow des biens négatif (${Math.round(res.total.cashflowLocatif)} €/mois).` },
    { ok: maintenant.budget > 0, texte: maintenant.budget > 0 ? `Capacité d'achat : ${maintenant.budget.toLocaleString("fr-BE")} € tout compris.` : "Plus de capacité d'emprunt pour l'instant." },
  ];
  const feu = regles.every((r) => r.ok) ? "vert" : "rouge";
  return { P, revenus, parPersonne, moisVus, loyers, loyersPrevus, mensualites, dettes, valeur, epargne, reserve, epargneDispo, tauxActuel, maintenant, apres, regles, feu, credits };
}

// Avis du comptable sur un bien repéré par le chasseur
export function avisAchat(cap, bien) {
  const raisons = [];
  for (const r of cap.regles.slice(0, 3)) if (!r.ok) raisons.push(r.texte);
  const budget = bien.budget || (bien.prix ? Math.round(bien.prix * (1 + cap.P.frais_achat) + (bien.travaux || 0)) : null);
  if (budget && budget > cap.maintenant.budget) raisons.push(`Budget tout compris d'environ ${budget.toLocaleString("fr-BE")} € au-dessus de la capacité (${cap.maintenant.budget.toLocaleString("fr-BE")} €).`);
  const cfNouveau = bien.loyer && budget ? Math.round(bien.loyer * (1 - cap.P.part_frais_loyer) - mensualite(Math.max(0, budget - cap.epargneDispo), cap.P)) : null;
  return { ok: !raisons.length, raisons, budget, cfNouveau };
}
