// Le Comptable : capacité d'emprunt et feu vert pour un nouvel achat.
// Aucune donnée ici : tout vient des données déchiffrées (cfg.capacite pour les réglages).
// Estimation à la manière d'une banque : deux plafonds, on garde le plus bas.
//  1. Endettement : toutes les mensualités ≤ X % des revenus (salaires + une part des loyers, y compris le loyer du futur bien).
//  2. Garantie : toutes les dettes ≤ Y % de la valeur de tous les biens (y compris le futur bien).
// Puis budget tout compris = emprunt possible + épargne disponible (au-delà d'une réserve de sécurité).
import { tenueProjet } from "./tenue.js";
import { oeilPatrimoine, coutAchat } from "./strategie.js";
import { r2, ajoutMois, eur, dateFr, ajoutJours } from "./calcul.js";
import { bilanCharges } from "./charges.js";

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
    const toutes = res.operations.filter((o) => o.montant > 0 && (!src.comptes?.length || src.comptes.includes(o.compte)) && motifs.some((m) => o.texte.includes(m)) && !exclus.some((m) => o.texte.includes(m)));
    // Début de mois : le dernier salaire n'est peut-être pas encore arrivé. Jusqu'au 10, un mois sans salaire n'est pas compté comme un mois à 0 €.
    const dernier = ajoutMois(mois, -1), attendu = +AUJ.slice(8) <= 10 && !toutes.some((o) => o.date.slice(0, 7) === dernier), fin = attendu ? dernier : mois, deb = attendu ? ajoutMois(debut, -1) : debut;
    const ops = toutes.filter((o) => o.date.slice(0, 7) >= deb && o.date.slice(0, 7) < fin);
    const premier = ops.reduce((m2, o) => (o.date.slice(0, 7) < m2 ? o.date.slice(0, 7) : m2), fin);
    let n = 0; for (let x = premier; x < fin; x = ajoutMois(x, 1)) n++;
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
  // Garanties des locataires reçues sur vos comptes (pas sur un compte bloqué) : cet argent est à rendre, il s'ajoute à la réserve
  const garanties = r2(res.baux.filter((b) => !b.bail.archive && b.bail.caution_rendue == null && /vers[ée]/i.test(b.bail.caution_note || "") && !/bloqu/i.test(b.bail.caution_note)).reduce((s, b) => s + (+b.bail.caution || 0), 0));
  const reserve = r2(mensualites * P.reserve_mois + garanties);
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
  const T = tenueProjet(res), cfBiens = T ? T.avantImpot : res.total.cashflowLocatif;
  const regles = [
    { ok: !chantiers.length, texte: chantiers.length ? `Chantier en cours sans loyer : ${chantiers.map((b) => b.nom).join(", ")}.` : "Aucun chantier en cours sans loyer." },
    { ok: res.total.arriere <= loyersMois, texte: res.total.arriere <= loyersMois ? "Arriérés de loyer sous un mois de loyers." : `Arriérés de loyer (${eur(Math.round(res.total.arriere))}) au-dessus d'un mois de loyers.` },
    { ok: cfBiens >= 0, texte: cfBiens >= 0 ? "Cash-flow des biens positif." : `Cash-flow des biens négatif (${eur(Math.round(cfBiens))}/mois${T?.retard ? ", sans le loyer en retard" : ""}).` },
    { ok: maintenant.budget > 0, texte: maintenant.budget > 0 ? `Capacité d'achat : ${maintenant.budget.toLocaleString("fr-BE")} € tout compris.` : "Plus de capacité d'emprunt pour l'instant." },
  ];
  const feu = regles.every((r) => r.ok) ? "vert" : "rouge";
  return { P, revenus, parPersonne, moisVus, loyers, loyersPrevus, mensualites, dettes, valeur, epargne, reserve, garanties, epargneDispo, tauxActuel, maintenant, apres, regles, feu, credits };
}

// Avis du comptable sur un bien repéré par le chasseur
export function avisAchat(cap, bien, regle) {
  const raisons = [], oeil = oeilPatrimoine(bien, regle);
  if (oeil?.non.length) raisons.push(`Ne passe pas notre règle d'achat (${oeil.non.map((x) => x.q.toLowerCase()).join(", ")}).`);
  else if (oeil?.inconnu.length) raisons.push("Valeur après travaux à faire estimer avant de décider.");
  for (const r of cap.regles.slice(0, 3)) if (!r.ok) raisons.push(r.texte);
  const budget = bien.budget || (bien.prix ? Math.round(coutAchat(bien) + (bien.travaux || 0)) : null);
  if (budget && budget > cap.maintenant.budget) raisons.push(`Budget tout compris d'environ ${budget.toLocaleString("fr-BE")} € au-dessus de la capacité (${cap.maintenant.budget.toLocaleString("fr-BE")} €).`);
  const cfNouveau = bien.loyer && budget ? Math.round(bien.loyer * (1 - cap.P.part_frais_loyer) - mensualite(Math.max(0, budget - cap.epargneDispo), cap.P)) : null;
  return { ok: !raisons.length, raisons, budget, cfNouveau };
}

// ---------- Abonnements et contrats (énergie, eau, télécom, assurances) ----------
// Compare les 12 derniers mois aux 12 mois d'avant, par bien et par poste, à partir des factures reconnues.
const POSTES_SUIVIS = /^(électricité|gaz|mazout|eau|télécom|assurance)/i;
const CONSEILS = { "électricité": "comparer les offres sur le comparateur officiel de la CWaPE (compacwape.be) ; un changement de fournisseur est gratuit et sans préavis", gaz: "comparer sur compacwape.be", mazout: "commander par achat groupé (commune ou plateforme) et hors hiver", eau: "vérifier les index et l'absence de fuite (compteur qui tourne robinets fermés)", "télécom": "appeler le service clients pour une offre de fidélité ou comparer sur bestelecomoffer.be (IBPT)", assurance: "demander un devis concurrent ou à ton courtier" };
export function abonnements(res) {
  const AUJ = res.AUJ, d1 = new Date(Date.parse(AUJ) - 365 * 864e5).toISOString().slice(0, 10), d0 = new Date(Date.parse(AUJ) - 730 * 864e5).toISOString().slice(0, 10);
  const g = {};
  const s6 = new Date(Date.parse(AUJ) - 182 * 864e5).toISOString().slice(0, 10), a6 = new Date(Date.parse(AUJ) - 547 * 864e5).toISOString().slice(0, 10);
  for (const f of res.factures) {
    if (!f.poste || !POSTES_SUIVIS.test(f.poste) || /régul/i.test(f.poste) || f.date < d0 || f.date > AUJ) continue;
    const k = f.bien + "|" + f.poste;
    const x = (g[k] = g[k] || { bien: f.bien, poste: f.poste, fournisseurs: {}, recent: 0, avant: 0, n: 0, r6: 0, a6: 0 });
    if (f.date >= s6) x.r6 += f.montant; else if (f.date >= a6 && f.date < d1) x.a6 += f.montant;
    if (f.date >= d1) { x.recent += f.montant; x.n++; const fo = (f.libelle || "?").split(/[\s-]/)[0].replace(/\W+$/, ""); x.fournisseurs[fo] = (x.fournisseurs[fo] || 0) + f.montant; } else x.avant += f.montant;
  }
  // Refacturations : une partie de l'abonnement payée par un locataire (ex. option TV demandée par lui).
  const moisEntre = (dep, a, b) => { let n = 0; for (let t = Date.parse(a.slice(0, 7) + "-15"); t < Date.parse(b); t += 30.44 * 864e5) if (new Date(t).toISOString().slice(0, 7) >= dep) n++; return n; };
  for (const rf of res.cfg?.refacturations || []) {
    const x = g[rf.bien + "|" + rf.poste]; if (!x) continue;
    if (rf.tout) { x.parLocataires = rf.note || "payé par les locataires"; continue; }
    if (!rf.montant_mois || !rf.depuis) continue;
    const m = +rf.montant_mois, fin = rf.jusqu || "9999";
    const part = (a, b) => m * moisEntre(rf.depuis, a, b < fin ? b : fin);
    const rr = part(d1, AUJ), rv = part(d0, d1), r6 = part(s6, AUJ), ra6 = part(a6, d1);
    x.recent -= rr; x.avant -= rv; x.r6 -= r6; x.a6 -= ra6; x.refacture = (x.refacture || 0) + rr; x.refactureNote = rf.note || "";
  }
  // Options payées en plus par un seul locataire (ex. chaînes sport) : ce n'est pas une hausse du fournisseur.
  for (const fi of res.cfg?.frais_individuels || []) {
    if (!fi.mensuel || !fi.depuis || !fi.poste) continue;
    const ch = res.cfg?.baux?.[fi.locataire]?.chambre;
    const bien = (res.cfg?.biens || []).find((b) => (b.chambres || []).some((c) => c.cle === ch))?.id;
    const x = bien && g[bien + "|" + fi.poste]; if (!x) continue;
    const m = +fi.mensuel, dep = fi.depuis.slice(0, 7);
    const rr = m * moisEntre(dep, d1, AUJ), rv = m * moisEntre(dep, d0, d1), r6 = m * moisEntre(dep, s6, AUJ), ra6 = m * moisEntre(dep, a6, d1);
    x.recent -= rr; x.avant -= rv; x.r6 -= r6; x.a6 -= ra6; x.optionsLoc = (x.optionsLoc || 0) + rr;
  }
  return Object.values(g).map((x) => {
    const cle = Object.keys(CONSEILS).find((c) => x.poste.toLowerCase().startsWith(c));
    const evol = x.avant > 50 ? (x.recent - x.avant) / x.avant : null, evol6 = x.a6 > 30 ? (x.r6 - x.a6) / x.a6 : null;
    const nom = res.biens.find((b) => b.id === x.bien)?.nom || x.bien;
    return { ...x, nom, recent: Math.round(x.recent), avant: Math.round(x.avant), mois: Math.round(x.recent / 12), evol, fournisseur: Object.entries(x.fournisseurs).sort((a, b) => b[1] - a[1])[0]?.[0] || "", conseil: CONSEILS[cle] || "", evol6, hausse: evol6 != null && evol6 > 0.15 && (x.r6 - x.a6) * 2 > 100 };
  }).filter((x) => x.recent > 0).sort((a, b) => a.nom.localeCompare(b.nom) || b.recent - a.recent);
}

// ---------- Progression du patrimoine ----------
// Ce qui fait grandir le patrimoine net chaque mois (le capital des crédits remboursé), où il sera dans 12 mois
// à valeur des biens égale, les leviers de GESTION chiffrés (louer, récupérer, réclamer, relouer) et les dates clés des crédits.
// Estimations à partir des données : pas un conseil d'investissement.
// Grosses dépenses déjà annoncées (appels de fonds, factures à payer) dans les N jours, d'après les événements notés
export function depensesAVenir(cfg, AUJ, jours = 183) {
  const fin = ajoutJours(AUJ, jours), vus = new Map();
  for (const e of cfg.evenements || []) {
    if (e.fait || e.projet /* achat seulement envisagé : pas une dépense annoncée */ || !e.rappel || e.rappel < ajoutJours(AUJ, -60) || e.rappel > fin || !/payer|appel de fonds/i.test(e.texte || "")) continue;
    const m = String(e.texte).match(/(\d{1,3}(?:[ .\u202f\u00a0]\d{3})*(?:,\d{2})?)\s*€/); if (!m) continue;
    const montant = +m[1].replace(/[ .\u202f\u00a0]/g, "").replace(",", "."); if (montant < 500) continue;
    const dt = String(e.texte).match(/payer (?:le |avant le )?(\d{2})\/(\d{2})\/(\d{4})/) || [], quand = dt[3] ? `${dt[3]}-${dt[2]}-${dt[1]}` : e.rappel;
    const af = String(e.texte).match(/appel de fonds(?: [a-zà-ü]+)?/i), nb = (cfg.biens.find((b) => b.id === e.bien) || {}).nom;
    const quoi = (af ? af[0].trim() : String(e.texte).split(/ : |\(/)[0].trim()) + (nb ? ", " + nb.split(" – ")[0] : "");
    if (!vus.has(montant) || vus.get(montant).quand > quand) vus.set(montant, { montant, quand, quoi });
  }
  return [...vus.values()].sort((x, y) => x.quand.localeCompare(y.quand));
}

// Ce qu'il restera à rembourser à la fin de chaque année, et les mensualités du mois de décembre.
// Pendant un différé on ne paie que les intérêts ; ensuite la mensualité pleine, sur tout le montant emprunté.
export function echeancierCredits(res) {
  const L = res.biens.flatMap((b) => b.credits || []).filter((c) => c.capital_restant > 0 && (c.sans_interet || (c.taux != null && c.taux !== "")) && (c.mensualite > 0 || c.mensualite_pleine > 0)).map((c) => ({
    k: c.capital_restant, r: c.sans_interet ? 0 : Math.pow(1 + (+c.taux) / 100, 1 / 12) - 1, m: +c.mensualite || 0, plein: +c.mensualite_pleine || +c.mensualite, differe: c.enDiffere ? c.interets_seuls_jusquau.slice(0, 7) : "", tout: +c.tirage_prevu || +c.montant_initial || 0 }));
  if (!L.length) return [];
  const out = [], total = () => r2(L.reduce((t, x) => t + x.k, 0));
  let mois = res.AUJ.slice(0, 7), paye = 0;
  for (let i = 0; i < 480; i++) {
    if (i) { paye = 0; for (const x of L) { if (!x.k) continue;
      if (x.differe && mois < x.differe) { paye += x.m; continue; }
      if (x.differe) { x.k = Math.max(x.k, x.tout); x.differe = ""; }
      const p = Math.min(x.plein, x.k * (1 + x.r)); x.k = Math.max(0, x.k * (1 + x.r) - p); if (x.k < x.plein * .6) x.k = 0; paye += p; } }
    if (mois.endsWith("-12")) out.push({ an: +mois.slice(0, 4), reste: total(), mensualites: Math.round(paye) });
    if (!total()) { if (!mois.endsWith("-12")) out.push({ an: +mois.slice(0, 4), reste: 0, mensualites: 0 }); break; }
    mois = new Date(Date.UTC(+mois.slice(0, 4), +mois.slice(5), 1)).toISOString().slice(0, 7);
  }
  return out;
}
export function progression(res) {
  const AUJ = res.AUJ, t = res.total, net = r2(t.valeur - t.capital);
  let gain12 = 0;
  for (const b of res.biens) for (const c of b.credits || []) {
    if (!(c.capital_restant > 0) || c.enDiffere) continue;
    const r = c.sans_interet ? 0 : c.taux != null && c.taux !== "" ? Math.pow(1 + (+c.taux) / 100, 1 / 12) - 1 : null, m = +c.mensualite || 0;
    if (r == null) { gain12 += Math.min(c.capital_restant, 12 * (c.principalMois || 0)); continue; }
    let k = c.capital_restant;
    for (let i = 0; i < 12 && k > 0; i++) k -= Math.max(0, Math.min(k, r ? m - k * r : m));
    gain12 += c.capital_restant - Math.max(0, k);
  }
  const court = (nom) => String(nom || "").split(" – ")[0];
  // Dates clés des crédits
  const jalons = [];
  for (const b of res.biens) for (const c of b.credits || []) {
    if (c.interets_seuls_jusquau && c.interets_seuls_jusquau > AUJ && c.mensualite_pleine > (c.mensualite || 0))
      jalons.push({ date: c.interets_seuls_jusquau, texte: `${court(b.nom)} : fin du différé, la mensualité passe de ${eur(Math.round(c.mensualite))} à ${eur(Math.round(c.mensualite_pleine))}` });
    if (c.finEstimee && c.capital_restant > 0) jalons.push({ date: c.finEstimee + "-01", texte: `${court(b.nom)} : ${c.nom.split(" ").slice(0, 2).join(" ")} remboursé, ${eur(Math.round(c.mensualite || c.mensuel))}/mois libérés` });
  }
  for (const b of res.biens) { const cs = (b.credits || []).filter((c) => c.interets_seuls_jusquau && c.interets_seuls_jusquau > AUJ && c.mensualite_pleine > (c.mensualite || 0));
    const dates = [...new Set(cs.map((c) => c.interets_seuls_jusquau))];
    for (const d of dates) { const g = cs.filter((c) => c.interets_seuls_jusquau === d); if (g.length < 2) continue;
      const avant = g.reduce((x, c) => x + (+c.mensualite || 0), 0), apres = g.reduce((x, c) => x + (+c.mensualite_pleine || 0), 0);
      for (let i = jalons.length - 1; i >= 0; i--) if (jalons[i].date === d && jalons[i].texte.startsWith(court(b.nom) + " : fin du différé")) jalons.splice(i, 1);
      jalons.push({ date: d, texte: `${court(b.nom)} : fin des différés, les mensualités passent de ${eur(Math.round(avant))} à ${eur(Math.round(apres))} (+${eur(Math.round(apres - avant))}/mois)` }); } }
  jalons.sort((a, b) => a.date.localeCompare(b.date));
  // Leviers de gestion, chiffrés par an
  const leviers = [];
  for (const b of res.biens.filter((x) => x.location && !x.loue && +x.location.loyer_vise > 0)) {
    const L = b.location, reste = (L.etapes || []).filter((e) => !e.fait && e.groupe === "Travaux").length;
    leviers.push({ gainAn: 12 * L.loyer_vise, texte: `Louer ${court(b.nom)} : ${eur(L.loyer_vise)}/mois, soit ${eur(12 * L.loyer_vise)} par an${L.fin_travaux_prevue ? ` (fin des travaux prévue le ${dateFr(L.fin_travaux_prevue)}${reste ? `, encore ${reste} ${reste > 1 ? "étapes" : "étape"} de travaux` : ""})` : ""}. Chaque mois de retard coûte un loyer.` });
  }
  if (t.arriere > 0) leviers.push({ uneFois: true, gainAn: t.arriere, texte: `Récupérer les arriérés de loyer : ${eur(Math.round(t.arriere))}${(res.cfg.procedures || []).some((p) => p.statut !== "terminée") ? " (procédure en cours)" : ""}.` });
  for (const c of bilanCharges(res)) {
    const nb = Math.max(1, (c.bien.chambres || []).length), prov = (c.provisions - (c.supplements || 0)) / 12 / nb, conseil = c.conseil;
    if (c.ecart < -50) leviers.push({ uneFois: true, gainAn: -c.ecart, texte: `Réclamer le solde des charges au décompte de ${court(c.bien.nom)} : environ ${eur(Math.round(-c.ecart))} (les provisions couvrent ${c.couverture} % des frais).` });
    if (conseil > prov + 2) for (const x of res.baux.filter((x) => !x.termine && x.bail.fin && x.bail.fin >= AUJ && (x.bail.renouveler === false || x.bail.conge_envoye || x.bail.conge_locataire) && (c.bien.chambres || []).some((ch) => ch.cle === x.bail.chambre))) {
      const g = (x.relocation?.gain > 0 ? x.relocation.gain : 0) + (conseil - prov);
      leviers.push({ gainAn: 12 * g, texte: `Relouer ${x.bail.chambre} (libre après le ${dateFr(x.bail.fin)}) : loyer ${x.relocation?.gain > 0 ? `remis à l'indice (${eur(x.relocation.base)} → ${eur(x.relocation.loyer)})` : "inchangé"} et provision de charges à ${eur(conseil)} au lieu de ${eur(Math.round(prov))}, soit ${eur(Math.round(12 * g))} de plus par an.` });
    }
  }
  leviers.sort((a, b) => b.gainAn - a.gainAn);
  return { net, principalMois: t.principalMois || 0, gain12: r2(gain12), dans12: r2(net + gain12), jalons, leviers };
}

// ---------- Impôts des biens loués à des particuliers (déclaration : code 1106 / 2106) ----------
// SPF Finances : revenu cadastral non indexé x coefficient de l'année (arrondi) x 1,4 = montant imposable.
// Les intérêts d'emprunt ne sont plus déductibles depuis les revenus 2025 (circulaire 2026/C/2).
export const COEF_RC = { 2024: 2.1763, 2025: 2.2446, 2026: 2.3 };
export function impotsBiens(R, an) {
  const connu = !!COEF_RC[an], dernier = Math.max(...Object.keys(COEF_RC).map(Number)), coef = COEF_RC[an] || COEF_RC[dernier];
  const jours = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1, total = jours(`${an}-01-01`, `${an}-12-31`);
  const lignes = R.biens.filter((b) => !/principale/i.test(b.type || "") && !(b.proprietaire_depuis && b.proprietaire_depuis > `${an}-12-31`)).map((b) => {
    const rc = +b.revenu_cadastral || 0, depuis = b.proprietaire_depuis && b.proprietaire_depuis > `${an}-01-01` ? b.proprietaire_depuis : null;
    const nj = depuis ? jours(depuis, `${an}-12-31`) : total, aDeclarer = r2(rc * nj / total), imposable = Math.round(Math.round(aDeclarer * coef) * 1.4);
    return { bien: b, rc, depuis, jours: nj, total, aDeclarer, imposable, bas: Math.round(imposable * 0.45), haut: Math.round(imposable * 0.5) };
  });
  const s = (k) => r2(lignes.reduce((t, l) => t + l[k], 0));
  return { an, coef, connu, dernier, lignes, aDeclarer: s("aDeclarer"), imposable: s("imposable"), bas: s("bas"), haut: s("haut"), manque: lignes.filter((l) => !l.rc).map((l) => l.bien) };
}
