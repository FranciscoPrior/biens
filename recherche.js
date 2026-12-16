// Recherche unique : locataires, biens, travaux, factures, banque, documents, notes et écrans de l'appli.
// Tous les mots tapés doivent s'y trouver ; un nombre cherche un montant (285 ou 285,11).
import { sansAccent, nomMois, dateFr } from "./calcul.js";

// Les écrans et réglages, avec les mots qui y mènent
export const ECRANS = [
  ["Prévision des 30 prochains jours", "comptes solde argent manque tenir budget", "previsionComptes", ""],
  ["Versez-vous assez ?", "budget versement salaire besoin compte commun suffisant", "versezAssez", ""],
  ["L'épargne tiendra-t-elle ?", "epargne reserve six mois toiture chassis gros paiements tresorerie", "epargneTient", ""],
  ["À quand le million ?", "patrimoine avenir projection millions objectif rythme achat", "patrimoineAvenir", ""],
  ["Charges des biens", "electricite eau gaz internet assurance precompte fournisseurs decompte regularisation", "seg", "charges"],
  ["Décompte des charges des locataires", "regularisation provision solde annuel", "seg", "charges"],
  ["Le projet tient-il ?", "faisabilite viable cash-flow rentable avenir marge 2029", "seg", "biens"],
  ["Crédits et valeur des biens", "pret banque taux mensualite patrimoine", "seg", "biens"],
  ["Suivi : courriers et réponses attendues", "relance lettre mail attente", "seg", "suivi"],
  ["Rapports et courriers", "bilan mois imprimer lettre quittance", "seg", "bureau"],
  ["Équipe et dossiers", "marc claire ines paul thomas lea agents procedure", "seg", "societe"],
  ["Réglages", "code notifications alertes bailleur appareil", "seg", "reglages"],
  ["Ajouter une photo ou un document", "scanner recu recepisse bail", "ajouterDocument", ""],
  ["Ajouter une facture", "depense", "ajouterFacture", ""],
  ["Noter quelque chose", "rappel evenement memo", "ajouterEvenement", ""],
  ["Écrire à Marc", "message directeur question", "ecrireDirecteur", ""],
];
const montantFr = (n) => Math.abs(n || 0).toFixed(2).replace(".", ",");

export function indexRecherche(S, typeDoc) {
  const c = S.cfg, R = S.res, bien = (id) => (c.biens.find((b) => b.id === id)?.nom || ""), court = (id) => bien(id).split(" – ")[0];
  const quand = (d) => (d ? `${dateFr(d)} ${nomMois(d)}` : ""), I = [];
  const met = (genre, texte, montant, x) => I.push({ genre, t: sansAccent(texte.filter(Boolean).join(" ")), m: montant ? montantFr(montant) : "", ...x });
  for (const [titre, mots, a, x] of ECRANS) met("ecrans", [titre, mots], 0, { titre, sous: "", a, x });
  for (const b of R.baux) met("locataires", [b.nom, b.bail?.chambre, b.bail?.email, b.bail?.tel, b.bail?.telephone, b.termine ? "ancien parti" : "locataire actuel"], b.loyerActuel, { titre: b.nom, sous: `${b.bail?.chambre || ""}${b.termine ? " · parti" : ""}`, a: "voirLoc", x: b.nom });
  for (const b of c.biens) { met("biens", [b.nom, b.type], 0, { titre: b.nom, sous: "", a: "seg", x: "biens" });
    for (const k of b.credits || []) met("biens", [k.nom, b.nom, "credit pret"], k.mensualite, { titre: k.nom, sous: "Crédit · " + court(b.id), a: "seg", x: "biens" }); }
  for (const t of c.travaux || []) met("factures", [t.libelle, t.fournisseur, t.note, t.statut, bien(t.bien), "travaux", quand(t.date)], t.montant, { date: t.date || "", titre: t.libelle || t.fournisseur, sous: ["Travaux", court(t.bien), dateFr(t.date)].join(" · "), montant: t.montant, a: "modifierTravaux", x: t.id });
  for (const f of c.factures || []) met("factures", [f.libelle, f.poste, f.note, bien(f.bien), quand(f.date)], f.montant, { date: f.date || "", titre: f.libelle || f.poste, sous: [f.poste, court(f.bien), dateFr(f.date)].join(" · "), montant: f.montant, a: "modifierFacture", x: f.id });
  const comptees = new Map(R.factures.map((f) => [f.id, f]));
  for (const o of R.operations) { if (!o.montant) continue; const f = comptees.get(o.id);
    met("banque", [o.texte || o.contrepartie + " " + o.communication, f && f.poste, f && bien(f.bien), quand(o.date)], o.montant, { date: o.date, titre: o.contrepartie || o.communication.slice(0, 40) || "Opération", sous: [dateFr(o.date), f ? f.poste : ""].filter(Boolean).join(" · "), montant: o.montant, a: "detailOperation", x: o.id }); }
  for (const d of c.documents || []) { if (d.statut !== "rangé" && c.documents.some((x) => x !== d && x.id === d.id && x.statut === "rangé")) continue;
    met("documents", [typeDoc(d.type).nom, d.locataire, d.note, bien(d.bien), quand(d.date), ...(Array.isArray(d.fichiers) ? d.fichiers : [])], 0, { date: d.date || "", titre: typeDoc(d.type).nom, sous: [d.locataire || court(d.bien), d.note, dateFr(d.date)].filter(Boolean).join(" · "), a: d.locataire ? "voirLoc" : "", x: d.locataire || "" }); }
  for (const e of c.evenements || []) met("notes", [e.type, e.texte, e.locataire, bien(e.bien), quand(e.date)], 0, { date: e.date || "", titre: e.texte || e.type, sous: [e.type, dateFr(e.date)].filter(Boolean).join(" · "), a: "modifierEvenement", x: e.id });
  for (const s of c.suivis || []) met("notes", [s.objet, s.a, "courrier suivi", s.statut, bien(s.bien), quand(s.date_envoi)], 0, { date: s.date_envoi || "", titre: s.objet, sous: ["Courrier à " + (s.a || "?"), s.statut === "attente" ? "réponse attendue" : "terminé"].join(" · "), a: "seg", x: "suivi" });
  return I;
}
const GENRES = [["locataires", "Locataires"], ["ecrans", "Dans l'appli"], ["biens", "Biens et crédits"], ["factures", "Travaux et factures"], ["documents", "Documents"], ["notes", "Notes et courriers"], ["banque", "Banque"]];
export function chercher(index, saisie) {
  const mots = sansAccent(saisie).replace(/[€\u00a0\u202f]/g, " ").replace(/(^|\s)(\d{1,3})[ .](\d{3})(?=[,\s]|$)/g, "$1$2$3").trim().split(/\s+/).filter(Boolean); if (mots.join("").length < 2) return null;
  // Un nombre : le montant commence par lui ; sinon (année, jour, numéro) il doit être dans le texte
  const ok = (e) => mots.every((w) => { const n = /^\d+([.,]\d{0,2})?$/.test(w) && w.replace(".", ","); return e.t.includes(w) || (n && e.m && (n.includes(",") ? e.m.startsWith(n) : e.m.split(",")[0] === n || String(Math.round(+e.m.replace(",", "."))) === n)); });
  const debut = (e) => (mots.some((w) => sansAccent(e.titre).split(/[\s'-]+/).some((x) => x.startsWith(w))) ? 1 : 0);
  const T = index.filter(ok);
  return GENRES.map(([genre, nom]) => ({ genre, nom, L: T.filter((e) => e.genre === genre).sort((a, b) => (genre === "banque" || genre === "factures" ? 0 : debut(b) - debut(a)) || (b.date || "").localeCompare(a.date || "")) })).filter((g) => g.L.length);
}
