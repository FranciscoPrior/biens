// Application « Biens » : locataires, loyers, charges, biens et crédits.
// Les données arrivent chiffrées depuis le PC (GitHub privé), sont déchiffrées ici avec le code secret,
// et chaque modification est renvoyée chiffrée ; le PC l'applique à son prochain allumage (ou toutes les 30 min).
import { paiementRecu, inutile, prolongation, calculer, decompte, appliquerChangement, eur, dateFr, nomMois, MOIS, ajoutJours, ajoutMois, joursEntre, aujourdhui, nouvelId, sansAccent, r2, regleCorrespond } from "./calcul.js";
import { chiffrer, dechiffrer } from "./crypto.js";
import { DepotGitHub, DepotLocal } from "./stockage.js";
import { vueBureau, actionsBureau } from "./bureau.js";
import { progression, echeancierCredits } from "./comptable.js";
import { bloc, retenirBlocs, ligne1, titreRappel } from "./ui.js";
import { bascule, colonnes, barres, anneau, escalier, brancherVisuels, COUL_BIENS } from "./visuels.js";
import { prevision } from "./prevision.js";
import { budgetComptes, comptesEnsemble, epargneAVenir } from "./budget.js";
import { tenueProjet, loyerAbsent } from "./tenue.js";
import { avenirPatrimoine } from "./avenir.js";
import { indexRecherche, chercher } from "./recherche.js";
import { TYPES_DOC, typeDoc, preparerFichier, TAILLE_MAX } from "./documents.js";
import { alertesGroupees, titreAlerte, vueSociete, annonceTexte, PHOTOS, chambresARelouer, annonceChambre } from "./societe.js";

const $ = (s) => document.querySelector(s);
const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pct = (n) => (n == null || !isFinite(n) ? "–" : (n * 100).toFixed(1).replace(".", ",") + " %");
const CLE = { config: "biens.config", code: "biens.code", cache: "biens.etat", changements: "biens.changements", attente: "biens.attente" };
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const S = { vue: "accueil", fiche: null, filtreCharges: null, decompte: null };

const ATTENTE = $("#contenu").innerHTML; // écran d'attente dessiné dans index.html
const faitsIci = []; // modifications de cette ouverture de l'appli
let chargement = null, dernierChargement = 0;

// ---------- Démarrage ----------
if ("serviceWorker" in navigator && !LOCAL) navigator.serviceWorker.register("sw.js").catch(() => {});
lireConfigDepuisLien();
demarrer();

function lireConfigDepuisLien() {
  const m = location.hash.match(/config=([^&]+)/);
  if (!m) return;
  try { const c = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(m[1]))))); localStorage.setItem(CLE.config, JSON.stringify(c)); toast("Appareil configuré."); } catch { alert("Lien de configuration invalide."); }
  history.replaceState(null, "", location.pathname);
}
function depot() {
  if (LOCAL) return new DepotLocal();
  const c = JSON.parse(localStorage.getItem(CLE.config) || "null");
  return c ? new DepotGitHub({ proprietaire: c.p, depot: c.d, jeton: c.j }) : null;
}

async function demarrer() {
  S.depot = depot();
  if (!S.depot) return ecranConfiguration();
  S.code = localStorage.getItem(CLE.code) || sessionStorage.getItem(CLE.code);
  if (!S.code) return ecranCode();
  $("#contenu").innerHTML = ATTENTE;
  const vite = await charger(true, true).catch(() => false);
  try { await charger(vite); }
  catch (e) {
    if (/Code incorrect/.test(e.message)) { localStorage.removeItem(CLE.code); sessionStorage.removeItem(CLE.code); S.code = null; $("#onglets").hidden = true; $("#bReglages").hidden = $("#bChercher").hidden = true; S.res = null; return ecranCode("Code incorrect."); }
    if (vite) return toast(e.message);
    $("#contenu").innerHTML = `<div class="carte"><h3>Impossible de charger les données</h3><p>${h(e.message)}</p><button class="btn principal" onclick="location.reload()">Réessayer</button></div>`;
  }
}

function ecranConfiguration() {
  $("#contenu").innerHTML = `<div class="carte entree formulaire"><h2>Configurer cet appareil</h2>
    <p class="gris">Le plus simple : ouvre le lien de configuration reçu par e-mail sur ce GSM. Sinon, remplis ci-dessous.</p>
    <label>Compte GitHub</label><input id="cP" autocomplete="off">
    <label>Dépôt des données</label><input id="cD" value="biens-donnees" autocomplete="off">
    <label>Jeton d'accès (GSM)</label><input id="cJ" autocomplete="off">
    <div class="actions"><button class="btn principal" id="cOk">Enregistrer</button></div></div>`;
  $("#cOk").onclick = () => { localStorage.setItem(CLE.config, JSON.stringify({ p: $("#cP").value.trim(), d: $("#cD").value.trim(), j: $("#cJ").value.trim() })); demarrer(); };
}
function ecranCode(erreur) {
  $("#contenu").innerHTML = `<form class="carte entree formulaire" id="fCode"><img src="icone.svg" alt="" width="72" height="72"><h2>Biens et locataires</h2>
    <p class="gris">Entre ton code secret pour ouvrir tes données.</p>${erreur ? `<p class="neg">${h(erreur)}</p>` : ""}
    <label>Code secret</label><input id="iCode" type="password" autocomplete="current-password" autofocus>
    <div class="case"><input type="checkbox" id="iSouvenir" checked><label for="iSouvenir" style="margin:0">Se souvenir sur cet appareil</label></div>
    <div class="actions"><button class="btn principal" type="submit">Ouvrir</button></div></form>`;
  $("#fCode").onsubmit = (e) => { e.preventDefault(); S.code = $("#iCode").value; (($("#iSouvenir").checked) ? localStorage : sessionStorage).setItem(CLE.code, S.code); demarrer(); };
}

// ---------- Chargement des données ----------
// copie = true : ouvre tout de suite la dernière copie de l'appareil, avant même d'interroger le réseau
function charger(silencieux, copie) {
  if (chargement) return chargement;
  chargement = chargerDonnees(silencieux, copie).finally(() => { chargement = null; S.enMaj = false; if (S.res) etatSynchro(); });
  return chargement;
}
async function chargerDonnees(silencieux, copie) {
  if (!silencieux) etat("Chargement…");
  if (S.res) { S.enMaj = true; etatSynchro(); }
  let texte = null, horsLigne = !!copie, refus = false;
  if (copie) { texte = localStorage.getItem(CLE.cache); if (!texte) return false; }
  else try { texte = await S.depot.lire("etat.enc"); if (texte) localStorage.setItem(CLE.cache, texte); }
  catch (e) { texte = localStorage.getItem(CLE.cache); horsLigne = true; refus = /GitHub 401/.test(e.message); }
  if (!texte) throw new Error(refus ? "L'accès de cet appareil a expiré : il faut un nouveau lien de configuration." : horsLigne ? "Pas de connexion internet, et aucune copie sur cet appareil." : "Aucune donnée trouvée : le PC n'a pas encore envoyé de copie.");
  const base = await dechiffrer(texte, S.code);
  // Changements pas encore appliqués par le PC (faits ici ou sur un autre appareil)
  let enCours = [];
  const dejaFaits = new Set(base.cfg._appliques || []);
  const cache = JSON.parse(localStorage.getItem(CLE.changements) || "{}");
  if (!horsLigne) {
    try {
      const noms = (await S.depot.lister("changements")).filter((n) => n.endsWith(".enc"));
      const nouveauCache = {};
      for (const n of noms) {
        if (dejaFaits.has(n)) continue;
        const t = cache[n] || (await S.depot.lire(n));
        if (!t) continue;
        nouveauCache[n] = t;
        try { enCours.push({ nom: n, ...(await dechiffrer(t, S.code)) }); } catch {}
      }
      localStorage.setItem(CLE.changements, JSON.stringify(nouveauCache));
    } catch { horsLigne = true; enCours = []; }
  }
  if (horsLigne) for (const [n, t] of Object.entries(cache)) if (!dejaFaits.has(n)) try { enCours.push({ nom: n, ...(await dechiffrer(t, S.code)) }); } catch {}
  for (const a of JSON.parse(localStorage.getItem(CLE.attente) || "[]")) enCours.push({ nom: a.nom, ...a.clair });
  // Modifications faites pendant ce chargement : elles ne sont pas encore dans la liste reçue
  for (const c of faitsIci) if (Date.now() - c.quand < 3600000 && !dejaFaits.has(c.nom) && !enCours.some((x) => x.nom === c.nom)) enCours.push({ nom: c.nom, ...c.clair });
  enCours.sort((a, b) => a.nom.localeCompare(b.nom));
  const empreinte = [base.genere, horsLigne && !copie, refus, aujourdhui(), ...enCours.map((c) => c.nom)].join("|"), pareil = S.res && S.empreinte === empreinte;
  S.horsLigne = horsLigne && !copie; S.refus = refus;
  if (!copie) dernierChargement = Date.now();
  if (!pareil) {
    S.empreinte = empreinte; S.base = base; S.enCours = enCours;
    S.cfg = structuredClone(base.cfg);
    for (const c of enCours) for (const x of c.changements || []) appliquerChangement(S.cfg, x);
    recalculer();
  }
  $("#onglets").hidden = false; $("#bReglages").hidden = $("#bChercher").hidden = false;
  if (!horsLigne) envoyerAttente();
  return true;
}
// Retour sur l'appli après quelques minutes, ou réseau revenu : les chiffres se mettent à jour tout seuls
const rafraichir = () => { if (S.res && !document.hidden && $("#fond").style.display !== "flex") charger(true).catch(() => {}); };
document.addEventListener("visibilitychange", () => { if (Date.now() - dernierChargement > 300000) rafraichir(); });

function recalculer() {
  S.res = calculer({ ...S.base, cfg: structuredClone(S.cfg) });
  window.D = S.res.donneesCourriers;
  setTimeout(() => document.body.classList.add("vu"), 2500); // les graphiques ne s'animent qu'à l'ouverture
  rendre();
}

function etat(t) { $("#etat").innerHTML = t; }
function etatSynchro() {
  const g = S.base?.genere;
  const n = S.enCours?.length || 0;
  const heure = g ? new Date(g).toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit" }) : "–", duJour = g && dateFr(new Date(g).toISOString().slice(0, 10)) === dateFr(aujourdhui());
  etat(`<i class="${S.enMaj ? "maj" : S.horsLigne ? "non" : ""}"></i>${S.enMaj ? "Mise à jour" : S.refus ? "Accès expiré" : S.horsLigne ? "Hors ligne" : `<span class="large">À jour</span>`}<span class="${S.enMaj || S.refus || S.horsLigne ? "" : "large"}"> · </span>${duJour ? heure : g ? dateFr(g.slice(0, 10)).slice(0, 5) : "–"}` + (n ? `<br>${n} en attente` : ""));
}

// ---------- Modifications ----------
// annuler : changements inverses, proposés par un bouton dans le petit message de confirmation
async function modifier(changements, resume, annuler) {
  const retour = annuler && (() => modifier(annuler, `Annulé : ${resume}`));
  for (const c of changements) appliquerChangement(S.cfg, c);
  const clair = { changements, resume, date: new Date().toISOString(), appareil: navigator.userAgent.slice(0, 60) };
  const nom = `changements/${new Date().toISOString().replace(/[:.]/g, "-")}-${nouvelId()}.enc`;
  S.enCours.push({ nom, ...clair }); faitsIci.push({ nom, clair, quand: Date.now() }); S.empreinte = "";
  recalculer();
  try {
    const t = await chiffrer(clair, S.code);
    await S.depot.ecrire(nom, t, resume || "modification");
    const cache = JSON.parse(localStorage.getItem(CLE.changements) || "{}"); cache[nom] = t; localStorage.setItem(CLE.changements, JSON.stringify(cache));
    toast("Enregistré ✓", retour);
  } catch (e) {
    const att = JSON.parse(localStorage.getItem(CLE.attente) || "[]"); att.push({ nom, clair }); localStorage.setItem(CLE.attente, JSON.stringify(att));
    toast("Enregistré sur l'appareil, envoi dès que possible", retour);
  }
  etatSynchro();
}
async function envoyerAttente() {
  const att = JSON.parse(localStorage.getItem(CLE.attente) || "[]");
  if (!att.length) return;
  const reste = [];
  for (const a of att) { try { await S.depot.ecrire(a.nom, await chiffrer(a.clair, S.code), a.clair.resume || "modification"); } catch { reste.push(a); } }
  localStorage.setItem(CLE.attente, JSON.stringify(reste));
  if (reste.length < att.length) toast("Modifications en attente envoyées ✓");
}
window.addEventListener("online", () => { if (S.res) envoyerAttente().then(rafraichir); });

// ---------- Fenêtres et formulaires ----------
function toast(t, annuler) {
  const el = $("#toast"); el.textContent = t; el.style.display = "block"; clearTimeout(toast.t);
  if (annuler) { const b = document.createElement("button"); b.textContent = "Annuler"; b.onclick = () => { el.style.display = "none"; annuler(); }; el.append(b); }
  toast.t = setTimeout(() => (el.style.display = "none"), annuler ? 7000 : 2600);
}
// Une saisie commencée n'est jamais perdue par un geste à côté ou le bouton retour
var saisie = false;
const abandonner = () => !saisie || confirm("Abandonner ce que tu as encodé ?");
// Montant tapé à la main : « 12,50 », « 1 234,56 » ou « 1.234,56 € » ; NaN si illisible
const nombre = (t) => { let s = String(t).replace(/[\s\u202f\u00a0€]/g, ""); if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); return /^[-−]?(\d+\.?\d*|\.\d+)$/.test(s) ? +s.replace("−", "-") : NaN; };
const enSaisie = (v) => (v === "" || v == null ? "" : String(v).replace(".", ","));
function fenetre(html) { saisie = false; if ($("#fond").style.display !== "flex" && history.state?.vue) history.pushState(history.state, ""); $("#fenetre").innerHTML = html; $("#fond").style.display = "flex"; $("#fenetre").scrollTop = 0; }
function fermer() { saisie = false; $("#fond").style.display = "none"; }
$("#fond").addEventListener("click", (e) => { if (e.target.id === "fond" && abandonner()) fermer(); });
$("#fond").addEventListener("input", (e) => { e.target.classList.remove("err"); if (e.target.closest("#fForm")) saisie = true; });
window.fermer = fermer;

// Photos et PDF : une grande zone à toucher, puis les pages en miniatures. Chaque nouvelle photo s'ajoute aux autres.
const zoneFichiers = (c) => `<input id="f_${c.id}" type="file" multiple accept="image/*,application/pdf" class="cache"><div class="vign" id="v_${c.id}"></div>
  <label for="f_${c.id}" class="zone"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.6-2.5h6.8L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.4"/></svg><b>Prendre ou choisir des photos</b><span>${h(c.aide || "ou un PDF")}</span></label>`;
function brancherFichiers(id) {
  const champ = $("#f_" + id), vue = $("#v_" + id), titre = champ.parentElement.querySelector(".zone b"); let L = [];
  const montrer = () => {
    try { const dt = new DataTransfer(); L.forEach((x) => dt.items.add(x.f)); champ.files = dt.files; } catch { L = [...champ.files].map((f) => L.find((x) => x.f === f) || { f, url: "" }); } // vieux téléphone : seulement le dernier choix
    vue.innerHTML = L.map((x, i) => `<div>${x.url ? `<img src="${x.url}" alt="Page ${i + 1}">` : `<span><b>PDF</b>${h(x.f.name.slice(0, 22))}</span>`}<button type="button" aria-label="Retirer la page ${i + 1}" data-i="${i}">×</button></div>`).join("");
    vue.querySelectorAll("img").forEach((im) => (im.onerror = () => { const s = document.createElement("span"); s.textContent = "Aperçu impossible"; im.replaceWith(s); }));
    vue.querySelectorAll("button").forEach((b) => (b.onclick = () => { const [x] = L.splice(+b.dataset.i, 1); if (x.url) URL.revokeObjectURL(x.url); montrer(); }));
    titre.textContent = L.length ? `Ajouter une page · ${L.length} ${L.length > 1 ? "choisies" : "choisie"}` : "Prendre ou choisir des photos";
  };
  champ.onchange = () => { for (const f of champ.files) L.push({ f, url: f.type.startsWith("image/") ? URL.createObjectURL(f) : "" }); montrer(); };
}
// Dates et montants qui se suivent : deux par ligne, pour des fenêtres plus courtes
function parPaires(champs, ch) {
  const court = (c) => c && (c.type === "date" || c.type === "number") && !c.aide && (c.label || "").length <= 30;
  let out = "";
  for (let i = 0; i < champs.length; i++) { if (court(champs[i]) && court(champs[i + 1])) { out += `<div class="deux"><div>${ch(champs[i])}</div><div>${ch(champs[++i])}</div></div>`; } else out += ch(champs[i]); }
  return out;
}
// champs : [{ id, label, type, valeur, options, aide, requis }]
function formulaire(titre, champs, surValider, extra = {}) {
  const ch = (c) => {
    const v = c.valeur ?? "";
    if (c.type === "titre") return `<h3>${h(c.label)}</h3>`;
    if (c.type === "texte-libre") return `<p class="gris petit">${c.label}</p>`;
    let input;
    if (c.type === "select") input = `<select id="f_${c.id}">${c.options.map((o) => { const [val, lib] = Array.isArray(o) ? o : [o, o]; return `<option value="${h(val)}"${String(val) === String(v) ? " selected" : ""}>${h(lib)}</option>`; }).join("")}</select>`;
    else if (c.type === "textarea") input = `<textarea id="f_${c.id}" rows="3">${h(v)}</textarea>`;
    else if (c.type === "case") return `<div class="case"><input type="checkbox" id="f_${c.id}"${v ? " checked" : ""}><label for="f_${c.id}" style="margin:0">${h(c.label)}</label></div>`;
    else if (c.type === "fichiers") return zoneFichiers(c);
    else input = `<input id="f_${c.id}" ${c.type === "number" ? `type="text" inputmode="decimal" autocomplete="off" value="${h(enSaisie(v))}"` : `type="${c.type || "text"}" value="${h(v)}"`}>`;
    return `<label for="f_${c.id}">${h(c.label)}${c.requis ? " *" : ""}</label>${input}${c.aide ? `<div class="gris petit">${h(c.aide)}</div>` : ""}`;
  };
  fenetre(`<form class="formulaire" id="fForm"><h2>${h(titre)}</h2>${parPaires(champs, ch)}
    <div class="actions">${extra.supprimer ? `<button type="button" class="btn danger" id="fSuppr">${h(extra.supprimer)}</button>` : ""}<button type="button" class="btn" onclick="fermer()">Annuler</button><button class="btn principal" type="submit">${h(extra.valider || "Enregistrer")}</button></div></form>`);
  for (const c of champs) if (c.type === "fichiers") brancherFichiers(c.id);
  $("#fForm").onsubmit = (e) => {
    e.preventDefault();
    const v = {};
    for (const c of champs) {
      if (!c.id) continue;
      const el = $("#f_" + c.id);
      v[c.id] = c.type === "case" ? el.checked : c.type === "number" ? (el.value.trim() === "" ? null : nombre(el.value)) : el.value.trim();
      if (c.requis && (v[c.id] === "" || v[c.id] == null)) { el.classList.add("err"); el.focus(); toast(`« ${c.label} » est obligatoire`); return; }
      if (Number.isNaN(v[c.id])) { el.classList.add("err"); el.focus(); toast(`« ${c.label} » : écris un nombre, par exemple 12,50`); return; }
    }
    if (surValider(v) !== false) fermer();
  };
  if (extra.supprimer) $("#fSuppr").onclick = () => { if (confirm("Confirmer la suppression ?")) { extra.surSupprimer(); fermer(); } };
}

// ---------- Navigation ----------
const ICONES = {
  accueil: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  locataires: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M16 14.6c2.6.2 4.6 1.9 5.3 5.4"/>',
  charges: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  biens: '<path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6"/><path d="M9 10h.01M15 10h.01"/>',
  suivi: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  societe: '<circle cx="12" cy="6" r="2.5"/><circle cx="5" cy="17" r="2.5"/><circle cx="12" cy="17" r="2.5"/><circle cx="19" cy="17" r="2.5"/><path d="M12 8.5v6M12 11.5H5v3M12 11.5h7v3"/>',
  bureau: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"/>',
};
const VUES = [["accueil", "Accueil"], ["locataires", "Locataires"], ["biens", "Biens"], ["bureau", "Bureau"], ["societe", "Société"]];
const GROUPE = { charges: "biens", suivi: "bureau", reglages: "", attribution: "biens" };
const SEGMENTS = { biens: [["biens", "Biens et crédits"], ["charges", "Charges"]], bureau: [["bureau", "Rapports et courriers"], ["suivi", "Suivi"]] };
const segments = (vue) => { const g = GROUPE[vue] ?? vue, L = SEGMENTS[g]; return L ? `<div class="segments">${L.map(([v, l]) => `<button class="${v === vue ? "actif" : ""}" data-a="seg" data-x="${v}">${l}</button>`).join("")}</div>` : ""; };
// Bouton « retour » du téléphone : il ferme la fenêtre ouverte, sinon revient à l'écran précédent (au même endroit de la page)
const ecran = () => ({ vue: S.vue, fiche: S.fiche, ssoc: S.ssoc, agent: S.agent }), cleEcran = (e) => [e.vue, e.fiche, e.ssoc, e.agent].join("|"), hauteurs = {};
let enRetour = false;
function retenirEcran() {
  const e = ecran(), cle = cleEcran(e), avant = history.state?.vue ? cleEcran(history.state) : null;
  if (cle === avant) return;
  if (!avant) history.replaceState(e, ""); else if (!enRetour) { hauteurs[avant] = window.scrollY; history.pushState(e, ""); }
}
window.addEventListener("popstate", (ev) => {
  const ouverte = $("#fond").style.display === "flex"; if (ouverte) { if (abandonner()) fermer(); else history.pushState(history.state, ""); return; }
  const e = ev.state; if (!e?.vue || !S.res) return;
  if (cleEcran(e) === cleEcran(ecran())) return history.back(); // étape laissée par une fenêtre déjà fermée
  enRetour = true; Object.assign(S, e); rendre(); enRetour = false; window.scrollTo(0, hauteurs[cleEcran(e)] || 0);
});
function aller(vue, fiche = null) { S.vue = vue; S.fiche = fiche; rendre(); window.scrollTo(0, 0); }
window.aller = aller;
document.addEventListener("touchstart", () => {}, { passive: true });
$("#bReglages").onclick = () => aller("reglages");
$("#bChercher").onclick = () => ACTIONS.chercherPartout();

function rendre() {
  if (!S.res) return;
  retenirEcran();
  $("#onglets").innerHTML = VUES.map(([v, l]) => `<button class="${(GROUPE[S.vue] ?? S.vue) === v ? "actif" : ""}" data-v="${v}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONES[v]}</svg>${l}</button>`).join("");
  $("#onglets").querySelectorAll("button").forEach((b) => (b.onclick = () => { S.agent = null; aller(b.dataset.v); }));
  etatSynchro();
  const vues = { accueil: vueAccueil, locataires: S.fiche ? vueFiche : vueLocataires, charges: vueCharges, biens: vueBiens, suivi: vueSuivi, bureau: () => vueBureau(S), societe: () => vueSociete(S), reglages: vueReglages, attribution: vueAttribution };
  $("#titre").textContent = { accueil: salutation(), locataires: S.fiche ? "Locataire" : "Locataires", charges: "Biens", biens: "Biens", suivi: "Bureau", bureau: "Bureau", societe: "Ma société", reglages: "Réglages", attribution: "Fournisseurs" }[S.vue];
  $("#contenu").innerHTML = (S.vue === "locataires" && S.fiche ? "" : segments(S.vue)) + vues[S.vue]();
  const cle = [S.vue, S.fiche, S.ssoc, S.agent].join("|");
  if (cle !== S.derniereCle) { S.derniereCle = cle; const c = $("#contenu"); c.classList.remove("anim"); void c.offsetWidth; c.classList.add("anim"); }
  brancher();
}
// Les boutons portent data-a="action" data-x="argument"
function brancher() {
  retenirBlocs($("#contenu"));
  brancherVisuels($("#contenu"));
  $("#contenu").querySelectorAll("[data-a]").forEach((el) => (el.onclick = (e) => { e.stopPropagation(); ACTIONS[el.dataset.a]?.(el.dataset.x, el); }));
  $("#contenu").querySelectorAll("[data-chg]").forEach((el) => (el.onchange = () => ACTIONS[el.dataset.chg]?.(el.value, el)));
}

// ---------- Petits composants ----------
const pastille = { paye: "✓", partiel: "½", impaye: "✗", attendu: "…" };
const grilleMois = (b, n = 12) => `<div class="mois">${b.mois.slice(-n).map((m) => `<span class="m ${m.statut}" title="${nomMois(m.mois)} : ${eur(m.recu)} sur ${eur(m.du)}"><b>${["janv","févr","mars","avr","mai","juin","juil","août","sept","oct","nov","déc"][+m.mois.slice(5) - 1]}</b>${pastille[m.statut]}</span>`).join("")}</div>`;
const etatBail = (b) => b.termine ? `<span class="badge gris">Parti</span>${b.totalDu > 0 ? ` <span class="badge rouge">${eur(b.totalDu)} dû</span>` : ""}` : b.totalDu > 0 ? `<span class="badge rouge">${eur(b.totalDu)} dû</span>` : `<span class="badge vert">À jour</span>`;
const nomBien = (id) => S.cfg.biens.find((b) => b.id === id)?.nom || id;
// Un bien sans chambres mais à louer (appartement, maison) est proposé en entier : sa « chambre » unique porte le nom du bien
const logementEntier = (b) => !(b.chambres || []).length && !!b.loyer_prevu;
const toutesChambres = () => S.cfg.biens.flatMap((b) => logementEntier(b) ? [[b.nom, `${b.nom} (logement entier)`]] : (b.chambres || []).map((c) => [c.cle, c.cle === b.nom ? b.nom : `${b.nom} – ${c.nom}`]));
const bienDeChambre = (cle) => S.cfg.biens.find((b) => (b.chambres || []).some((c) => c.cle === cle));

// ---------- Accueil ----------
function courbePatrimoine(net) {
  const H0 = (S.base.historique || []).map((p) => ({ d: p.date, v: p.valeur - p.capital })).filter((p) => p.d);
  if (!H0.length || H0[H0.length - 1].d < S.res.AUJ) H0.push({ d: S.res.AUJ, v: net });
  if (H0.length < 14) return ""; // trop peu de jours pour que la courbe veuille dire quelque chose
  const P = H0.slice(-365), W = 300, H = 54, min = Math.min(...P.map((p) => p.v)), max = Math.max(...P.map((p) => p.v)), et = max - min || 1;
  const xy = P.map((p, i) => [(i / (P.length - 1)) * W, H - 4 - ((p.v - min) / et) * (H - 10)]);
  const ligne = xy.map((q, i) => (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1)).join(" ");
  const d = P[P.length - 1].v - P[0].v, depuis = dateFr(P[0].d);
  return `<div class="courbe"><div class="ligne"><small>Évolution depuis le ${depuis}</small><small class="${d >= 0 ? "pos" : "neg"}">${d >= 0 ? "▲ +" : "▼ "}${eur(d)}</small></div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><linearGradient id="gC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3ddc97" stop-opacity=".35"/><stop offset="1" stop-color="#3ddc97" stop-opacity="0"/></linearGradient></defs>
    <path d="${ligne} L${W} ${H} L0 ${H}Z" fill="url(#gC)"/><path d="${ligne}" fill="none" stroke="#3ddc97" stroke-width="2" vector-effect="non-scaling-stroke"/><circle cx="${xy[xy.length - 1][0]}" cy="${xy[xy.length - 1][1]}" r="3.5" fill="#3ddc97"/></svg></div>`;
}
function agenda(R) {
  const fin = ajoutJours(R.AUJ, 30), L = [];
  for (const e of S.cfg.evenements || []) if (e.rappel && !e.fait && e.rappel <= fin && !inutile(e, S.cfg, S.res.baux, S.res.AUJ)) L.push({ d: e.rappel, t: e.texte, k: e.type || "Rappel", x: e.locataire, ev: e.id });
  for (const b of R.baux) { const bl = b.bail; if (b.termine || !bl) continue;
    if (bl.fin && bl.fin >= R.AUJ && bl.fin <= ajoutJours(R.AUJ, 120)) L.push({ d: bl.fin, t: "Fin du bail", k: "Bail", x: b.nom });
    const enProc = R.alertes.some((a) => a.cle.startsWith("proc:" + b.nom + ":")); // déjà dans « À faire », avec sa procédure
    for (const ec of bl.echeances || []) if (!ec.fait && !(/^audience/i.test(ec.libelle || "") && (S.cfg.procedures || []).some((p) => p.locataire === b.nom && p.statut !== "terminée" && p.audience)) && !(enProc && ec.date <= ajoutJours(R.AUJ, 1)) && ec.date <= fin && (ec.date >= R.AUJ || (ec.date >= ajoutJours(R.AUJ, -60) && !(S.cfg.procedures || []).some((p) => p.locataire === b.nom)))) L.push({ d: ec.date, t: ec.libelle, k: "Échéance", x: b.nom }); }
  for (const p of S.cfg.procedures || []) if (p.statut !== "terminée" && p.audience >= R.AUJ && p.audience <= fin) L.push({ d: p.audience, t: "Audience au juge de paix", k: "Audience", x: p.locataire });
  for (const p of (S.cfg.procedures || []).filter((x) => x.statut !== "terminée")) for (const e of p.etapes || []) if (/^\d{4}-\d{2}-\d{2}/.test(e.quand || "") && e.quand >= R.AUJ && e.quand <= fin) L.push({ d: e.quand.slice(0, 10), t: e.libelle, k: p.type || "Procédure", x: p.locataire });
  const attente = (S.cfg.suivis || []).map((x, i) => ({ ...x, i })).filter((x) => x.statut === "attente" && !paiementRecu(x, R.baux, S.cfg));
  const motsCles = (t) => sansAccent(String(t || "")).toLowerCase().match(/assurance|attestation|incendie|peb|conformite|contrat/g) || [];
  for (const e of S.base?.archiviste?.echeances || []) { if (e.fin > fin) continue;
    const mc = motsCles(e.quoi), sv = attente.find((x) => motsCles(x.objet).some((m) => mc.includes(m)) && (!e.bien || sansAccent(String(x.a + " " + x.objet)).toLowerCase().includes(sansAccent(e.bien.split(" ").pop()).toLowerCase()) || /syndic/i.test(x.a)));
    if (sv) continue; // déjà suivi : la relance apparaît plus bas
    L.push({ d: e.fin, t: e.quoi, k: "Assurance / contrat", x: e.bien || "" }); }
  for (const x of attente.filter((x) => x.relance && x.relance <= fin)) L.push({ d: x.relance, t: "Relance : " + x.objet, k: "Courrier", x: x.a || "", sv: x.i });
  const jour1 = ajoutMois(R.AUJ.slice(0, 7) + "-01", 1) + "-01"; if (jour1 <= fin) { const dout = R.baux.filter((b) => !b.termine && b.totalDu > 0).reduce((x, b) => x + (+b.loyerActuel || 0), 0); L.push({ d: jour1, t: "Loyers attendus (" + eur(R.total.attendu) + (dout ? ", dont " + eur(dout) + " incertains : locataire en retard" : "") + ")", k: "Loyers" }); }
  const deja = R.alertes.map((a) => sansAccent(a.texte)); for (let i = L.length - 1; i >= 0; i--) if (deja.some((t) => t.includes(sansAccent(L[i].t).slice(0, 60)))) L.splice(i, 1);
  for (const a of L) { a.t = String(a.t || "").replace(/^Décidé le [^:]+:\s*/i, ""); a.t = a.t.charAt(0).toUpperCase() + a.t.slice(1); }
  L.sort((a, b) => a.d.localeCompare(b.d));
  // même jour, même personne : une seule carte avec la liste des choses à faire
  const G = [];
  for (const a of L) { const g = a.x && G.find((y) => y.d === a.d && y.x === a.x); if (g) { if (!g.ts.includes(a.t)) g.ts.push(a.t); if (!g.k.includes(a.k)) g.k += " · " + a.k; g.L.push(a); } else G.push({ ...a, ts: [a.t], L: [a] }); }
  L.length = 0; L.push(...G);
  if (!L.length) return "";
  S.agenda = L;
  const J = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
  const carte = (a) => { const dt = new Date(a.d + "T12:00:00"), n = joursEntre(R.AUJ, a.d);
    return `<div class="ag cliquable${a.d < R.AUJ ? " passe" : ""}" role="button" tabindex="0" data-a="voirAgenda" data-x="${L.indexOf(a)}"><div class="ag-date"><small>${J[dt.getDay()]}</small><b>${dt.getDate()}</b><small>${["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"][+a.d.slice(5, 7) - 1]}</small></div>
    <div class="ag-corps"><div class="petit gris">${h(a.k)}${a.x ? " · " + h(a.x) : ""} · ${a.d < R.AUJ ? "en retard" : n === 0 ? "aujourd'hui" : n === 1 ? "demain" : "dans " + n + " jours"}</div><div class="ag-t${a.ts.length > 1 ? " multi" : ""}">${a.ts.length > 1 ? `<ul style="margin:2px 0 0;padding:0;list-style:none">${a.ts.map((t) => `<li>• ${h(t)}</li>`).join("")}</ul>` : h(a.t)}</div></div></div>`; };
  return `<h2>Agenda · 30 jours</h2><div class="agenda">${L.slice(0, 3).map(carte).join("")}</div>${L.length > 3 ? bloc("agenda-suite", `Voir les ${L.length - 3} suivants`, "", `<div class="agenda">${L.slice(3).map(carte).join("")}</div>`, { simple: true }) : ""}`;
}
function salutation() {
  const hr = new Date().getHours(), prenom = String(S.cfg.bailleur?.noms || "").trim().split(/[\s,&]+/)[0] || "";
  return `${hr < 5 ? "Bonne nuit" : hr < 18 ? "Bonjour" : "Bonsoir"}${prenom ? " " + prenom : ""}`;
}
// Loyers du mois en cours : reçus et attendus
function loyersDuMois(R) {
  const mois = R.AUJ.slice(0, 7); let du = 0, recu = 0;
  for (const b of R.baux) if (!b.termine) for (const m of b.mois) if (m.mois === mois) { du += m.du; recu += Math.min(m.recu, m.du); }
  return { mois, du, recu };
}
const MOIS_C = ["janv.", "févr.", "mars", "avril", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const jourMois = (d) => `${+d.slice(8) === 1 ? "1er" : +d.slice(8)} ${MOIS_C[+d.slice(5, 7) - 1]}`;
const prevoir = (R) => { try { return prevision(R, S.base.soldes || []); } catch (e) { console.error(e); return []; } };
// Sous les trois chiffres de l'accueil : ce qui manquera si rien d'autre n'arrive sur les comptes
function ligneAVerser(R) {
  const L = prevoir(R).filter((c) => c.besoin > 0); if (!L.length) return "";
  const quand = L.map((c) => c.manque).sort()[0];
  return `<button type="button" class="averser" data-a="previsionComptes"><i></i><span><b>Compte${L.length > 1 ? "s" : ""} ${L.map((c) => h(c.banque.split(" ")[0])).join(" et ")} : il ${quand <= R.AUJ ? "manque" : "manquera"} ${eur(L.reduce((t, c) => t + c.besoin, 0))}</b> ${quand <= R.AUJ ? "sur 30 jours" : "dès le " + jourMois(quand)}</span></button>`;
}
function heroAccueil(R, t) {
  const net = t.valeur - t.capital, biens = R.biens.filter((b) => b.valeur > 0), tot = biens.reduce((s, b) => s + b.valeur, 0) || 1;
  const L = S.base.soldes || [], somme = (f) => Math.round(L.filter(f).reduce((s, x) => s + (+x.solde || 0), 0)), ep = somme((x) => x.type === "ESTIME"), lm = loyersDuMois(R);
  const mois = []; for (let i = 11; i >= 0; i--) mois.push(ajoutMois(R.AUJ.slice(0, 7), -i));
  const parMois = mois.map((m) => R.paiements.filter((p) => p.type === "loyer" && (p.date || "").startsWith(m)).reduce((s, p) => s + (+p.montant || 0), 0));
  const partis = new Set(R.baux.filter((b) => b.termine).map((b) => b.nom)), anciens = R.paiements.filter((p) => p.type === "loyer" && partis.has(p.locataire) && (p.date || "").slice(0, 7) >= mois[0]).reduce((s, p) => s + (+p.montant || 0), 0);
  const T = tenueProjet(R), cf = T ? T.avantImpot : R.total.cashflowLocatif;
  const p = lm.du ? lm.recu / lm.du : 0;
  return `<div class="hero">${lm.du ? `<div class="cliquable" data-a="seg" data-x="locataires"><small>Loyers de ${h(nomMois(lm.mois).split(" ")[0])}</small><div class="gros">${eur(Math.round(lm.recu))} <span class="sur">sur ${eur(Math.round(lm.du))} · ${Math.round(100 * p)} %</span></div><div class="but"><i style="width:${(100 * p).toFixed(1)}%"></i></div></div>` : ""}
    <div class="trio${L.length ? " trois" : ""}">
      <div class="cliquable" data-a="seg" data-x="biens"><strong>${eur(net)}</strong><small>Patrimoine net</small></div>
      <div class="cliquable" data-a="seg" data-x="biens"><strong class="${cf >= 0 ? "pos" : "neg"}">${cf > 0 ? "+" : ""}${eur(Math.round(cf))}</strong><small>Biens / mois</small></div>
      ${L.length ? `<div class="cliquable" data-a="previsionComptes"><strong>${eur(somme(() => true))}</strong><small>Sur les comptes</small></div>` : ""}
    </div>
    ${ligneAVerser(R)}
    ${bloc("accueil-patrimoine", "Voir le détail", "", `
    ${t.principalMois ? `<div class="gris petit" style="margin-top:8px"><b class="pos">${eur(Math.round(t.principalMois))}</b> de crédit remboursés par mois</div>` : ""}
    <div class="alloc">${biens.map((b, i) => `<span style="width:${(100 * b.valeur / tot).toFixed(1)}%;background:${COUL_BIENS[i % 5]}"></span>`).join("")}</div>
    <div class="legende">${biens.map((b, i) => `<span><i style="background:${COUL_BIENS[i % 5]}"></i>${h(b.nom.split(" – ")[0])} · ${eur(b.valeur)}</span>`).join("")}</div>
    <dl class="detail"><dt>Valeur des biens</dt><dd>${eur(t.valeur)}</dd><dt>Crédits restants</dt><dd>− ${eur(t.capital)}</dd>${lm.du ? `<dt>Loyers reçus ce mois-ci</dt><dd>${eur(Math.round(lm.recu))} sur ${eur(Math.round(lm.du))}</dd>` : ""}${T ? `<dt>Biens à louer, par mois</dt><dd>${signe(cf)}</dd>${T.retard ? `<dt>Si tous les loyers étaient payés</dt><dd>${signe(cf + T.retard)}</dd>` : ""}${T.futurs.length ? `<dt>Avec ${h(T.futurs.map((x) => x.nom).join(" et "))} loué en plus</dt><dd>${signe(cf + T.retard + T.futurs.reduce((s, x) => s + x.loyer, 0))}</dd>` : ""}` : ""}${L.length ? `<dt>Épargne</dt><dd>${eur(ep)}</dd>` : ""}</dl>
    ${courbePatrimoine(net)}
    ${colonnes(mois.map((m, i) => ({ lettre: "JFMAMJJASOND"[+m.slice(5) - 1], v: parMois[i], texte: `${nomMois(m)} : ${eur(Math.round(parMois[i]))}` })), { titre: "Encaissé" })}${anciens > 0 ? `<p class="gris petit" style="margin:10px 0 0">Dont ${eur(Math.round(anciens))} en 12 mois d'anciens locataires : leurs derniers loyers et remboursements.</p>` : ""}`, { simple: true })}</div>`;
}
const raccourci = (a, x, nom, trait) => `<button type="button" data-a="${a}" data-x="${x}"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${trait}</svg></span>${nom}</button>`;
const raccourcis = () => `<div class="raccourcis">
  ${raccourci("ajouterDocument", "", "Photo", '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.4"/>')}
  ${raccourci("ajouterEvenement", "", "Noter", '<path d="M5 19l1-4L16 5l3 3L9 18z"/><path d="M13.5 7.5l3 3"/>')}
  ${raccourci("seg", "bureau", "Courrier", '<rect x="3.5" y="6" width="17" height="12" rx="2"/><path d="M4 7.5l8 6 8-6"/>')}
  ${raccourci("ecrireDirecteur", "", "Marc", '<path d="M4 5h16v11H11l-4.5 4v-4H4z"/>')}
</div>`;
// Les points de l'archiviste tiennent en une seule ligne : le détail est dans la fiche de Paul
// Une alerte se lit en deux temps : le sujet en gras, puis le détail
function texteAlerte(t) {
  const m = String(t).match(/^(.{6,70}?) : ([\s\S]+)$/); if (!m) return `<span>${h(t)}</span>`;
  return `<b>${h(m[1])}</b><span>${h(m[2].charAt(0).toUpperCase() + m[2].slice(1))}</span>`;
}
// Où mène une alerte quand on la touche : « vue|détail »
function ouAlerte(a) {
  const k = a.cle.split(":")[0];
  if (k === "proc" || k === "suivi") return "societe|dossiers";
  if (a.locataire) return "locataires|" + a.locataire;
  if (k === "archiv" || k === "archiv-vieux") return "societe|archiviste";
  if (k === "chasse" || k === "chasse-vieux") return "societe|chasseur";
  if (k === "bilan") return "bureau|";
  if (k === "decompte") return "charges|";
  if (k === "expertise") return "biens|";
  return "";
}
// ---------- Documents et photos envoyés depuis le téléphone ----------
const listeDocs = (filtre = () => true) => { const L = (S.cfg.documents || []).filter(filtre); return L.filter((d) => d.statut === "rangé" || !L.some((x) => x !== d && x.id === d.id && x.statut === "rangé")).sort((a, b) => (b.envoye || b.date || "").localeCompare(a.envoye || a.date || "")); };
const ligneDoc = (d) => `<div class="ligne" style="padding:9px 0;border-top:1px solid var(--bord)"><div><b>${h(typeDoc(d.type).nom)}</b>${d.locataire ? " · " + h(d.locataire) : d.bien ? " · " + h(S.cfg.biens.find((b) => b.id === d.bien)?.nom || "") : ""}${d.note ? `<div class="petit">${h(d.note)}</div>` : ""}<div class="gris petit">${dateFr(d.date)}${d.statut === "rangé" ? " · rangé dans " + h(String(d.dossier || "").split(/[\\\\/]/).pop()) : ""}</div></div><span class="badge ${d.statut === "rangé" ? "vert" : d.statut === "échec" ? "rouge" : "orange"}">${d.statut === "rangé" ? "rangé" : d.statut === "échec" ? "à refaire" : "envoyé"}</span></div>`;
function blocDocuments(nom) {
  const L = listeDocs((d) => !nom || d.locataire === nom);
  return bloc("documents", nom ? "Photos et documents" : "Documents envoyés du téléphone", L.length ? pluriel(L.length, "envoi") : "aucun", `${L.length ? L.slice(0, 12).map(ligneDoc).join("") : `<p class="gris">Prends en photo un bail, un état des lieux, une facture… Paul le range dans le bon dossier sur le PC.</p>`}<div class="boutons"><button class="btn petit" data-a="ajouterDocument" data-x="${h(nom || "")}">+ Photo ou document</button></div>`);
}
// ---------- Notifications ----------
const notifsPossibles = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const CLE_NOTIF = "biens.notifs"; // identifiant de cet appareil dans la liste des appareils prévenus
const notifsActives = () => { const id = localStorage.getItem(CLE_NOTIF); return !!id && Notification.permission === "granted" && (S.cfg.appareils || []).some((a) => a.id === id); };
// Pourquoi ça bloque, en clair (affiché sur l'accueil et dans les réglages)
const ERR_NOTIF = "biens.notifs.erreur", iPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const aideNotifs = () => !notifsPossibles() ? (iPhone() ? "Sur iPhone, ça ne marche que depuis l'icône de l'appli : dans Safari, touche Partager, puis « Sur l'écran d'accueil », et ouvre l'appli par cette icône." : "Ce navigateur ne permet pas les notifications : ouvre l'appli avec Chrome.")
  : Notification.permission === "denied" ? "Les notifications sont bloquées pour cette appli. À réautoriser dans les réglages du téléphone, rubrique Notifications." : localStorage.getItem(ERR_NOTIF) || "";
function carteNotifs() {
  if (localStorage.getItem(CLE_NOTIF) !== "non" && (!notifsPossibles() || Notification.permission === "denied")) return `<div class="carte" style="margin-top:12px"><b>Être prévenu sur ce téléphone</b><p class="petit">${h(aideNotifs())}</p><div class="boutons"><button class="btn petit" data-a="pasDeNotifs">Masquer</button></div></div>`;
  if (!notifsPossibles() || !S.base.push || notifsActives() || Notification.permission === "denied" || localStorage.getItem(CLE_NOTIF) === "non") return "";
  return `<div class="carte" style="margin-top:12px"><div class="ligne"><div><b>Être prévenu sur ce téléphone</b><div class="gris petit">Loyer en retard, échéance, étape urgente. Jamais la nuit.</div>${aideNotifs() ? `<p class="neg petit">${h(aideNotifs())}</p>` : ""}</div></div><div class="boutons"><button class="btn principal" data-a="activerNotifs">Activer</button><button class="btn" data-a="pasDeNotifs">Plus tard</button></div></div>`;
}
function reglageNotifs() {
  const corps = !notifsPossibles() ? `<p class="gris">${h(aideNotifs())}</p>`
    : notifsActives() ? `<p>Activées sur cet appareil. Le PC t'envoie les nouvelles alertes entre 7 h et 22 h, quand il est allumé.</p><div class="boutons"><button class="btn" data-a="couperNotifs">Arrêter sur cet appareil</button></div>`
    : Notification.permission === "denied" ? `<p class="gris">${h(aideNotifs())}</p>`
    : `<p class="gris">Loyer en retard, échéance, étape urgente : le PC te prévient entre 7 h et 22 h.</p>${aideNotifs() ? `<p class="neg petit">${h(aideNotifs())}</p>` : ""}<div class="boutons"><button class="btn principal" data-a="activerNotifs">Activer sur cet appareil</button></div>`;
  return bloc("reg-notifs", "Notifications", !notifsPossibles() ? "indisponibles" : notifsActives() ? "activées" : Notification.permission === "denied" ? "bloquées" : "à activer", corps);
}
function vueAccueil() {
  const R = S.res, t = R.total;
  return `${S.horsLigne ? `<div class="avis" style="margin-top:0">${S.refus ? `<b>L'accès de cet appareil a expiré</b><br>Tu vois la dernière copie. Il faut un nouveau lien de configuration.` : `<b>Pas de connexion</b><br>Tu vois les chiffres du ${new Date(S.base.genere).toLocaleString("fr-BE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}. Ce que tu modifies partira au retour du réseau.`}</div>` : ""}
  <div class="duo accueil"><section><div class="z-faire">
  <h2>À faire${R.alertes.length ? ` · ${alertesGroupees(R.alertes, R).length}` : ""}</h2>
  ${R.alertes.length ? (() => { const rang = { rouge: 0, orange: 1 }; const L = alertesGroupees(R.alertes, R).map((a, i) => [a, i]).sort((x, y) => ((rang[x[0].niveau] ?? 2) - (rang[y[0].niveau] ?? 2)) || x[1] - y[1]).map((x) => x[0]), premiere = L.shift(), nb = Math.max(2, L.filter((a) => a.niveau === "rouge").length); /* une urgence n'est jamais repliée */
    const bouton = (id) => `<button class="btn petit" data-a="faitEvenement" data-x="${h(id)}">${R.paiementsVus?.[id] ? "Oui, marquer fait" : "Fait"}</button>`;
    // Urgence, ou paiement à confirmer : tout est visible. Le reste : une ligne, le détail et les boutons au toucher
    const li = (a) => { const ou = ouAlerte(a), id = a.cle.startsWith("rappel:") ? a.cle.slice(7) : "", vu = id && R.paiementsVus?.[id]; if (a.niveau === "rouge" || vu) return `<li tabindex="0" class="${a.niveau}" ${ou && !vu ? `data-a="voirAlerte" data-x="${h(ou)}"` : ""}>${texteAlerte(a.texte)}${id ? `<div class="une-b">${bouton(id)}</div>` : ""}</li>`;
      const c = titreAlerte(a), b = (id ? bouton(id) + `<button class="btn petit" data-a="modifierEvenement" data-x="${h(id)}" aria-label="Modifier">✎</button>` : "") + (ou ? `<button class="btn petit" data-a="voirAlerte" data-x="${h(ou)}">Ouvrir</button>` : ""); return `<li class="${a.niveau}">${ligne1("al-" + a.cle, c, (c.detail ? `<p>${h(c.detail)}</p>` : "") + (b ? `<div class="une-b">${b}</div>` : ""))}</li>`; }; const tete = (a) => { const ou = ouAlerte(a), id = a.cle.startsWith("rappel:") ? a.cle.slice(7) : "", m = String(a.texte).match(/^(.{6,70}?) : ([\s\S]+)$/), c = a.niveau === "rouge" ? (m ? { titre: m[1], detail: m[2].charAt(0).toUpperCase() + m[2].slice(1) } : { titre: a.texte, detail: "" }) : titreAlerte(a), va = ou.startsWith("locataires|") ? "Voir sa fiche" : ou.startsWith("societe|dossiers") ? "Ouvrir le dossier" : "Ouvrir";
      return `<div class="premier ${a.niveau}"><div class="quand">${a.niveau === "rouge" ? "À traiter maintenant" : a.niveau === "orange" ? "Bientôt" : "Prochaine chose à faire"}</div><h3>${h(c.titre)}</h3>${c.detail ? `<p>${h(c.detail)}</p>` : ""}<div class="boutons">${ou ? `<button class="btn principal" data-a="voirAlerte" data-x="${h(ou)}">${va}</button>` : ""}${id ? `<button class="btn${ou ? "" : " principal"}" data-a="faitEvenement" data-x="${h(id)}">${R.paiementsVus?.[id] ? "Oui, marquer fait" : "C'est fait"}</button><button class="btn" data-a="modifierEvenement" data-x="${h(id)}" aria-label="Modifier">✎</button>` : ""}</div></div>`; };
    if (!L.length) return tete(premiere);
    return tete(premiere) + `<div class="alertes" style="padding:0"><ul class="alertes" style="border:0;border-radius:0">${L.slice(0, nb).map(li).join("")}</ul>${L.length > nb ? `<details class="plus"><summary>${L.length === nb + 1 ? "Voir la dernière" : `Voir les ${L.length - nb} autres`}</summary><ul class="alertes">${L.slice(nb).map(li).join("")}</ul></details>` : ""}</div>`; })() : `<div class="ok calme">Rien à signaler : loyers à jour, aucune échéance proche.</div>`}
  </div><div class="z-suite">${agenda(R)}</div></section><section>
  <div class="z-mois"><h2>Ce mois-ci</h2>${heroAccueil(R, t)}</div><div class="z-rac">${raccourcis()}${carteNotifs()}</div>
  </section></div>
  <p class="gris petit pied">Données préparées par le PC le ${dateFr(S.base.genere.slice(0, 10))} · dernière opération bancaire : ${dateFr(R.derniereOperation)}.
  Tirer vers le bas ou <a href="#" data-a="recharger">actualiser</a>.</p>`;
}

// ---------- Locataires ----------
const COUL_AV = ["#7c9cff", "#3ddc97", "#f5b75b", "#b18cff", "#ff8fab", "#5fd3f3"];
function avatar(nom, taille = 40) {
  const n = String(nom || "?"), ini = n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
  let k = 0; for (const c of n) k = (k * 31 + c.charCodeAt(0)) % 997;
  return `<span class="av" style="width:${taille}px;height:${taille}px;font-size:${Math.round(taille * 0.38)}px;background:${COUL_AV[k % COUL_AV.length]}">${h(ini)}</span>`;
}
const LETTRE = (m) => "JFMAMJJASOND"[+m.slice(5) - 1];
function graphePaiements(b) {
  const m = b.mois.slice(-12); if (m.length < 2) return "";
  const du = m.reduce((s, x) => s + x.du, 0), recu = m.reduce((s, x) => s + Math.min(x.recu, x.du), 0);
  return colonnes(m.map((x) => ({ lettre: LETTRE(x.mois), v: Math.min(x.recu, x.du), du: x.du, ton: x.statut === "paye" ? "vert" : "rouge", texte: `${nomMois(x.mois)} : ${eur(x.recu)} sur ${eur(x.du)}` })), { titre: `Loyers, ${m.length} mois`, legende: `${eur(Math.round(recu))} reçus sur ${eur(Math.round(du))}` });
}
// Où en est le bail : une fine barre du début à la fin
function barreBail(b) {
  const { debut, fin } = b.bail; if (!debut || !fin || b.termine) return "";
  const tot = joursEntre(debut, fin), fait = joursEntre(debut, S.res.AUJ), reste = joursEntre(S.res.AUJ, fin), M = Math.round(reste / 30.4);
  return `<div class="bail-b"><div class="hb-p"><i class="doux" style="width:${Math.max(1, Math.min(100, 100 * fait / tot)).toFixed(1)}%"></i></div><div class="ligne petit gris"><span>${dateFr(debut)}</span><span>${reste < 0 ? "bail dépassé" : reste < 62 ? `fin dans ${reste} j` : `encore ${M} mois`}</span><span>${dateFr(fin)}</span></div></div>`;
}
function chambresSansLocataire(R) {
  const L = R.biens.flatMap((b) => b.chambres.filter((ch) => !ch.bail)); if (!L.length) return "";
  return `<h2>Sans locataire</h2><div class="grille">${L.map((ch) => `<div class="carte vide"><div class="ligne"><h4>${h(ch.nom)}</h4>${ch.reserve ? `<span class="badge bleu">Réservé</span></div><p class="petit" style="margin:6px 0 0">${h(ch.reserve.nom)}, dès le ${dateFr(ch.reserve.bail.debut)}</p><div class="boutons"><button class="btn petit" data-a="voirLoc" data-x="${h(ch.reserve.nom)}">Voir sa fiche</button></div></div>` : `<span class="badge orange">Libre</span></div><div class="boutons"><button class="btn petit" data-a="nouveauLoc" data-x="${h(ch.cle)}">+ Nouveau locataire</button></div></div>`}`).join("")}</div>`;
}
function vueLocataires() {
  const actifs = S.res.baux.filter((b) => !b.termine).sort((x, y) => (y.totalDu > 0) - (x.totalDu > 0)), anciens = S.res.baux.filter((b) => b.termine);
  return `<div class="ligne titre"><h2>Locataires actuels</h2><button class="btn petit" data-a="nouveauLoc">+ Nouveau</button></div>
  <div class="grille">${actifs.map((b) => `<div class="carte cliquable${b.totalDu > 0 ? " enretard" : ""}" data-a="voirLoc" data-x="${h(b.nom)}">
    <div class="loc-tete">${avatar(b.nom)}<div class="loc-qui"><h4>${h(b.nom)}</h4><div class="gris petit">${h(b.bail.chambre)}</div></div>${etatBail(b)}</div>
    <div class="loc-mois">${grilleMois(b, 6)}<div class="n"><b>${eur(b.loyerActuel)}</b><small>par mois</small></div></div>${barreBail(b)}</div>`).join("") || `<p class="gris">Aucun locataire.</p>`}</div>
  ${chambresSansLocataire(S.res)}
  <div class="carte groupe" style="margin-top:10px">${bloc("anciens", "Anciens locataires", String(anciens.length), `
  ${anciens.map((b) => `<div class="carte cliquable" data-a="voirLoc" data-x="${h(b.nom)}"><div class="ligne"><h4>${h(b.nom)}</h4><span class="gris petit">${h(b.bail.chambre)}</span></div><div class="gris petit">${dateFr(b.bail.debut)} → ${dateFr(b.bail.fin)} · ${h(b.bail.statut || "")}</div></div>`).join("")}`)}</div>`;
}

function vueFiche() {
  const b = S.res.baux.find((x) => x.nom === S.fiche);
  if (!b) { S.fiche = null; return vueLocataires(); }
  const bl = b.bail;
  const ev = S.cfg.evenements.filter((e) => e.locataire === b.nom).sort((x, y) => y.date.localeCompare(x.date));
  const jours = bl.fin ? joursEntre(S.res.AUJ, bl.fin) : null;
  return `<p><a href="#" data-a="retourLoc">← Locataires</a></p>
  <div class="carte"><div class="loc-tete">${avatar(b.nom, 56)}<div class="loc-qui"><h2 style="margin:0">${h(b.nom)}</h2><div class="gris petit">${h(bl.chambre)}</div></div>${etatBail(b)}</div>${graphePaiements(b)}
    <div class="kpis trois"><div><small>Loyer / mois</small><strong>${bl.archive ? "–" : eur(b.loyerActuel)}</strong></div><div><small>Fin du bail</small><strong>${dateFr(bl.fin)}</strong></div><div><small>Garantie</small><strong>${bl.caution ? eur(bl.caution) : "–"}</strong>${bl.caution && !b.cautionVersee ? "<small>pas vue en banque</small>" : ""}</div></div>${barreBail(b)}
    ${bl.telephone || bl.email || (!b.termine && b.impayes.length) ? `<div class="boutons contact">${!b.termine && b.impayes.length ? `<button class="btn principal" data-a="courrier" data-x="rappel">Préparer un rappel</button>` : ""}${bl.telephone ? `<a class="btn" href="tel:${h(bl.telephone)}">Appeler</a>` : ""}${bl.email ? `<a class="btn" href="mailto:${h(bl.email)}">Écrire</a>` : ""}</div>` : ""}
    ${bloc("bail", "Le bail", "", `<dl>
      <dt>Chambre</dt><dd>${h(bl.chambre)}</dd>
      <dt>Bail</dt><dd>${dateFr(bl.debut)} → ${dateFr(bl.fin)}${jours != null && jours >= 0 && !b.termine ? ` <span class="gris">(encore ${jours} ${jours > 1 ? "jours" : "jour"})</span>` : ""}${bl.fin_a_confirmer ? ' <span class="badge orange">à confirmer</span>' : ""}</dd>
      ${!bl.archive ? `<dt>Loyer</dt><dd>${eur(b.loyerActuel)} <span class="gris">(${eur(bl.loyer_base)}${bl.supplement ? " + " + eur(bl.supplement) : ""} + ${eur(bl.provision_charges)} charges)</span></dd>` : ""}
      ${bl.enregistre ? `<dt>Enregistré</dt><dd>le ${dateFr(bl.enregistre)}</dd>` : ""}
      <dt>Caution</dt><dd>${bl.caution ? eur(bl.caution) : "–"} ${b.cautionVersee ? `<span class="gris">${Math.abs(b.cautionVersee - bl.caution) < 1 ? "versée" : `dont ${eur(b.cautionVersee)} versés`}</span>` : bl.caution ? '<span class="badge orange">pas vue en banque</span>' : ""}${bl.caution_rendue ? ` · rendue ${eur(bl.caution_rendue)}` : ""}</dd>
      ${bl.telephone ? `<dt>Téléphone</dt><dd><a href="tel:${h(bl.telephone)}">${h(bl.telephone)}</a></dd>` : ""}
      ${bl.email ? `<dt>E-mail</dt><dd><a href="mailto:${h(bl.email)}">${h(bl.email)}</a></dd>` : ""}
      <dt>Reconnu en banque par</dt><dd>« ${h(bl.cherche || sansAccent(b.nom))} »</dd>
    </dl>
    ${bl.statut ? `<p class="gris">${h(bl.statut)}</p>` : ""}
    <div class="boutons"><button class="btn" data-a="modifierLoc">Modifier le bail</button>${!b.termine && bl.fin && prolongation(bl).possible && bl.renouveler !== false ? `<button class="btn" data-a="renouvAccepte">Renouvellement accepté</button>` : ""}${!b.termine && !bl.enregistre && (S.cfg.alertes?.enregistrement_depuis || "9") <= (bl.date_signature || bl.debut) ? `<button class="btn" data-a="bailEnregistre">Bail enregistré</button>` : ""}${!b.termine ? `<button class="btn" data-a="nouveauLoyer">Changer le loyer</button>` : ""}${!bl.archive ? `<button class="btn" data-a="departLoc">Départ du locataire</button>` : ""}${bl.archive && bl.dette_suivie ? `<button class="btn" data-a="oublierDette">Ne plus suivre sa dette</button>` : ""}</div>`)}
  </div>
  <div class="carte groupe">
  ${!b.termine ? bloc("courriers", "Préparer un courrier", "", `<div class="menu-l sans">${b.impayes.length ? `<button data-a="courrier" data-x="rappel"><b>Rappel de loyer</b><small>première relance</small></button><button data-a="courrier" data-x="demeure"><b>Mise en demeure</b><small>en recommandé</small></button>` : ""}<button data-a="courrier" data-x="quittance"><b>Quittance</b><small>loyer payé</small></button><button data-a="courrier" data-x="decompte"><b>Décompte de charges</b><small>régularisation</small></button><button data-a="courrier" data-x="documents"><b>Demande de documents</b><small>identité, assurance</small></button>${bl.fin && bl.renouveler !== false ? `<button data-a="courrier" data-x="renouvellement"><b>Renouvellement</b><small>un an de plus</small></button>` : ""}${bl.fin && !bl.conge_envoye ? `<button data-a="courrier" data-x="conge"><b>Congé</b><small>fin du bail</small></button>` : ""}${!b.impayes.length ? `<button data-a="courrier" data-x="rappel"><b>Rappel de loyer</b><small>rien à réclamer</small></button><button data-a="courrier" data-x="demeure"><b>Mise en demeure</b><small>rien à réclamer</small></button>` : ""}${S.cfg.alertes?.indexer_locataires_en_place ? `<button data-a="courrier" data-x="indexation"><b>Indexation</b><small>nouveau loyer</small></button>` : ""}</div>
    ${b.relocation && b.relocation.gain > 0 ? `<p class="gris petit" style="margin-top:8px">Pas d'indexation pendant ce bail. Pour le prochain locataire de cette chambre : <b>${eur(b.relocation.loyer)}</b> hors charges (${eur(b.relocation.base)} remis à l'indice de ${nomMois(b.relocation.dernier)}).</p>` : ""}
    ${S.cfg.alertes?.indexer_locataires_en_place && b.indexation && b.indexation.loyer && !b.indexation.dejaFait && b.indexation.gain > 0 ? `<p class="gris petit" style="margin-top:8px">Indexation possible depuis l'anniversaire du ${dateFr(b.indexation.anniv)} : ${eur(b.indexation.base)} → <b>${eur(b.indexation.loyer)}</b> (+${eur(b.indexation.gain)}/mois). Une fois la lettre envoyée : <button class="btn petit" data-a="appliquerIndexation">Indexation envoyée</button></p>` : ""}`) : ""}
  ${blocDocuments(b.nom)}
  ${b.mois.length ? bloc("loyers", "Loyers mois par mois", b.impayes.length ? `<span class="neg">${pluriel(b.impayes.length, "impayé")}</span>` : `<span class="pos">tout payé</span>`, `${grilleMois(b, 24)}
    ${b.impayes.length ? `<p class="neg">Impayé : ${b.impayes.map((m) => `${nomMois(m.mois)} (${eur(m.du - m.recu)})`).join(", ")}</p>` : ""}
    ${b.avance > 0 ? `<p class="gris">Payé d'avance : ${eur(b.avance)}</p>` : ""}`) : ""}
  ${bloc("dettes", "Sommes dues en plus du loyer", bl.dettes_extra?.length ? `${b.dettes.some((d) => d.reste > 0) ? `<span class="neg">${eur(b.dettes.reduce((s, d) => s + Math.max(0, d.reste || 0), 0))} dû</span>` : "payé"}` : "aucune", `    ${(bl.dettes_extra || []).length ? `<table>${(b.dettes.length ? b.dettes : bl.dettes_extra).map((d, i) => `<tr><td>${h(d.libelle)}<div class="gris petit">échéance ${dateFr(d.echeance)}</div></td><td class="n">${eur(d.montant)}${d.reste != null ? `<div class="petit ${d.reste > 0 ? "neg" : "pos"}">${d.reste > 0 ? "reste " + eur(d.reste) : "payé"}</div>` : ""}</td><td class="n"><button class="btn petit" data-a="supprDette" data-x="${i}">✕</button></td></tr>`).join("")}</table>` : `<p class="gris">Aucune (régularisation de charges, dégâts…).</p>`}<div class="boutons"><button class="btn petit" data-a="ajouterDette">+ Ajouter</button></div>`)}
  ${bloc("frais", "Frais à sa seule charge", (() => { const n = S.cfg.frais_individuels.filter((x) => x.locataire === S.fiche).length; return n ? String(n) : "aucun"; })(), `    ${(() => { const l = S.cfg.frais_individuels.filter((x) => x.locataire === S.fiche); return l.length ? `<table>${l.map((x) => `<tr><td>${h(x.libelle)}<div class="gris petit">retiré de « ${h(x.poste)} » · depuis le ${dateFr(x.depuis)}${x.jusqua ? " jusqu'au " + dateFr(x.jusqua) : ""}</div></td><td class="n">${eur(+x.mensuel)} / mois</td><td class="n"><button class="btn petit" data-a="supprFraisInd" data-x="${h(x.id)}">✕</button></td></tr>`).join("")}</table>` : `<p class="gris">Aucun. Ex. une option TV demandée par ce locataire : elle sera retirée du poste commun et comptée seulement pour lui dans le décompte.</p>`; })()}<div class="boutons"><button class="btn petit" data-a="ajouterFraisInd">+ Ajouter</button></div>`)}
  ${bloc("echeances", "Échéances", (() => { const n = (bl.echeances || []).filter((e) => !e.fait).length; return n ? `${n} à faire` : "aucune"; })(), `    ${(bl.echeances || []).length ? bl.echeances.map((e, i) => [e, i]).sort((x, y) => !!x[0].fait - !!y[0].fait || x[0].date.localeCompare(y[0].date)).map(([e, i]) => `<div${e.fait ? ' class="gris"' : ""} style="padding:10px 0;border-top:1px solid var(--bord)"><div class="ligne"><b>${dateFr(e.date)}${e.fait ? ` · fait${e.fait_le ? " le " + dateFr(e.fait_le) : ""}` : e.date < S.res.AUJ ? ' · <span class="rouge">en retard</span>' : ""}</b><span style="white-space:nowrap"><button class="btn petit" data-a="faitEcheance" data-x="${i}">${e.fait ? "À refaire" : "Fait"}</button> <button class="btn petit" data-a="supprEcheance" data-x="${i}" aria-label="Supprimer">✕</button></span></div><div style="margin-top:4px">${h(e.libelle)}</div></div>`).join("") : `<p class="gris">Aucune.</p>`}<div class="boutons"><button class="btn petit" data-a="ajouterEcheance">+ Ajouter</button></div>`)}
  ${bloc("paiements", "Paiements", b.paiements[0] ? "dernier le " + dateFr(b.paiements[0].date) : "", `    <div class="tableau"><table>${b.paiements.slice(0, 40).map((p) => `<tr><td>${dateFr(p.date)}</td><td>${{ loyer: "Loyer", caution: "Caution", regul: "Régul. charges", autre: "Autre" }[p.type] || h(p.type)}${p.source === "manuel" ? ` <span class="badge bleu">saisi</span>` : ""}<div class="gris petit">${h(p.note || "")}</div></td><td class="n">${eur(p.montant)}</td><td class="n">${p.source === "manuel" ? `<button class="btn petit" data-a="supprPaiement" data-x="${h(p.id)}">✕</button>` : ""}</td></tr>`).join("") || `<tr><td class="gris">Aucun paiement vu.</td></tr>`}</table></div><div class="boutons"><button class="btn petit" data-a="ajouterPaiement">+ Paiement hors banque</button></div>`)}
  ${bloc("suivi", "Suivi", pluriel(ev.length, "note"), `    ${ev.length ? `<div class="tl">${ev.map((e) => ligneEvenement(e, false)).join("")}</div>` : `<p class="gris">Rien de noté (appel, message, courrier envoyé, visite…).</p>`}<div class="boutons"><button class="btn petit" data-a="ajouterEvenement" data-x="${h(b.nom)}">+ Noter</button></div>`)}
  </div>`;
}

// ---------- Charges ----------
function vueCharges() {
  const R = S.res;
  const biensCh = S.cfg.biens;
  const f = S.filtreCharges || biensCh.find((b) => (b.chambres || []).length)?.id || biensCh[0].id;
  S.filtreCharges = f;
  const factures = R.factures.filter((x) => x.bien === f);
  const an = (d) => d.slice(0, 4);
  const regles = S.cfg.regles.filter((r) => r.bien === f);
  return `<div class="chips">${biensCh.map((b) => `<button class="${b.id === f ? "actif" : ""}" data-a="filtreCharges" data-x="${b.id}">${h(b.nom.split(" – ")[0])}</button>`).join("")}</div>
  ${visuelCharges(factures)}
  ${(nomBienCh(f)) ? `<div class="carte"><h3 style="margin-top:0">Décompte de charges</h3>
    <div class="boutons"><button class="btn principal" data-a="preparerDecompte">Préparer un décompte</button></div>${S.cfg.decompte?.note ? bloc("decompte-note", "Comment c’est réparti", "", `<p class="gris petit">${h(S.cfg.decompte.note)}</p>`, { simple: true }) : ""}</div>` : ""}
  <div class="carte"><div class="ligne"><h3 style="margin:0">Factures</h3><div class="boutons" style="margin:0"><button class="btn petit" data-a="ajouterFacture">+ Facture</button><button class="btn petit" data-a="chercherBanque">Chercher dans la banque</button></div></div>
    <p class="gris petit">Reconnues toutes seules dans tes comptes. ✕ pour ne pas compter une ligne.</p>
    ${(() => { const ligneF = (x) => `<tr><td>${h(x.libelle || x.poste)}<div class="gris petit">${dateFr(x.date)}${x.libelle ? " · " + h(x.poste) : ""}${x.note ? " · " + h(x.note) : ""}</div></td><td class="n">${eur(x.montant)}</td><td class="n">${x.auto ? `<button class="btn petit" title="Ne pas compter" aria-label="Ne pas compter" data-a="ignorerFacture" data-x="${h(x.id)}">✕</button>` : `<button class="btn petit" aria-label="Modifier" data-a="modifierFacture" data-x="${h(x.id)}">✎</button>`}</td></tr>`; const recentes = factures.slice(0, 6), autres = factures.slice(6, 120);
      return `<div class="tableau"><table>${recentes.map(ligneF).join("") || `<tr><td class="gris">Aucune facture pour ce bien.</td></tr>`}</table></div>${autres.length ? `<details class="plus"><summary>Voir les ${autres.length} factures plus anciennes</summary><div class="tableau"><table>${autres.map(ligneF).join("")}</table></div></details>` : ""}`; })()}
    </div>
  <div class="carte groupe">${bloc("regles", "Règles de reconnaissance", String(regles.length), `<div class="boutons" style="margin:0 0 8px"><button class="btn petit" data-a="ouvrirAttribution">Attribuer mes fournisseurs</button><button class="btn petit" data-a="ajouterRegle">+ Règle</button></div>
    ${regles.length ? `<table>${regles.map((r) => `<tr><td>« ${h(r.cherche)} »${r.max ? ` ≤ ${eur(+r.max)}` : ""}${r.min ? ` ≥ ${eur(+r.min)}` : ""}</td><td>${h(r.poste)}${r.part != null && r.part !== 100 ? ` (${r.part} %)` : ""}</td><td class="n"><button class="btn petit" data-a="modifierRegle" data-x="${h(r.id)}">✎</button></td></tr>`).join("")}</table>` : `<p class="gris">Aucune règle : indique quel fournisseur (Orange, mazout, électricité…) correspond à ce bien et ses factures seront comptées automatiquement.</p>`}
    ${resumeAttribution()}`)}</div>`;
}
const nomBienCh = (id) => (S.cfg.biens.find((b) => b.id === id)?.chambres || []).length > 0;
// Les charges d'un bien d'un coup d'œil : total des 12 derniers mois, mois par mois, puis par poste
function visuelCharges(factures) {
  const AUJ = S.res.AUJ, mois = []; for (let i = 11; i >= 0; i--) mois.push(ajoutMois(AUJ.slice(0, 7), -i));
  const de = (m) => factures.filter((x) => x.date.slice(0, 7) === m).reduce((s, x) => s + x.montant, 0), V = mois.map(de);
  const tot = V.reduce((a, b) => a + b, 0); if (!factures.length || tot <= 0) return "";
  const L12 = factures.filter((x) => x.date.slice(0, 7) >= mois[0]), P = {}; for (const x of L12) P[x.poste] = (P[x.poste] || 0) + x.montant;
  const postes = Object.entries(P).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const ans = [...new Set(factures.map((x) => x.date.slice(0, 4)))].sort().reverse().slice(0, 3);
  return `<div class="carte"><small class="gris">Charges de ${nomMois(mois[0])} à ${nomMois(mois[mois.length - 1])}</small><div class="gros moyen">${eur(Math.round(tot))}</div><div class="gris petit">soit ${eur(Math.round(tot / 12))} par mois en moyenne</div>
    ${colonnes(mois.map((m, i) => ({ lettre: LETTRE(m), v: V[i], texte: `${nomMois(m)} : ${eur(Math.round(V[i]))}` })), { titre: "Mois par mois" })}
    ${barres(postes.map(([nom, v]) => ({ nom, v, texte: eur(Math.round(v)) })))}
    ${bloc("totaux-an", "Totaux par année", "", `<table>${ans.map((a) => `<tr><td>${a}${a === AUJ.slice(0, 4) ? " (en cours)" : ""}</td><td class="n">${eur(Math.round(factures.filter((x) => x.date.startsWith(a)).reduce((s, x) => s + x.montant, 0)))}</td></tr>`).join("")}</table>`)}</div>`;
}

// Une dépense de la banque est-elle déjà une facture ? (reconnue toute seule, ou ajoutée à la main)
const dejaCompte = (o) => S.res.factures.find((x) => x.id === o.id || (!x.auto && (x.op === o.id || (x.date === o.date && Math.abs(x.montant + o.montant) < .01)))) || S.cfg.travaux.find((x) => x.montant > 200 && Math.abs(x.montant + o.montant) < .01);
const nomCourtBien = (id) => (S.cfg.biens.find((b) => b.id === id)?.nom || "").split(" – ")[0];
// L'essentiel d'un libellé de banque : la communication s'il y en a une, sinon le type de paiement
function motif(o) {
  const c = String(o.communication || "").replace(/\s+/g, " "), m = /(?<!pas de )communication ?: ?(.+?)(?= info personnelle| r[eé]f[eé]rence| ex[eé]cut[eé] le| date valeur|$)/i.exec(c);
  if (m && m[1].trim()) return m[1].trim().slice(0, 60);
  return [[/retrait/i, "Retrait d'argent"], [/domiciliation/i, "Domiciliation"], [/ordre permanent/i, "Ordre permanent"], [/bancontact|mastercard|visa/i, "Paiement par carte"], [/int[eé]r[eê]ts/i, "Intérêts"], [/cr[eé]dit/i, "Crédit"], [/virement/i, "Virement"], [/frais/i, "Frais de banque"]].find(([re]) => re.test(c))?.[1] || c.slice(0, 60);
}
// ---------- Attribution des fournisseurs ----------
const MOTS_FOURNISSEURS = /engie|luminus|swde|wallonne des eaux|\bcile\b|\beaux?\b|orange|proximus|\bvoo\b|telenet|scarlet|\bores\b|\bresa\b|mazout|gasoil|combustible|\baxa\b|ethias|\bnn\b|nationale|insurance|assurance|federale|baloise|vivium|precompte|wallonie fin|service public de wallonie|spf finances|syndic|copro|real estate|vidange|ramonage|chauffag|electrabel|electricite|\bgaz\b/i;
function posteDevine(nom) {
  const t = sansAccent(nom);
  const r = [[/luminus|engie|electrabel|electricite|\bores\b|\bresa\b/, "Électricité"], [/swde|wallonne des eaux|\bcile\b|\beaux?\b/, "Eau"], [/orange|proximus|telenet|voo|scarlet/, "Télécom (internet)"], [/mazout|gasoil|combustible|chauffag/, "Chauffage (mazout)"], [/\baxa\b|ethias|\bnn\b|nationale|insurance|assurance|federale|baloise|vivium/, "Assurance"], [/precompte|wallonie fin|service public de wallonie|spf finances/, "Précompte immobilier"], [/syndic|copro|real estate/, "Copropriété"], [/vidange|ramonage|entretien/, "Entretien des communs"]];
  for (const [re, p] of r) if (re.test(t) && S.cfg.postes.some((x) => x.nom === p)) return p;
  return S.cfg.postes.some((x) => x.nom === "Autre") ? "Autre" : S.cfg.postes[0]?.nom;
}
function fournisseursAAttribuer() {
  const depuis = ajoutMois(S.res.AUJ.slice(0, 7), -18);
  const mesComptes = new Set(S.res.operations.map((o) => o.compte).concat(S.cfg.comptes_internes || []));
  const perso = new Set((S.cfg.fournisseurs_perso || []).map(sansAccent));
  const noms = (S.cfg.bailleur?.nom || "").split(/\s+et\s+|,/).map((x) => sansAccent(x).trim().split(" ").pop()).filter((x) => x && x.length > 3);
  const locs = Object.keys(S.cfg.baux || {}).map(sansAccent);
  const g = {};
  for (const o of S.res.operations) {
    if (o.montant >= 0 || o.date < depuis || !o.contrepartie.trim()) continue;
    if (o.cpte && mesComptes.has(o.cpte)) continue;
    if (/carburant|bancontact|mastercard|visa/.test(o.texte)) continue; // achats par carte : pas des factures de bien
    if (S.cfg.regles.some((r) => regleCorrespond(r, o))) continue;
    const k = o.contrepartie.trim().replace(/\s+/g, " ");
    const kk = sansAccent(k);
    if (perso.has(kk) || noms.some((n) => kk.includes(n)) || locs.some((n) => n.split(" ").every((m) => kk.includes(m))) || /compte courant|compte epargne|epargne/.test(kk)) continue;
    g[k] = g[k] || { nom: k, n: 0, total: 0, montants: [], comptes: new Set() };
    g[k].n++; g[k].total -= o.montant; g[k].montants.push(-o.montant); g[k].comptes.add(o.compte);
  }
  const l = Object.values(g).map((x) => { x.montants.sort((a, b) => a - b); x.median = x.montants[Math.floor(x.montants.length / 2)]; x.probable = MOTS_FOURNISSEURS.test(x.nom); return x; });
  return l.filter((x) => x.probable || x.n >= 3).sort((a, b) => (b.probable - a.probable) || (b.n - a.n));
}
function resumeAttribution() {
  const l = fournisseursAAttribuer().filter((x) => x.probable);
  return l.length ? `<p class="gris petit">${l.length} ${l.length > 1 ? "fournisseurs probables pas encore attribués" : "fournisseur probable pas encore attribué"} : <a href="#" data-a="ouvrirAttribution">les attribuer</a>.</p>` : "";
}
function vueAttribution() {
  const tous = fournisseursAAttribuer();
  const l = S.tousF ? tous.slice(0, 80) : tous.filter((x) => x.probable);
  S.listeF = l;
  const optBiens = `<option value="">Bien ?</option>` + S.cfg.biens.map((b) => `<option value="${h(b.id)}">${h(b.nom.split(" – ")[0])}</option>`).join("") + `<option value="perso">Perso : masquer</option>`;
  return `<p><a href="#" data-a="retourCharges">← Charges</a></p>
  <div class="carte"><p class="gris petit" style="margin-top:0">Pour chaque fournisseur payé depuis tes comptes, choisis le bien et le poste. Ensuite, toutes ses factures (passées et futures) sont comptées toutes seules. « Perso » le retire de cette liste.</p>
  ${l.length ? `${l.map((x, i) => `<div class="dec"><div class="ligne"><b>${h(x.nom)}</b><b class="n">${eur(Math.round(x.total))}</b></div><div class="gris petit">${pluriel(x.n, "paiement")} en 18 mois · souvent ${eur(x.median)}</div>
    <div class="choix"><select id="fb${i}" aria-label="Bien">${optBiens}</select><select id="fp${i}" aria-label="Poste">${S.cfg.postes.map((p) => `<option${p.nom === posteDevine(x.nom) ? " selected" : ""}>${h(p.nom)}</option>`).join("")}</select><button class="btn principal" data-a="attribuerF" data-x="${i}">OK</button></div></div>`).join("")}` : `<div class="ok">Tous les fournisseurs probables sont attribués.</div>`}
  <div class="boutons"><button class="btn petit" data-a="basculerTousF">${S.tousF ? "Seulement les fournisseurs probables" : `Voir aussi les autres paiements réguliers (${tous.length - tous.filter((x) => x.probable).length})`}</button></div></div>`;
}

function vueDecompte() {
  const d = S.decompte;
  const r = decompte(S.res, d.bien, d.dd, d.df, d.mode);
  S.decompte.resultat = r;
  const postes = Object.entries(r.postes);
  // Frais récupérables payés par acompte à quelqu'un d'autre : sans son décompte annuel, le solde serait trop bas
  const oublis = S.cfg.postes.filter((p) => p.repartition_annuelle?.bien === d.bien).flatMap((p) => Object.entries(p.repartition_annuelle).filter(([k, v]) => typeof v === "number" && !(r.postes[k] > 0))), manque = oublis.reduce((t, [, v]) => t + v, 0) * r.joursPeriode / 365;
  const cleP = `${dateFr(d.dd)} – ${dateFr(d.df)}`, deja = r.occupants.filter((o) => (S.cfg.baux[o.nom]?.dettes_extra || []).some((x) => String(x.libelle || "").includes(cleP)));
  fenetre(`<h2>Décompte ${h(r.bien.nom.split(" – ")[0])}</h2>
    <div class="formulaire"><div class="deux"><div><label>Du</label><input type="date" id="dDd" value="${d.dd}"></div><div><label>Au</label><input type="date" id="dDf" value="${d.df}"></div></div>
    <label>Répartition</label><select id="dMode"><option value="proprietaire"${d.mode === "proprietaire" ? " selected" : ""}>Par chambre, au prorata des jours (chambre vide = à ma charge)</option><option value="occupants"${d.mode === "occupants" ? " selected" : ""}>Entre les occupants, au prorata des jours</option></select></div>
    ${oublis.length ? `<div class="avis"><b>Décompte incomplet</b><br>Il manque : ${h(oublis.map(([k]) => k.toLowerCase()).join(", "))}, environ ${eur(Math.round(manque))} pour la période d'après le dernier décompte reçu. Encode ces factures avant d'envoyer un courrier, sinon les soldes sont trop bas.</div>` : ""}
    ${deja.length ? `<div class="avis"><b>Période déjà réclamée</b><br>${h(deja.map((o) => o.nom).join(", "))} : le décompte de cette période est déjà dans ses sommes dues.</div>` : ""}
    <h3>Frais du logement</h3><p class="gris petit" style="margin-top:-4px">${r.joursPeriode} jours, ${r.nbChambres} chambres. Montants pris dans les paiements : compare-les avec les factures annuelles avant d'envoyer.</p>
    ${postes.length ? barres(postes.sort((x, y) => y[1] - x[1]).map(([p, m]) => ({ nom: p, v: m, texte: eur(m) }))) + `<div class="ligne" style="margin-top:12px"><b>Total</b><b>${eur(r.totalFactures)}</b></div>` : `<p class="neg">Aucune facture récupérable sur cette période. Ajoute les factures (onglet Charges) ou une règle de reconnaissance.</p>`}
    <h3>Par locataire</h3>
    ${r.occupants.map((o, i) => `<div class="dec"><div class="ligne"><b>${h(o.nom)}</b><span id="dSolde${i}"></span></div><div class="gris petit">${dateFr(o.debut)} → ${dateFr(o.fin)} · ${o.jours} jours</div>
      <dl class="detail"><dt>Sa part des charges</dt><dd>${eur(o.charges)}</dd><dt><label for="dProv${i}" style="margin:0">Provisions dues</label></dt><dd><input type="text" inputmode="decimal" autocomplete="off" class="montant" id="dProv${i}" value="${enSaisie((d.provisions?.[o.nom] ?? o.provisions).toFixed(2))}"></dd></dl>
      <div class="boutons"><button class="btn petit" data-d="lettre" data-i="${i}">Courrier</button><button class="btn petit" data-d="dette" data-i="${i}">Ajouter à ses sommes dues</button></div></div>`).join("")}
    <p class="gris petit">À ta charge (chambres vides) : ${eur(r.chargeProprietaire)}. Les provisions sont calculées depuis les baux (110 €/mois au prorata) : corrige-les si besoin avant le courrier.</p>
    <div class="actions"><button class="btn" onclick="fermer()">Fermer</button></div>`);
  const majSoldes = () => r.occupants.forEach((o, i) => { const p = nombre($("#dProv" + i).value) || 0; const s = r2(o.charges - p); $("#dSolde" + i).innerHTML = `<span class="badge ${oublis.length ? "gris" : s > 0 ? "rouge" : "vert"}">${oublis.length ? "provisoire · " : ""}${s > 0 ? `doit ${eur(s)}` : s < 0 ? `à rembourser ${eur(-s)}` : "en ordre"}</span>`; (d.provisions = d.provisions || {})[o.nom] = p; });
  majSoldes();
  r.occupants.forEach((o, i) => ($("#dProv" + i).oninput = majSoldes));
  const relancer = () => { S.decompte = { ...d, dd: $("#dDd").value, df: $("#dDf").value, mode: $("#dMode").value }; vueDecompte(); };
  $("#dDd").onchange = relancer; $("#dDf").onchange = relancer; $("#dMode").onchange = relancer;
  $("#fenetre").querySelectorAll("[data-d]").forEach((b) => (b.onclick = () => {
    if (oublis.length) return alert(`Décompte incomplet : il manque ${oublis.map(([k]) => k.toLowerCase()).join(", ")} (environ ${eur(Math.round(manque))}). Encode d'abord ces montants (onglet Charges → ajouter une facture), sinon le solde serait faux.`);
    const o = r.occupants[+b.dataset.i]; const prov = d.provisions[o.nom] ?? o.provisions; const solde = r2(o.charges - prov);
    if (b.dataset.d === "lettre") {
      const L = { ...window.D.locataires[o.nom] };
      const lim = ajoutJours(S.res.AUJ, 14);
      window.Courriers.ouvrir("Décompte de charges – " + o.nom, window.Courriers.lettreDecompte(L, { dd: d.dd, df: d.df, postes: o.postes, provisions: prov, lim, mode: d.mode }));
      noterEvenement(o.nom, "Courrier", `Décompte de charges ${dateFr(d.dd)} – ${dateFr(d.df)} préparé (solde ${eur(solde)})`);
    } else {
      if (deja.includes(o)) { toast("Déjà réclamé pour cette période."); return; }
      if (solde <= 0) { toast("Pas de solde à réclamer (remboursement à faire)."); return; }
      const liste = [...(S.cfg.baux[o.nom].dettes_extra || []), { libelle: `Régularisation charges ${dateFr(d.dd)} – ${dateFr(d.df)}`, montant: solde, echeance: ajoutJours(S.res.AUJ, 14) }];
      modifier([{ action: "definir", chemin: ["baux", o.nom, "dettes_extra"], valeur: liste }], `Régul. charges ${o.nom} ${eur(solde)}`);
      toast(`Ajouté aux sommes dues de ${o.nom}`);
    }
  }));
}

// ---------- Biens ----------
function jaugeRendement(b) {
  const r = b.rendementBrut; if (r == null || !isFinite(r) || r <= 0) return "";
  const obj = 0.10, max = 0.15, w = Math.min(100, (r / max) * 100), c = r >= obj ? "var(--vert)" : "var(--donnee)";
  return `<div class="jauge"><div class="ligne petit"><span class="gris">Rendement ${b.rendementPrevu ? "prévu" : "brut"} · objectif 10 %</span><b>${pct(r)}</b></div><div class="barre"><span style="width:${w.toFixed(1)}%;background:${c}"></span><i class="cible" style="left:${(obj / max * 100).toFixed(1)}%"></i></div></div>`;
}
function illuBien(b, i) {
  const c = "#8b8f9a", t = (b.type || b.nom || "").toLowerCase();
  const immeuble = /coloc|immeuble|appart/.test(t);
  const fen = (x, y) => `<rect x="${x}" y="${y}" width="9" height="9" rx="1.5" fill="${c}" opacity=".85" class="fenetre"/>`;
  const corps = immeuble
    ? `<rect x="22" y="14" width="46" height="56" rx="4" fill="#1b2030" stroke="${c}" stroke-opacity=".5"/>${[22, 36, 50].map((y) => fen(30, y) + fen(49, y)).join("")}<rect x="40" y="58" width="10" height="12" rx="1.5" fill="${c}"/>`
    : `<path d="M16 38 45 14l29 24" fill="none" stroke="${c}" stroke-width="3" stroke-linejoin="round"/><rect x="22" y="36" width="46" height="34" rx="3" fill="#1b2030" stroke="${c}" stroke-opacity=".5"/>${fen(30, 44)}${fen(51, 44)}<rect x="40" y="56" width="10" height="14" rx="1.5" fill="${c}"/>`;
  return `<svg class="illu-bien" viewBox="0 0 90 76" aria-hidden="true"><ellipse cx="45" cy="71" rx="34" ry="3" fill="rgba(0,0,0,.35)"/>${corps}</svg>`;
}
// Ce que les biens à louer laissent chaque mois : aujourd'hui, tout loué, puis quand les crédits passent à plein
const signe = (v) => (v > 0 ? "+" : "") + eur(Math.round(v));
function carteTenue(T) {
  const f = T.etapes.at(-1), quand = (d) => (d ? `${nomMois(d.slice(0, 7))}` : "");
  const verdict = f.reste < 0 ? `Non : à partir de ${quand(f.quand)}, il manquera ${eur(Math.round(-f.reste))} par mois.` : f.reste < T.moyen / 2 ? `Oui, mais de justesse à partir de ${quand(f.quand)}.` : "Oui, avec de la marge.";
  return `<p style="margin:4px 0 2px"><b>${verdict}</b></p><p class="gris petit" style="margin:0 0 10px">Par mois, avec environ ${eur(Math.round(T.impot))} d'impôt compté.</p>
  ${bascule(T.etapes.map((e) => ({ nom: e.nom + (e.quand ? " · " + quand(e.quand) : ""), v: e.reste, texte: signe(e.reste) })))}
  <h4 style="margin:14px 0 6px">Si un loyer manque${f.quand ? " après " + quand(f.quand) : ""}</h4>
  ${bascule(T.chocs.map((c) => ({ nom: c.nom, v: c.v, texte: signe(c.v) })))}
  ${T.pistes.length ? `<h4 style="margin:14px 0 6px">Pour retrouver de la marge</h4>${T.pistes.map((x) => `<div class="ligne petit" style="padding:5px 0"><span>${h(x.nom)}</span><b class="pos">${signe(x.v)}</b></div>`).join("")}
  <p class="gris petit" style="margin:4px 0 0">Au fil des changements de locataires ; les charges se réclament aussi au décompte annuel. Ensemble : <b>${signe(T.avecPistes)} / mois</b>.${T.reserve ? ` D'ici ${quand(f.quand)}, tout loué, les biens peuvent laisser environ ${eur(Math.round(T.reserve / 100) * 100)} au total, avant les gros travaux.` : ""}</p>` : ""}
  ${bloc("tenue-calcul", "Comment c’est calculé", "", `<dl class="detail"><dt>Loyers et charges reçus</dt><dd>${eur(Math.round(f.loyers))}</dd><dt>Crédits</dt><dd>− ${eur(Math.round(f.credits))}</dd><dt>Frais et précompte</dt><dd>− ${eur(Math.round(f.frais))}</dd><dt>Impôt sur les biens loués</dt><dd>− ${eur(Math.round(f.impot))}</dd><dt><b>Reste par mois</b></dt><dd><b>${signe(f.reste)}</b></dd></dl><p class="gris petit">${T.etapes.length > 1 ? `Montants pour « ${h(f.nom)} ». ` : ""}Par prudence : loyers et frais d'aujourd'hui, sans hausse.${(() => { const L = S.cfg.biens.filter((b) => !b.bail).flatMap((b) => b.location?.frais_loue || []); return L.length ? ` En plus, une fois loué : ${h(L.map((x) => `${x.quoi.split(" (")[0].toLowerCase()} ${eur(Math.round(x.mensuel))}`).join(", "))} par mois.` : ""; })()} Impôt estimé, hors taxe communale. Travaux, toiture et maison familiale non compris.${T.partFrais && S.cfg.capacite?.part_frais_loyer ? ` Frais et impôt prennent ${Math.round(100 * T.partFrais)} % des loyers hors charges ; les analyses d'achat de Thomas comptent ${Math.round(100 * S.cfg.capacite.part_frais_loyer)} %.` : ""}${T.retard ? ` « Aujourd'hui » ne compte pas le loyer en retard (${eur(Math.round(T.retard))}).` : ""}</p>`, { simple: true })}`;
}
// Ce qu'il restera à rembourser, année par année, et les dates où les mensualités changent
function avenirCredits() {
  const E = echeancierCredits(S.res), J = progression(S.res).jalons; if (E.length < 3) return "";
  return `${colonnes(E.map((x) => ({ lettre: x.an % 5 === 0 ? "’" + String(x.an).slice(2) : "", v: x.reste, texte: x.reste ? `fin ${x.an} : ${eur(Math.round(x.reste))}` : `${x.an} : tout est remboursé` })), { titre: "Reste à rembourser", choisi: 0 })}
  ${J.length ? `<div class="prevu dates">${J.slice(0, 6).map((j) => `<div><time>${MOIS_C[+j.date.slice(5, 7) - 1]} ${j.date.slice(0, 4)}</time><span>${h(j.texte)}</span></div>`).join("")}${E.at(-1).reste ? "" : `<div><time>${E.at(-1).an}</time><span>Dernier crédit remboursé</span></div>`}</div>` : ""}
  <p class="gris petit" style="margin:4px 0 14px">Estimation au rythme actuel, crédit travaux entièrement versé.</p>`;
}
function resumeCredits() {
  const L = S.res.biens.flatMap((b) => b.credits.filter((c) => c.montant_initial > 0 && c.capital_restant != null).map((c) => ({ b, c })));
  if (!L.length) return "";
  const base = (c) => (c.enDiffere ? Math.min(c.capital_restant, c.montant_initial) : c.montant_initial), aVerser = L.reduce((t, x) => t + (x.c.enDiffere ? Math.max(0, x.c.montant_initial - x.c.capital_restant) : 0), 0);
  const ini = L.reduce((t, x) => t + base(x.c), 0), rest = L.reduce((t, x) => t + x.c.capital_restant, 0), p = Math.max(0, Math.round(100 * (1 - rest / ini)));
  return `<div><div class="ligne"><b>${p} % remboursé</b></div>
    <div class="gris petit">${eur(ini - rest)} remboursés sur ${eur(ini)} empruntés · reste ${eur(rest)}${aVerser > 0 ? ` · encore ${eur(aVerser)} de crédit travaux à recevoir` : ""}</div>
    <div class="barre" style="margin:8px 0 12px;height:9px"><span style="width:${p}%"></span></div>
    ${avenirCredits()}
    ${L.map(({ b, c }) => { const q = c.enDiffere ? 0 : Math.max(0, Math.min(100, Math.round(100 * (1 - c.capital_restant / c.montant_initial)))); return `<div class="cred"><div class="ligne petit"><span>${h(b.nom.split(" – ")[0])} · ${h(c.nom)}</span><b>${c.enDiffere || (c.mensualite_pleine && q === 0) ? "différé" : q + " %"}</b></div><div class="barre"><span style="width:${q}%"></span></div><div class="gris petit">${c.enDiffere && c.capital_restant < c.montant_initial ? `Versé ${eur(c.capital_restant)} sur ${eur(c.montant_initial)}` : `Reste ${eur(c.capital_restant)}`}${c.mensualite_pleine && c.mensualite_pleine > (c.mensualite || 0) ? ` · intérêts seuls (${eur(c.mensualite)}/mois), puis ~${eur(c.mensualite_pleine)}/mois` : ""}${c.fin ? ` · fini en ${String(c.fin).slice(0, 4)}` : ""}${c.taux ? ` · ${String(c.taux).replace(".", ",")} %` : ""}</div></div>`; }).join("")}</div>`;
}
function cartePatrimoine() {
  const P = progression(S.res), arr = (n) => Math.round(n / 100) * 100;
  if (!P.principalMois && !P.leviers.length) return "";
  return `<div>
    ${P.principalMois ? `<div class="gros moyen" style="margin-top:4px">${eur(arr(P.dans12))}</div><div class="gris petit">patrimoine net dans 12 mois, <span class="pos">+${eur(arr(P.gain12))}</span> grâce aux crédits remboursés</div>` : ""}
    <div class="menu-l"><button data-a="patrimoineAvenir"><b>À quand le million ?<small>ton patrimoine dans le temps, selon le rythme d'achat</small></b></button></div>
    ${P.leviers.length ? `<h4 style="margin:18px 0 0">Ce qui rapporterait le plus</h4><div class="menu-l sans leviers">${P.leviers.map((l) => { const [, titre, suite] = l.texte.match(/^(.+?) : ([\s\S]+)$/) || [0, l.texte, ""]; return `<div class="fixe"><b>${h(titre)}<small>${h(suite.charAt(0).toUpperCase() + suite.slice(1))}</small></b><strong class="pos">+ ${eur(Math.round(l.gainAn))}<small>${l.uneFois ? "une fois" : "par an"}</small></strong></div>`; }).join("")}</div>` : ""}
    <p class="gris petit" style="margin:10px 0 0">Estimations : valeurs des biens inchangées, crédits amortis au rythme actuel à partir du dernier relevé. Pas un conseil d'investissement.</p></div>`;
}
// En tête des biens : ce qui est à toi et ce qui est encore à la banque
function tetePatrimoine(biens) {
  const v = biens.reduce((t, b) => t + (b.valeur || 0), 0), d = biens.reduce((t, b) => t + (b.capital || 0), 0);
  if (!(v > 0)) return "";
  const p = Math.max(0, Math.min(100, 100 * (v - d) / v));
  return `<div class="carte"><small class="gris">Valeur de tes biens</small><div class="gros moyen">${eur(Math.round(v))}</div>
  <div class="alloc" style="margin-top:12px"><span style="width:${p.toFixed(1)}%;background:var(--vert)"></span><span style="width:${(100 - p).toFixed(1)}%;background:#4a5064"></span></div>
  <div class="ligne petit" style="margin-top:8px"><span><b>${eur(Math.round(v - d))}</b> <span class="gris">à toi · ${Math.round(p)} %</span></span><span class="n"><b>${eur(Math.round(d))}</b> <span class="gris">à la banque</span></span></div></div>`;
}
function vueBiens() {
  const P = progression(S.res), cap = S.res.biens.reduce((t, b) => t + (b.capital || 0), 0);
  const k = (titre, valeur, cls = "", sous = "") => `<div><small>${titre}</small><strong class="${cls}">${valeur}</strong>${sous ? `<small>${sous}</small>` : ""}</div>`;
  const d = (titre, valeur, cls = "") => `<dt>${titre}</dt><dd class="${cls}">${valeur}</dd>`;
  return tetePatrimoine(S.res.biens) + `<div class="biens">` + S.res.biens.map((b, i) => { const part = b.valeur > 0 ? Math.max(0, Math.min(100, Math.round(100 * (b.valeur - (b.capital || 0)) / b.valeur))) : null, aLouer = b.chambres.length || b.loyer_prevu, c = b.chantier;
    return `<div class="carte">
    <div class="bien-tete">${illuBien(b, i)}<div style="flex:1;min-width:0"><div class="ligne" style="flex-wrap:nowrap;align-items:flex-start"><h2 style="margin:0">${h(b.nom)}</h2><button class="btn petit" data-a="modifierBien" data-x="${i}" aria-label="Modifier" style="flex:0 0 auto">✎</button></div>
    <div class="gris petit">${h(b.type || "")}</div>
    ${part != null ? `<div class="part"><div class="ligne petit"><span class="gris">Part à toi</span><b>${part} %</b></div><div class="barre"><span style="width:${part}%"></span></div></div>` : ""}${jaugeRendement(b)}</div></div>
    <div class="kpis trois">${k("Valeur", eur(Math.round(b.valeur)))}${k("Reste dû", eur(Math.round(b.capital || 0)))}${aLouer ? k("Laisse par mois", signe(b.cashflow - loyerAbsent(S.res, b)), b.cashflow - loyerAbsent(S.res, b) >= 0 ? "pos" : "neg") : k("Crédits / mois", eur(Math.round(b.totalCredits)))}</div>
    ${bloc("chiffres-" + b.id, "Tous les chiffres", b.loue ? eur(Math.round(b.loyerAttendu)) + " de loyers" : b.loyer_prevu ? "loyer prévu " + eur(b.loyer_prevu) : "", `<dl class="detail">
      ${b.loue ? d("Loyers attendus / mois", eur(b.loyerAttendu)) + d("Reçus sur 12 mois", eur(Math.round(b.recu12))) : b.loyer_prevu ? d("Loyer prévu / mois", eur(b.loyer_prevu)) : ""}${aLouer ? d("Crédits / mois", eur(Math.round(b.totalCredits))) : ""}${b.charges ? d(b.chargesReelles != null ? "Frais réels / mois" : "Charges estimées / mois", eur(Math.round(b.charges))) : ""}${b.factures12 ? d("Factures sur 12 mois", eur(Math.round(b.factures12))) : ""}
      ${b.coutTotal ? d("Coût total, frais et travaux compris", eur(Math.round(b.coutTotal))) + (b.coutPrevu > b.coutTotal ? d("Coût une fois les travaux finis", eur(Math.round(b.coutPrevu))) : "") + d("Plus-value", eur(Math.round(b.plusValue)), b.plusValue >= 0 ? "pos" : "neg") : ""}</dl>
      ${b.valeurSource ? `<p class="gris petit">Valeur : ${h(b.valeurSource)}${b.expertise?.apres_travaux && b.valeur < b.expertise.apres_travaux ? `. Une fois rénové : ${eur(b.expertise.apres_travaux)}` : ""}</p>` : ""}
      ${b.adresse ? `<p class="gris petit">${h(b.adresse.join(", "))}</p>` : ""}${b.achat && b.achat.note ? `<p class="gris petit">Achat : ${h(b.achat.note)}</p>` : ""}${b.charges_note && b.chargesReelles == null ? `<p class="gris petit">${h(b.charges_note)}</p>` : ""}`)}
    ${c ? bloc("chantier-" + b.id, "Chantier", c.resteBudget - c.aFaire >= 0 ? "reste " + eur(Math.round(c.resteBudget - c.aFaire)) : `<span class="neg">dépassera de ${eur(Math.round(c.aFaire - c.resteBudget))}</span>`, blocChantier(c)) : ""}
    ${bloc("credits-" + b.id, b.credits.length > 1 ? "Crédits · " + b.credits.length : "Crédits", eur(Math.round(b.totalCredits)) + " / mois", `${b.credits.map((x, j) => `<div class="rang"><div><b>${h(x.nom)}</b><div class="gris petit">Reste ${eur(x.capital_restant)}${x.enDiffere ? ` · différé jusqu'au ${dateFr(x.interets_seuls_jusquau)}` : x.capitalEstime ? ` · estimé (relevé du ${dateFr(x.capital_au)})` : ""}${x.dernier ? ` · débit du ${dateFr(x.dernier.date)}` : ""}${x.note ? "<br>" + h(x.note) : ""}</div></div><span class="n"><b>${eur(x.mensuel)}</b> <button class="btn petit" data-a="modifierCredit" data-x="${i}:${j}" aria-label="Modifier">✎</button></span></div>`).join("")}
      <div class="boutons"><button class="btn petit" data-a="ajouterCredit" data-x="${i}">+ Crédit</button></div>`)}
    ${b.chambres.length || b.type?.toLowerCase().includes("coloc") ? bloc("chambres-" + b.id, "Chambres", `${b.chambres.filter((x) => x.bail).length} / ${b.chambres.length} louées`, `${b.chambres.map((x) => `<div class="rang"><span>${h(x.nom)}</span>${x.bail ? `<a href="#" data-a="voirLoc" data-x="${h(x.bail.nom)}">${h(x.bail.nom)}</a>` : '<span class="badge orange">libre</span>'}</div>`).join("")}<div class="boutons"><button class="btn petit" data-a="ajouterChambre" data-x="${i}">+ Chambre</button></div>`) : ""}
    ${bloc("travaux-" + b.id, "Travaux", b.totalTravaux ? eur(Math.round(b.totalTravaux)) : "aucun", `${travauxBien(b.id)}<div class="boutons"><button class="btn petit" data-a="ajouterTravaux" data-x="${b.id}">+ Travaux</button></div>`)}
  </div>`; }).join("") + `</div><div class="carte groupe">${P.principalMois || P.leviers.length ? bloc("progression", "Faire progresser le patrimoine", P.principalMois ? `<span class="pos">+${eur(Math.round(P.principalMois))} / mois</span>` : "", cartePatrimoine()) : ""}${(() => { const T = tenueProjet(S.res); if (!T || T.etapes.length < 2) return ""; const f = T.etapes.at(-1); return bloc("tenue", "Le projet tient-il ?", `<span class="${f.reste >= 0 ? "pos" : "neg"}">${signe(f.reste)}/mois${f.quand ? " en " + f.quand.slice(0, 4) : ""}</span>`, carteTenue(T)); })()}${bloc("tes-credits", "Tous tes crédits", "reste " + eur(Math.round(cap)), resumeCredits())}</div>
  <div class="boutons"><button class="btn" data-a="ajouterBien">+ Ajouter un bien</button></div>`;
}
function blocChantier(c) {
  const base = Math.max(c.budget, c.paye + (c.engage || 0), 1), part = (x) => (100 * Math.max(0, x) / base).toFixed(1);
  const E = eur, rond = (x) => E(Math.round(x));
  return `<div class="ligne petit"><span class="gris">Budget travaux</span><b>${rond(c.budget)}</b></div>
  <div class="lim"><div class="alloc" style="margin:8px 0"><span style="width:${part(c.paye)}%;background:var(--donnee)"></span>${c.engage ? `<span style="width:${part(c.engage)}%;background:var(--orange)"></span>` : ""}${c.resteBudget > 0 ? `<span style="flex:1;background:var(--doux)"></span>` : ""}</div>${c.resteBudget < 0 ? `<u style="left:${part(c.budget)}%" title="Budget"></u>` : ""}</div>
  <div class="legende"><span><i style="background:var(--donnee)"></i>Payé · ${rond(c.paye)}</span>${c.engage ? `<span><i style="background:var(--orange)"></i>Commandé, à payer · ${rond(c.engage)}</span>` : ""}<span><i style="background:${c.resteBudget >= 0 ? "#4a5064" : "var(--rouge)"}"></i>${c.resteBudget >= 0 ? "Reste" : "Dépassé de"} · <b class="${c.resteBudget >= 0 ? "pos" : "neg"}">${rond(Math.abs(c.resteBudget))}</b></span></div>${c.aFaire ? `<p class="gris petit">Encore à acheter : ${rond(c.aFaire)} (étapes chiffrées pas encore faites). En tout, environ ${rond(c.paye + c.engage + c.aFaire)} pour un budget de ${rond(c.budget)}.</p>` : ""}
  <dl class="detail"><dt>Versé par la banque</dt><dd>${rond(c.preleve)}</dd><dt>Encore disponible</dt><dd>${rond(c.resteAPrelever)}</dd>${c.resteAPrelever > 0 ? `<dt>Dont travaux prévus à facturer</dt><dd>${rond(c.prelevable)}</dd>` : ""}</dl>
  ${c.aReclamer.map((t) => `<p class="petit"><b>À réclamer avant le ${dateFr(t.avant)}</b> : ${h(t.libelle)}, ${eur(t.montant)}.</p>`).join("")}
  ${c.resteAPrelever > 0 && c.prelever_avant ? bloc("prelever-" + (c.prelever_avant || ""), "Prélever le reste du crédit", "avant le " + dateFr(c.prelever_avant), `<div class="menu-l sans"><div class="fixe"><b>1. Des factures à ton nom<small>Datées de moins de ${c.factures_mois} mois. Un devis ou du cash sans facture ne compte pas.</small></b></div><div class="fixe"><b>2. Au moins ${eur(c.minimum)} à la fois<small>Regrouper plusieurs factures si besoin.</small></b></div><div class="fixe"><b>3. Payée ou non, au choix<small>Pas encore payée : la banque paie directement l'entreprise. Déjà payée : joindre la preuve de paiement, elle rembourse.</small></b></div><div class="fixe"><b>4. Le formulaire signé, envoyé au courtier<small>Compter ${h(c.delai)}.</small></b></div></div><p class="gris petit">Acceptés : châssis, sols, cuisine équipée, portes, nettoyage de chantier, contrôle électrique, PEB. Refusés : meubles, outils achetés. Peinture : à demander au courtier. La part non prélevée le ${dateFr(c.prelever_avant)} est annulée, sans dette.${c.louable_avant ? ` Le bien doit être fini et louable avant le ${dateFr(c.louable_avant)}.` : ""}</p>`, { simple: true }) : ""}
  
  <p class="gris petit">Déjà payé = les travaux notés « Payé » ci-dessous (${eur(c.cash)} en cash, sans facture). Versé par la banque : ${c.versements.map((v) => `${eur(v.montant)} le ${dateFr(v.date)}`).join(", ") || "rien pour l’instant"}.${c.note ? " " + h(c.note) : ""}</p>`;
}
function travauxBien(id) {
  const t = S.cfg.travaux.filter((x) => x.bien === id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const f = S.res.factures.filter((x) => x.bien === id && x.poste === "Travaux");
  if (!t.length && !f.length) return `<p class="gris">Aucun travail noté.</p>`;
  // Par entreprise : le nom sans la parenthèse (n° de facture, société)
  const nomE = (x) => String(x || "").split(" (")[0].trim() || "Sans entreprise", E = {};
  for (const x of t) { const e = (E[nomE(x.fournisseur)] = E[nomE(x.fournisseur)] || { v: 0, du: 0, n: 0 }); e.v += +x.montant || 0; e.n++; if (x.statut !== "Payé") e.du += +x.montant || 0; }
  for (const x of f) { const k = nomE(x.fournisseur || x.libelle).replace(/ facture$/i, ""), e = (E[k] = E[k] || { v: 0, du: 0, n: 0 }); e.v += +x.montant || 0; e.n++; }
  const L = Object.entries(E).sort((x, y) => y[1].v - x[1].v);
  const lignes = [...t.map((x) => ({ date: x.date || "", html: `<button data-a="modifierTravaux" data-x="${h(x.id)}"><b>${h(x.libelle)}<small>${h([x.fournisseur ? nomE(x.fournisseur) : "", x.date ? dateFr(x.date) : ""].filter(Boolean).join(" · "))}</small></b>${x.statut && x.statut !== "Payé" ? `<span class="badge ${x.statut === "Litige" ? "rouge" : "orange"}">${h(x.statut.toLowerCase())}</span>` : ""}<strong>${eur(Math.round(x.montant || 0))}</strong></button>` })),
    ...f.map((x) => ({ date: x.date, html: `<div class="fixe"><b>${h(x.libelle)}<small>${dateFr(x.date)} · reconnu dans tes comptes</small></b><strong>${eur(Math.round(x.montant))}</strong></div>` }))].sort((x, y) => y.date.localeCompare(x.date)).map((x) => x.html);
  return `${L.length > 1 ? barres(L.slice(0, 6).map(([nom, e]) => ({ nom, v: e.v, texte: eur(Math.round(e.v)), sous: e.n > 1 ? pluriel(e.n, "ligne") : "", droite: e.du > 0 ? "dont " + eur(Math.round(e.du)) + " à payer" : "" }))) + `<h4 style="margin:18px 0 0">Les derniers</h4>` : ""}
  <div class="menu-l sans">${lignes.slice(0, 4).join("")}</div>${lignes.length > 4 ? bloc("travaux-suite-" + id, `Voir les ${lignes.length - 4} autres`, "", `<div class="menu-l sans">${lignes.slice(4).join("")}</div>`, { simple: true }) : ""}`;
}

// ---------- Suivi ----------
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
// Rappel d'un paiement : montant et nom à retrouver en banque (facultatif)
const champsPaiement = (p) => [{ id: "pMontant", label: "Montant à payer (facultatif)", type: "number", valeur: p?.montant }, { id: "pQui", label: "À qui ? (nom vu en banque)", valeur: p?.cherche }];
const avecPaiement = ({ pMontant, pQui, ...v }, p) => (pMontant === undefined && pQui === undefined && p ? v : { ...v, paiement: +pMontant > 0 && pQui ? { ...p, montant: +pMontant, cherche: pQui } : undefined });
function ligneEvenement(e, avecNom = true) {
  const retard = e.rappel && !e.fait && e.rappel < aujourdhui();
  if (e.rappel && !e.fait) { // un rappel : sa date en grand, son titre sur une ligne ; le détail et les boutons au toucher
    const vu = S.res?.paiementsVus?.[e.id], n = joursEntre(aujourdhui(), e.rappel), c = titreRappel(e, S.cfg.evenements), modif = `<button class="btn petit" data-a="modifierEvenement" data-x="${h(e.id)}" aria-label="Modifier">✎</button>`, fait = `<button class="btn petit" data-a="faitEvenement" data-x="${h(e.id)}">✓ ${vu ? "Oui, marquer fait" : "Fait"}</button>`, d = new Date(e.rappel + "T12:00:00Z");
    return `<div class="rap"><div class="rap-j${n < 0 ? " retard" : n <= 2 ? " tot" : ""}"><b>${d.getUTCDate()}</b><small>${["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"][d.getUTCMonth()]}</small></div><div class="rap-c">
      <div class="petit ${n < 0 ? "neg" : "gris"}">${n < 0 ? "en retard" : n === 0 ? "aujourd'hui" : n === 1 ? "demain" : n < 45 ? `dans ${n} jours` : dateFr(e.rappel)}${avecNom && e.locataire ? ` · <a href="#" data-a="voirLoc" data-x="${h(e.locataire)}">${h(e.locataire)}</a>` : ""}</div>
      ${ligne1("rap-" + e.id, c, `${c.detail ? `<p>${h(c.detail)}</p>` : ""}<div class="une-b">${vu ? "" : fait}${modif}</div>`)}
      ${vu ? `<div class="petit pos">Paiement vu en banque le ${dateFr(vu.date)} : ${eur(vu.montant)}. Est-ce bien celui-là ?</div><div class="une-b">${fait}</div>` : ""}</div></div>`;
  }
  return `<div class="ev${e.rappel && !e.fait ? " attend" : ""}${retard ? " retard" : ""}"><span class="ev-point"></span><div class="ev-corps">
    <div class="ev-tete"><span class="gris petit">${dateFr(e.date)}</span><span class="badge gris">${h(e.type || "Note")}</span>${avecNom && e.locataire ? `<a href="#" data-a="voirLoc" data-x="${h(e.locataire)}">${h(e.locataire)}</a>` : ""}</div>
    <div class="ev-texte" tabindex="0">${h(e.texte)}</div>
    <div class="ev-pied">${e.rappel ? `<span class="petit ${e.fait ? "gris" : retard ? "neg" : "orange-t"}">⏰ Rappel ${dateFr(e.rappel)}${e.fait ? " · fait" : retard ? " · en retard" : ""}</span>` : "<span></span>"}<span>${e.rappel && !e.fait ? `<button class="btn petit" data-a="faitEvenement" data-x="${h(e.id)}">✓ Fait</button>` : ""}<button class="btn petit" data-a="modifierEvenement" data-x="${h(e.id)}" aria-label="Modifier">✎</button></span></div>
  </div></div>`;
}
function vueSuivi() {
  const ev = [...S.cfg.evenements].sort((a, b) => b.date.localeCompare(a.date));
  const rappels = ev.filter((e) => e.rappel && !e.fait && !inutile(e, S.cfg, S.res.baux, S.res.AUJ)).sort((a, b) => a.rappel.localeCompare(b.rappel));
  return `<div class="ligne titre"><h2>Rappels à venir</h2><button class="btn principal petit" data-a="ajouterEvenement">+ Noter</button></div>
  <div class="carte">${rappels.length ? `<div class="tl">${rappels.slice(0, 3).map((e) => ligneEvenement(e)).join("")}</div>${rappels.length > 3 ? bloc("rappels-suite", rappels.length === 4 ? "Voir le dernier" : `Voir les ${rappels.length - 3} suivants`, "", `<div class="tl">${rappels.slice(3).map((e) => ligneEvenement(e)).join("")}</div>`, { simple: true }) : ""}` : `<p class="gris">Aucun rappel. Note un appel, une visite ou une chose à faire, avec une date de rappel : elle apparaîtra dans « À faire » et dans l'e-mail du matin.</p>`}</div>
  <div class="carte groupe">${blocDocuments("")}</div>
  ${(() => { const p = ev.filter((e) => !e.rappel || e.fait || inutile(e, S.cfg, S.res.baux, S.res.AUJ)); return `<div class="carte groupe">${bloc("historique", "Historique", pluriel(p.length, "note"), p.length ? `<div class="tl">${p.slice(0, 150).map((e) => ligneEvenement(e)).join("")}</div>` : `<p class="gris">Rien de noté pour l'instant.</p>`)}</div>`; })()}`;
}

// ---------- Réglages ----------
function vueReglages() {
  const b = S.cfg.bailleur, a = S.cfg.alertes;
  const ligne = (n, v) => `<dt>${n}</dt><dd>${h(v)}</dd>`;
  return `<div class="carte groupe">
  ${bloc("reg-bailleur", "Bailleur", "en-tête des courriers", `<dl class="detail">${ligne("Noms", b.noms)}${ligne("Adresse", b.adresse.join(", "))}${ligne("Téléphone", b.telephone)}${ligne("E-mail", b.email)}${ligne("Compte des loyers", b.compte_loyers)}</dl><div class="boutons"><button class="btn" data-a="modifierBailleur">Modifier</button></div>`)}
  ${bloc("reg-alertes", "Alertes", "loyer en retard après le " + a.jour_limite_loyer, `<dl class="detail">${ligne("Envoyées à", a.email)}${ligne("Loyer en retard après le", a.jour_limite_loyer + " du mois")}${ligne("Fin de bail signalée", a.jours_avant_fin_bail + " jours avant")}${ligne("Échéances et rappels", a.jours_avant_echeance + " jours avant")}</dl><div class="boutons"><button class="btn" data-a="modifierAlertes">Modifier</button></div>`)}
  ${reglageNotifs()}
  ${bloc("reg-appareil", "Cet appareil", localStorage.getItem(CLE.code) ? "code retenu" : "code demandé", `<p class="gris">Tes données sont chiffrées et s'ouvrent avec ton code. ${localStorage.getItem(CLE.code) ? "Il est retenu sur cet appareil." : "Il est demandé à chaque ouverture."}</p><div class="boutons">${localStorage.getItem(CLE.code) ? `<button class="btn" data-a="oublierCode">Ne plus retenir le code</button>` : ""}<button class="btn danger" data-a="oublierAppareil">Déconnecter cet appareil</button></div>`)}
  </div>
  <div class="boutons"><button class="btn" data-a="recharger">Actualiser les données</button></div>
  <p class="gris petit">Les chiffres viennent du PC, en lecture seule : aucun paiement n'est possible ici. Tes modifications y arrivent dans les 30 minutes quand il est allumé.</p>`;
}

// ---------- Actions ----------
function noterEvenement(locataire, type, texte) {
  modifier([{ action: "ajouter", chemin: ["evenements"], valeur: { id: nouvelId(), date: aujourdhui(), locataire, type, texte } }], `${type} ${locataire || ""}`);
}
window.apresCourrier = (type, nom, details) => {
  const texte = `Courrier préparé : ${type}${details ? " (" + details + ")" : ""}`;
  // déjà noté aujourd'hui (courrier rouvert ou imprimé deux fois) : rien à ajouter
  if ((S.cfg.evenements || []).some((e) => e.date === aujourdhui() && e.locataire === nom && (e.texte === texte || e.texte === `${type} préparé${details ? " (" + details + ")" : ""}`))) return;
  const ev = { action: "ajouter", chemin: ["evenements"], valeur: { id: nouvelId(), date: aujourdhui(), locataire: nom, type: "Courrier", texte } };
  const m = (type === "Proposition de renouvellement" || type === "Demande de documents") && /avant le (\d\d)\/(\d\d)\/(\d{4})/.exec(details || "");
  // La secrétaire suit la réponse du locataire (par e-mail) et relance à la date demandée
  const suivi = m ? [{ action: "ajouter", chemin: ["suivis"], valeur: { id: nouvelId(), a: nom, objet: type === "Demande de documents" ? "Documents demandés – réponse par e-mail" : "Renouvellement du bail – réponse par e-mail", date_envoi: aujourdhui(), relance: `${m[3]}-${m[2]}-${m[1]}`, statut: "attente" } }] : [];
  modifier([ev, ...suivi], `Courrier ${nom || ""}`);
};
window.ouvrirDecompteAppli = (nom) => { const bien = bienDeChambre(S.cfg.baux[nom]?.chambre); S.filtreCharges = bien?.id; aller("charges"); ACTIONS.preparerDecompte(); };

function champsBail(bl = {}, nouveau = false, chambre) {
  return [
    ...(nouveau ? [{ id: "nom", label: "Prénom et nom", requis: true, valeur: bl.nom }] : [{ id: "nom", label: "Prénom et nom", valeur: S.fiche, aide: "Changer le nom ici renomme le locataire partout." }]),
    { id: "chambre", label: "Chambre ou logement", type: "select", options: toutesChambres(), valeur: bl.chambre || chambre },
    { id: "civilite", label: "Civilité", type: "select", options: ["Monsieur", "Madame"], valeur: bl.civilite || "Monsieur" },
    { id: "nom_courrier", label: "Nom sur les courriers", valeur: bl.nom_courrier, aide: "Ex. Jean DUPONT" },
    { id: "debut", label: "Début du bail", type: "date", valeur: bl.debut, requis: true },
    { id: "fin", label: "Fin du bail", type: "date", valeur: bl.fin },
    { id: "date_signature", label: "Date de signature", type: "date", valeur: bl.date_signature },
    ...(nouveau ? [] : [{ id: "conge_envoye", label: "Congé envoyé par toi le", type: "date", valeur: bl.conge_envoye, aide: "Date du recommandé. Vide = pas de congé : le bail continue après sa date de fin." },
      { id: "conge_locataire", label: "Congé reçu du locataire le", type: "date", valeur: bl.conge_locataire, aide: "S'il t'annonce son départ. Vérifie aussi la date de fin du bail." }]),
    ...(nouveau ? [
      { id: "loyer_base", label: "Loyer (hors charges)", type: "number", requis: true, valeur: bl.loyer_base },
      { id: "supplement", label: "Supplément (balcon…)", type: "number", valeur: 0 },
      { id: "provision_charges", label: "Provision de charges", type: "number", valeur: bl.provision_charges ?? chambresARelouer(S).find((c) => c.cle === chambre)?.charges ?? 110 },
    ] : [{ id: "provision_charges", label: "Provision de charges (pour les décomptes)", type: "number", valeur: bl.provision_charges }]),
    { id: "caution", label: "Caution", type: "number", valeur: bl.caution },
    { id: "telephone", label: "Téléphone", type: "tel", valeur: bl.telephone },
    { id: "email", label: "E-mail", type: "email", valeur: bl.email },
    { id: "cherche", label: "Reconnaître ses virements par", valeur: bl.cherche, aide: "Morceau du nom tel qu'il apparaît sur le virement (sans accents). Laisse vide pour utiliser son nom." },
    { id: "statut", label: "Remarque", type: "textarea", valeur: bl.statut },
    { id: "fin_a_confirmer", label: "Date de fin à confirmer", type: "case", valeur: bl.fin_a_confirmer },
  ];
}

const ACTIONS = {
  recharger: () => charger().catch((e) => toast(e.message)),
  voirLoc: (nom) => aller("locataires", nom),
  retourLoc: () => aller("locataires"),
  courrier: (type) => window.courrier(type, S.fiche),
  filtreCharges: (id) => { S.filtreCharges = id; rendre(); },
  oublierCode: () => { localStorage.removeItem(CLE.code); toast("Le code sera demandé à la prochaine ouverture."); rendre(); },
  oublierAppareil: () => { if (confirm("Effacer la configuration et les données de cet appareil ?")) { Object.values(CLE).forEach((k) => localStorage.removeItem(k)); sessionStorage.clear(); location.reload(); } },

  nouveauLoc: (chambre, _el, deja = {}) => formulaire("Nouveau locataire", champsBail(deja, true, chambre), (v) => {
    if (S.cfg.baux[v.nom]) { toast("Ce nom existe déjà."); return false; }
    if (!v.cherche && String(v.nom).trim().split(/\s+/).length < 2) { toast("Écris le prénom et le nom : ils servent à reconnaître ses virements."); return false; }
    const total = r2((v.loyer_base || 0) + (v.supplement || 0) + (v.provision_charges || 0));
    const bail = { chambre: v.chambre, civilite: v.civilite, nom_courrier: v.nom_courrier || v.nom, debut: v.debut, fin: v.fin || null, date_signature: v.date_signature || null,
      loyer_base: v.loyer_base, supplement: v.supplement || 0, provision_charges: v.provision_charges || 0, caution: v.caution, telephone: v.telephone, email: v.email,
      cherche: v.cherche || sansAccent(v.nom), statut: v.statut, fin_a_confirmer: v.fin_a_confirmer || undefined,
      chambre_courrier: (bienDeChambre(v.chambre)?.chambres || []).find((c) => c.cle === v.chambre)?.nom,
      loyers: [{ depuis: v.debut.slice(0, 7), montant: total }], dettes_extra: [], echeances: [] };
    const iE = S.cfg.biens.findIndex((b) => logementEntier(b) && b.nom === v.chambre), bE = S.cfg.biens[iE], nomE = bE ? bE.nom.split(" – ")[1] || "Logement" : null;
    if (bE) bail.chambre_courrier = nomE.toLowerCase();
    modifier([...(bE ? [{ action: "definir", chemin: ["biens", iE, "chambres"], valeur: [{ nom: nomE, cle: bE.nom }] }, { action: "definir", chemin: ["biens", iE, "type"], valeur: String(bE.type || nomE).replace(/ en rénovation.*$/i, "") }] : []),
      { action: "definir", chemin: ["baux", v.nom], valeur: bail }], `Nouveau locataire ${v.nom}`);
    aller("locataires", v.nom);
  }),
  modifierLoc: () => {
    const nom = S.fiche, bl = S.cfg.baux[nom];
    formulaire("Modifier le bail", champsBail(bl), (v) => {
      const ch = [];
      for (const k of ["chambre", "civilite", "nom_courrier", "debut", "fin", "date_signature", "conge_envoye", "conge_locataire", "provision_charges", "caution", "telephone", "email", "cherche", "statut", "fin_a_confirmer"]) {
        let val = v[k] === "" ? null : v[k];
        if (k === "fin_a_confirmer" && !val) val = undefined;
        if ((bl[k] ?? null) !== (val ?? null)) ch.push({ action: "definir", chemin: ["baux", nom, k], valeur: val });
      }
      if (v.nom && v.nom !== nom) {
        if (S.cfg.baux[v.nom]) { toast("Ce nom existe déjà."); return false; }
        ch.push({ action: "renommer", chemin: ["baux"], de: nom, vers: v.nom });
      }
      if (!ch.length) return;
      modifier(ch, `Bail ${nom} modifié`);
      if (v.nom && v.nom !== nom) S.fiche = v.nom;
      rendre();
    });
  },
  nouveauLoyer: () => {
    const nom = S.fiche, bl = S.cfg.baux[nom];
    formulaire("Changer le loyer", [
      { type: "texte-libre", label: `Loyer actuel : ${eur(S.res.baux.find((b) => b.nom === nom).loyerActuel)} charges comprises. Utilise ceci pour une indexation ou un nouveau montant.` },
      { id: "depuis", label: "À partir du mois", type: "month", valeur: ajoutMois(S.res.AUJ.slice(0, 7), 1), requis: true },
      { id: "loyer_base", label: "Nouveau loyer hors charges", type: "number", valeur: bl.loyer_base, requis: true },
      { id: "supplement", label: "Supplément", type: "number", valeur: bl.supplement || 0 },
      { id: "provision_charges", label: "Provision de charges", type: "number", valeur: bl.provision_charges },
    ], (v) => {
      const total = r2(v.loyer_base + (v.supplement || 0) + (v.provision_charges || 0));
      const loyers = (bl.loyers || []).filter((l) => l.depuis < v.depuis).concat([{ depuis: v.depuis, montant: total }]);
      modifier([
        { action: "definir", chemin: ["baux", nom, "loyers"], valeur: loyers },
        { action: "definir", chemin: ["baux", nom, "loyer_base"], valeur: v.loyer_base },
        { action: "definir", chemin: ["baux", nom, "supplement"], valeur: v.supplement || 0 },
        { action: "definir", chemin: ["baux", nom, "provision_charges"], valeur: v.provision_charges || 0 },
      ], `Loyer ${nom} : ${eur(total)} dès ${v.depuis}`);
    });
  },
  appliquerIndexation: () => {
    const nom = S.fiche, bl = S.cfg.baux[nom], X = S.res.baux.find((b) => b.nom === nom).indexation;
    formulaire("Indexation envoyée", [
      { type: "texte-libre", label: `Le loyer hors charges passe de ${eur(X.base)} à ${eur(X.loyer)}. Le loyer attendu change à partir du mois choisi (celui de la lettre).` },
      { id: "depuis", label: "À partir du mois", type: "month", valeur: ajoutMois((S.res.AUJ > X.anniv ? S.res.AUJ : X.anniv).slice(0, 7), 1), requis: true },
    ], (v) => {
      const total = r2(X.loyer + (bl.supplement || 0) + (bl.provision_charges || 0));
      const loyers = (bl.loyers || []).filter((l) => l.depuis < v.depuis).concat([{ depuis: v.depuis, montant: total }]);
      modifier([
        { action: "definir", chemin: ["baux", nom, "loyers"], valeur: loyers },
        { action: "definir", chemin: ["baux", nom, "indexations"], valeur: [...(bl.indexations || []), { anniv: X.anniv, de: X.base, a: X.loyer, depuis: v.depuis, envoye: S.res.AUJ }] },
      ], `Indexation ${nom} : ${eur(total)} dès ${v.depuis}`);
    });
  },
  renouvAccepte: () => { const nom = S.fiche, bl = S.cfg.baux[nom]; if (!bl?.fin) return;
    const pp = prolongation(bl); if (!pp.possible) return alert("Ce bail court ne peut plus être prolongé (2 prolongations ou 3 ans atteints) : il faut un bail de 9 ans."); const nf = pp.nouvelleFin;
    formulaire("Renouvellement accepté – " + nom, [
      { id: "date", label: "Date de son e-mail d'accord (garde cet e-mail)", type: "date", valeur: aujourdhui(), requis: true },
      { id: "fin", label: "Nouvelle date de fin du bail (au plus tard le " + dateFr(pp.max) + ", limite des 3 ans)", type: "date", valeur: nf, requis: true },
    ], (v) => modifier([
      { action: "definir", chemin: ["baux", nom, "fin"], valeur: v.fin },
      { action: "definir", chemin: ["baux", nom, "prolongations"], valeur: pp.deja + 1 },
      { action: "definir", chemin: ["baux", nom, "renouvellement_accord"], valeur: v.date },
      ...((bl.echeances || []).some((e) => !e.fait && /prolonger son bail/i.test(e.libelle)) ? [{ action: "definir", chemin: ["baux", nom, "echeances"], valeur: bl.echeances.map((e) => !e.fait && /prolonger son bail/i.test(e.libelle) ? { ...e, fait: true, fait_le: aujourdhui() } : e) }] : []),
      { action: "definir", chemin: ["baux", nom, "statut"], valeur: `Bail prolongé d'un an jusqu'au ${dateFr(v.fin)}, mêmes conditions (accord par e-mail du ${dateFr(v.date)}). Prolongation n° ${pp.deja + 1} sur 2 possibles (3 ans maximum au total).` },
    ], `Bail ${nom} prolongé jusqu'au ${dateFr(v.fin)}`)); },
  bailEnregistre: () => { const nom = S.fiche;
    formulaire("Bail enregistré", [{ id: "date", label: "Date de l'enregistrement (MyRent)", type: "date", valeur: aujourdhui(), requis: true }],
      (v) => modifier([{ action: "definir", chemin: ["baux", nom, "enregistre"], valeur: v.date }], `Bail ${nom} enregistré`)); },
  departLoc: () => {
    const nom = S.fiche, bl = S.cfg.baux[nom], du = S.res.baux.find((x) => x.nom === nom)?.totalDu || 0;
    formulaire(`Départ de ${nom}`, [
      { id: "fin", label: "Date de départ", type: "date", valeur: bl.fin || S.res.AUJ, requis: true },
      { id: "caution_rendue", label: "Caution rendue (montant)", type: "number", valeur: du ? Math.max(0, r2((bl.caution || 0) - du)) : bl.caution, aide: du ? `Il doit encore ${eur(du)}. Ce que tu gardes de la garantie est déduit de sa dette, mais il faut son accord écrit ou un jugement.` : undefined },
      ...(du ? [{ id: "dette_suivie", label: "Garder sa dette affichée jusqu'au paiement", type: "case", valeur: true }] : []),
      { id: "statut", label: "Remarque", type: "textarea", valeur: `Parti le ${dateFr(bl.fin || S.res.AUJ)}.` },
      { type: "texte-libre", label: "Le locataire passe dans les anciens locataires. Ses paiements restent visibles et il compte toujours dans les décomptes de charges de la période." },
    ], (v) => {
      // Départ annoncé mais pas encore arrivé : le bail court jusque-là, on note seulement la date et le congé
      if (v.fin > S.res.AUJ) { modifier([{ action: "definir", chemin: ["baux", nom, "fin"], valeur: v.fin }, ...(bl.conge_envoye || bl.conge_locataire ? [] : [{ action: "definir", chemin: ["baux", nom, "conge_locataire"], valeur: aujourdhui() }])], `Départ prévu ${nom}`);
        setTimeout(() => toast(`Départ noté pour le ${dateFr(v.fin)}. Refais « Départ » ce jour-là pour la garantie.`), 1800); return; }
      modifier([
        { action: "definir", chemin: ["baux", nom, "fin"], valeur: v.fin },
        { action: "definir", chemin: ["baux", nom, "archive"], valeur: true },
        { action: "definir", chemin: ["baux", nom, "caution_rendue"], valeur: v.caution_rendue },
        ...(v.dette_suivie ? [{ action: "definir", chemin: ["baux", nom, "dette_suivie"], valeur: true }] : []),
        { action: "definir", chemin: ["baux", nom, "statut"], valeur: v.statut },
      ], `Départ ${nom}`);
    }, { valider: "Confirmer le départ" });
  },
  oublierDette: () => { if (confirm("Ne plus suivre la dette de ce locataire ? Elle disparaît des alertes.")) modifier([{ action: "definir", chemin: ["baux", S.fiche, "dette_suivie"], valeur: null }], `Dette plus suivie : ${S.fiche}`); },
  ajouterDette: () => formulaire("Somme due en plus du loyer", [
    { id: "libelle", label: "Libellé", valeur: "Régularisation charges", requis: true },
    { id: "montant", label: "Montant", type: "number", requis: true },
    { id: "echeance", label: "À payer pour le", type: "date", valeur: ajoutJours(S.res.AUJ, 14), requis: true },
  ], (v) => modifier([{ action: "definir", chemin: ["baux", S.fiche, "dettes_extra"], valeur: [...(S.cfg.baux[S.fiche].dettes_extra || []), v] }], `Somme due ${S.fiche}`)),
  supprDette: (i) => { if (!confirm("Retirer cette somme due ?")) return; const l = [...S.cfg.baux[S.fiche].dettes_extra]; l.splice(+i, 1); modifier([{ action: "definir", chemin: ["baux", S.fiche, "dettes_extra"], valeur: l }], `Somme due retirée ${S.fiche}`); },
  ajouterFraisInd: () => formulaire("Frais à sa seule charge", [
    { id: "libelle", label: "Libellé", valeur: "Option TV", requis: true },
    { id: "mensuel", label: "Montant par mois", type: "number", requis: true },
    { id: "poste", label: "Compris dans la facture du poste", type: "select", options: S.cfg.postes.filter((p) => p.recuperable).map((p) => p.nom), valeur: "Télécom (internet)" },
    { id: "depuis", label: "Depuis le", type: "date", valeur: S.cfg.baux[S.fiche].debut, requis: true },
    { id: "jusqua", label: "Jusqu'au (vide = toujours)", type: "date" },
  ], (v) => modifier([{ action: "ajouter", chemin: ["frais_individuels"], valeur: { id: nouvelId(), locataire: S.fiche, ...v } }], `Frais à charge de ${S.fiche} : ${v.libelle}`)),
  supprFraisInd: (id) => { if (!confirm("Retirer ces frais ?")) return; modifier([{ action: "supprimer", chemin: ["frais_individuels"], id }], "Frais individuels retirés"); },
  ajouterEcheance: () => formulaire("Nouvelle échéance", [
    { id: "date", label: "Date", type: "date", requis: true }, { id: "libelle", label: "Quoi", requis: true },
  ], (v) => modifier([{ action: "definir", chemin: ["baux", S.fiche, "echeances"], valeur: [...(S.cfg.baux[S.fiche].echeances || []), v].sort((a, b) => a.date.localeCompare(b.date)) }], `Échéance ${S.fiche}`)),
  faitEcheance: (i) => { const e = S.cfg.baux[S.fiche].echeances[+i]; modifier([{ action: "definir", chemin: ["baux", S.fiche, "echeances", +i], valeur: { ...e, fait: !e.fait, fait_le: e.fait ? undefined : aujourdhui() } }], `Échéance ${e.fait ? "à refaire" : "faite"} : ${S.fiche}`); },
  supprEcheance: (i) => { if (!confirm("Retirer cette échéance ?")) return; const l = [...S.cfg.baux[S.fiche].echeances]; l.splice(+i, 1); modifier([{ action: "definir", chemin: ["baux", S.fiche, "echeances"], valeur: l }], `Échéance retirée ${S.fiche}`); },
  ajouterPaiement: () => formulaire("Paiement hors banque", [
    { type: "texte-libre", label: "Pour un paiement en liquide ou sur un compte non relié. Les virements sur les comptes reliés sont vus automatiquement." },
    { id: "date", label: "Date", type: "date", valeur: S.res.AUJ, requis: true },
    { id: "montant", label: "Montant", type: "number", requis: true },
    { id: "type", label: "Type", type: "select", options: [["loyer", "Loyer"], ["caution", "Caution"], ["regul", "Régularisation de charges"], ["autre", "Autre"]] },
    { id: "note", label: "Note", valeur: "Liquide" },
  ], (v) => modifier([{ action: "ajouter", chemin: ["paiements_manuels"], valeur: { id: nouvelId(), locataire: S.fiche, ...v } }], `Paiement ${S.fiche} ${eur(v.montant)}`)),
  supprPaiement: (id) => { if (confirm("Supprimer ce paiement saisi ?")) modifier([{ action: "supprimer", chemin: ["paiements_manuels"], id }], "Paiement supprimé"); },

  ajouterEvenement: (locataire) => formulaire("Noter", [
    { id: "date", label: "Date", type: "date", valeur: S.res.AUJ, requis: true },
    { id: "locataire", label: "Locataire", type: "select", options: [["", "(aucun)"], ...Object.keys(S.cfg.baux).map((n) => [n, n])], valeur: locataire || S.fiche || "" },
    { id: "type", label: "Type", type: "select", options: ["Note", "Appel", "Message", "Courrier", "Recommandé", "Visite", "Travaux", "À faire"] },
    { id: "texte", label: "Quoi", type: "textarea", requis: true },
    { id: "rappel", label: "Me le rappeler le (facultatif)", type: "date" },
    ...champsPaiement(),
  ], (v) => modifier([{ action: "ajouter", chemin: ["evenements"], valeur: { id: nouvelId(), ...avecPaiement(v), rappel: v.rappel || null } }], `${v.type} noté`)),
  modifierEvenement: (id) => {
    const e = S.cfg.evenements.find((x) => x.id === id);
    formulaire("Modifier", [
      { id: "date", label: "Date", type: "date", valeur: e.date, requis: true },
      { id: "type", label: "Type", type: "select", options: ["Note", "Appel", "Message", "Courrier", "Recommandé", "Visite", "Travaux", "À faire"], valeur: e.type },
      { id: "texte", label: "Quoi", type: "textarea", valeur: e.texte, requis: true },
      { id: "rappel", label: "Rappel", type: "date", valeur: e.rappel },
      ...(e.rappel ? champsPaiement(e.paiement) : []),
      { id: "fait", label: "Fait", type: "case", valeur: e.fait },
    ], (v) => modifier([{ action: "remplacer", chemin: ["evenements"], valeur: { ...e, ...avecPaiement(v, e.paiement), rappel: v.rappel || null } }], "Note modifiée"),
    { supprimer: "Supprimer", surSupprimer: () => modifier([{ action: "supprimer", chemin: ["evenements"], id }], "Note supprimée") });
  },
  faitEvenement: (id) => { const e = S.cfg.evenements.find((x) => x.id === id); modifier([{ action: "remplacer", chemin: ["evenements"], valeur: { ...e, fait: true } }], "Rappel fait", [{ action: "remplacer", chemin: ["evenements"], valeur: { ...e } }]); },

  preparerDecompte: () => {
    const an = +S.res.AUJ.slice(0, 4) - (S.res.AUJ.slice(5) < "07-01" ? 1 : 0);
    const bien = S.filtreCharges && nomBienCh(S.filtreCharges) ? S.filtreCharges : S.cfg.biens.find((b) => (b.chambres || []).length)?.id;
    S.decompte = { bien, dd: `${an - 1}-07-01`, df: `${an}-06-30`, mode: S.cfg.decompte?.mode || "proprietaire" };
    vueDecompte();
  },
  chercherPartout: (q = "") => {
    const I = indexRecherche(S, typeDoc), ouverts = new Set();
    fenetre(`<h2>Chercher</h2><input class="recherche" id="qP" type="search" enterkeyhint="search" autocomplete="off" placeholder="Nom, fournisseur, montant, mois…" value="${h(q)}"><div id="rP"></div><div class="actions"><button class="btn" onclick="fermer()">Fermer</button></div>`);
    const go = () => {
      const G = chercher(I, $("#qP").value);
      $("#rP").innerHTML = !G ? `<p class="gris petit">Un nom, un fournisseur, un montant… Tu peux combiner : fournisseur et mois, ou fournisseur et année.</p>` : !G.length ? `<p class="gris">Rien trouvé.</p>` : G.map((g) => {
        const n = ouverts.has(g.genre) ? 60 : 4, sortis = g.genre === "banque" ? g.L.reduce((t, e) => t + Math.min(0, e.montant), 0) : 0, entres = g.genre === "banque" ? g.L.reduce((t, e) => t + Math.max(0, e.montant), 0) : 0;
        const bilan = g.genre === "banque" ? [entres ? "+ " + eur(Math.round(entres)) : "", sortis ? "− " + eur(Math.round(-sortis)) : ""].filter(Boolean).join(" · ") : "";
        const mois = Array.from({ length: 12 }, (_, i) => ajoutMois(S.res.AUJ.slice(0, 7), i - 11)), parMois = mois.map((m) => g.L.reduce((t, e) => t + (e.date?.startsWith(m) ? Math.max(0, -e.montant) : 0), 0));
        const graphe = g.genre === "banque" && -sortis > entres && parMois.filter((v) => v > 0).length >= 3 ? colonnes(mois.map((m, i) => ({ lettre: LETTRE(m), v: parMois[i], texte: `${nomMois(m)} : ${eur(Math.round(parMois[i]))}` })), { titre: "Dépensé, 12 mois", legende: eur(Math.round(parMois.reduce((a, b) => a + b, 0))) }) : "";
        return `<div class="trouve"><div class="ligne petit"><b>${g.nom} · ${g.L.length}</b><span class="gris">${bilan}</span></div>${graphe}<div class="menu-l sans">${g.L.slice(0, n).map((e) => { const corps = `<b><span class="deux-l">${h(e.titre)}</span>${e.sous ? `<small>${h(e.sous)}</small>` : ""}</b>${e.montant ? `<strong class="${g.genre === "banque" && e.montant > 0 ? "pos" : ""}">${g.genre === "banque" ? (e.montant > 0 ? "+ " : "− ") : ""}${eur(Math.abs(e.montant))}</strong>` : ""}`; return e.a ? `<button data-va="${h(e.a)}" data-vx="${h(e.x)}">${corps}</button>` : `<div class="fixe">${corps}</div>`; }).join("")}</div>${g.L.length > n && n === 4 ? `<button class="lien" data-plus="${g.genre}">Voir ${g.L.length > 60 ? "les 60 derniers" : "les " + g.L.length}</button>` : ""}</div>`; }).join("");
      brancherVisuels($("#rP")); $("#rP").querySelectorAll("[data-plus]").forEach((b) => (b.onclick = () => { ouverts.add(b.dataset.plus); go(); }));
      $("#rP").querySelectorAll("[data-va]").forEach((b) => (b.onclick = () => { const a = b.dataset.va; if (a === "voirLoc" || a === "seg") fermer(); ACTIONS[a]?.(b.dataset.vx, a === "detailOperation" ? $("#qP").value : b); }));
    };
    $("#qP").oninput = () => { ouverts.clear(); go(); }; $("#qP").onkeydown = (e) => { if (e.key === "Enter") e.target.blur(); }; go(); if (!q) $("#qP").focus();
  },
  // Une opération de la banque, en entier
  detailOperation: (id, q) => {
    const o = S.res.operations.find((x) => x.id === id); if (!o) return;
    const f = o.montant < 0 ? dejaCompte(o) : null, loyer = o.montant > 0 && S.res.paiements.find((p) => p.date === o.date && Math.abs(p.montant - o.montant) < .01);
    fenetre(`<h2>${h(o.contrepartie || "Opération")}</h2><div class="gros moyen${o.montant > 0 ? " pos" : ""}">${o.montant > 0 ? "+" : "−"} ${eur(Math.abs(o.montant))}</div><div class="gris petit">${dateFr(o.date)} · compte ${h(o.banque.split(" ")[0])} …${h(o.compte)}</div>
    ${motif(o) ? `<p class="petit">${h(motif(o))}</p>` : ""}
    <p class="petit ${f || loyer ? "pos" : "gris"}">${f ? `✓ Compté : ${h(f.poste || "travaux")} · ${h(nomCourtBien(f.bien))}` : loyer ? `✓ Compté pour ${h(loyer.locataire)}` : o.montant < 0 ? "Pas compté dans les charges d'un bien." : "Pas compté comme loyer."}</p>
    ${o.communication && o.communication !== motif(o) ? bloc("op-texte", "Texte de la banque", "", `<p class="gris petit" style="overflow-wrap:anywhere">${h(o.communication)}</p>`, { simple: true }) : ""}
    <div class="actions"><button class="btn" id="opR">${typeof q === "string" ? "Retour" : "Fermer"}</button>${o.montant < 0 && !f ? `<button class="btn" id="opF">Compter pour un bien</button>` : ""}</div>`);
    $("#opR").onclick = () => (typeof q === "string" ? ACTIONS.chercherPartout(q) : fermer());
    if ($("#opF")) $("#opF").onclick = () => formulaireFacture({ bien: S.filtreCharges, date: o.date, montant: -o.montant, libelle: o.contrepartie, note: "depuis la banque", op: o.id });
  },
  // Un jour de l'agenda en entier, avec ce qu'on peut en faire
  voirAgenda: (i) => {
    const g = S.agenda?.[+i]; if (!g) return; const jour = new Date(g.d + "T12:00:00").toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long" }), loc = S.res.baux.some((b) => b.nom === g.x), n = joursEntre(S.res.AUJ, g.d);
    fenetre(`<h2>${h(jour.charAt(0).toUpperCase() + jour.slice(1))}</h2><p class="gris petit" style="margin:-4px 0 4px">${[g.x, n < 0 ? "en retard" : n === 0 ? "aujourd'hui" : n === 1 ? "demain" : "dans " + n + " jours"].filter(Boolean).map(h).join(" · ")}</p>
    ${g.L.map((a) => `<div class="quoi"><small>${h(a.k)}</small><p>${h(a.t)}</p>${a.ev ? `<div class="boutons"><button class="btn petit" data-f="faitEvenement" data-x="${h(a.ev)}">C'est fait</button><button class="btn petit" data-f="reporterEvenement" data-x="${h(a.ev)}">+ 1 semaine</button><button class="btn petit" data-f="modifierEvenement" data-x="${h(a.ev)}" data-garde="1">Modifier</button></div>` : a.sv != null ? `<div class="boutons"><button class="btn petit" data-f="suiviRecu" data-x="${a.sv}">Réponse reçue</button><button class="btn petit" data-f="suiviRelance" data-x="${a.sv}">Relancé</button></div>` : ""}</div>`).join("")}
    <div class="actions"><button class="btn" onclick="fermer()">Fermer</button>${loc ? `<button class="btn principal" data-f="voirLoc" data-x="${h(g.x)}">Voir sa fiche</button>` : g.k === "Loyers" ? `<button class="btn principal" data-f="seg" data-x="locataires">Voir les locataires</button>` : ""}</div>`);
    $("#fenetre").querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { if (!b.dataset.garde) fermer(); ACTIONS[b.dataset.f](b.dataset.x, b); }));
  },
  reporterEvenement: (id) => { const e = S.cfg.evenements.find((x) => x.id === id), base = e.rappel > S.res.AUJ ? e.rappel : S.res.AUJ, rappel = ajoutJours(base, 7); modifier([{ action: "remplacer", chemin: ["evenements"], valeur: { ...e, rappel } }], "Reporté au " + dateFr(rappel), [{ action: "remplacer", chemin: ["evenements"], valeur: { ...e } }]); },
  previsionComptes: () => {
    const R = S.res, P = prevoir(R), tot = P.reduce((t, c) => t + c.besoin, 0), n = P[0] ? joursEntre(R.AUJ, P[0].fin) : 30;
    fenetre(`<h2>Les 30 prochains jours</h2>
    <p class="gris petit" style="margin:-4px 0 12px">${P.length ? `Crédits, domiciliations et ordres permanents à venir, avec les loyers des locataires qui paient${(S.cfg.versements_mensuels || []).length ? " et vos versements du mois" : ""}.${tot ? "" : " Les comptes tiennent, hors achats par carte."}` : "Pas encore assez d'opérations pour prévoir."}</p>
    ${P.map((c) => `<div class="dec"><div class="ligne"><b>Compte ${h(c.banque.split(" ")[0])} <span class="gris petit">…${h(c.compte)}</span></b><span class="gris petit">${c.date && joursEntre(c.date, R.AUJ) > 3 ? "le " + jourMois(c.date) : "aujourd'hui"} ${eur(c.solde)}</span></div>
      ${c.besoin ? `<div class="gros moyen" style="margin-top:8px">${eur(c.besoin)}</div><div class="gris petit">${c.manque <= R.AUJ ? "manquent sur 30 jours, le compte est déjà sous zéro" : "manqueront à partir du " + jourMois(c.manque)}</div>` : `<div class="pos" style="margin-top:8px;font-weight:600">Ce compte tient${c.carte >= 50 ? ", hors achats par carte" : ""}</div><div class="gris petit">au plus bas : ${eur(Math.round(c.min))} le ${jourMois(c.minDate)}</div>`}
      ${(() => { // les crédits partent souvent quelques jours avant l'arrivée des loyers : on distingue ce trou de dates du vrai manque
        const apres = c.besoin ? c.lignes.filter((x) => x.genre === "loyer" && !x.incertain && x.date >= c.minDate).reduce((t, x) => t + x.montant, 0) : 0, fin = c.courbe.at(-1)?.v ?? 0; if (apres <= 0) return "";
        const parti = c.lignes.filter((x) => x.incertain).reduce((t, x) => t + x.espere, 0);
        return `<p class="petit" style="margin:8px 0 0">Les crédits partent quelques jours avant l'arrivée des loyers. Une fois les loyers reçus, ${fin < 0 ? `il ne manque plus que <b>${eur(Math.round(-fin))}</b>${parti ? `, à cause du loyer en retard (${eur(Math.round(parti))})` : ""}.` : "le compte revient au-dessus de zéro."}</p>`; })()}
      ${c.carte >= 50 ? `<div class="gris petit">achats par carte : environ ${eur(c.carte)} par mois</div>` : ""}
      ${escalier(c.courbe.map((p) => ({ x: joursEntre(R.AUJ, p.date) / n, v: p.v })))}
      <div class="ligne petit gris"><span>${jourMois(R.AUJ)}</span><span>${c.besoin ? "sans autre rentrée" : "solde prévu"}</span><span>${jourMois(c.fin)}</span></div>
      ${bloc("prev-" + c.compte, "Ce qui est prévu", pluriel(c.lignes.length, "mouvement"), `<div class="prevu">${c.lignes.map((x) => `<div><time>${jourMois(x.date)}</time><span>${h(x.nom)}${x.detail ? `<small>${h(x.detail)}</small>` : ""}</span><b class="${x.incertain ? "gris" : x.montant > 0 ? "pos" : ""}">${x.incertain ? "(" + eur(x.espere) + ")" : (x.montant > 0 ? "+" : "−") + " " + eur(Math.abs(x.montant))}<small>${x.incertain ? "" : "solde " + eur(Math.round(x.apres))}</small></b></div>`).join("")}</div>`, { simple: true })}</div>`).join("")}
    ${P.length ? bloc("prev-versements", "Vos versements du mois", eur((S.cfg.versements_mensuels || []).reduce((t, x) => t + (+x.montant || 0), 0)), `<div class="menu-l sans">${(S.cfg.versements_mensuels || []).map((x) => `<button data-f="modifierVersement" data-x="${h(x.id)}"><b>${h(x.nom)}<small>vers le ${x.jour} du mois, compte …${h(x.compte)}</small></b><strong>${eur(x.montant)}</strong></button>`).join("")}</div><div class="boutons"><button class="btn petit" data-f="modifierVersement">+ Versement</button></div>`, { simple: true }) : ""}
    ${P.length ? `<div class="menu-l"><button data-f="versezAssez"><b>Versez-vous assez ?<small>la famille et les biens loués, chaque mois</small></b></button><button data-f="epargneTient"><b>L'épargne tiendra-t-elle ?<small>les six prochains mois, gros paiements compris</small></b></button></div>` : ""}
    ${bloc("prev-methode", "Comment c'est prévu", "", `<p class="gris petit">Un paiement est prévu s'il est déjà passé trois mois de suite environ au même montant. Vos versements du mois sont comptés au montant indiqué plus haut. Les autres virements, les factures payées à la main et les achats par carte ne le sont pas. Un loyer en retard est affiché entre parenthèses, sans être compté. Contrôlé sur cinq mois passés, hors versements : 77 mouvements sur 91 sont bien arrivés comme prévu.</p>`, { simple: true })}
    <div class="actions"><button class="btn" onclick="fermer()">Fermer</button></div>`);
    $("#fenetre").querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => ACTIONS[b.dataset.f](b.dataset.x)));
  },
  // Vos versements face au coût de la vie de famille et des biens loués, quel que soit le compte qui paie
  versezAssez: (n) => {
    n = +n || 12; const E = comptesEnsemble(S.res, S.base.soldes || [], n), arr = (x) => Math.round(x / 10) * 10; if (!E.prevu) return toast("Note d'abord vos versements du mois.");
    const m = E.maison, b = E.biens, ligne = (nom, v, sous = "", ton = "") => `<div class="fixe"><b>${nom}${sous ? `<small>${sous}</small>` : ""}</b><strong class="${ton}">${v}</strong></div>`, moins = (x) => "− " + eur(arr(x));
    const cas = [["Aujourd'hui", E.besoin]]; if (E.retard) cas.push(["Si tous les loyers sont payés", E.besoin - E.retard]);
    if (E.futurs.length) cas.push([`Avec ${E.futurs.map((x) => x.nom).join(" et ")} loué en plus`, E.besoin - E.retard - E.futurs.reduce((s, x) => s + x.loyer - x.plus((x.des || "").slice(0, 7)), 0)]);
    const c = budgetComptes(S.res, S.base.soldes || [], n).find((x) => x.prevu), reste = E.prevu - m.aMettre;
    fenetre(`<h2>Versez-vous assez ?</h2><div class="segments">${[3, 6, 12].map((x) => `<button class="${x === n ? "actif" : ""}" data-f="versezAssez" data-x="${x}">${x} mois</button>`).join("")}</div>
    <div class="dec"><b>Au total, chaque mois</b><div class="gris petit">vos ${eur(E.prevu)}, moins la famille et les biens loués</div>${bascule(cas.map(([nom, x]) => ({ nom, v: E.prevu - x, texte: signe(arr(E.prevu - x)) })))}</div>
    <div class="dec"><b>La maison et la famille</b><div class="menu-l sans" style="margin-top:6px">${ligne("Vos versements", eur(E.prevu))}${ligne("Allocations et remboursements", eur(arr(m.recettes)))}${ligne("Dépenses", moins(m.cout), `crédit ${eur(arr(m.credit))} · cartes ${eur(arr(m.cartes))} · factures ${eur(arr(m.factures))}`)}${ligne(reste >= 0 ? "Il reste" : "Il manque", eur(arr(Math.abs(reste))), reste >= 0 ? "pour les biens loués et l'épargne" : "", reste >= 0 ? "pos" : "neg")}</div></div>
    <div class="dec"><b>Les biens loués</b><div class="menu-l sans" style="margin-top:6px">${ligne("Loyers reçus", eur(arr(b.loyers)), E.retard ? `sans le loyer en retard (${eur(arr(E.retard))})` : "")}${ligne("Crédits", moins(b.credits), "prêt familial compris")}${ligne("Frais", moins(b.frais), "énergie, voisin, internet, syndic, précompte, assurances")}${ligne(b.aMettre > 0 ? "Il manque" : "Il reste", eur(arr(Math.abs(b.aMettre))), "", b.aMettre > 0 ? "neg" : "pos")}</div>
      ${b.payesIci > 20 ? `<p class="gris petit" style="margin:8px 0 0">Le compte commun paie environ ${eur(arr(b.payesIci))} de ces crédits et frais chaque mois. Le virement venu de BNP sert à le rembourser : ce n'est pas un surplus.</p>` : ""}</div>
    ${bloc("versez-calcul", "Comment c’est calculé", "", `<p class="gris petit">Famille : moyenne des ${n} derniers mois complets du compte commun, sans les frais des biens loués, les virements entre vos comptes ni les mouvements de 4 000 € et plus.${E.finies.length ? " Plus compté, car arrêté : " + E.finies.map((x) => `${h(x.nom)} (${eur(x.montant)}, dernier paiement le ${dateFr(x.depuis)})`).join(", ") + "." : ""} Biens loués : loyers et crédits du moment, frais moyens sur 12 mois.${c ? ` Dans les faits, vous avez mis en moyenne ${eur(arr(c.mis))} par mois sur le compte commun.` : ""} Impôt sur les biens loués non compris.</p>`, { simple: true })}
    <div class="actions"><button class="btn" onclick="fermer()">Fermer</button></div>`);
    $("#fenetre").querySelectorAll("[data-f]").forEach((x) => (x.onclick = () => ACTIONS[x.dataset.f](x.dataset.x)));
  },
  // Le patrimoine dans le temps, selon le rythme d'achat
  patrimoineAvenir: (x) => {
    const base = avenirPatrimoine(S.res), moi = base.pas ? 1 / (Math.round(base.pas * 2) / 2) : .5, cle = x || "moi", parAn = { zero: 0, moi, un: 1, deux: 2 }[cle] ?? moi, A = avenirPatrimoine(S.res, { parAn }), an0 = A.lignes[0].an;
    const M = (v) => (v >= 1e6 ? (v / 1e6).toFixed(1).replace(".", ",") + " M€" : Math.round(v / 1e3) + " k€"), rythme = String(Math.round(10 / moi) / 10).replace(".", ",");
    const jalon = (nom, c, s) => { const l = A.passe(c, s); return `<div class="fixe"><b>${nom}${l && l.achats ? `<small>après ${pluriel(l.achats, "achat")}</small>` : ""}</b><strong>${l ? (l.an === an0 ? "déjà fait" : l.an + `<small>dans ${pluriel(l.an - an0, "an")}</small>`) : "plus de 60 ans"}</strong></div>`; };
    fenetre(`<h2>À quand le million ?</h2><div class="segments">${[["zero", "Aucun"], ["moi", "Actuel"], ["un", "1 / an"], ["deux", "2 / an"]].map(([v, l]) => `<button class="${v === cle ? "actif" : ""}" data-f="patrimoineAvenir" data-x="${v}">${l}</button>`).join("")}</div>
    <p class="gris petit" style="margin:8px 0 0">${cle === "moi" ? `Ton rythme : un achat tous les ${rythme} ans environ.` : cle === "zero" ? "Seulement tes biens d'aujourd'hui." : "Premier achat dans deux ans."}</p>
    <div class="dec" style="margin-top:10px"><div class="menu-l sans leviers">${jalon("1 million net", "net", 1e6)}${jalon("10 millions nets", "net", 1e7)}${jalon("1 million en valeur des biens", "valeur", 1e6)}${jalon("10 millions en valeur des biens", "valeur", 1e7)}</div>
      ${colonnes(A.lignes.filter((l, i) => i % 5 === 0 && i <= 50).map((l) => ({ lettre: "’" + String(l.an).slice(2), v: Math.max(0, l.net), texte: `${l.an} : ${M(l.net)}` })), { titre: "Patrimoine net", choisi: 2 })}</div>
    <p class="gris petit">Net : la valeur des biens moins ce que tu dois encore. Simulation, pas une promesse : prix +2 % par an, ${cle === "zero" ? "" : `achats pareils au dernier (${eur(Math.round(A.val))} après travaux, payés ${Math.round(100 * A.part)} % de cette valeur), `}crédit à 100 % sur ${A.duree} ans à ${(100 * A.taux).toFixed(1).replace(".", ",")} %. Les montants futurs sont en euros de l'époque. Pas un conseil d'investissement.</p>
    <div class="actions"><button class="btn" onclick="fermer()">Fermer</button></div>`);
    brancherVisuels($("#fenetre")); $("#fenetre").querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => ACTIONS[b.dataset.f](b.dataset.x)));
  },
  // Les six prochains mois : ce qui manque chaque mois et les gros paiements, pris sur l'épargne
  epargneTient: (d) => {
    d = +d || 0; const E = epargneAVenir(S.res, S.base.soldes || [], { decalage: d }), arr = (x) => Math.round(x / 10) * 10; if (!E) return toast("Pas encore assez de données.");
    const nom = E.futurs.map((x) => x.nom).join(" et "), b = E.bas, court = (q) => h(q.split(",")[0].replace(/^./, (x) => x.toUpperCase()));
    fenetre(`<h2>L'épargne tiendra-t-elle ?</h2>
    ${nom ? `<p class="gris petit" style="margin:0 0 6px">${h(nom)} loué :</p><div class="segments">${[["0", "Comme prévu"], ["1", "+1 mois"], ["3", "+3 mois"]].map(([v, l]) => `<button class="${+v === d ? "actif" : ""}" data-f="epargneTient" data-x="${v}">${l}</button>`).join("")}</div>` : ""}
    <div class="dec"><div class="gris petit">Au plus bas, en ${nomMois(b.mois)}</div><div class="gros moyen ${b.solde < 0 ? "neg" : ""}">${eur(arr(b.solde))}</div><div class="gris petit">sur ${eur(arr(E.epargne))} d'épargne aujourd'hui</div>
      ${colonnes(E.lignes.map((x) => ({ lettre: LETTRE(x.mois), v: Math.max(0, x.solde), texte: `fin ${nomMois(x.mois)} : ${eur(arr(x.solde))}` })), { titre: "Épargne à la fin du mois", choisi: E.lignes.indexOf(b) })}</div>
    <div class="menu-l sans">${E.lignes.map((x) => { const g = x.gros.reduce((t, y) => t + y.montant, 0); return `<div class="fixe"><b>${nomMois(x.mois)}<small>${x.courant < 0 ? "il manque" : "il reste"} ${eur(arr(Math.abs(x.courant)))} pour le mois${x.gros.map((y) => `<br>${court(y.quoi)} : ${y.montant < 0 ? "+" : ""}${eur(Math.abs(Math.round(y.montant)))}`).join("")}</small></b><strong class="${x.courant - g < 0 ? "neg" : "pos"}">${signe(arr(x.courant - g))}</strong></div>`; }).join("")}</div>
    ${E.sansPrix.length ? `<h4 style="margin:14px 0 4px">Prix à ajouter</h4><p class="gris petit" style="margin:0">Pas encore comptés. Touche pour noter ce qu'il reste à payer.</p><div class="menu-l">${E.sansPrix.map((x) => `<button data-f="dateEtapeLoc" data-x="${h(x.cle)}"><b>${h(x.nom)}</b></button>`).join("")}</div>` : ""}
    <p class="gris petit">Estimation, avec vos versements prévus.${E.credit.length ? ` ${eur(arr(E.credit.reduce((t, x) => t + x.montant, 0)))} du crédit travaux sont comptés en ${nomMois(E.credit[0].mois)} : seulement les travaux qui auront une facture.${S.res.biens.some((x) => x.chantier?.versement_confirme) ? "" : ` Sans eux, l'épargne descendrait à ${eur(arr(epargneAVenir(S.res, S.base.soldes || [], { decalage: d, credit: false }).bas.solde))}.`}` : ""} Non comptés : ${E.sansPrix.length ? "les prix à ajouter et " : ""}l'impôt à venir.</p>
    <div class="actions"><button class="btn" onclick="fermer()">Fermer</button></div>`);
    brancherVisuels($("#fenetre")); $("#fenetre").querySelectorAll("[data-f]").forEach((x) => (x.onclick = () => ACTIONS[x.dataset.f](x.dataset.x)));
  },
  modifierVersement: (id) => {
    const x = (S.cfg.versements_mensuels || []).find((y) => y.id === id) || { compte: "", jour: 29 }, comptes = (S.base.soldes || []).filter((s) => s.type !== "ESTIME");
    formulaire(x.id ? "Versement du mois" : "Nouveau versement", [
      { id: "nom", label: "De qui ?", valeur: x.nom, requis: true }, { id: "montant", label: "Montant par mois", type: "number", valeur: x.montant, requis: true }, { id: "jour", label: "Jour du mois", type: "number", valeur: x.jour, requis: true },
      { id: "compte", label: "Sur quel compte", type: "select", valeur: x.compte, options: comptes.map((s) => [s.compte, s.banque.split(" ")[0] + " …" + s.compte]) },
      { id: "cherche", label: "Nom affiché par la banque", valeur: x.cherche, requis: true, aide: "Pour reconnaître le virement quand il est arrivé" },
    ], (v) => { if (!Array.isArray(S.cfg.versements_mensuels)) S.cfg.versements_mensuels = []; modifier([{ action: "remplacer", chemin: ["versements_mensuels"], valeur: { ...x, ...v, jour: Math.max(1, Math.min(31, Math.round(v.jour))), id: x.id || nouvelId() } }], "Versement du mois"); },
    x.id ? { supprimer: "Supprimer", surSupprimer: () => modifier([{ action: "supprimer", chemin: ["versements_mensuels"], id: x.id }], "Versement supprimé") } : {});
  },
  ajouterFacture: (_, __, base = {}) => formulaireFacture({ bien: S.filtreCharges, date: S.res.AUJ, ...base }),
  modifierFacture: (id) => formulaireFacture(S.cfg.factures.find((f) => f.id === id)),
  ignorerFacture: (id) => { if (confirm("Ne plus compter cette dépense comme facture de ce bien ?")) modifier([{ action: "ajouter", chemin: ["ignorees"], valeur: id }], "Facture ignorée"); },
  chercherBanque: () => {
    fenetre(`<h2>Chercher dans la banque</h2><input class="recherche" id="qB" placeholder="Fournisseur, communication, montant…" autofocus><div id="rB"></div><div class="actions"><button class="btn" onclick="fermer()">Fermer</button></div>`);
    const go = () => {
      const q = sansAccent($("#qB").value.trim());
      if (q.length < 2) { $("#rB").innerHTML = `<p class="gris petit">Tape au moins 2 lettres, puis touche un paiement pour l'ajouter comme facture.</p>`; return; }
      const tout = S.res.operations.filter((o) => o.montant < 0 && (o.texte.includes(q) || String(-o.montant).replace(".", ",").includes(q))), res = tout.slice(0, 60);
      $("#rB").innerHTML = res.length ? `<p class="gris petit">${pluriel(tout.length, "paiement")}${tout.length > 60 ? ", les 60 derniers affichés" : ""}</p><div class="menu-l sans">${res.map((o) => { const d = dejaCompte(o), m = motif(o), corps = `<b>${h(o.contrepartie || m)}<small>${[dateFr(o.date), o.contrepartie ? h(m) : ""].filter(Boolean).join(" · ")}</small>${d ? `<small class="pos">✓ déjà compté · ${h(nomCourtBien(d.bien))}</small>` : ""}</b><strong>${eur(-o.montant)}</strong>`;
        return d ? `<div class="fixe">${corps}</div>` : `<button data-op="${h(o.id)}">${corps}</button>`; }).join("")}</div>` : `<p class="gris">Rien trouvé.</p>`;
      $("#rB").querySelectorAll("[data-op]").forEach((b) => (b.onclick = () => { const o = S.res.operations.find((x) => x.id === b.dataset.op); formulaireFacture({ bien: S.filtreCharges, date: o.date, montant: -o.montant, libelle: o.contrepartie, note: "depuis la banque", op: o.id }); }));
    };
    $("#qB").oninput = go; go();
  },
  ajouterRegle: (_, __, base = {}) => formulaireRegle({ bien: S.filtreCharges, part: 100, ...base }),
  regleDepuis: (nom) => formulaireRegle({ bien: S.filtreCharges, part: 100, cherche: nom }),
  ouvrirAttribution: () => aller("attribution"),
  retourCharges: () => aller("charges"),
  basculerTousF: () => { S.tousF = !S.tousF; rendre(); },
  attribuerF: (i) => {
    const x = S.listeF[+i]; const bien = $("#fb" + i).value; const poste = $("#fp" + i).value;
    if (!bien) { toast("Choisis d'abord le bien, ou « Perso »"); $("#fb" + i).focus(); return; }
    if (bien === "perso") { modifier([{ action: "ajouter", chemin: ["fournisseurs_perso"], valeur: x.nom }], `« ${x.nom} » masqué (perso)`); toast("Masqué"); return; }
    modifier([{ action: "ajouter", chemin: ["regles"], valeur: { id: nouvelId(), cherche: x.nom, bien, poste, part: 100 } }], `Règle « ${x.nom} » → ${poste}`);
    toast(`${x.n} ${x.n > 1 ? "paiements comptés" : "paiement compté"} pour ce bien`);
  },
  modifierRegle: (id) => formulaireRegle(S.cfg.regles.find((r) => r.id === id)),

  modifierBien: (i) => {
    const b = S.cfg.biens[+i];
    formulaire("Modifier le bien", [
      { id: "nom", label: "Nom", valeur: b.nom, requis: true }, { id: "type", label: "Type", valeur: b.type },
      { id: "adresse1", label: "Adresse (rue)", valeur: b.adresse?.[0] }, { id: "adresse2", label: "Code postal et ville", valeur: b.adresse?.[1] },
      { id: "valeur", label: "Valeur estimée", type: "number", valeur: b.valeur }, { id: "cout_achat", label: "Coût d'achat (avec frais et travaux)", type: "number", valeur: b.cout_achat },
      { id: "loyer_prevu", label: "Loyer prévu (si pas encore loué)", type: "number", valeur: b.loyer_prevu },
      { id: "charges_mensuelles_estimees", label: "Charges propriétaire estimées / mois", type: "number", valeur: b.charges_mensuelles_estimees },
      { id: "charges_note", label: "Remarque sur les charges", type: "textarea", valeur: b.charges_note },
      { id: "revenu_cadastral", label: "Revenu cadastral non indexé", type: "number", valeur: b.revenu_cadastral, aide: "Sur l'avertissement-extrait de rôle du précompte immobilier. Sert au dossier impôts." },
      { id: "proprietaire_depuis", label: "Propriétaire depuis le", type: "date", valeur: b.proprietaire_depuis },
    ], (v) => {
      const ch = [];
      const set = (k, val) => { if (JSON.stringify(b[k] ?? null) !== JSON.stringify(val ?? null)) ch.push({ action: "definir", chemin: ["biens", +i, k], valeur: val }); };
      for (const k of ["nom", "type", "valeur", "cout_achat", "loyer_prevu", "charges_mensuelles_estimees", "charges_note", "revenu_cadastral", "proprietaire_depuis"]) set(k, v[k] === "" ? null : v[k]);
      set("adresse", [v.adresse1, v.adresse2].filter(Boolean));
      if (ch.length) modifier(ch, `Bien ${v.nom} modifié`);
    });
  },
  ajouterBien: () => formulaire("Nouveau bien", [
    { id: "nom", label: "Nom", requis: true }, { id: "type", label: "Type" }, { id: "valeur", label: "Valeur", type: "number" }, { id: "loyer_prevu", label: "Loyer prévu", type: "number" },
  ], (v) => modifier([{ action: "ajouter", chemin: ["biens"], valeur: { id: "bien-" + nouvelId(), nom: v.nom, type: v.type, valeur: v.valeur || 0, cout_achat: v.valeur || 0, loyer_prevu: v.loyer_prevu, charges_mensuelles_estimees: 0, credits: [], chambres: [] } }], `Bien ajouté ${v.nom}`)),
  ajouterChambre: (i) => formulaire("Nouvelle chambre", [{ id: "nom", label: "Nom de la chambre", requis: true, aide: "Ex. ch. 4 Jardin" }], (v) => {
    const b = S.cfg.biens[+i];
    const cle = `${b.nom.split(" – ")[0].trim()} – ${v.nom}`;
    modifier([{ action: "definir", chemin: ["biens", +i, "chambres"], valeur: [...(b.chambres || []), { nom: v.nom, cle }] }], `Chambre ajoutée ${v.nom}`);
  }),
  ajouterCredit: (i) => formulaireCredit(+i, null),
  modifierCredit: (x) => { const [i, j] = x.split(":").map(Number); formulaireCredit(i, j); },
  ajouterTravaux: (bien) => formulaireTravaux({ bien, date: S.res.AUJ }),
  modifierTravaux: (id) => formulaireTravaux(S.cfg.travaux.find((t) => t.id === id)),

  modifierBailleur: () => {
    const b = S.cfg.bailleur;
    formulaire("Bailleur", [
      { id: "noms", label: "Noms", valeur: b.noms, requis: true }, { id: "a1", label: "Rue", valeur: b.adresse[0] }, { id: "a2", label: "Code postal et ville", valeur: b.adresse[1] },
      { id: "telephone", label: "Téléphone", valeur: b.telephone }, { id: "email", label: "E-mail", valeur: b.email }, { id: "ville_signature", label: "Ville de signature", valeur: b.ville_signature },
      { id: "compte_loyers", label: "Compte des loyers (IBAN)", valeur: b.compte_loyers },
    ], (v) => modifier([{ action: "definir", chemin: ["bailleur"], valeur: { noms: v.noms, adresse: [v.a1, v.a2].filter(Boolean), telephone: v.telephone, email: v.email, ville_signature: v.ville_signature, compte_loyers: v.compte_loyers } }], "Bailleur modifié"));
  },
  modifierAlertes: () => {
    const a = S.cfg.alertes;
    formulaire("Alertes", [
      { id: "email", label: "E-mail des alertes", type: "email", valeur: a.email },
      { id: "jour_limite_loyer", label: "Loyer en retard après le (jour du mois)", type: "number", valeur: a.jour_limite_loyer },
      { id: "jours_avant_fin_bail", label: "Signaler la fin d'un bail (jours avant)", type: "number", valeur: a.jours_avant_fin_bail },
      { id: "jours_avant_indexation", label: "Signaler l'anniversaire (indexation), jours avant (0 = jamais)", type: "number", valeur: a.jours_avant_indexation },
      { id: "jours_avant_echeance", label: "Signaler échéances et rappels (jours avant)", type: "number", valeur: a.jours_avant_echeance },
    ], (v) => modifier([{ action: "definir", chemin: ["alertes"], valeur: { ...a, ...v } }], "Alertes modifiées"));
  },
};

function formulaireFacture(f = {}) {
  const existe = !!f.id && S.cfg.factures.some((x) => x.id === f.id);
  formulaire(existe ? "Modifier la facture" : "Nouvelle facture", [
    { id: "bien", label: "Bien", type: "select", options: S.cfg.biens.map((b) => [b.id, b.nom]), valeur: f.bien },
    { id: "date", label: "Date", type: "date", valeur: f.date, requis: true },
    { id: "libelle", label: "Fournisseur / libellé", valeur: f.libelle },
    { id: "poste", label: "Poste", type: "select", options: S.cfg.postes.map((p) => [p.nom, p.nom + (p.recuperable ? " (récupérable)" : "")]), valeur: f.poste || (f.libelle ? posteDevine(f.libelle) : undefined) },
    { id: "montant", label: "Montant (total du logement)", type: "number", valeur: f.montant, requis: true },
    { id: "note", label: "Note", valeur: f.note },
  ], (v) => modifier([{ action: existe ? "remplacer" : "ajouter", chemin: ["factures"], valeur: { id: f.id || nouvelId(), ...(f.op ? { op: f.op } : {}), ...v } }], `Facture ${v.poste} ${eur(v.montant)}`),
  existe ? { supprimer: "Supprimer", surSupprimer: () => modifier([{ action: "supprimer", chemin: ["factures"], id: f.id }], "Facture supprimée") } : {});
  // Le poste suit le fournisseur tapé, sauf si on l'a choisi soi-même
  if (!existe) { let choisi = false; $("#f_poste").onchange = () => (choisi = true); $("#f_libelle").oninput = (e) => { if (!choisi && e.target.value.trim().length > 2) $("#f_poste").value = posteDevine(e.target.value); }; }
}
function formulaireRegle(r = {}) {
  const existe = !!r.id;
  formulaire(existe ? "Modifier la règle" : "Nouvelle règle", [
    { type: "texte-libre", label: "Chaque paiement de tes comptes qui contient ce texte sera compté comme facture de ce bien, pour ce poste." },
    { id: "cherche", label: "Texte à reconnaître", valeur: r.cherche, requis: true, aide: "Ex. Orange, TotalEnergies, numéro de client…" },
    { id: "bien", label: "Bien", type: "select", options: S.cfg.biens.map((b) => [b.id, b.nom]), valeur: r.bien },
    { id: "poste", label: "Poste", type: "select", options: S.cfg.postes.map((p) => p.nom), valeur: r.poste },
    { id: "part", label: "Part pour ce bien (%)", type: "number", valeur: r.part ?? 100, aide: "Ex. 50 si la facture couvre deux logements." },
    { id: "min", label: "Seulement si le montant est d'au moins (€)", type: "number", valeur: r.min, aide: "Facultatif. Utile quand un même fournisseur a plusieurs contrats." },
    { id: "max", label: "Seulement si le montant est d'au plus (€)", type: "number", valeur: r.max, aide: "Facultatif. Ex. 6 pour le petit contrat Engie à 5 €." },
  ], (v) => {
    const n = S.res.operations.filter((o) => o.montant < 0 && o.texte.includes(sansAccent(v.cherche))).length;
    modifier([{ action: existe ? "remplacer" : "ajouter", chemin: ["regles"], valeur: { id: r.id || nouvelId(), ...v } }], `Règle « ${v.cherche} » (${n} ${n > 1 ? "paiements" : "paiement"})`);
    toast(`${n} ${n > 1 ? "paiements reconnus" : "paiement reconnu"}`);
  }, existe ? { supprimer: "Supprimer", surSupprimer: () => modifier([{ action: "supprimer", chemin: ["regles"], id: r.id }], "Règle supprimée") } : {});
}
function formulaireCredit(i, j) {
  const b = S.cfg.biens[i];
  const c = j == null ? {} : b.credits[j];
  formulaire(j == null ? "Nouveau crédit" : "Modifier le crédit", [
    { id: "nom", label: "Nom", valeur: c.nom, requis: true },
    { id: "cherche", label: "Reconnaître les prélèvements par", valeur: c.cherche, aide: "Numéro du crédit ou nom tel qu'il apparaît en banque" },
    { id: "mensualite", label: "Mensualité prévue", type: "number", valeur: c.mensualite },
    { id: "capital_restant", label: "Capital restant dû (dernier relevé de la banque)", type: "number", valeur: c.capital_restant, aide: c.capital_au ? "Relevé du " + dateFr(c.capital_au) + " ; l'appli le fait baisser à chaque mensualité" : "L'appli le fera baisser à chaque mensualité si le taux est rempli" },
    { id: "taux", label: "Taux annuel (%)", type: "number", valeur: c.taux, aide: "Ex. 2,16 ; 0 pour un prêt sans intérêt" },
    { id: "fin", label: "Fin du crédit", valeur: c.fin },
    { id: "note", label: "Remarque", valeur: c.note },
  ], (v) => {
    const l = [...(b.credits || [])];
    if (v.capital_restant != null && v.capital_restant !== "" && +v.capital_restant !== +c.capital_restant) v.capital_au = aujourdhui();
    if (v.taux === 0 || v.taux === "0") v.sans_interet = true;
    if (j == null) l.push(v); else l[j] = { ...c, ...v };
    modifier([{ action: "definir", chemin: ["biens", i, "credits"], valeur: l }], `Crédit ${v.nom}`);
  }, j == null ? {} : { supprimer: "Supprimer", surSupprimer: () => { const l = [...b.credits]; l.splice(j, 1); modifier([{ action: "definir", chemin: ["biens", i, "credits"], valeur: l }], "Crédit supprimé"); } });
}
function formulaireTravaux(t = {}) {
  const existe = !!t.id;
  formulaire(existe ? "Modifier les travaux" : "Nouveaux travaux", [
    { id: "bien", label: "Bien", type: "select", options: S.cfg.biens.map((b) => [b.id, b.nom]), valeur: t.bien },
    { id: "date", label: "Date", type: "date", valeur: t.date },
    { id: "libelle", label: "Quoi", valeur: t.libelle, requis: true },
    { id: "fournisseur", label: "Entreprise", valeur: t.fournisseur },
    { id: "montant", label: "Montant", type: "number", valeur: t.montant },
    { id: "statut", label: "Statut", type: "select", options: ["Devis", "Commandé", "En cours", "Terminé", "Payé", "Litige"], valeur: t.statut },
    { id: "note", label: "Note", type: "textarea", valeur: t.note },
  ], (v) => modifier([{ action: existe ? "remplacer" : "ajouter", chemin: ["travaux"], valeur: { id: t.id || nouvelId(), ...v } }], `Travaux ${v.libelle}`),
  existe ? { supprimer: "Supprimer", surSupprimer: () => modifier([{ action: "supprimer", chemin: ["travaux"], id: t.id }], "Travaux supprimés") } : {});
}

// Tirer vers le bas pour actualiser (GSM)
let y0 = null;
window.addEventListener("touchstart", (e) => { y0 = window.scrollY === 0 ? e.touches[0].clientY : null; }, { passive: true });
window.addEventListener("touchend", (e) => { if (y0 != null && e.changedTouches[0].clientY - y0 > 120 && S.res) ACTIONS.recharger(); y0 = null; });
Object.assign(ACTIONS, actionsBureau(S, { rendre, toast, modifier }));
window.__S = S;
ACTIONS.etapeLocation = (x, el) => {
  const [id, j] = x.split(":"); const i = S.cfg.biens.findIndex((b) => b.id === id); const e = S.cfg.biens[i].location.etapes[+j];
  modifier([{ action: "definir", chemin: ["biens", i, "location", "etapes", +j, "fait"], valeur: !e.fait }], `Location : ${e.libelle.split(" (")[0]} ${e.fait ? "à refaire" : "fait"}`);
};
ACTIONS.dateEtapeLoc = (x) => { const [id, j] = x.split(":"), i = indexBien(id), e = S.cfg.biens[i].location.etapes[+j];
  formulaire(e.libelle.split(" (")[0], [{ id: "prevu", label: "Terminé le (date prévue)", type: "date", valeur: e.prevu, aide: "Laisse vide si la date n'est pas connue." }, { id: "cout", label: "Reste à payer (€)", type: "number", valeur: e.cout, aide: "Même une estimation : elle est comptée dans l'épargne à venir. 0 si tout est payé." }],
    (v) => modifier([{ action: "definir", chemin: ["biens", i, "location", "etapes", +j, "prevu"], valeur: v.prevu || null }, { action: "definir", chemin: ["biens", i, "location", "etapes", +j, "cout"], valeur: Number.isFinite(v.cout) ? v.cout : null }], "Planning : " + e.libelle.split(" (")[0])); };
ACTIONS.reglerLocation = (id) => {
  const i = S.cfg.biens.findIndex((b) => b.id === id); const L = S.cfg.biens[i].location;
  formulaire("Location : réglages", [
    { id: "loyer_vise", label: "Loyer visé (hors charges)", type: "number", valeur: L.loyer_vise, requis: true },
    { id: "fin_travaux_prevue", label: "Fin des travaux prévue", type: "date", valeur: L.fin_travaux_prevue },
    { id: "chambres", label: "Nombre de chambres", type: "number", valeur: L.chambres },
    { id: "surface", label: "Surface habitable (m²)", type: "number", valeur: L.surface },
  ], (v) => modifier(Object.entries(v).map(([k, val]) => ({ action: "definir", chemin: ["biens", i, "location", k], valeur: val === "" ? null : val })), "Réglages de location"));
};
ACTIONS.ajouterDocument = (nom) => {
  const loc = S.res.baux.filter((b) => !b.bail.archive).map((b) => b.nom), n0 = loc.includes(nom) ? nom : "";
  const qui = [["", "Choisir…"], ...loc.map((n) => ["l:" + n, n]), ...S.cfg.biens.map((b) => ["b:" + b.id, b.nom])];
  formulaire("Photo ou document", [
    { id: "fichiers", label: "Photos ou PDF", type: "fichiers", requis: true, aide: "ou un PDF · une page par photo, un seul document" },
    { id: "type", label: "C'est quoi ?", type: "select", options: [["", "Choisir…"], ...TYPES_DOC.map((t) => [t.id, t.nom])], requis: true },
    { id: "qui", label: "Pour qui, ou pour quel bien ?", type: "select", options: qui, valeur: n0 ? "l:" + n0 : "", requis: true },
    { id: "date", label: "Date du document", type: "date", valeur: aujourdhui(), requis: true },
    { id: "note", label: "Précision (facultatif)" },
  ], (v) => { envoyerDocument(v, [...$("#f_fichiers").files]); return false; }, { valider: "Envoyer" });
  // On ne propose que les choix possibles : un bail va à un locataire, une facture à un bien
  $("#f_type").onchange = () => { const t = typeDoc($("#f_type").value).qui, s = $("#f_qui"), v = s.value, ok = qui.filter(([k]) => !k || t === "tous" || k.startsWith(t === "locataire" ? "l:" : "b:")); s.innerHTML = ok.map(([k, n]) => `<option value="${h(k)}">${h(n)}</option>`).join(""); s.value = ok.some(([k]) => k === v) ? v : ""; };
};
async function envoyerDocument(v, fichiers) {
  const t = typeDoc(v.type), locataire = v.qui.startsWith("l:") ? v.qui.slice(2) : null, bien = v.qui.startsWith("b:") ? v.qui.slice(2) : null;
  if (t.qui === "locataire" && !locataire) return toast("Choisis le locataire concerné");
  const b = $('#fForm [type="submit"]'); if (b.disabled) return;
  b.disabled = true; b.textContent = "Envoi…";
  try {
    const pages = []; let taille = 0;
    for (const f of fichiers) { const p = await preparerFichier(f); taille += p.taille; if (taille > TAILLE_MAX) throw new Error("trop lourd, envoie-le en plusieurs fois"); pages.push({ type: p.type, donnees: p.donnees }); }
    const doc = { id: nouvelId(), type: t.id, locataire, bien, date: v.date, note: v.note, envoye: new Date().toISOString() };
    await S.depot.ecrire(`documents/${doc.envoye.replace(/[:.]/g, "-")}-${doc.id}.enc`, await chiffrer({ ...doc, pages }, S.code), "document");
    fermer();
    await modifier([{ action: "ajouter", chemin: ["documents"], valeur: { ...doc, pages: pages.length, statut: "envoyé" } }], `Document envoyé : ${t.nom}`);
    toast("Envoyé ✓ Paul le range dans les 30 minutes si le PC est allumé");
  } catch (e) { b.disabled = false; b.textContent = "Envoyer"; toast(/fetch|network|GitHub/i.test(e.message) ? "Pas envoyé : vérifie ta connexion et réessaie" : "Pas envoyé : " + e.message); }
}
ACTIONS.activerNotifs = async () => {
  try {
    if ((await Notification.requestPermission()) !== "granted") { toast("Notifications refusées par le téléphone"); return rendre(); }
    localStorage.removeItem(ERR_NOTIF);
    const r = await Promise.race([navigator.serviceWorker.ready, new Promise((_, ko) => setTimeout(() => ko(new Error("l'appli n'est pas complètement installée, ferme-la et rouvre-la")), 12000))]), cle = Uint8Array.from(atob(S.base.push.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const deja = await r.pushManager.getSubscription(); if (deja) await deja.unsubscribe();
    const a = (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle })).toJSON(), vieux = localStorage.getItem(CLE_NOTIF), id = nouvelId();
    localStorage.setItem(CLE_NOTIF, id);
    const retirer = (S.cfg.appareils || []).some((x) => x.id === vieux) ? [{ action: "supprimer", chemin: ["appareils"], id: vieux }] : [];
    await modifier([...retirer, { action: "ajouter", chemin: ["appareils"], valeur: { id, endpoint: a.endpoint, p256dh: a.keys.p256dh, auth: a.keys.auth, depuis: aujourdhui() } }], "Notifications activées");
    toast("Activé ✓ Un premier message arrivera dans les 30 minutes si le PC est allumé");
  } catch (e) { localStorage.setItem(ERR_NOTIF, "Dernier essai raté : " + e.message); rendre(); toast("Activation ratée, la raison est affichée"); }
};
ACTIONS.couperNotifs = async () => {
  const id = localStorage.getItem(CLE_NOTIF);
  try { await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe(); } catch {}
  localStorage.setItem(CLE_NOTIF, "non"); modifier([{ action: "supprimer", chemin: ["appareils"], id }], "Notifications arrêtées");
};
ACTIONS.pasDeNotifs = () => { localStorage.setItem(CLE_NOTIF, "non"); rendre(); toast("Tu peux les activer plus tard dans ⚙ Réglages"); };
ACTIONS.suiviRecu = (i) => modifier([{ action: "definir", chemin: ["suivis", +i, "statut"], valeur: "reçu" }, { action: "definir", chemin: ["suivis", +i, "recu_le"], valeur: aujourdhui() }], "Réponse reçue", [{ action: "definir", chemin: ["suivis", +i, "statut"], valeur: S.cfg.suivis[+i].statut }, { action: "definir", chemin: ["suivis", +i, "recu_le"], valeur: null }]);
ACTIONS.suiviRelance = (i) => { const d = new Date(); d.setDate(d.getDate() + 7); modifier([{ action: "definir", chemin: ["suivis", +i, "relance"], valeur: d.toISOString().slice(0, 10) }, { action: "definir", chemin: ["suivis", +i, "derniere_relance"], valeur: aujourdhui() }], "Relance faite"); };
ACTIONS.ajouterSuivi = () => { const d = new Date(); d.setDate(d.getDate() + 10); formulaire("Réponse attendue", [
  { id: "a", label: "De qui ?", requis: true }, { id: "objet", label: "Quoi ?", requis: true },
  { id: "date_envoi", label: "Demandé le", type: "date", valeur: aujourdhui() }, { id: "relance", label: "Relancer le", type: "date", valeur: d.toISOString().slice(0, 10) },
], (v) => { if (!Array.isArray(S.cfg.suivis)) S.cfg.suivis = []; modifier([{ action: "ajouter", chemin: ["suivis"], valeur: { id: nouvelId(), statut: "attente", ...v } }], "Réponse attendue"); }); };
const indexBien = (id) => S.cfg.biens.findIndex((b) => b.id === id);
ACTIONS.annonceLocation = (id) => {
  const i = indexBien(id), b = S.res.biens.find((x) => x.id === id), L = S.cfg.biens[i].location;
  formulaire("Annonce de location", [
    { id: "annonce_texte", label: "Texte (à copier sur Immoweb, Facebook…)", type: "textarea", valeur: L.annonce_texte || annonceTexte(b), aide: "Préparé par l'Agent de location à partir de la fiche. Modifie-le librement : la version enregistrée est gardée. Rien n'est publié automatiquement." },
  ], (v) => { modifier([{ action: "definir", chemin: ["biens", i, "location", "annonce_texte"], valeur: v.annonce_texte }], "Annonce de location"); });
  setTimeout(() => { const t = document.querySelector("#f_annonce_texte"); if (t) t.rows = 18; }, 0);
};
ACTIONS.photosLocation = () => formulaire("Photos à prendre", [{ type: "texte-libre", label: PHOTOS.map((p) => "• " + h(p)).join("<br>") + "<br><br>Conseils : de jour, lumières allumées, fenêtres ouvertes, pièces vides et propres, téléphone à hauteur de poitrine, en mode paysage." }], () => true, { valider: "OK" });
const champsCandidat = (c = {}) => [
  { id: "nom", label: "Nom", requis: true, valeur: c.nom }, { id: "telephone", label: "Téléphone", type: "tel", valeur: c.telephone }, { id: "email", label: "E-mail", type: "email", valeur: c.email },
  { id: "menage", label: "Composition du ménage", valeur: c.menage }, { id: "revenus", label: "Revenus nets du ménage / mois", type: "number", valeur: c.revenus },
  { id: "garant", label: "A un garant", type: "case", valeur: c.garant }, { id: "revenus_garant", label: "Revenus nets du garant / mois", type: "number", valeur: c.revenus_garant },
  { id: "dossier_complet", label: "Dossier complet (identité, revenus, preuve des loyers précédents)", type: "case", valeur: c.dossier_complet },
  { id: "visite", label: "Visite le", type: "date", valeur: c.visite }, { id: "loyer_propose", label: "Loyer proposé (si différent)", type: "number", valeur: c.loyer_propose }, { id: "statut", label: "Statut", type: "select", options: ["Nouveau", "Pressenti", "Visite prévue", "Dossier reçu", "Retenu", "Refusé"], valeur: c.statut || "Nouveau" },
  { id: "note", label: "Note", type: "textarea", valeur: c.note },
];
// Candidat retenu -> formulaire du bail déjà rempli (rien n'est enregistré avant « Enregistrer »)
const bailDepuisCandidat = (c, loyer, charges, debut) => ({ nom: c.nom, telephone: c.telephone, email: c.email, loyer_base: +c.loyer_propose || loyer || undefined, provision_charges: charges, caution: 2 * (+c.loyer_propose || loyer || 0) || undefined, debut });
ACTIONS.creerBail = (x) => { const [id, j] = x.split(":"), b = S.cfg.biens[indexBien(id)], L = b.location; ACTIONS.nouveauLoc(b.nom, null, bailDepuisCandidat(L.candidats[+j], +L.loyer_vise, L.provision_charges ?? b.charges_mensuelles_estimees)); };
ACTIONS.creerBailCh = (x) => { const [k, j] = x.split(":"), c = chambreRel(k); if (c) ACTIONS.nouveauLoc(c.cle, null, bailDepuisCandidat(c.R.candidats[+j], c.loyer, c.charges, c.libre ? undefined : c.libreLe)); };
ACTIONS.ajouterCandidat = (id) => { const i = indexBien(id); formulaire("Nouveau candidat", champsCandidat(), (v) => { if (!Array.isArray(S.cfg.biens[i].location.candidats)) S.cfg.biens[i].location.candidats = []; modifier([{ action: "ajouter", chemin: ["biens", i, "location", "candidats"], valeur: { id: nouvelId(), date: aujourdhui(), ...v } }], "Candidat locataire"); }); };
ACTIONS.modifierCandidat = (x) => { const [id, j] = x.split(":"); const i = indexBien(id); const c = S.cfg.biens[i].location.candidats[+j];
  formulaire("Candidat", champsCandidat(c), (v) => modifier([{ action: "definir", chemin: ["biens", i, "location", "candidats", +j], valeur: { ...c, ...v } }], "Candidat locataire")); };
const chambreRel = (x) => chambresARelouer(S).find((c) => c.cle === decodeURIComponent(x));
ACTIONS.annonceChambre = (x) => { const c = chambreRel(x); if (!c) return;
  formulaire("Annonce – " + c.nom, [{ id: "annonce_texte", label: "Texte (à copier sur Facebook, Kotplanet, Immoweb…)", type: "textarea", valeur: c.R.annonce_texte || annonceChambre(c), aide: "Préparé par l'Agent de location. Vérifie les espaces communs et modifie librement. Rien n'est publié automatiquement." },
    { id: "annonce_publiee", label: "Annonce publiée le", type: "date", valeur: c.R.annonce_publiee, aide: "À remplir une fois l'annonce en ligne : Léa suit alors les candidats." }],
    (v) => modifier([{ action: "definir", chemin: ["relocations", c.cle, "annonce_texte"], valeur: v.annonce_texte }, { action: "definir", chemin: ["relocations", c.cle, "annonce_publiee"], valeur: v.annonce_publiee || null }], "Annonce " + c.nom));
  setTimeout(() => { const t = document.querySelector("#f_annonce_texte"); if (t) t.rows = 16; }, 0); };
ACTIONS.reglerChambre = (x) => { const c = chambreRel(x); if (!c) return;
  formulaire("Régler – " + c.nom, [
    { id: "loyer_vise", label: "Loyer visé hors charges", type: "number", valeur: c.loyer, aide: `Conseillé : ${eur(c.conseil)} (ancien loyer remis à l'indice).` },
    { id: "provision_charges", label: "Provision de charges", type: "number", valeur: c.charges, aide: c.conseilCh ? `Conseillé : ${eur(c.conseilCh)}, d'après les frais des 12 derniers mois.` : "" },
    { id: "prolonge", label: "Finalement le locataire actuel reste (ne plus relouer)", type: "case", valeur: false },
  ], (v) => modifier([{ action: "definir", chemin: ["relocations", c.cle, "loyer_vise"], valeur: v.loyer_vise }, { action: "definir", chemin: ["relocations", c.cle, "provision_charges"], valeur: v.provision_charges },
    ...(v.prolonge ? [{ action: "definir", chemin: ["relocations", c.cle, "decision"], valeur: "prolonge" }] : [])], "Relocation " + c.nom)); };
ACTIONS.etapeProcedure = (x) => { const [i, j] = x.split(":").map(Number); const p = S.cfg.procedures[i], e = p.etapes[j], bail = S.cfg.baux[p.locataire];
  const enCours = p.statut === "en attente" && !e.fait ? [{ action: "definir", chemin: ["procedures", i, "statut"], valeur: "en cours" }] : [];
  // Convocation reçue : la date d'audience est demandée tout de suite, sinon personne ne pourrait la rappeler
  if (e.id === "convoc" && !e.fait && !p.audience) return rendre(), formulaire("Convocation reçue – " + p.locataire, [{ id: "date", label: "Date de l'audience (sur la convocation)", type: "date", requis: true, aide: "L'équipe te la rappellera 30 jours avant, puis chaque matin la veille et le jour même." }],
    (v) => modifier([{ action: "definir", chemin: ["procedures", i, "audience"], valeur: v.date }, { action: "definir", chemin: ["procedures", i, "etapes", j], valeur: { ...e, fait: true, date: aujourdhui() } }, ...enCours], "Audience notée"));
  // Le congé coché dans la procédure est aussi noté dans le bail (sinon l'équipe continue à le réclamer)
  if (e.id === "conge" && bail && !e.fait) return rendre(), formulaire("Congé envoyé – " + p.locataire, [{ id: "date", label: "Date d'envoi du recommandé", type: "date", valeur: bail.conge_envoye || aujourdhui(), requis: true, aide: "Garde la preuve de dépôt de la poste." }],
    (v) => modifier([{ action: "definir", chemin: ["procedures", i, "etapes", j], valeur: { ...e, fait: true, date: v.date } }, { action: "definir", chemin: ["baux", p.locataire, "conge_envoye"], valeur: v.date }, ...enCours], "Congé envoyé"));
  modifier([...(e.id === "conge" && bail ? [{ action: "definir", chemin: ["baux", p.locataire, "conge_envoye"], valeur: null }] : []),
    { action: "definir", chemin: ["procedures", i, "etapes", j], valeur: { ...e, fait: !e.fait, date: !e.fait ? aujourdhui() : undefined } },
    ...(S.cfg.procedures[i].statut === "en attente" && !e.fait ? [{ action: "definir", chemin: ["procedures", i, "statut"], valeur: "en cours" }] : [])], `Procédure : ${e.libelle} ${e.fait ? "à refaire" : "fait"}`); };
ACTIONS.reglerProcedure = (x) => { const i = +x, p = S.cfg.procedures[i];
  formulaire("Procédure – " + p.locataire, [
    { id: "statut", label: "Statut", type: "select", options: ["en attente", "en cours", "terminée"], valeur: p.statut },
    { id: "audience", label: "Date de l'audience (sur la convocation)", type: "date", valeur: p.audience },
    { id: "heure_audience", label: "Heure", type: "time", valeur: p.heure_audience },
    { id: "note", label: "Note", type: "textarea", valeur: p.note },
  ], (v) => modifier([{ action: "definir", chemin: ["procedures", i], valeur: { ...p, ...v, etapes: (p.etapes || []).map((e) => e.id === "convoc" && v.audience && !e.fait ? { ...e, fait: true, date: aujourdhui() } : e) } }], "Procédure " + p.locataire)); };
ACTIONS.decompteAudience = (nom) => window.courrier("audience", nom);
ACTIONS.renomEnvoye = (x) => { const c = chambreRel(x); if (!c) return;
  formulaire("Renom envoyé – " + c.nom, [{ id: "date", label: "Date d'envoi du recommandé", type: "date", valeur: aujourdhui(), requis: true }, { id: "suivi", label: "Suivre l'accusé de réception (Réponses attendues)", type: "case", valeur: true }],
    (v) => modifier([{ action: "definir", chemin: ["baux", c.locataire, "conge_envoye"], valeur: v.date },
      ...(v.suivi ? [{ action: "ajouter", chemin: ["suivis"], valeur: { id: nouvelId(), a: c.locataire, objet: "Renom (recommandé) – accusé de réception", date_envoi: v.date, relance: ajoutJours(v.date, 7), statut: "attente" } }] : [])], "Renom " + c.nom)); };
ACTIONS.renouvChambre = (x) => { const c = chambreRel(x); if (c && c.locataire) window.courrier("renouvellement", c.locataire); };
ACTIONS.ajouterCandidatCh = (x) => { const c = chambreRel(x); if (!c) return;
  formulaire("Candidat – " + c.nom, champsCandidat(), (v) => modifier([{ action: "ajouter", chemin: ["relocations", c.cle, "candidats"], valeur: { id: nouvelId(), date: aujourdhui(), ...v } }], "Candidat " + c.nom)); };
ACTIONS.modifierCandidatCh = (x) => { const [k, j] = x.split(":"); const c = chambreRel(k); if (!c) return; const cd = c.R.candidats[+j];
  formulaire("Candidat – " + c.nom, champsCandidat(cd), (v) => modifier([{ action: "definir", chemin: ["relocations", c.cle, "candidats", +j], valeur: { ...cd, ...v } }], "Candidat " + c.nom)); };
ACTIONS.voirAlerte = (x) => { const i = x.indexOf("|"), vue = x.slice(0, i), d = x.slice(i + 1);
  if (vue === "societe") { const agent = d !== "dossiers"; S.ssoc = agent ? "equipe" : d; S.agent = agent ? d : null; return aller("societe"); }
  aller(vue, vue === "locataires" ? d : null); };
ACTIONS.seg = (v) => aller(v);
ACTIONS.segSoc = (v) => { S.ssoc = v; S.agent = null; rendre(); window.scrollTo(0, 0); };
ACTIONS.voirAgent = (a) => { S.ssoc = "equipe"; S.agent = a || null; rendre(); window.scrollTo(0, 0); };
const premierLocataire = () => { const ch = S.res.biens.flatMap((b) => b.chambres).find((c) => c.bail); return ch ? String(ch.bail.nom).split(" ")[0] : "la chambre 1"; };
ACTIONS.consigneAgent = (a) => formulaire("Consigne – " + ({ directeur: "Directeur", comptable: "Comptable", secretaire: "Secrétaire", archiviste: "Archiviste", chasseur: "Chasseur", location: "Agent de location" }[a] || a), [
  { id: "texte", label: "Ta consigne", type: "textarea", requis: true, aide: `Exemples : « surveille le paiement de ${h(premierLocataire())} », « prépare l'annonce de la chambre 1 », « cherche des immeubles de rapport sous 250 000 € ». Le directeur la transmet demain matin. Rien n'est envoyé à personne sans ton accord.` },
], (v) => {
  if (!Array.isArray(S.cfg.messages_directeur)) S.cfg.messages_directeur = [];
  modifier([{ action: "ajouter", chemin: ["messages_directeur"], valeur: { id: nouvelId(), date: new Date().toISOString().slice(0, 16).replace("T", " "), texte: v.texte, destinataire: a, statut: "nouveau" } }], "Consigne envoyée");
}, { valider: "Envoyer la consigne" });
ACTIONS.ecrireDirecteur = () => formulaire("Écrire au directeur", [
  { id: "texte", label: "Ton message", type: "textarea", requis: true, aide: "Une info (« j'ai payé 1 000 € à l'entrepreneur »), une question ou une consigne. Le directeur la lit chaque matin et la transmet à l'employé concerné. Rien n'est envoyé à personne sans ton accord." },
], (v) => {
  if (!Array.isArray(S.cfg.messages_directeur)) S.cfg.messages_directeur = [];
  modifier([{ action: "ajouter", chemin: ["messages_directeur"], valeur: { id: nouvelId(), date: new Date().toISOString().slice(0, 16).replace("T", " "), texte: v.texte, statut: "nouveau" } }], "Message au directeur");
}, { valider: "Envoyer au directeur" });

// Horloge du bureau de la société, mise à jour en direct
setInterval(() => { const b = document.querySelector(".horloge b"); if (b) b.textContent = new Date().toTimeString().slice(0, 5); }, 20000);

// Bulles du bureau : chaque employé fait défiler ses tâches, avec un petit « … » comme s'il tapait
setInterval(() => {
  const B = [...document.querySelectorAll(".bulle[data-taches]")]; if (!B.length || document.hidden) return;
  const b = B[Math.floor(Math.random() * B.length)], t = b.querySelector(".txt"); let L; try { L = JSON.parse(b.dataset.taches); } catch { return; }
  if (!t || L.length < 2) return;
  const i = ((+b.dataset.i || 0) + 1) % L.length; b.dataset.i = i;
  t.classList.add("tape"); t.textContent = "…";
  setTimeout(() => { t.textContent = L[i]; t.classList.remove("tape"); }, 900);
}, 3500);
