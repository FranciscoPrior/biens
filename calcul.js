// Moteur de calcul commun : tourne sur le PC (Node) et dans l'application (navigateur du GSM ou du PC).
// Aucune lecture de fichier ici : on lui donne les "entrées" préparées par le PC
// { cfg, paiementsBanque, operations, accesBanque, genere }.

// ---------- Outils ----------
// Une réponse attendue « Paiement de… » n'a plus lieu d'être quand le locataire ne doit plus rien
// (ou quand une procédure est déjà ouverte : c'est elle qui donne la suite, inutile de le redire)
export const paiementRecu = (s, baux, cfg) => /^paiement/i.test(s.objet || "") && (baux.some((b) => b.nom === s.a && !b.termine && b.totalDu <= 0) || (cfg?.procedures || []).some((p) => p.locataire === s.a && p.statut !== "terminée"));
// Un rappel qui n'a plus de sens après une date (ex. fin d'une enchère)
export const perime = (e, AUJ) => !!e.expire && e.expire < AUJ;
// Un rappel devenu inutile : date passée, requête déjà déposée, ou plus rien à réclamer
export const inutile = (e, cfg, baux, AUJ) => perime(e, AUJ) || (!!e.locataire && /d[ée]poser la requête/i.test(e.texte || "") && (baux.some((b) => b.nom === e.locataire && !b.termine && b.totalDu <= 0)
  || (cfg.procedures || []).some((p) => p.locataire === e.locataire && (p.etapes || []).some((x) => x.id === "depot" && x.fait))));
// Paiement d'un rappel retrouvé en banque : { montant, cherche: "nom|autre nom", sauf, marge (en %), depuis }.
// Un seul débit du bon montant, ou plusieurs qui font le total. Les virements seulement programmés ne comptent pas. On propose, on ne coche jamais seul.
export function paiementVu(e, operations) {
  const p = e?.paiement, du = +p?.montant || 0; if (!du || e.fait) return null;
  const mots = (t) => sansAccent(t).split("|").map((x) => x.trim()).filter(Boolean), noms = mots(p.cherche), sauf = mots(p.sauf); if (!noms.length) return null;
  const marge = 0.011 + du * (+p.marge || 0) / 100, depuis = p.depuis || e.date || "";
  const L = (operations || []).filter((o) => { if (o.prevu || o.montant >= 0 || o.date < depuis || -o.montant > du + marge) return false;
    const t = sansAccent(`${o.contrepartie} ${o.communication}`); return noms.some((n) => t.includes(n)) && !sauf.some((n) => t.includes(n)); }).sort((a, b) => a.date.localeCompare(b.date));
  const un = L.find((o) => -o.montant >= du - marge); if (un) return { date: un.date, montant: r2(-un.montant), qui: un.contrepartie, nb: 1 };
  const total = r2(L.reduce((s, o) => s - o.montant, 0));
  return L.length > 1 && Math.abs(total - du) <= marge ? { date: L.at(-1).date, montant: total, qui: L.at(-1).contrepartie, nb: L.length } : null;
}
export const sansAccent = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const nombre = (s) => parseFloat(String(s || "0").replace(/\s/g, "").replace(",", ".")) || 0;
export const r2 = (n) => Math.round(n * 100) / 100;
// Montant en euros : sans centimes au-delà de 1 000 € ou quand le montant est rond (474 €), avec centimes sinon (93,27 €)
export const eur = (n) => (n == null || isNaN(n) ? "–" : new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR", minimumFractionDigits: Math.abs(n) >= 1000 || Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2, maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 }).format(n));
export const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const nomMois = (m) => `${MOIS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
export const dateFr = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "–");
export const ajoutMois = (m, n) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);
// Date d'une étape notée « 15/12 », « 15/12/2026 » ou « 2026-12-15 » (sans année : la date la plus proche d'aujourd'hui) ; null si ce n'est pas une date
export function dateEtape(quand, auj) {
  const t = String(quand || "").trim(); let m;
  if ((m = t.match(/^(\d{4}-\d{2}-\d{2})/))) return m[1];
  if (!(m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/))) return null;
  const iso = (a) => `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (m[3]) return iso(m[3]);
  const an = +auj.slice(0, 4), ecart = (d) => Math.abs(Date.parse(d) - Date.parse(auj));
  return [an - 1, an, an + 1].map(iso).sort((x, y) => ecart(x) - ecart(y))[0];
}
// Vente publique déjà clôturée (date, avec l'heure si elle est connue)
export function enchereFinie(b, maintenant = new Date()) {
  const f = b?.fin_enchere || b?.enchere?.fin; if (!f) return false;
  return Date.parse(f.length > 10 ? f.slice(0, 16) : f + "T23:59") < maintenant.getTime();
}
export const ajoutJours = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
export const joursEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export const aujourdhui = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export function idOperation(o) {
  const s = `${o.Date}|${o.Montant}|${o.Contrepartie}|${(o.Communication || "").slice(0, 80)}`;
  let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return "op" + h.toString(36);
}
export const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function parseCsv(texte) {
  const lignes = String(texte || "").replace(/^﻿/, "").split(/\r?\n/).filter(Boolean);
  if (!lignes.length) return [];
  const entete = lignes.shift().split(";");
  return lignes.map((l) => {
    const c = []; let cur = "", q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ";") { c.push(cur); cur = ""; } else cur += ch;
    }
    c.push(cur);
    const o = {}; entete.forEach((k, i) => (o[k] = c[i] ?? "")); return o;
  });
}

// Lignes brutes de operations.csv -> opérations simplifiées
export function normaliserOperations(rows) {
  return rows.filter((o) => o.Date && o.Statut !== "RJCT").map((o) => ({
    id: idOperation(o), date: o.Date, montant: nombre(o.Montant), banque: o.Banque, compte: (o.IBAN || "").slice(-4), cpte: (o["Compte contrepartie"] || "").replace(/\s/g, "").slice(-4),
    contrepartie: o.Contrepartie || "", communication: (o.Communication || "").replace(/\s+/g, " ").trim().slice(0, 220),
    ...(o.Statut === "OTHR" ? { prevu: true } : {}), // virement programmé, pas encore exécuté
  }));
}
// Lignes brutes de loyers.csv -> paiements
export function normaliserLoyers(rows) {
  return rows.filter((p) => p.Date).map((p) => {
    const com = sansAccent(p.Communication);
    const type = /caution|garantie/.test(com) ? "caution" : /regul/.test(com) ? "regul" : "loyer";
    return { date: p.Date, locataire: p.Locataire, bien: p.Bien, montant: nombre(p.Montant), type, source: "banque", communication: (p.Communication || "").replace(/\s+/g, " ").slice(0, 160) };
  });
}

// Liste des locataires pour banque.mjs (détection des loyers), tenue à jour depuis les baux.
export function listeLocataires(cfg, auj = aujourdhui()) {
  return Object.entries(cfg.baux).map(([nom, b]) => {
    const actif = !b.archive && !(b.fin && b.fin < auj);
    let loyer = null;
    if (actif) for (const l of b.loyers || []) if (l.depuis <= auj.slice(0, 7)) loyer = l.montant;
    return { locataire: nom, cherche: b.cherche || sansAccent(nom), bien: b.chambre, loyer_attendu: loyer, actif, note: b.statut || "" };
  });
}

// ---------- Changements (faits dans l'appli, appliqués partout de la même façon) ----------
// { action: "definir", chemin: ["baux","Jean Dupont","fin"], valeur }      -> remplace une valeur
// { action: "ajouter", chemin: ["factures"], valeur: {id,...} }          -> ajoute à une liste
// { action: "supprimer", chemin: ["factures"], id }                      -> retire d'une liste (par id) ou une clé d'objet
// { action: "renommer", chemin: ["baux"], de, vers }                     -> renomme une clé (ex. locataire)
// Une seule date d'audience, celle de la procédure : quand elle change, le bail, l'étape, le statut et les rappels en cours suivent. Ce qui est fait reste tel quel (historique).
export const heureFr = (t) => { const m = String(t || "").match(/^(\d{1,2}):(\d{2})/); return m ? `${+m[1]} h${m[2] === "00" ? "" : " " + m[2]}` : ""; };
export function suivreAudience(cfg, p, avant) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p?.audience || "")) return;
  const N = dateFr(p.audience), A = avant ? dateFr(avant) : "", bouge = !!A && A !== N, bail = cfg.baux?.[p.locataire], h = heureFr(p.heure_audience);
  const suit = (t) => (bouge ? String(t).split(A).join(N) : t);
  for (const e of p.etapes || []) if (!e.fait && e.id === "audience") { e.libelle = String(e.libelle || "Audience").replace(/^(Audience le )\d{2}\/\d{2}\/\d{4}/, `$1${N}`);
    if (bouge && /décompte/i.test(e.libelle) && !/à refaire à cette date/.test(e.libelle)) e.libelle += " – décompte à refaire à cette date"; }
  for (const e of bail?.echeances || []) if (!e.fait && /^audience/i.test(e.libelle || "")) { e.date = p.audience;
    if (h) e.libelle = e.libelle.replace(/^([^(]*?à )\d{1,2} h(?: \d{2})?/, `$1${h}`);
    if (bouge) e.libelle = `${e.libelle.split(" (")[0]} (reportée du ${A} : congés de travail à déplacer)`; }
  if (bail?.statut) bail.statut = bail.statut.replace(/(audience[^,;.–]*?)\d{2}\/\d{2}\/\d{4}/i, `$1${N}`);
  for (const e of cfg.evenements || []) if (!e.fait && /audience/i.test(e.texte || "")) e.texte = suit(e.texte);
  if (bouge && !String(p.note || "").includes(`du ${A} au ${N}`)) p.note = `Audience reportée du ${A} au ${N}. ${p.note || ""}`.trim();
}
export function appliquerChangement(cfg, ch) {
  const chemin = ch.chemin || [], proc = chemin[0] === "procedures" && ch.action === "definir" ? cfg.procedures?.[chemin[1]] : null, avant = proc?.audience, heure = proc?.heure_audience;
  appliquerSeul(cfg, ch);
  const p = proc && cfg.procedures?.[chemin[1]];
  if (p && (p.audience !== avant || p.heure_audience !== heure)) suivreAudience(cfg, p, avant);
  return cfg;
}
function appliquerSeul(cfg, ch) {
  const chemin = ch.chemin || [];
  let o = cfg;
  const n = ch.action === "definir" ? chemin.length - 1 : chemin.length;
  for (let i = 0; i < n; i++) {
    if (o[chemin[i]] == null) o[chemin[i]] = typeof chemin[i + 1] === "number" ? [] : (i === n - 1 && (ch.action === "ajouter" || ch.action === "remplacer") ? [] : {});
    o = o[chemin[i]];
  }
  if (ch.action === "definir") { if (ch.valeur === undefined) delete o[chemin[chemin.length - 1]]; else o[chemin[chemin.length - 1]] = ch.valeur; }
  else if (ch.action === "ajouter") { if (Array.isArray(o)) o.push(ch.valeur); }
  else if (ch.action === "supprimer") { if (Array.isArray(o)) { const i = o.findIndex((x) => (x && x.id) === ch.id || x === ch.id); if (i >= 0) o.splice(i, 1); } else delete o[ch.id]; }
  else if (ch.action === "remplacer") { if (Array.isArray(o)) { const i = o.findIndex((x) => x && x.id === ch.valeur.id); if (i >= 0) o[i] = ch.valeur; else o.push(ch.valeur); } }
  else if (ch.action === "renommer") { if (o[ch.de] !== undefined && ch.vers && o[ch.vers] === undefined) { o[ch.vers] = o[ch.de]; delete o[ch.de]; } }
  return cfg;
}

// Une règle reconnaît un paiement : texte trouvé, et montant dans les limites s'il y en a
const ALIAS_FOURNISSEURS = { electrabel: "engie" };
export const regleCorrespond = (x, o) => !!x.cherche && o.texte.includes(sansAccent(x.cherche)) && (x.max == null || x.max === "" || -o.montant <= +x.max) && (x.min == null || x.min === "" || -o.montant >= +x.min);

// ---------- Calcul principal ----------
// Indexation (Wallonie) : loyer de base × indice santé du mois avant l'anniversaire / indice du mois avant la signature.
const moisAvant = (d) => { const [a, m] = d.slice(0, 7).split("-").map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`; };
const joursPlus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
// Bail court wallon (décret du 15/03/2018, art. 55 §6) : prorogeable deux fois par écrit, mêmes conditions,
// durée totale de 3 ans maximum depuis le début du bail. Propose 1 an de plus, ou jusqu'à la limite des 3 ans.
export function prolongation(bail) {
  if (!bail?.fin || !bail.debut) return { possible: false };
  const n = bail.prolongations ?? (bail.prolonge ? 1 : 0);
  const max = ajoutJours(new Date(Date.UTC(+bail.debut.slice(0, 4) + 3, +bail.debut.slice(5, 7) - 1, +bail.debut.slice(8, 10))).toISOString().slice(0, 10), -1);
  const unAn = new Date(Date.UTC(+bail.fin.slice(0, 4) + 1, +bail.fin.slice(5, 7) - 1, +bail.fin.slice(8, 10))).toISOString().slice(0, 10);
  const nouvelleFin = unAn < max ? unAn : max;
  return { possible: n < 2 && nouvelleFin > bail.fin, deja: n, nouvelleFin, unAn: nouvelleFin === unAn, max };
}

export function indexation(bail, indices, AUJ) {
  const S = indices?.sante; if (!S || !bail.loyer_base || !bail.debut) return null;
  const limite = joursPlus(AUJ, 45);
  let anniv = null;
  for (let a = +bail.debut.slice(0, 4) + 1; a <= +AUJ.slice(0, 4) + 1; a++) { const d = a + bail.debut.slice(4); if (d <= limite && (!bail.fin || d <= bail.fin)) anniv = d; }
  if (!anniv) return null;
  const depart = moisAvant(bail.date_signature || bail.debut), nouveau = moisAvant(anniv);
  const iD = S[depart], iN = S[nouveau];
  const base = r2(bail.loyer_base);
  const r = { anniv, depart, nouveau, iD, iN, base, dejaFait: (bail.indexations || []).some((x) => x.anniv === anniv) };
  if (!iD || !iN) return { ...r, enAttente: true };
  r.loyer = r2(Math.round(base * iN / iD * 100) / 100); r.gain = r2(r.loyer - base);
  // rétroactif : 3 mois maximum avant la demande écrite
  r.retroDebut = anniv > AUJ ? anniv : (joursEntre(anniv, AUJ) > 92 ? joursPlus(AUJ, -92) : anniv);
  return r;
}
// Loyer conseillé pour le prochain locataire : loyer de base actuel remis à l'indice santé le plus récent.
export function loyerRelocation(bail, indices) {
  const S = indices?.sante; if (!S || !bail.loyer_base || !bail.debut) return null;
  const depart = moisAvant(bail.date_signature || bail.debut), dernier = Object.keys(S).sort().at(-1);
  if (!S[depart] || dernier <= depart) return null;
  const loyer = Math.floor(bail.loyer_base * S[dernier] / S[depart]); // à l'euro inférieur : jamais au-dessus du loyer indexé
  return { base: bail.loyer_base, loyer, gain: r2(loyer - bail.loyer_base), depart, dernier };
}
// Frais du propriétaire qui commencent une fois le bien loué (location.frais_loue : { quoi, mensuel, des }), au mois donné
export const fraisLoue = (b, mois) => r2((b.location?.frais_loue || []).filter((x) => !x.des || !mois || x.des.slice(0, 7) <= mois).reduce((t, x) => t + (+x.mensuel || 0), 0));

export function calculer(entrees, auj) {
  const AUJ = auj || aujourdhui();
  const MOIS_COURANT = AUJ.slice(0, 7);
  const JOUR = +AUJ.slice(8, 10);
  const cfg = entrees.cfg;
  for (const k of ["frais_individuels", "factures", "regles", "paiements_manuels", "evenements", "travaux", "ignorees", "postes"]) cfg[k] = cfg[k] || [];

  const paiementsBanque = (entrees.paiementsBanque || []).filter((p) => p.date <= AUJ);
  const paiementsManuels = cfg.paiements_manuels.filter((p) => p.date <= AUJ).map((p) => ({ ...p, bien: cfg.baux[p.locataire]?.chambre, source: "manuel" }));
  // Payé plus d'un mois après le départ, sans dette suivie : c'est un décompte de charges, pas un loyer
  const apresDepart = (p) => { const b = cfg.baux[p.locataire]; return !!(b && b.archive && !b.dette_suivie && b.fin && p.type === "loyer" && p.date.slice(0, 7) > ajoutMois(b.fin.slice(0, 7), 1)); };
  const paiements = paiementsBanque.concat(paiementsManuels).map((p) => (apresDepart(p) ? { ...p, type: "regul" } : p));
  const operations = (entrees.operations || []).filter((o) => o.date <= AUJ).map((o) => ({ ...o, texte: sansAccent(`${o.contrepartie} ${o.communication}`) }));
  const derniereOperation = operations.reduce((m, o) => (!o.prevu && o.date > m ? o.date : m), "");

  // Factures : saisies à la main + reconnues automatiquement dans la banque grâce aux règles
  const ignorees = new Set(cfg.ignorees);
  const auto = [];
  // Un virement entre ses propres comptes (« pour payer Proximus ») n'est pas une facture : la vraie facture est comptée à part.
  const mesComptes = new Set(operations.map((o) => o.compte).filter(Boolean)); // 4 derniers chiffres
  const versMesComptes = (o) => [o.cpte, ...(o.communication.match(/\bBE\d{14}\b/g) || []).map((c) => c.slice(-4))].some((c) => c && c !== o.compte && mesComptes.has(c));
  for (const o of operations) {
    if (o.montant >= 0 || ignorees.has(o.id) || versMesComptes(o)) continue;
    const r = cfg.regles.find((x) => regleCorrespond(x, o));
    if (!r) continue;
    auto.push({ id: o.id, auto: true, bien: r.bien, date: o.date, poste: r.poste, libelle: o.contrepartie || r.cherche, montant: r2(-o.montant * (r.part ?? 100) / 100), note: r.part != null && r.part !== 100 ? `${r.part} % de ${eur(-o.montant)}` : "" });
  }
  // Remboursements d'un fournisseur (ex. Engie rembourse sous le nom Electrabel) : déduits de la même dépense.
  // Seul le nom de l'expéditeur compte (jamais la communication), pour ne pas prendre un loyer pour un remboursement.
  for (const o of operations) {
    if (o.montant <= 0 || ignorees.has(o.id)) continue;
    let nom = sansAccent(o.contrepartie || "");
    for (const [a, b] of Object.entries(ALIAS_FOURNISSEURS)) if (nom.includes(a)) nom += " " + b;
    const r = cfg.regles.find((x) => regleCorrespond(x, { texte: nom, montant: -o.montant }));
    if (!r) continue;
    // Plausible seulement si ce n'est pas plus de 3 fois la plus grosse dépense du même poste sur les 18 mois précédents
    // (sinon c'est un autre virement de la même personne : salaire, prêt, etc.)
    const depuis = ajoutMois(o.date.slice(0, 7) + "-01", -18) + "-01";
    const maxDep = Math.max(0, ...auto.filter((f) => f.montant > 0 && f.bien === r.bien && f.poste === r.poste && f.date >= depuis && f.date <= o.date).map((f) => f.montant));
    if (!maxDep || o.montant > 3 * maxDep) continue;
    auto.push({ id: o.id, auto: true, bien: r.bien, date: o.date, poste: r.poste, libelle: o.contrepartie || r.cherche, montant: r2(-o.montant * (r.part ?? 100) / 100), note: "Remboursement" });
  }
  const factures = cfg.factures.map((f) => ({ ...f, auto: false })).concat(auto).sort((a, b) => b.date.localeCompare(a.date));

  const loyerDuMois = (bail, m) => { let x = 0; for (const l of bail.loyers || []) if (l.depuis <= m) x = l.montant; return x; };

  function calculBail(nom, bail) {
    const pay = paiements.filter((p) => p.locataire === nom).sort((a, b) => b.date.localeCompare(a.date));
    const cautionVersee = r2(pay.filter((p) => p.type === "caution").reduce((s, p) => s + p.montant, 0));
    // Un bail n'est fini que si la date est passée ET qu'un congé est noté : sans congé, il continue (un bail court devient un bail de 9 ans)
    const termine = !!(bail.archive || (bail.fin && bail.fin < AUJ && (bail.conge_envoye || bail.conge_locataire)));
    const base = { nom, bail, paiements: pay, cautionVersee, termine, dernierPaiement: pay.find((p) => p.type === "loyer") || null };
    if ((bail.archive && !bail.dette_suivie) || !bail.loyers?.length) return { ...base, mois: [], impayes: [], arriere: 0, dettes: [], dettesDues: 0, totalDu: 0, avance: 0, loyerActuel: 0 };
    const debutM = bail.debut.slice(0, 7);
    const finM = bail.fin && termine ? bail.fin.slice(0, 7) : MOIS_COURANT;
    const dernierM = finM < MOIS_COURANT ? finM : MOIS_COURANT;
    const mois = [];
    for (let m = debutM; m <= dernierM; m = ajoutMois(m, 1)) mois.push({ mois: m, du: loyerDuMois(bail, m), recu: 0 });
    // Les paiements remplissent les mois du plus ancien au plus récent (un retard rattrapé couvre le vieux mois).
    let reste = r2(pay.filter((p) => p.type === "loyer").reduce((s, p) => s + p.montant, 0));
    for (const m of mois) { const pris = Math.min(reste, m.du); m.recu = r2(pris); reste = r2(reste - pris); }
    for (const m of mois) {
      // Pas encore en retard : avant le jour limite, ou si les données bancaires s'arrêtent avant ce jour (on ne peut pas savoir : ne pas accuser un bon payeur)
      const jourLimite = `${m.mois}-${String(cfg.alertes.jour_limite_loyer).padStart(2, "0")}`;
      const limite = (m.mois === MOIS_COURANT && JOUR <= cfg.alertes.jour_limite_loyer) || (!!derniereOperation && derniereOperation < jourLimite);
      m.statut = m.recu + 0.01 >= m.du ? "paye" : limite ? "attendu" : m.recu > 0 ? "partiel" : "impaye";
    }
    const impayes = mois.filter((m) => m.statut === "impaye" || m.statut === "partiel");
    const arriere = r2(impayes.reduce((s, m) => s + (m.du - m.recu), 0));
    let regulReste = pay.filter((p) => p.type === "regul").reduce((s, p) => s + p.montant, 0);
    // Tout payé en un seul virement (loyers + décompte) : le surplus règle d'abord les décomptes échus, sauf si c'est juste le loyer suivant payé en avance
    const echues = Math.max(0, r2((bail.dettes_extra || []).filter((d) => d.echeance <= AUJ).reduce((s, d) => s + d.montant, 0) - regulReste));
    if (echues > 0 && reste > 0 && Math.abs(reste - loyerDuMois(bail, MOIS_COURANT)) > 1) { const pris = Math.min(reste, echues); reste = r2(reste - pris); regulReste = r2(regulReste + pris); }
    const dettes = (bail.dettes_extra || []).map((d) => { const pris = Math.min(regulReste, d.montant); regulReste -= pris; return { ...d, reste: r2(d.montant - pris), echue: d.echeance <= AUJ }; });
    const dettesDues = r2(dettes.filter((d) => d.echue).reduce((s, d) => s + d.reste, 0));
    // Parti avec une dette : la partie de la garantie gardée vient en déduction
    const garde = bail.archive && bail.caution_rendue != null && bail.caution ? Math.max(0, bail.caution - bail.caution_rendue) : 0;
    return { ...base, mois, impayes, arriere, dettes, dettesDues, garantieGardee: garde, totalDu: Math.max(0, r2(arriere + dettesDues - garde)), avance: reste, loyerActuel: loyerDuMois(bail, debutM > MOIS_COURANT ? debutM : MOIS_COURANT) };
  }

  const baux = Object.entries(cfg.baux).map(([nom, b]) => calculBail(nom, b));
  for (const b of baux) b.relocation = loyerRelocation(b.bail, entrees.indices); // aussi pour un bail fini : la chambre vide garde son loyer conseillé
  const parChambre = {};
  // Un bail signé d'avance (pas encore commencé) réserve la chambre, sans compter comme loué
  const reserves = {};
  for (const b of baux) if (!b.termine) { const T = b.bail.debut > AUJ ? reserves : parChambre, deja = T[b.bail.chambre]; if (!deja || b.bail.debut > deja.bail.debut) T[b.bail.chambre] = b; }

  function calculCredit(c) {
    const ops = c.cherche ? operations.filter((o) => o.montant < 0 && o.texte.includes(sansAccent(c.cherche))).sort((a, b) => b.date.localeCompare(a.date)) : [];
    const depuis = ajoutMois(MOIS_COURANT, -3) + "-01";
    const parMois = {};
    for (const o of ops) if (o.date >= depuis && o.date < MOIS_COURANT + "-01") parMois[o.date.slice(0, 7)] = (parMois[o.date.slice(0, 7)] || 0) - o.montant;
    const vals = Object.values(parMois);
    const moyenne = vals.length ? r2(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    // Capital restant dû À JOUR : on part du dernier capital connu (capital_restant à la date capital_au, relevé de la banque)
    // et on amortit chaque mensualité réellement prélevée depuis (taux annuel → taux mensuel actuariel, comme la banque).
    // Pendant un différé (intérêts seuls jusqu'à interets_seuls_jusquau), le capital ne bouge pas. Prêt sans intérêt : tout le versement rembourse.
    const saisi = +c.capital_restant || 0, r = c.taux != null && c.taux !== "" ? Math.pow(1 + (+c.taux) / 100, 1 / 12) - 1 : null;
    const enDiffere = !!(c.interets_seuls_jusquau && AUJ < c.interets_seuls_jusquau);
    let k = saisi, nbAmortis = 0;
    if (c.capital_au && saisi > 0 && (r != null || c.sans_interet)) {
      for (const o of [...ops].reverse()) {
        if (o.date <= c.capital_au || (c.interets_seuls_jusquau && o.date < c.interets_seuls_jusquau)) continue;
        const paye = -o.montant, rr = c.sans_interet ? 0 : r;
        k -= rr ? Math.max(0, paye - k * rr) : paye; nbAmortis++;
        if (k <= 0) { k = 0; break; }
      }
    }
    k = r2(k);
    // Ce dont le capital baisse à la prochaine mensualité : c'est l'enrichissement mensuel (à valeur des biens égale).
    const rr = c.sans_interet ? 0 : r, m = +(c.mensualite || 0);
    const principalMois = enDiffere || !k ? 0 : r2(rr ? Math.max(0, Math.min(k, m - k * rr)) : Math.min(k, m));
    // Mois restants (estimés) au rythme actuel
    let moisRestants = null;
    if (k > 0 && m > 0 && !enDiffere) { if (!rr) moisRestants = Math.ceil(k / m); else if (m > k * rr) moisRestants = Math.ceil(-Math.log(1 - (k * rr) / m) / Math.log(1 + rr)); }
    const finEstimee = moisRestants != null ? ajoutMois(MOIS_COURANT, moisRestants) : null;
    return { ...c, capital_saisi: saisi, capital_restant: k, capitalEstime: nbAmortis > 0, nbAmortis, principalMois, enDiffere, moisRestants, finEstimee,
      dernier: ops[0] ? { date: ops[0].date, montant: ops[0].montant } : null, moyenne,
      // Différé (intérêts seuls) : le montant grandit à chaque prélèvement, donc on prend le dernier débit et non la moyenne
      mensuel: enDiffere && ops[0] ? r2(-ops[0].montant) : moyenne ?? (c.mensualite || 0) };
  }

  const debut12 = ajoutMois(MOIS_COURANT, -12);
  const biens = cfg.biens.map((b) => {
    const credits = (b.credits || []).map(calculCredit);
    const chambres = (b.chambres || []).map((ch) => ({ ...ch, bail: parChambre[ch.cle] || null, reserve: reserves[ch.cle] || null }));
    const cles = new Set(chambres.map((c) => c.cle));
    const bauxBien = baux.filter((x) => cles.has(x.bail.chambre));
    const actifs = chambres.filter((ch) => ch.bail);
    const loyerAttendu = actifs.reduce((s, ch) => s + ch.bail.loyerActuel, 0);
    const provisions = actifs.reduce((s, ch) => s + (ch.bail.bail.provision_charges || 0), 0);
    const recu12 = paiements.filter((p) => p.type === "loyer" && p.date.slice(0, 7) >= debut12 && p.date.slice(0, 7) < MOIS_COURANT && cles.has(p.bien)).reduce((s, p) => s + p.montant, 0);
    const totalCredits = credits.reduce((s, c) => s + c.mensuel, 0);
    const capital = credits.reduce((s, c) => s + (c.capital_restant || 0), 0);
    const principalMois = r2(credits.reduce((s, c) => s + (c.principalMois || 0), 0));
    const loue = actifs.length > 0;
    const travaux = cfg.travaux.filter((t) => t.bien === b.id);
    const facturesTravaux = factures.filter((f) => f.bien === b.id && f.poste === "Travaux");
    const facturesBien12 = factures.filter((f) => f.bien === b.id && f.date.slice(0, 7) >= debut12 && f.date.slice(0, 7) < MOIS_COURANT);
    // Frais du propriétaire : dès qu'un bien loué a 12 mois de factures relevées, on prend les frais réels (hors travaux) au lieu de l'estimation
    const courants = factures.filter((f) => f.bien === b.id && f.poste !== "Travaux"), premiere = courants.map((f) => f.date.slice(0, 7)).sort()[0];
    // Bien loué depuis moins d'un an : les factures du temps où il était vide ne disent rien, on garde l'estimation
    const recent = (b.location?.frais_loue || []).length && actifs.length && actifs.map((ch) => ch.bail.bail.debut || "").sort()[0].slice(0, 7) > debut12;
    const chargesReelles = loue && !recent && premiere && premiere <= debut12 ? r2(facturesBien12.filter((f) => f.poste !== "Travaux").reduce((s, f) => s + f.montant, 0) / 12) : null;
    const charges = chargesReelles ?? (loue ? r2(Math.max(b.charges_mensuelles_estimees || 0, b.location ? provisions : 0) + fraisLoue(b, MOIS_COURANT)) : b.charges_mensuelles_estimees || 0);
    // Chantier financé par un crédit travaux : budget, argent déjà versé par la banque, et ce qui a vraiment été payé.
    let chantier = null;
    if (b.chantier && b.chantier.budget) {
      const cles = (b.chantier.prelevements || []).map(sansAccent);
      const versements = operations.filter((o) => o.montant > 0 && o.date >= (b.chantier.debut || "") && cles.some((k) => o.texte.includes(k))).sort((x, y) => x.date.localeCompare(y.date));
      const preleve = r2(versements.reduce((s2, o) => s2 + o.montant, 0));
      const paye = r2(travaux.filter((t) => t.statut === "Payé").reduce((s2, t) => s2 + (+t.montant || 0), 0) + facturesTravaux.reduce((s2, f) => s2 + f.montant, 0));
      // Commandé mais pas encore payé : déjà dû, donc retiré du budget restant (un simple devis ne compte pas)
      const engage = r2(travaux.filter((t) => ["Commandé", "En cours", "Terminé", "Litige"].includes(t.statut)).reduce((s2, t) => s2 + (+t.montant || 0), 0));
      const cash = r2(travaux.filter((t) => t.statut === "Payé" && /cash/i.test(t.note || "")).reduce((s2, t) => s2 + (+t.montant || 0), 0));
      // Ce que la banque versera vraiment : seulement les travaux couverts par une facture (pas encore réclamée, commandée, ou étape chiffrée à venir)
      const dernier = versements.length ? versements[versements.length - 1].date : b.chantier.debut || "";
      const aReclamer = [...travaux.filter((t) => t.statut === "Payé" && !/cash|sans facture/i.test(t.note || "")), ...facturesTravaux].filter((t) => (t.date || "") > dernier).map((t) => ({ libelle: t.libelle, montant: +t.montant || 0, date: t.date, avant: ajoutJours(t.date, 30 * (b.chantier.factures_mois || 3)) }));
      const etapesPrix = r2((b.location?.etapes || []).filter((e) => e.groupe === "Travaux" && !e.fait).reduce((s2, e) => s2 + (+e.cout || 0), 0));
      const prelevable = r2(Math.max(0, Math.min(b.chantier.budget - preleve, engage + etapesPrix + aReclamer.reduce((s2, t) => s2 + t.montant, 0))));
      // La part jamais prélevée est annulée : la mensualité pleine se calcule sur ce qui sera vraiment emprunté
      const cT = credits.find((c) => c.enDiffere && c.mensualite_pleine && +c.montant_initial === +b.chantier.budget), emprunte = r2(preleve + prelevable);
      if (cT && !b.chantier.prelevement_total /* le propriétaire prélèvera tout */ && emprunte < b.chantier.budget) { cT.mensualite_pleine = r2(cT.mensualite_pleine * emprunte / b.chantier.budget); cT.tirage_prevu = emprunte; }
      chantier = { ...b.chantier, aReclamer, prelevable, versements: versements.map((o) => ({ date: o.date, montant: o.montant })), preleve, resteAPrelever: r2(b.chantier.budget - preleve), paye, cash, engage, aFaire: etapesPrix, resteBudget: r2(b.chantier.budget - paye - engage) };
    }
    // Valeur : dernière expertise (valeur actuelle tant que le chantier n'est pas loué, puis valeur après travaux), sinon ton estimation.
    const ex = b.expertise;
    const valeur = ex ? ((b.chantier && !loue) ? ex.valeur : (ex.apres_travaux || ex.valeur)) : (b.valeur || 0);
    const valeurSource = ex ? `Expertise ${ex.source || ""} ${ex.date ? "(" + ex.date.split("-").reverse().join("/") + ")" : ""}${(b.chantier && !loue) ? " – avant travaux" : ex.apres_travaux ? " – après travaux" : ""}`.replace(/\s+/g, " ").trim() : "Ton estimation";
    const ageExpertise = ex && ex.date ? joursEntre(ex.date.length === 7 ? ex.date + "-01" : ex.date, AUJ) : null;
    // Ce que le bien a coûté : prix + frais + travaux
    const ac = b.achat;
    const coutTotal = ac ? r2((+ac.prix || 0) + (+ac.frais || 0) + Math.max(+ac.travaux || 0, chantier ? chantier.paye + chantier.engage : 0)) : null; // travaux : le budget, ou le réel dès qu'il le dépasse
    // Bien pas encore fini : le rendement prévu se calcule sur le coût une fois les dernières étapes payées (sols, cuisine, portes…)
    const coutPrevu = coutTotal && chantier && !loue ? r2((+ac.prix || 0) + (+ac.frais || 0) + Math.max(+ac.travaux || 0, chantier.paye + chantier.engage + chantier.aFaire)) : coutTotal;
    const base = coutPrevu || valeur;
    return {
      ...b, valeur, valeurSource, ageExpertise, coutTotal, coutPrevu, plusValue: coutTotal ? r2(valeur - coutTotal) : null, credits, principalMois, chambres, nbActifs: actifs.length, loyerAttendu, provisions, loyerHorsCharges: loyerAttendu - provisions, recu12: r2(recu12),
      totalCredits: r2(totalCredits), capital, charges, chargesReelles, loue,
      cashflow: r2((loue ? loyerAttendu : 0) - totalCredits - charges),
      rendementBrut: loue ? ((loyerAttendu - provisions) * 12) / base : b.loyer_prevu ? (b.loyer_prevu * 12) / base : null,
      rendementSurCout: !!coutTotal,
      rendementPrevu: !loue && !!b.loyer_prevu,
      arriere: r2(bauxBien.reduce((s, x) => s + x.totalDu, 0)),
      totalTravaux: r2(travaux.reduce((s, t) => s + (t.montant || 0), 0) + facturesTravaux.reduce((s, f) => s + f.montant, 0)),
      factures12: r2(facturesBien12.reduce((s, f) => s + f.montant, 0)),
      chantier,
    };
  });

  // ---------- Alertes ----------
  const A = cfg.alertes;
  const alertes = [];
  const ajoute = (cle, niveau, texte, quand, locataire) => alertes.push({ cle, niveau, texte, quand: quand || AUJ, locataire });
  // Factures mensuelles (cfg.factures_mensuelles) : facture du jour X du mois, à payer Y jours plus tard ; alerte si aucun paiement n'est parti depuis la facture
  for (const x of cfg.factures_mensuelles || []) {
    const jf = String(x.jour_facture || 1).padStart(2, "0");
    let mf = AUJ.slice(0, 7);
    while (ajoutJours(`${mf}-${jf}`, (x.delai || 10) + 3) > AUJ) mf = ajoutMois(mf, -1);
    const facture = `${mf}-${jf}`, echeance = ajoutJours(facture, x.delai || 10);
    // Comptes pas relus depuis l'échéance : on ne conclut rien
    if (!derniereOperation || derniereOperation < echeance || facture < (x.depuis || "")) continue;
    if ((x.reports?.[mf] || "") > AUJ) continue; // paiement reporté volontairement jusqu'à cette date
    if (!operations.some((o) => o.montant < 0 && o.date >= facture && o.texte.includes(sansAccent(x.cherche))))
      ajoute(`facture-${x.id}-${mf}`, "orange", `${x.nom}${x.montant ? `, environ ${eur(x.montant)}` : ""} : aucun paiement vu depuis la facture du ${dateFr(facture)}, à payer pour le ${dateFr(echeance)}. Vérifie si elle est payée, pour éviter des frais de rappel${x.frais_rappel ? ` (${eur(x.frais_rappel)})` : ""}.`, echeance);
  }
  for (const b of baux) {
    // Locataire parti : sa dette reste affichée jusqu'au paiement
    if (b.termine && b.totalDu > 0) ajoute(`parti:${b.nom}:${b.totalDu}`, "rouge", `${b.nom} est parti (bail fini le ${dateFr(b.bail.fin)}) mais doit encore ${eur(b.totalDu)}${b.garantieGardee ? ` (garantie de ${eur(b.garantieGardee)} déjà déduite)` : ""}. ${b.bail.caution && b.bail.caution_rendue == null ? "Garantie à libérer en ta faveur (son accord écrit ou le jugement), puis le solde à récupérer." : "Solde à récupérer."}`, null, b.nom);
    if (b.termine) continue;
    if (b.bail.fin && b.bail.fin < AUJ)
      ajoute(`passe:${b.nom}:${b.bail.fin}`, "rouge", `Bail de ${b.nom} (${b.bail.chambre}) : la date de fin (${dateFr(b.bail.fin)}) est passée, sans congé ni renouvellement noté. S'il est resté, son bail court est devenu un bail de 9 ans aux mêmes conditions : corriger la date de fin dans sa fiche (ou « Renouvellement accepté »). S'il est parti, y noter le congé.`, b.bail.fin, b.nom);
    if (b.impayes.length) {
      ajoute(`impaye:${b.nom}:${b.impayes.map((m) => m.mois).join(",")}`, "rouge",
        `${b.nom} (${b.bail.chambre}) : ${eur(b.arriere)} de loyer impayé (${b.impayes.map((m) => nomMois(m.mois)).join(", ")})${b.dettesDues ? ` + ${eur(b.dettesDues)} de régularisation` : ""}.`, null, b.nom);
    } else if (b.dettesDues > 0) {
      ajoute(`dette:${b.nom}:${b.dettesDues}`, "orange", `${b.nom} : ${eur(b.dettesDues)} de régularisation de charges non payée.`, null, b.nom);
    }
    const signe = b.bail.date_signature || b.bail.debut;
    if (!b.bail.enregistre && A.enregistrement_depuis && signe >= A.enregistrement_depuis && signe <= AUJ) {
      const lim = ajoutJours(signe, 60), j = joursEntre(AUJ, lim);
      ajoute(`enreg:${b.nom}`, j < 0 ? "rouge" : "orange", `Bail de ${b.nom} à enregistrer ${j < 0 ? "(délai de 2 mois dépassé le " + dateFr(lim) + ")" : "avant le " + dateFr(lim)} : MyMinfin → MyRent, gratuit. Sans enregistrement, le locataire peut partir sans préavis. Puis fiche du locataire → « Bail enregistré ».`, lim, b.nom);
    }
    if (b.bail.fin) {
      const j = joursEntre(AUJ, b.bail.fin);
      const conge = ajoutJours(b.bail.fin, -91);
      const congeFait = b.bail.conge_envoye || b.bail.conge_locataire;
      if (congeFait && j >= 0 && j <= A.jours_avant_fin_bail)
        ajoute(`fin:${b.nom}:${b.bail.fin}`, j <= 30 ? "orange" : "bleu",
          `Bail de ${b.nom} (${b.bail.chambre}) : fin le ${dateFr(b.bail.fin)}, congé ${b.bail.conge_envoye ? "envoyé le " + dateFr(b.bail.conge_envoye) : "donné par le locataire"}. Prévoir l'état des lieux de sortie, les compteurs, les clés et la relocation.` +
          (b.relocation && b.relocation.gain > 0 ? ` Pour le prochain locataire : ${eur(b.relocation.loyer)} hors charges (loyer actuel ${eur(b.relocation.base)} remis à l'indice).` : ""), b.bail.fin, b.nom);
      else if (!congeFait && j >= 0 && j <= Math.max(A.jours_avant_fin_bail || 0, 91 + 45))
        ajoute(`fin:${b.nom}:${b.bail.fin}`, j <= 30 || (b.bail.renouveler === false && joursEntre(AUJ, conge) <= 21) ? "rouge" : "orange",
          `Bail de ${b.nom} (${b.bail.chambre}) : fin le ${dateFr(b.bail.fin)}${b.bail.fin_a_confirmer ? " (date à confirmer)" : ""}. ` +
          (b.bail.renouveler === false
            ? (conge >= AUJ ? `Pas de renouvellement prévu : congé à envoyer en recommandé, reçu au plus tard le ${dateFr(conge)} (3 mois avant la fin). Sans congé, un bail court devient un bail de 9 ans.` : `Le délai de congé de 3 mois est passé : vérifier si le bail est prolongé.`)
            : !prolongation(b.bail).possible
              ? `Lui proposer de rester avec un nouveau bail de 9 ans (son bail court ne peut plus être prolongé : 2 prolongations ou 3 ans atteints). Lettre prête : fiche → Courriers → Renouvellement. Réponse à obtenir avant le ${dateFr(conge)} ; sans congé, le bail devient de toute façon un bail de 9 ans aux mêmes conditions.`
              : `Lui proposer de prolonger son bail ${prolongation(b.bail).unAn ? "d'un an" : "jusqu'au " + dateFr(prolongation(b.bail).nouvelleFin) + " (limite des 3 ans)"}, aux mêmes conditions (lettre prête : fiche → Courriers → Renouvellement). Son accord par e-mail suffit : le garder, puis fiche → « Renouvellement accepté ». À obtenir avant le ${dateFr(conge)} ; sans accord ni congé, le bail devient un bail de 9 ans.`) +
          (b.relocation && b.relocation.gain > 0 ? ` Pour le prochain locataire : ${eur(b.relocation.loyer)} hors charges (loyer actuel ${eur(b.relocation.base)} remis à l'indice).` : ""), b.bail.fin, b.nom);
    }
    const ix = indexation(b.bail, entrees.indices, AUJ);
    b.indexation = ix;
    if (!A.indexer_locataires_en_place) {}
    else if (ix && !ix.dejaFait && !ix.enAttente && ix.gain > 0 && joursEntre(ix.anniv, AUJ) <= 92)
      ajoute(`indexation:${b.nom}:${ix.anniv}`, "orange", `Indexation du loyer de ${b.nom} possible ${ix.anniv > AUJ ? "dès le " + dateFr(ix.anniv) : "depuis le " + dateFr(ix.anniv)} : ${eur(ix.base)} → ${eur(ix.loyer)} (+${eur(ix.gain)}/mois, indice santé). Lettre prête : fiche du locataire → Courriers → Indexation.`, ix.anniv, b.nom);
    else if (ix && ix.enAttente && !ix.dejaFait && joursEntre(AUJ, ix.anniv) <= 30)
      ajoute(`indexation:${b.nom}:${ix.anniv}`, "bleu", `Anniversaire du bail de ${b.nom} le ${dateFr(ix.anniv)} : indexation possible dès que l'indice santé de ${nomMois(ix.nouveau)} sera publié.`, ix.anniv, b.nom);
    const anniv = AUJ.slice(0, 4) + b.bail.debut.slice(4);
    for (const a of entrees.indices ? [] : [anniv, String(+anniv.slice(0, 4) + 1) + anniv.slice(4)]) {
      const j = joursEntre(AUJ, a);
      if (A.jours_avant_indexation > 0 && a > b.bail.debut && j >= 0 && j <= A.jours_avant_indexation && (!b.bail.fin || a <= b.bail.fin))
        ajoute(`index:${b.nom}:${a}`, "bleu", `Anniversaire du bail de ${b.nom} le ${dateFr(a)} : indexation du loyer possible (sur demande écrite).`, a, b.nom);
    }
    for (const e of b.bail.echeances || []) {
      const j = joursEntre(AUJ, e.date);
      // Prolongation : l'alerte « fin de bail » prend le relais dès qu'elle est affichée, et la demande tombe dès que l'accord est noté
      if (/prolonger son bail/i.test(e.libelle) && (alertes.some((a) => a.cle === `fin:${b.nom}:${b.bail.fin}`) || (b.bail.renouvellement_accord && joursEntre(b.bail.renouvellement_accord, e.date) <= 150))) continue;
      // reste affichée (60 jours au plus) tant qu'elle n'est pas marquée faite
      if (!e.fait && j >= -60 && j <= A.jours_avant_echeance)
        ajoute(`ech:${b.nom}:${e.date}:${e.libelle}`, j <= 1 && !/attestation/i.test(e.libelle) ? "rouge" : "orange" /* un papier à demander n'est pas une urgence */, `${b.nom} – ${dateFr(e.date)}${j < 0 ? ` (en retard de ${-j} jour${j < -1 ? "s" : ""})` : ""} : ${e.libelle.replace(/\.$/, "")}.`, e.date, b.nom);
    }
    if (!b.bail.caution || !b.cautionVersee) {
      if (b.bail.caution && !b.cautionVersee) ajoute(`caution:${b.nom}`, "bleu", `${b.nom} : caution de ${eur(b.bail.caution)} pas retrouvée dans les comptes (versée ailleurs ?).`, null, b.nom);
    }
  }
  const paiementsVus = {};
  for (const e of cfg.evenements) {
    if (!e.rappel || inutile(e, cfg, baux, AUJ)) continue;
    const j = joursEntre(AUJ, e.rappel), vu = paiementVu(e, operations);
    if (vu) { paiementsVus[e.id] = vu; ajoute(`rappel:${e.id}`, "bleu", `${String(e.texte || "").split(" : ")[0].slice(0, 60)} : paiement vu en banque le ${dateFr(vu.date)} (${eur(vu.montant)}${vu.nb > 1 ? ` en ${vu.nb} fois` : ""}). Est-ce bien celui-là ?`, e.rappel, e.locataire); }
    else if (!e.fait && j <= A.jours_avant_echeance)
      ajoute(`rappel:${e.id}`, j <= 1 ? "orange" : "bleu", `Rappel ${dateFr(e.rappel)}${e.locataire ? ` (${e.locataire})` : ""} : ${e.texte}`, e.rappel, e.locataire);
  }
  if (AUJ.slice(5, 7) === "09") ajoute(`decompte:${AUJ.slice(0, 4)}`, "bleu", `Septembre : préparer les décomptes de charges de la période 01/07/${+AUJ.slice(0, 4) - 1} – 30/06/${AUJ.slice(0, 4)} (onglet Charges).`);
  if (!derniereOperation || joursEntre(derniereOperation, AUJ) > 4)
    ajoute(`banque-vieille:${AUJ}`, "orange", `Aucune nouvelle opération bancaire depuis le ${dateFr(derniereOperation)} : la mise à jour du matin fonctionne-t-elle ? Les loyers reçus depuis ne sont pas visibles.`);
  for (const [quoi, d] of Object.entries(entrees.expirations || {}))
    if (d && joursEntre(AUJ, d) <= 30) ajoute(`expire:${quoi}:${d}`, "orange", `${quoi} ${/^les /i.test(quoi) ? "expirent" : "expire"} le ${dateFr(d)} : en créer de nouveaux sur GitHub et relancer « configurer-gsm ».`, d);
  const dernierBilan = (entrees.bilans || []).slice(-1)[0];
  if (dernierBilan && joursEntre(dernierBilan.genere, AUJ) <= 5) ajoute(`bilan:${dernierBilan.mois}`, "bleu", `Bilan de ${nomMois(dernierBilan.mois)} prêt : résultat des biens loués ${eur(dernierBilan.total.resultat)}. Voir Bureau → Bilans du mois.`, dernierBilan.genere);
  const ch = entrees.chasseur;
  if (ch && ch.date) {
    const neufs = (ch.go || []).filter((x) => (ch.nouveauxGo || []).includes(x.id));
    if (neufs.length && joursEntre(ch.date, AUJ) <= 3) ajoute(`chasse:${ch.date}`, "bleu", `Chasseur : ${neufs.length} ${neufs.length > 1 ? "nouveaux biens" : "nouveau bien"} à 10 % ou plus (${neufs.map((x) => x.ville + ", " + eur(x.prix)).join(" ; ")}). Voir Société → Thomas.`, ch.date);
    if (joursEntre(ch.date, AUJ) > 3) ajoute(`chasse-vieux:${ch.date}`, "orange", `Le chasseur n'a plus regardé les annonces depuis le ${dateFr(ch.date)} : la tâche du matin fonctionne-t-elle ?`);
  }
  const ar = entrees.archiviste;
  if (ar && ar.date) {
    const vu = dateFr(ar.date);
    (ar.urgents || []).forEach((t, i) => ajoute(`archiv:${ar.date}:${i}`, "orange", `${String(t).trim().replace(/\.?$/, ".")} Relevé par l'archiviste le ${vu}.`, ar.date));
    if (ar.bleu) ajoute(`archiv:${ar.date}:bleu`, "bleu", `Archiviste (${vu}) : ${ar.bleu} ${ar.bleu > 1 ? "petits points" : "petit point"} de rangement dans tes dossiers (rapport sur le PC, rien n'a été touché).`, ar.date);
    if (joursEntre(ar.date, AUJ) > 10) ajoute(`archiv-vieux:${ar.date}`, "orange", `L'archiviste n'a plus vérifié les dossiers depuis le ${vu} : la tâche du dimanche fonctionne-t-elle ?`);
  }
  for (const [banque, d] of Object.entries(entrees.accesBanque || {}))
    if (joursEntre(AUJ, d) <= A.jours_avant_fin_acces_banque) ajoute(`acces:${banque}:${d}`, "orange", `L'accès bancaire ${banque} expire le ${dateFr(d)} : relancer la liaison (itsme).`, d);
  for (const b of biens) if (b.ageExpertise > 3 * 365) ajoute(`expertise:${b.id}:${b.expertise.date}`, "bleu", `${b.nom} : la dernière expertise date de plus de 3 ans (${b.expertise.date}). La valeur retenue n'est peut-être plus juste.`);
  for (const s of cfg.suivis || []) if (s.statut === "attente" && s.relance && s.relance <= AUJ && !paiementRecu(s, baux, cfg)) ajoute(`suivi:${s.id}:${s.relance}`, "orange", `Pas encore de réponse de ${s.a} (${s.objet}) : relancer ou clôturer dans Société → Réponses attendues.`, s.relance);
  // Procédure en cours : une seule ligne avec les étapes à faire, qui reste tant qu'elles ne sont pas cochées, au lieu de plusieurs rappels sur la même chose
  for (const p of cfg.procedures || []) {
    const b = baux.find((x) => x.nom === p.locataire); if (!b) continue;
    const et = p.etapes || [], fait = (id) => et.some((e) => e.id === id && e.fait), depose = fait("depot");
    const solde = b.totalDu <= 0; // tout est payé : seul le congé reste à envoyer, plus la requête
    const dues = p.statut === "terminée" ? [] : et.filter((e) => !e.fait && !(solde && !depose && e.id !== "conge") && !(e.id === "conge" && (b.bail.conge_envoye || b.termine))).map((e) => ({ ...e, d: dateEtape(e.quand, AUJ) })).filter((e) => e.d && joursEntre(AUJ, e.d) <= 1);
    // L'audience : annoncée 30 jours avant, en rouge la dernière semaine, puis son résultat à noter
    if (/^\d{4}-\d{2}-\d{2}$/.test(p.audience || "") && p.statut !== "terminée" && !fait("audience") && !fait("jugement")) {
      const ja = joursEntre(AUJ, p.audience);
      if (ja >= 0 && ja <= 30) ajoute(`audience:${p.locataire}:${p.audience}`, ja <= 7 ? "rouge" : "orange", `Audience au juge de paix (${p.locataire}) – ${ja === 0 ? "aujourd'hui" : ja === 1 ? "demain" : `dans ${ja} jours`}, le ${dateFr(p.audience)}${heureFr(p.heure_audience) ? ` à ${heureFr(p.heure_audience)}` : ""} : y être présent avec les originaux des pièces et le décompte à jour (Société → Dossiers → « Décompte pour l'audience »). Heure et lieu : sur la convocation.`, p.audience, p.locataire);
      else if (ja < 0) ajoute(`audience:${p.locataire}:${p.audience}:suite`, "orange", `Audience du ${dateFr(p.audience)} (${p.locataire}) : noter le résultat. Coche « Audience » dans Société → Dossiers ; si elle est reportée, change la date avec « Régler ».`, p.audience, p.locataire);
    }
    const congeOk = !!b.bail.conge_envoye || fait("conge"), depotOk = fait("depot"), congeDu = dues.some((e) => e.id === "conge");
    const garder = (a) => {
      if (a.locataire !== p.locataire) return true;
      if (a.cle.startsWith("ech:") && /audience/i.test(a.texte) && alertes.some((x) => x.cle.startsWith(`audience:${p.locataire}:`))) return false; // déjà annoncée par la procédure
      if (a.cle.startsWith("fin:")) return !congeDu;
      if (!/^(ech|rappel):/.test(a.cle) || joursEntre(AUJ, a.quand) > 1) return true;
      const conge = /renom|congé/i.test(a.texte), requete = /requête/i.test(a.texte), delai = /mise en demeure/i.test(a.texte);
      if (!conge && !requete && !delai) return true;
      if (conge && !congeOk && !congeDu) return true;
      if (requete && !depotOk && !solde && !dues.some((e) => e.id === "depot")) return true;
      return delai && !conge && !requete ? !(dues.length || depotOk || solde) : false;
    };
    for (let i = alertes.length - 1; i >= 0; i--) if (!garder(alertes[i])) alertes.splice(i, 1);
    if (dues.length) {
      const prem = dues.map((e) => e.d).sort()[0], tard = joursEntre(prem, AUJ);
      const L = [...dues].sort((x, y) => (y.id === "conge") - (x.id === "conge")).map((e) => e.id === "conge"
        ? `envoyer le congé en recommandé${b.bail.fin ? ` (dernier jour prudent : ${dateFr(ajoutJours(b.bail.fin, -99))})` : ""}`
        : e.libelle.split(" (")[0].replace(/^./, (x) => x.toLowerCase()) + (e.id === "depot" && +p.montant && b.totalDu > 0 && b.totalDu < p.montant - 0.5 ? ` (corriger d'abord le montant dans la requête : ${[b.totalDu, +p.montant].map((n) => n.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+,)/g, " ") + " €").join(" dus au lieu de ")})` : ""));
      ajoute(`proc:${p.locataire}:${dues.map((e) => e.id).join(",")}`, "rouge", `${p.locataire} – ${tard > 0 ? `en retard de ${tard} jour${tard > 1 ? "s" : ""}` : tard === 0 ? "à faire aujourd'hui" : "à faire demain"} : ${L.length > 1 ? L.map((t, i) => `${i + 1}) ${t}`).join(" ; ") : L[0]}. Déjà fait ? Coche-le dans Société → Dossiers.`, prem, p.locataire);
    }
  }
  const ordre = { rouge: 0, orange: 1, bleu: 2 };
  const tribunal = (a) => (/^audience:/.test(a.cle) ? 0 : 1); // à niveau égal, l'audience passe en premier
  alertes.sort((a, b) => ordre[a.niveau] - ordre[b.niveau] || tribunal(a) - tribunal(b) || a.quand.localeCompare(b.quand));

  const loues = biens.filter((b) => b.loue || b.loyer_prevu);
  const total = {
    attendu: biens.reduce((s, b) => s + b.loyerAttendu, 0),
    arriere: biens.reduce((s, b) => s + b.arriere, 0),
    cashflowLocatif: r2(loues.reduce((s, b) => s + b.cashflow, 0)),
    valeur: biens.reduce((s, b) => s + b.valeur, 0),
    capital: biens.reduce((s, b) => s + b.capital, 0),
    credits: r2(biens.reduce((s, b) => s + b.totalCredits, 0)),
    principalMois: r2(biens.reduce((s, b) => s + (b.principalMois || 0), 0)),
  };

  // Données pour les courriers
  const donneesCourriers = {
    bailleur: cfg.bailleur, aujourdhui: AUJ, jourLimite: A.jour_limite_loyer,
    locataires: Object.fromEntries(baux.map((b) => {
      const bien = cfg.biens.find((x) => (x.chambres || []).some((c) => c.cle === b.bail.chambre));
      return [b.nom, {
        ...b.bail, adresse: bien?.adresse || [], entier: !!bien && (bien.chambres || []).length === 1 && bien.chambres[0].cle === bien.nom, chambreNom: b.bail.chambre_courrier || (bien?.chambres || []).find((c) => c.cle === b.bail.chambre)?.nom,
        loyerActuel: b.loyerActuel, impayes: b.impayes.map((m) => ({ mois: m.mois, reste: r2(m.du - m.recu) })),
        moisAttendus: b.mois.filter((m) => m.statut === "attendu").map((m) => ({ mois: m.mois, reste: r2(m.du - m.recu) })), dettes: b.dettes.filter((d) => d.reste > 0), moisPayes: b.mois.filter((m) => m.statut === "paye").map((m) => ({ mois: m.mois, montant: m.du })),
        dernierPaiement: b.dernierPaiement, indexation: b.indexation, prolongation: prolongation(b.bail), relocation: b.relocation, procedure: (cfg.procedures || []).find((p) => p.locataire === b.nom && p.statut !== "terminée"),
      }];
    })),
  };

  return { AUJ, paiementsVus, genere: entrees.genere, cfg, operations, baux, biens, alertes, total, factures, paiements, derniereOperation, donneesCourriers };
}

// ---------- Décompte de charges ----------
// Pour un bien et une période : chaque frais récupérable est divisé par le nombre de chambres
// (mode "proprietaire" : les jours où une chambre est vide restent à charge du propriétaire),
// ou partagé entre les occupants au prorata de leurs jours (mode "occupants"),
// puis multiplié par les jours de présence de chaque locataire.
export function decompte(res, bienId, dd, df, mode = "proprietaire") {
  const cfg = res.cfg;
  const bien = cfg.biens.find((b) => b.id === bienId);
  if (!bien) return null;
  const cles = new Set((bien.chambres || []).map((c) => c.cle));
  const nbChambres = Math.max(1, (bien.chambres || []).length);
  const joursPeriode = joursEntre(dd, df) + 1;
  const recup = new Set(cfg.postes.filter((p) => p.recuperable).map((p) => p.nom));
  const facts = res.factures.filter((f) => f.bien === bienId && f.date >= dd && f.date <= df && recup.has(f.poste));
  const postes = {};
  for (const f of facts) postes[f.poste] = r2((postes[f.poste] || 0) + f.montant);
  // Frais à la charge d'un seul locataire (ex. option TV demandée par lui) : retirés du poste commun
  const individuels = {}, dejaPaye = {}; // dejaPaye : supplément mensuel versé pour ces frais, compté avec les provisions
  for (const fi of cfg.frais_individuels || []) {
    const b = cfg.baux[fi.locataire];
    if (!b || !cles.has(b.chambre)) continue;
    const debs = [dd, fi.depuis, b.debut].filter(Boolean).sort(); const fins = [df, fi.jusqua, b.fin].filter(Boolean).sort();
    const a = debs[debs.length - 1], z = fins[0];
    if (a > z) continue;
    let montant = 0;
    for (let m = a.slice(0, 7); m <= z.slice(0, 7); m = ajoutMois(m, 1)) {
      const debM = m + "-01", finM = ajoutJours(ajoutMois(m, 1) + "-01", -1);
      const j1 = a > debM ? a : debM, j2 = z < finM ? z : finM;
      montant += (+fi.mensuel || 0) * (joursEntre(j1, j2) + 1) / (joursEntre(debM, finM) + 1);
    }
    montant = r2(montant);
    if (b.supplement && +fi.mensuel) dejaPaye[fi.locataire] = r2((dejaPaye[fi.locataire] || 0) + montant * Math.min(1, b.supplement / +fi.mensuel));
    if (fi.poste && postes[fi.poste] != null) postes[fi.poste] = r2(Math.max(0, postes[fi.poste] - montant));
    (individuels[fi.locataire] = individuels[fi.locataire] || []).push({ poste: fi.libelle || fi.poste, total: montant, base: montant, individuel: true, du: a, au: z, part: montant });
  }
  const occupants = [];
  for (const [nom, b] of Object.entries(cfg.baux)) {
    if (!cles.has(b.chambre) || !b.debut) continue;
    const a = b.debut > dd ? b.debut : dd;
    const z = b.fin && b.fin < df ? b.fin : df;
    const jours = joursEntre(a, z) + 1;
    if (jours <= 0) continue;
    // Provisions dues : provision du mois × part du mois occupée
    let provisions = 0;
    for (let m = a.slice(0, 7); m <= z.slice(0, 7); m = ajoutMois(m, 1)) {
      const debM = m + "-01", finM = ajoutJours(ajoutMois(m, 1) + "-01", -1);
      const j1 = a > debM ? a : debM, j2 = z < finM ? z : finM;
      const frac = (joursEntre(j1, j2) + 1) / (joursEntre(debM, finM) + 1);
      provisions += (b.provision_charges || 0) * frac;
    }
    occupants.push({ nom, chambre: b.chambre, debut: a, fin: z, jours, provisions: r2(provisions + (dejaPaye[nom] || 0)), supplementPaye: dejaPaye[nom] || 0 });
  }
  const totalJours = occupants.reduce((s, o) => s + o.jours, 0) || 1;
  for (const o of occupants) {
    o.postes = Object.entries(postes).map(([poste, total]) => {
      const base = r2(total / nbChambres);
      const part = mode === "occupants" ? r2((total * o.jours) / totalJours) : r2((total / nbChambres) * o.jours / joursPeriode);
      return { poste, total, base, jours: o.jours, joursPeriode, part };
    }).concat((individuels[o.nom] || []).map((x) => ({ ...x, jours: o.jours, joursPeriode })));
    o.charges = r2(o.postes.reduce((s, p) => s + p.part, 0));
    o.solde = r2(o.charges - o.provisions);
  }
  const totalIndividuels = r2(Object.values(individuels).flat().reduce((s, x) => s + x.part, 0));
  const totalFactures = r2(Object.values(postes).reduce((s, x) => s + x, 0) + totalIndividuels);
  const repartis = r2(occupants.reduce((s, o) => s + o.charges, 0));
  return { bien, dd, df, mode, joursPeriode, nbChambres, postes, factures: facts, occupants, totalFactures, chargeProprietaire: r2(totalFactures - repartis) };
}
