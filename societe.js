// Onglet « Société » : le directeur, les employés (agents) et ce qu'ils se disent.
// Les échanges sont produits chaque fois à partir des données (règles), pas inventés.
// Aucune donnée dans ce fichier.
import { inutile, paiementRecu, prolongation, eur, dateFr, joursEntre, nomMois, ajoutJours, dateEtape, enchereFinie } from "./calcul.js";
import { impotsBiens, capacite, avisAchat, abonnements, progression, depensesAVenir } from "./comptable.js";
import { bilanCharges, controlePrecompte } from "./charges.js";
import { blocChasseur, blocArchiviste } from "./bureau.js";
import { barres, jauge } from "./visuels.js";
import { tenueProjet } from "./tenue.js";
import { repli, flou, sousMiseAPrix, oeilPatrimoine, prixRegle, urgentPour } from "./strategie.js";
import { prochainAchat, epargneAVenir } from "./budget.js";
import { bloc, ligne1, titreCourt, titreRappel } from "./ui.js";

const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ICO = {
  directeur: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  comptable: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18h6"/>',
  secretaire: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  archiviste: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  location: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><circle cx="12" cy="14" r="2"/><path d="M12 16v3"/>',
  chasseur: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
};
const NOMS = { directeur: "Directeur", comptable: "Comptable", secretaire: "Secrétaire", archiviste: "Archiviste", chasseur: "Chasseur", location: "Agent de location", patron: "toi" };
// L'objectif commun : chaque agent y a sa part
const PART = {
  directeur: "Refuse ce qui ne respecte pas la règle et pousse ce qui fait rentrer du cash plus vite.",
  comptable: "Vérifie que chaque achat laisse du cash, résiste à un imprévu et laisse la banque suivre sur le suivant.",
  secretaire: "Récupère vite ce qui est dû : un retard de loyer, c'est de l'argent en moins pour rebondir.",
  archiviste: "Garde des dossiers complets : la banque et le notaire vont plus vite quand tout est prêt.",
  chasseur: "Écarte les biens qui font joli et garde ceux qui passent les quatre questions.",
  location: "Remplit vite, au bon loyer : un mois vide mange le cash de l'achat suivant.",
};
const blocRegle = (S) => { const b = oeilPatrimoine({ prix: 1, travaux: 0, loyer: 1 }, S.cfg.regle_achat); return bloc("regle-achat", "Notre règle d'achat", "4 questions", `<p style="margin:0 0 4px"><b>On n'achète que ce qui permet d'acheter le suivant.</b></p><div class="menu-l sans">${b.questions.map((x, i) => `<div class="fixe"><b>${i + 1}. ${x.q}<small>${x.but.charAt(0).toUpperCase() + x.but.slice(1)}</small></b></div>`).join("")}</div><p class="gris petit">Un seul « non », ou une réponse inconnue, et l'équipe ne propose pas l'achat à ce prix. Le cash est compté après impôt, estimé à 12 % du loyer, ou plus si le revenu cadastral est élevé. Ce sont des estimations, à vérifier sur place.</p>`); };
// Ce qui débloque le prochain achat, avec les dates
function blocProchainAchat(S, cap) {
  const P = prochainAchat(S.res, S.base.soldes || [], cap); if (!P) return "";
  const L = [], E = (titre, texte, d) => L.push(`<div class="fixe"><b>${titre}<small>${texte}</small></b><strong>${d}</strong></div>`), date = (d) => dateFr(d).slice(3), rond = (n) => eur(Math.round(n / 10) * 10), quand = P.avec ? "Dès " + nomMois(P.avec.mois) : "Pas avant six ans";
  const recule = P.credit && P.sans && P.avec && P.sans.mois > P.avec.mois;
  if (P.loue) E(`Louer ${h(P.biens.join(" et "))}`, `Les biens passent de ${eur(Math.round(P.cash))} à ${P.cashApres >= 0 ? "+" : ""}${eur(Math.round(P.cashApres))} par mois, et le budget d'achat de ${eur(cap.maintenant.budget)} à environ ${eur(cap.apres.emprunt)}.`, date(P.loue));
  if (P.retard) E("Régler le loyer en retard", `${eur(Math.round(S.res.total.arriere))} dus aujourd'hui. Le bail finit le ${dateFr(P.retard)}.`, date(P.retard));
  E("Garder la réserve", `${cap.P.reserve_mois} mois de crédits${cap.garanties ? " et les garanties des locataires, à rendre un jour" : ""}, soit ${eur(Math.round(cap.reserve / 100) * 100)}.${P.credit ? ` Atteinte grâce à ${rond(P.credit)} de travaux payés par le crédit, factures à l'appui.` : ""}`, P.avec ? date(P.avec.reserve + "-01") : "plus tard");
  return `<h2>Quand racheter ?</h2><div class="carte"><small class="gris">Prochain achat sans fragiliser la famille</small><div class="gros moyen" style="font-size:24px">${quand}</div>
    ${recule && !S.res.biens.some((b) => b.chantier?.versement_confirme) ? `<p style="margin:6px 0 4px"><b>À condition que la banque verse les ${rond(P.credit)} du crédit travaux en ${nomMois(P.quandCredit)}.</b> Sans eux, l'épargne ${P.basSans.solde < 0 ? `serait vide en ${nomMois(P.basSans.mois)}, et il manquerait ${rond(-P.basSans.solde)}` : `descendrait à ${rond(P.basSans.solde)} en ${nomMois(P.basSans.mois)}`}.</p>` : ""}
    <div class="menu-l sans leviers">${L.join("")}</div>
    ${bloc("calcul-racheter", "Comment c'est calculé", "", `<p class="gris petit">Vos versements, moins les besoins moyens de la famille et des biens, l'impôt sur les biens et les gros paiements connus.${P.credit ? ` Crédit travaux : seuls les travaux facturés sont versés par la banque, pas tout le solde. Compté en ${nomMois(P.quandCredit)}, avec ${eur(Math.round(P.interets))} d'intérêts de plus par mois. Ce n'est pas un gain : c'est une dette en plus.` : ""}${P.sansPrix.length ? ` Travaux encore sans prix : ${h(P.sansPrix.map((x) => x.toLowerCase()).join(", "))}. Au-delà de ${eur(Math.max(0, Math.floor(P.marge / 100) * 100))}, ils repoussent la date.` : ""}${P.gagne > 0 ? ` Dans le cas prudent, ${eur(P.effort)} de plus par mois feraient gagner ${P.gagne} mois.` : ""} Il faut que tout reste loué et payé. Estimation, pas un conseil d'investissement.</p>`, { simple: true })}</div>`;
}
const icone = (a) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICO[a]}</svg>`;
// Peaufinage du texte : « 474,00 € » → « 474 € » (les centimes restent quand il y en a)
const poli = (t) => String(t).replace(/(\d),00(?=\s*€)/g, "$1");
// Pluriel propre : pl(1, "réponse") → « 1 réponse », pl(3, "réponse") → « 3 réponses »
const pl = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs || un.split(" ").map((m) => m + "s").join(" ") : un}`;

export function societe(S) {
  const R = S.res, E = S.base, AUJ = R.AUJ;
  const cap = capacite(R, E);
  const msgs = [];
  const dit = (de, a, texte, niveau = "") => msgs.push({ de, a, texte: poli(texte), niveau });

  // --- Comptable ---
  const m = cap.maintenant, ap = cap.apres;
  dit("comptable", "directeur", cap.feu === "vert"
    ? `Feu vert pour un achat : jusqu'à ${eur(m.budget)} tout compris (emprunt ${eur(m.emprunt)} + épargne ${eur(cap.epargneDispo)}).`
    : `Pas d'achat pour l'instant. ${cap.regles.filter((r) => !r.ok).map((r) => r.texte).join(" ")}${cap.loyersPrevus && ap.budget > m.budget ? ` Quand les loyers prévus arriveront, la capacité montera à environ ${eur(ap.budget)}.` : ""}`, cap.feu === "vert" ? "vert" : "orange");
  for (const b of R.baux.filter((x) => x.totalDu > 0))
    dit("comptable", "secretaire", `${b.nom} doit ${eur(b.totalDu)} (${b.impayes.length} mois). Où en est le suivi ?`, "rouge");

  // Trésorerie : les comptes courants couvrent-ils les crédits du mois ?
  const sol = E.soldes || [];
  if (sol.length) {
    const cour = sol.filter((x) => x.type !== "ESTIME").reduce((t, x) => t + (+x.solde || 0), 0);
    const epa = sol.filter((x) => x.type === "ESTIME").reduce((t, x) => t + (+x.solde || 0), 0);
    const cred = R.total.credits || 0, jFin = joursEntre(AUJ, new Date(Date.UTC(+AUJ.slice(0, 4), +AUJ.slice(5, 7), 1)).toISOString().slice(0, 10));
    // Quels crédits restent à débiter CE mois-ci ? (un crédit déjà prélevé ce mois ne compte plus)
    const mois = AUJ.slice(0, 7), restants = [];
    for (const b of S.cfg.biens || []) for (const c of b.credits || []) {
      const k = (c.cherche || "").toLowerCase(); if (!k || !c.mensualite) continue;
      const ops = R.operations.filter((o) => +o.montant < 0 && `${o.contrepartie || ""} ${o.communication || ""} ${o.texte || ""}`.toLowerCase().includes(k)).map((o) => o.date).sort();
      if (!ops.some((d) => d.startsWith(mois))) restants.push({ nom: c.nom, m: +c.mensualite, jour: ops.length ? +ops[ops.length - 1].slice(8, 10) : null });
    }
    const douteux = R.baux.filter((b) => !b.termine && b.totalDu > 0).reduce((t, b) => t + (+b.loyerActuel || 0), 0); // loyers de mauvais payeurs : on ne compte pas dessus
    const sur = Math.max(0, (R.total.attendu || 0) - douteux), reste = restants.reduce((t, c) => t + c.m, 0), apres1er = cour - reste + sur;
    if (reste && cour < reste) dit("comptable", "directeur", `Trésorerie à surveiller : ${eur(Math.round(cour))} sur les comptes courants, et il reste ${eur(Math.round(reste))} de crédits à prélever ce mois-ci (${restants.map((c) => c.nom.split(" ")[0] + (c.jour ? " vers le " + c.jour : "")).join(", ")})${epa ? `. L'épargne (${eur(Math.round(epa))}) peut compléter` : ""}.`, "orange");
    else if (cred) {
      // Paiements déjà programmés à la banque (datés après aujourd'hui) jusqu'au 10 du mois prochain : ni les crédits (comptés à part), ni les virements entre nos comptes
      const mot = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z]{3,}/g) || [];
      const nous = mot(S.cfg.bailleur?.noms), cles = (S.cfg.biens || []).flatMap((b) => (b.credits || []).map((c) => (c.cherche || "").toLowerCase())).filter(Boolean);
      const limite = ajoutJours(AUJ, jFin + 9);
      const prog = (E.operations || []).filter((o) => o.date > AUJ && o.date <= limite && +o.montant < 0 && !(mot(o.contrepartie).length && mot(o.contrepartie).every((m) => nous.includes(m)))
        && !cles.some((k) => `${o.contrepartie} ${o.communication}`.toLowerCase().includes(k))).map((o) => ({ q: o.contrepartie || "paiement", m: -o.montant, d: o.date })).sort((x, y) => x.d.localeCompare(y.d));
      const totP = prog.reduce((t, x) => t + x.m, 0);
      // Petites sommes connues mais pas encore payées : factures mensuelles en retard et rappels qui portent un montant (a_payer)
      const petits = [
        ...(S.cfg.factures_mensuelles || []).filter((x) => +x.montant && (R.alertes || []).some((a) => String(a.cle || "").startsWith(`facture-${x.id}-`))).map((x) => ({ q: x.nom, m: +x.montant })),
        ...(S.cfg.evenements || []).filter((e) => !e.fait && +e.a_payer && !R.paiementsVus?.[e.id] && (!e.rappel || e.rappel <= limite)).map((e) => ({ q: e.a_payer_nom || "rappel", m: +e.a_payer }))
      ];
      const totQ = petits.reduce((t, x) => t + x.m, 0), marge = apres1er - cred - totP - totQ;
      const dep = `${eur(Math.round(cred))} de crédits${totP ? ` et ${eur(Math.round(totP))} de paiements déjà programmés (${prog.map((x) => `${x.q} ${eur(x.m)} le ${dateFr(x.d).slice(0, 5)}`).join(", ")})` : ""}${totQ ? `, plus ${eur(Math.round(totQ))} encore à payer (${petits.map((x) => `${x.q} ${eur(x.m)}`).join(", ")})` : ""}`;
      const avoir = `${eur(Math.round(cour - reste))} sur les comptes + ${eur(sur)} de loyers sûrs${douteux ? ` (sans les ${eur(douteux)} d’un locataire en retard)` : ""}`;
      const deja = reste ? `il reste ${eur(Math.round(reste))} de crédits à prélever ce mois-ci, couverts` : "les crédits de ce mois sont payés";
      if (marge < 0) dit("comptable", "directeur", `Trésorerie : ${deja}. Début du mois prochain : ${avoir}, pour ${dep}. Sans compter les salaires, il manquerait environ ${eur(Math.round(-marge))} : garder cette somme sur les comptes quand les salaires arrivent${epa ? ", sinon la prendre sur l'épargne" : ""}.`, "orange");
      else dit("comptable", "directeur", `${marge < 500 ? "Trésorerie juste" : "Trésorerie correcte"} : ${deja}. Début du mois prochain : ${avoir}, pour ${dep}. Sans compter les salaires, il resterait environ ${eur(Math.round(marge))}${marge < 500 ? " pour les factures (charges, énergie) : marge faible" : ""}.`, marge < 500 ? "orange" : "");
    }
    // Grosses dépenses déjà annoncées (appels de fonds, factures à payer) dans les 6 mois : sont-elles couvertes par l'épargne ?
    {
      const L = depensesAVenir(S.cfg, AUJ), tot = L.reduce((t, x) => t + x.montant, 0);
      if (L.length) {
        const ep = cap.epargne || 0, apres = ep - tot, aPrelever = R.biens.reduce((s, x) => s + Math.max(0, x.chantier?.prelevable || 0), 0);
        // Travaux restants et mois à découvert compris : l'épargne passe-t-elle sous zéro si le crédit travaux n'arrive pas ?
        const sansC = epargneAVenir(R, S.base?.soldes || [], { credit: false }), rond10 = (x) => eur(Math.round(x / 100) * 100);
        if (sansC && sansC.bas.solde < 0 && aPrelever > 0) {
          const avecC = epargneAVenir(R, S.base?.soldes || [], {}), zero = sansC.lignes.find((l) => l.solde < 0), annonces = L.map((x) => `${eur(x.montant)} (${x.quoi}, le ${dateFr(x.quand)})`).join(" ; ");
          // Versement confirmé par le propriétaire : simple information, sans alerte
          if (avecC.bas.solde >= 0 && R.biens.every((x) => !(x.chantier?.prelevable > 0) || x.chantier.versement_confirme)) dit("comptable", "directeur", `Épargne : ${rond10(ep)} aujourd'hui, environ ${rond10(avecC.bas.solde)} au plus bas en ${nomMois(avecC.bas.mois)}, crédit travaux compris (${rond10(aPrelever)}). Déjà annoncés : ${annonces}.`, "");
          else
          dit("comptable", "directeur", `Sans l'argent du crédit travaux, l'épargne (${rond10(ep)}) passerait sous zéro en ${nomMois(zero.mois)}, jusqu'à environ ${rond10(sansC.bas.solde)}. ${avecC.bas.solde >= 0 ? `Avec les ${rond10(aPrelever)} encore à prélever, elle resterait à ${rond10(avecC.bas.solde)} au plus bas` : "Même avec ce crédit, elle passerait sous zéro"}. Il faut de vraies factures de moins de 3 mois, et compter environ deux semaines. Déjà annoncés : ${annonces}.`, "orange");
        } else dit("comptable", "directeur", `À prévoir d'ici 6 mois : ${L.map((x) => `${eur(x.montant)} (${x.quoi}, le ${dateFr(x.quand)})`).join(" ; ")}. ` +
          (apres >= (cap.reserve || 0) ? `L'épargne (${eur(Math.round(ep))}) le couvre et garde la réserve de sécurité.`
            : apres >= 0 ? `L'épargne (${eur(Math.round(ep))}) le couvre, mais il ne restera qu'environ ${eur(Math.round(apres))}, sous la réserve conseillée de ${eur(Math.round(cap.reserve || 0))} : mettre de côté chaque mois d'ici là.`
            : `L'épargne (${eur(Math.round(ep))}) ne suffit pas : il manque environ ${eur(Math.round(-apres))}.`) + (aPrelever > 0 ? ` En plus, ${eur(Math.round(aPrelever))} peuvent être prélevés sur le crédit travaux, avec des factures de moins de 3 mois.` : ""), apres >= (cap.reserve || 0) ? "" : "orange");
      }
    }
    // Perspective : cash-flow mensuel des biens loués, et ce qu'il devient quand les biens en préparation seront loués
    const loues = R.biens.filter((b) => b.loue);
    if (loues.length) {
      const cf = loues.reduce((t, b) => t + (b.cashflow || 0), 0);
      const T = tenueProjet(R), abs = T?.retard || 0;
      dit("comptable", "directeur", `Cash-flow des biens loués : ${cf - abs >= 0 ? "+" : ""}${eur(Math.round(cf - abs))}/mois${abs ? ` sans le loyer en retard (${cf >= 0 ? "+" : ""}${eur(Math.round(cf))} s'il était payé)` : ""}, après crédits et ${loues.every((b) => b.chargesReelles != null) ? `frais réels (${eur(Math.round(loues.reduce((t, b) => t + b.chargesReelles, 0)))} par mois en moyenne sur 12 mois : énergie, charges, internet, assurance, précompte)` : "charges"}.` + (T && T.etapes.length > 1 ? ` Tous les biens à louer ensemble : ${T.avantImpot >= 0 ? "+" : ""}${eur(Math.round(T.avantImpot))}/mois aujourd'hui, avant impôt. Impôt compris : ${T.etapes.slice(1).map((e) => `${e.reste >= 0 ? "+" : ""}${eur(Math.round(e.reste))}/mois ${e.cle === "loue" ? "quand tout sera loué" : `à partir de ${nomMois(e.quand.slice(0, 7))} (fin du différé)`}`).join(", puis ")}. Détail : Biens → « Le projet tient-il ? ».` : ""), cf - abs >= 0 ? "" : "orange");
    }
    { const an = +AUJ.slice(0, 4), I = impotsBiens(R, an); if (I.imposable > 0) dit("comptable", "directeur", `Impôts : le cash-flow affiché est avant impôts. Pour ${an}, le revenu cadastral des biens à louer ajoute environ ${eur(I.bas)} à ${eur(I.haut)} d'impôt (hors taxe communale), soit ${eur(Math.round(I.bas / 12))} à ${eur(Math.round(I.haut / 12))} par mois. Détail et montants à déclarer : Bureau → Dossier impôts.${I.manque.length ? ` Revenu cadastral manquant : ${I.manque.map((b) => b.nom).join(", ")}.` : ""}`); }
    if (R.total.principalMois > 0) {
      const surLoues = R.biens.filter((b) => b.loue).reduce((t, b) => t + (b.principalMois || 0), 0);
      dit("comptable", "directeur", `Patrimoine : chaque mois, environ ${eur(Math.round(R.total.principalMois))} de crédits sont remboursés en capital${surLoues ? ` (dont ${eur(Math.round(surLoues))} sur les biens loués)` : ""}. À valeur des biens égale, ton patrimoine net grandit donc d'environ ${eur(Math.round(progression(R).gain12 / 100) * 100)} sur les 12 prochains mois. Détail dans Biens → Faire progresser le patrimoine.`);
    }
  }

  // --- Secrétaire ---
  const rappels = (S.cfg.evenements || []).filter((e) => e.rappel && !e.fait && !inutile(e, S.cfg, R.baux, AUJ)).sort((a, b) => a.rappel.localeCompare(b.rappel)); // plus de requête à déposer quand tout est payé
  for (const b of R.baux.filter((x) => !x.termine && x.totalDu > 0)) {
    const r = rappels.find((e) => e.locataire === b.nom);
    const jr = r ? joursEntre(AUJ, r.rappel) : null, quandR = r ? (jr < 0 ? `le ${dateFr(r.rappel)} (en retard)` : jr === 0 ? "aujourd'hui" : jr === 1 ? `demain (${dateFr(r.rappel)})` : `le ${dateFr(r.rappel)}`) : "";
    const enCours = (S.cfg.procedures || []).some((p) => p.locataire === b.nom && p.statut !== "terminée" && (p.etapes || []).some((e) => !e.fait));
    dit("secretaire", "comptable", enCours ? "La procédure est en cours, j'en donne la suite à Marc." : r ? `Prévu ${quandR} pour ${b.nom} : ${titreRappel(r, S.cfg.evenements).titre}.` : `Rien de prévu pour ${b.nom} : je propose un rappel de loyer (à te faire valider).`);
  }
  const attenteS = (S.cfg.suivis || []).filter((x) => x.statut === "attente" && !paiementRecu(x, R.baux, S.cfg));
  const enRetard = attenteS.filter((x) => x.relance && x.relance <= AUJ);
  if (attenteS.length) { const tri = [...attenteS].sort((a, b) => (a.relance || "9").localeCompare(b.relance || "9"));
    dit("secretaire", "directeur", `J'attends ${pl(attenteS.length, "réponse")} : ${tri.map((x) => `${x.a.split(" (")[0]} – ${(x.objet || "").split(" (")[0].split(" + ")[0]}${x.relance ? (x.relance <= AUJ ? ` (relance en retard depuis le ${dateFr(x.relance)})` : ` (relance le ${dateFr(x.relance)})`) : ""}`).join(" ; ")}.`, enRetard.length ? "orange" : ""); }
  const proches = rappels.filter((e) => !R.paiementsVus?.[e.id] && joursEntre(AUJ, e.rappel) <= 7);
  const idx = S.res.baux.filter((b) => !b.termine && b.indexation && b.indexation.loyer && !b.indexation.dejaFait && b.indexation.gain > 0);
  if (idx.length && S.cfg.alertes?.indexer_locataires_en_place) dit("secretaire", "comptable", `Indexation à envoyer : ${idx.map((b) => `${b.nom} +${eur(b.indexation.gain)}/mois`).join(", ")}, soit ${eur(idx.reduce((t, b) => t + b.indexation.gain, 0) * 12)} de plus par an. La lettre est prête (Bureau → Courriers → Indexation).`, "orange");
  const finissants = S.res.baux.filter((b) => !b.termine && b.bail.fin && b.relocation?.gain > 0 && b.bail.fin >= AUJ && joursEntre(AUJ, b.bail.fin) <= Math.max(S.cfg.alertes?.jours_avant_fin_bail || 120, 136));
  // À moins de 120 jours, le message « se libère le… » donne déjà le nouveau loyer
  const partants = finissants.filter((b) => (b.bail.renouveler === false || b.bail.conge_envoye || b.bail.conge_locataire) && joursEntre(AUJ, b.bail.fin) >= 120);
  // Règle de la maison : à partir de 5 colocataires, logement collectif → permis de location (salubrité + sécurité incendie), autres normes et budgets
  for (const b of R.biens.filter((x) => (x.chambres || []).length >= 5 && !x.permis_location))
    dit("location", "directeur", `${b.nom} compte ${b.chambres.length} chambres : à partir de 5 colocataires, il faut un permis de location de la commune (salubrité et sécurité incendie). Aucun permis noté dans la fiche : à vérifier avant de relouer.`, "orange");
  if (partants.length) dit("location", "directeur", `Au changement de locataire, je remettrai le loyer à l'indice : ${partants.map((b) => `${b.bail.chambre} ${eur(b.relocation.base)} → ${eur(b.relocation.loyer)} (fin du bail le ${dateFr(b.bail.fin)})`).join(" ; ")}. Soit ${eur(partants.reduce((t, b) => t + b.relocation.gain, 0) * 12)} de plus par an.`);
  for (const c of bilanCharges(S.res)) {
    const nomB = c.bien.nom.split(" – ")[0], autres = c.aVerifier.map((x) => `« ${x.poste} » (${eur(x.total)})`).join(" et ");
    const tiers = c.viaTiers.map((v) => `dont ${eur(Math.round(v.recuperable))} payés via « ${v.poste} » (part mazout, eau et communs du dernier décompte ; l'assurance reste à ta charge)`).join(", ");
    if (tiers && c.couverture != null && !c.tropBas && c.couverture <= 120)
      dit("comptable", "directeur", `${nomB}, charges sur 12 mois : ${eur(c.provisions)} de provisions dues pour environ ${eur(Math.round(c.reel))} de frais récupérables, ${tiers}. Couverture : ${c.couverture} %, les provisions suffisent.${autres ? ` À vérifier : ${autres}.` : ""} Au décompte, encoder poste par poste le décompte annuel réel reçu pour cette provision.`);
    else if (c.couverture != null && (c.couverture > 120 || c.tropBas)) {
      const nb = Math.max(1, (c.bien.chambres || []).length), conseil = c.conseil;
      dit("comptable", "directeur", `${nomB}, charges sur 12 mois : ${eur(c.provisions)} de provisions dues pour environ ${eur(Math.round(c.reel))} de frais récupérables${tiers ? ", " + tiers : ""}. Couverture : ${c.couverture} %. ` +
        (c.tropBas ? `${c.couverture < 90 ? `Les provisions ne couvrent pas les frais : au décompte, il faudra réclamer environ ${eur(Math.round(-c.ecart))} au total (≈ ${eur(Math.round(-c.ecart / nb))} par chambre sur un an).` : "Cela suffit à peu près pour l'année passée, pas pour celle qui vient."} Pour les prochains baux, une provision d'environ ${eur(conseil)} par chambre couvrirait les frais${c.prevus.length && c.reelPrevu > c.reel ? ` (en comptant ${c.prevus.map((x) => `${x.poste.toLowerCase()} : ${eur(x.annuel)} par an annoncés par ${x.source}`).join(", ")}, soit environ ${eur(Math.round(c.reelPrevu))} de frais pour l'année à venir)` : ""}.`
          : `Les provisions dépassent les frais : prévoir un remboursement d'environ ${eur(Math.round(c.ecart))} au décompte, ou une provision d'environ ${eur(conseil)} par chambre pour les prochains baux.`) +
        (autres ? ` À vérifier : ${autres} (déjà refacturé au décompte précédent ?).` : "") + (tiers ? " Au décompte, encoder poste par poste le décompte annuel réel reçu pour cette provision." : ""), "orange");
    }
  }
  { const pr0 = controlePrecompte(S.res), attente = pr0.filter((x) => !x.paiements && x.bien.precompte_attente), pr = pr0.filter((x) => !attente.includes(x)), sans = pr.filter((x) => !x.paiements), avec = pr.filter((x) => x.paiements);
    if (sans.length) dit("comptable", "directeur", `Précompte immobilier : aucun paiement vu depuis 13 mois pour ${sans.map((x) => x.bien.nom.split(" – ")[0]).join(", ")}${avec.length ? ` (vu pour ${avec.map((x) => `${x.bien.nom.split(" – ")[0]} : ${eur(x.total)}`).join(", ")})` : ""}. Vérifier que l’avertissement-extrait de rôle a été payé, ou qu’un paiement a été classé sur le mauvais bien.`); }
  for (const x of controlePrecompte(S.res).filter((x) => !x.paiements && x.bien.precompte_attente)) dit("comptable", "directeur", `Précompte immobilier ${x.bien.nom.split(" – ")[0]} : ${x.bien.precompte_attente} Il n’est pas annulé pour autant : l’avertissement-extrait de rôle peut arriver plus tard, parfois pour plusieurs années d’un coup. Mieux vaut garder cet argent de côté.`, "");
  for (const a of abonnements(S.res).filter((a) => a.hausse))
    if (a.parLocataires) dit("comptable", "directeur", `${a.nom.split(" – ")[0]}, ${a.poste.toLowerCase()} (${a.fournisseur}) : +${Math.round(a.evol6 * 100)} % sur les 6 derniers mois. C'est payé par les locataires (${a.parLocataires}) : au prochain décompte de charges, je vérifierai que leurs provisions couvrent la hausse.`);
    else dit("comptable", "directeur", `${a.nom.split(" – ")[0]}, ${a.poste.toLowerCase()} (${a.fournisseur}) : +${Math.round(a.evol6 * 100)} % sur les 6 derniers mois par rapport à l'an passé (${eur(a.recent)} sur 12 mois). À faire : ${a.conseil}.`, "orange");
  for (const p of (S.cfg.procedures || []).filter((p) => p.statut !== "terminée")) {
    const suite = (p.etapes || []).find((e) => !e.fait), b = S.res.baux.find((x) => x.nom === p.locataire);
    const jA = p.audience ? joursEntre(AUJ, p.audience) : null;
    if (jA != null && jA >= 0 && jA <= 7) dit("secretaire", "directeur", `Audience ${p.type} pour ${p.locataire} le ${dateFr(p.audience)} : imprimer le décompte à jour (Société → Dossiers) et emporter les originaux des pièces.`, "rouge");
    else if (b && b.totalDu <= 0 && !(p.etapes || []).some((e) => e.id === "depot" && e.fait)) {
      const cg = !b.bail.conge_envoye && (p.etapes || []).some((e) => e.id === "conge" && !e.fait);
      dit("secretaire", "directeur", `${p.locataire} a tout payé : plus besoin de déposer la requête.${cg ? " Le congé, lui, reste à envoyer en recommandé si tu ne veux pas le garder : sans congé, son bail devient un bail de 9 ans." : ""} Ensuite, passe la procédure à « terminée » (Dossiers → Régler).`, cg ? "rouge" : "orange");
    }
    else if (suite) { if (b && p.montant && b.totalDu < p.montant - 0.5 && !(p.etapes || []).some((e) => e.id === "depot" && e.fait)) dit("secretaire", "directeur", `${p.locataire} a payé une partie : il doit encore ${eur(b.totalDu)} au lieu de ${eur(p.montant)}. Corriger le montant dans la requête avant de la déposer.`, "orange");
      const memeJour = suite.quand ? (p.etapes || []).filter((e) => !e.fait && e.quand === suite.quand) : [suite];
      const dS = dateEtape(suite.quand, AUJ), tard = dS ? joursEntre(dS, AUJ) : 0;
      dit("secretaire", "directeur", `Procédure ${p.locataire} : ${memeJour.length > 1 ? `${tard > 0 ? `en retard de ${pl(tard, "jour")} (prévu le ${suite.quand}), rien n'est coché` : `à faire le ${suite.quand}`} : ${memeJour.map((e, i) => `${i + 1}) ${e.libelle.split(" (")[0]}`).join(" ; ")}` : `prochaine étape « ${suite.libelle.split(" (")[0]} »${/au plus tard le \d/.test(suite.libelle) ? ", " + suite.libelle.match(/au plus tard le \d\S*\d/)[0] : ""}${suite.quand ? " (" + suite.quand + (tard > 0 ? `, en retard de ${pl(tard, "jour")}` : "") + ")" : ""}`}.${tard > 0 ? " Si c'est déjà fait, coche les étapes dans Dossiers." : ""}${b?.arriere ? ` Dû aujourd'hui : ${eur(b.arriere + (b.dettesDues || 0))}.` : ""}`, tard > 0 ? "rouge" : p.statut === "en attente" ? "" : "orange"); }
  }
  for (const c of chambresARelouer(S)) {
    if (c.sansRenom && c.bail?.renouveler !== false) {
      const lim = new Date(Date.parse(c.bail.fin) - 91 * 864e5).toISOString().slice(0, 10), bx = S.res.baux.find((x) => x.nom === c.locataire);
      const pp = bx ? prolongation(bx.bail) : null;
      dit("location", "secretaire", `Le bail de ${c.locataire} (${c.nom}) finit le ${dateFr(c.bail.fin)}. Bon locataire : on lui propose de rester ${pp?.possible ? "jusqu'au " + dateFr(pp.nouvelleFin) : "avec un bail de 9 ans"} (lettre « Renouvellement » dans sa fiche). ${lim < AUJ ? "Attention : le délai de 3 mois est passé, vérifier où on en est." : "Sa réponse, par e-mail, avant le " + dateFr(lim) + "."} Pas d'annonce tant qu'il n'a pas dit qu'il part.`, joursEntre(AUJ, lim) <= 45 ? "orange" : "");
      continue;
    }
    if (c.sansRenom) { const lim = new Date(Date.parse(c.bail.fin) - 99 * 864e5).toISOString().slice(0, 10);
      const pr = (S.cfg.procedures || []).find((p) => p.locataire === c.locataire && p.statut !== "terminée"), st = pr && (pr.etapes || []).find((e) => e.id === "conge" && !e.fait);
      dit("location", "directeur", st
        ? `Renom de ${c.nom} : ${(() => { const d = dateEtape(st.quand, AUJ), r = joursEntre(AUJ, lim); return d && d < AUJ ? `prévu le ${st.quand}, pas coché. S'il n'est pas parti, le poster au plus vite en recommandé : ${r > 1 ? `il reste ${r} jours` : r >= 0 ? "c'est le dernier moment" : "le délai prudent est dépassé"}` : `prévu${st.quand ? " le " + st.quand : ""} avec la procédure, en recommandé`; })()} (garder la preuve de dépôt). Dernier délai pour qu'il arrive 3 mois avant la fin du bail (${dateFr(c.bail.fin)}) : le ${dateFr(lim)}. Sans renom, le bail continue et la chambre ne se libère pas.`
        : `Renom de ${c.nom} pas encore envoyé : à poster en recommandé au plus tard le ${dateFr(lim)} (il doit arriver 3 mois avant la fin du bail, le ${dateFr(c.bail.fin)}). Sans renom, le bail continue et la chambre ne se libère pas.`, AUJ >= new Date(Date.parse(lim) - 14 * 864e5).toISOString().slice(0, 10) ? "rouge" : "orange"); }
    const j = c.libre ? 0 : joursEntre(AUJ, c.libreLe), ok = (c.R.candidats || []).some((x) => x.statut === "Retenu");
    if (ok) continue;
    if (c.R.annonce_publiee) { const jp = joursEntre(c.R.annonce_publiee, AUJ), nc = (c.R.candidats || []).filter((x) => x.statut !== "Refusé").length;
      if (jp >= 0) dit("location", "directeur", `${c.nom} : annonce en ligne depuis ${pl(jp, "jour")}, ${nc ? pl(nc, "candidat") + " à départager : visites, puis dossier complet" : "aucun candidat noté"}.${!nc && jp >= 21 ? " Après 3 semaines sans candidat : revoir les photos, le texte ou le loyer." : ""}`, !nc && jp >= 21 ? "orange" : ""); continue; }
    if (j <= AVANCE_ANNONCE) dit("location", "directeur", `${c.nom} ${c.libre ? "est libre" : `se libère le ${dateFr(c.libreLe)}`} : il faut publier l'annonce maintenant (${eur(c.loyer)} + charges). Le texte est prêt dans Société → Chambres à relouer.`, "orange");
    else if (j <= 120) dit("location", "directeur", `${c.nom} se libère le ${dateFr(c.libreLe)}. Je publierai l'annonce vers le ${dateFr(new Date(Date.parse(c.libreLe) - AVANCE_ANNONCE * 864e5).toISOString().slice(0, 10))}, à ${eur(c.loyer)}${c.ancien && c.ancien !== c.loyer ? ` (avant : ${eur(c.ancien)})` : ""} + ${eur(c.charges)} de charges${c.charges > c.ancCharges ? ` (avant : ${eur(c.ancCharges)}, trop peu pour les frais réels ; modifiable avec « Régler »)` : ""}.`);
  }
  const dejaDits = new Set(R.baux.filter((x) => !x.termine && x.totalDu > 0).map((x) => x.nom)), enProc = new Set((S.cfg.procedures || []).filter((p) => p.statut !== "terminée").map((p) => p.locataire)), autresProches = proches.filter((e) => !dejaDits.has(e.locataire) && !enProc.has(e.locataire));
  const rapRetard = autresProches.filter((e) => e.rappel < AUJ), rapSem = autresProches.filter((e) => e.rappel >= AUJ), court = (e) => `${dateFr(e.rappel).slice(0, 5)} ${e.locataire ? e.locataire + " – " : ""}${String(e.texte || e.type || "note").split(/ : |\. /)[0].slice(0, 60)}`;
  if (rapSem.length) dit("secretaire", "directeur", `${pl(rapSem.length, "rappel")} cette semaine : ${rapSem.map(court).join(" ; ")}.`);
  if (rapRetard.length) dit("secretaire", "directeur", `${pl(rapRetard.length, "rappel")} en retard, à faire ou à clôturer : ${rapRetard.slice(0, 4).map(court).join(" ; ")}${rapRetard.length > 4 ? ` ; et ${rapRetard.length - 4} de plus` : ""}.`, "orange");

  // --- Archiviste ---
  const ar = E.archiviste;
  if (ar?.dossiers?.locataires?.length) {
    const inc = ar.dossiers.locataires.filter((d) => d.manque > 0).sort((a, b) => (b.manque / b.total) - (a.manque / a.total));
    if (inc.length) dit("archiviste", "secretaire", `Dossiers de locataires incomplets : ${inc.map((d) => `${d.nom} ${d.total - d.manque}/${d.total}`).join(", ")}. Il manque surtout les attestations d’assurance incendie des locataires : lettre « Demande de documents » prête dans chaque fiche.`, inc.some((d) => d.total - d.manque <= 1) ? "orange" : "");
  }
  if (ar && ar.date) {
    for (const t of pointsGroupes(ar.urgents || [])) dit("archiviste", "secretaire", t, "orange");
    if (!ar.urgents?.length) dit("archiviste", "directeur", `Contrôle du ${dateFr(ar.date)} : ${ar.fichiers} fichiers, rien d'urgent${ar.bleu ? `, ${ar.bleu} petits points de rangement` : ""}.`);
  }

  // --- Agent de location ---
  for (const b of R.biens.filter((x) => x.location && !x.loue)) {
    const L = b.location, et = L.etapes || [], reste = et.filter((e) => !e.fait);
    const travaux = reste.filter((e) => e.groupe === "Travaux"), oblig = reste.filter((e) => e.groupe === "Obligations");
    const mk = (E.marche || {})[b.id];
    if (mk && mk.m2) {
      const ref = mk.pareils.nb >= 3 ? mk.pareils.mediane : mk.parM2;
      const ecart = ref ? Math.round(ref - L.loyer_vise) : 0;
      dit("location", "comptable", `${b.nom} : loyer visé ${eur(L.loyer_vise)}. Annonces d'appartements à moins de ${mk.rayon} km : ${String(mk.m2.toFixed(1)).replace(".", ",")} €/m² en médiane (≈ ${eur(mk.parM2)} pour ${L.surface} m²)${mk.pareils.nb >= 3 ? `, ${mk.pareils.nb} biens de taille proche à ${eur(mk.pareils.mediane)} en médiane` : ""}. L'expertise disait ${eur(L.valeur_locative_expertise)}.${ecart > 50 ? ` Le loyer visé semble prudent : on pourrait tester un peu plus haut.` : ecart < -50 ? ` Le loyer visé est au-dessus du marché.` : ""}`);
    }
    dit("location", "directeur", travaux.length
      ? `${b.nom} pas encore prêt : ${pl(travaux.length, "étape")} de travaux (${travaux.map((e) => e.libelle.split(" (")[0].toLowerCase()).join(", ")}) et ${pl(oblig.length, "obligation")} avant de louer. ${L.fin_travaux_prevue ? `Fin prévue le ${dateFr(L.fin_travaux_prevue)} : je lance l'annonce ${L.semaines_avant || 4} semaines avant.` : "Il me faut une date de fin de travaux prévue pour planifier l'annonce."}${L.loyer_vise ? ` Chaque mois de retard coûte environ ${eur(L.loyer_vise)} de loyer.` : ""}${(() => { const bloq = travaux.map((e) => [e, (S.cfg.suivis || []).find((x) => x.statut === "attente" && x.relance && e.libelle.split(" ")[0].length > 3 && x.objet.toLowerCase().includes(e.libelle.split(" ")[0].toLowerCase().replace(/s$/, "")))]).find(([, x]) => x); return bloq ? ` Point critique : ${bloq[0].libelle.split(" (")[0].toLowerCase()}, on attend ${bloq[1].a} (relance le ${dateFr(bloq[1].relance)}) ; un retard décale toute la mise en location.` : ""; })()}`
      : `${b.nom} : travaux finis. Reste ${pl(reste.length, "étape")} pour louer : ${reste.slice(0, 3).map((e) => e.libelle.split(" (")[0].toLowerCase()).join(", ")}.`, travaux.length ? "" : "vert");
    { const so = soucisPlanning(L, AUJ), sansDate = travaux.filter((e) => !e.prevu);
      if (so.length) dit("location", "directeur", `Planning de ${b.nom} à revoir : ${so.slice(0, 3).join(" ; ")}. Corrige les dates ou la fin des travaux dans Société → Dossiers.`, "orange");
      if (L.fin_travaux_prevue && sansDate.length && joursEntre(AUJ, L.fin_travaux_prevue) <= 30) dit("location", "directeur", L.fin_travaux_prevue < AUJ
        ? `La fin des travaux de ${b.nom} était prévue le ${dateFr(L.fin_travaux_prevue)}, mais ${pl(travaux.length, "étape")} de travaux ne sont pas cochées : donne-moi une nouvelle date (bouton « Régler »).`
        : `Fin des travaux de ${b.nom} dans ${pl(joursEntre(AUJ, L.fin_travaux_prevue), "jour")}, mais sans date pour : ${sansDate.map(nomEtape).join(", ")}. Dates à fixer avec les entreprises pour savoir si la fin tient.`, "orange"); }
    if (L.fin_travaux_prevue) {
      const jAvant = joursEntre(AUJ, L.fin_travaux_prevue) - 7 * (L.semaines_avant || 4);
      const annonce = et.find((e) => e.id === "annonce");
      const reserve = (L.candidats || []).some((c) => c.statut === "Retenu" || c.statut === "Pressenti");
      if (reserve) {} else if (jAvant <= 0 && annonce && !annonce.fait) dit("location", "directeur", `C'est le moment de publier l'annonce de ${b.nom} (fin des travaux le ${dateFr(L.fin_travaux_prevue)}). Le texte est prêt dans Société → Dossiers → Annonce ; il faut les photos.`, "orange");
      else if (jAvant > 0 && jAvant <= 21) dit("location", "directeur", `Dans ${pl(jAvant, "jour")}, je voudrais publier l'annonce de ${b.nom} : prévoir les photos.`);
    }
    const cands = L.candidats || [];
    const pressenti = cands.find((c) => c.statut === "Retenu" || c.statut === "Pressenti");
    const rs = (b.chambres || []).map((x) => x.reserve).find(Boolean);
    if (rs) dit("location", "directeur", `${b.nom} : bail signé avec ${rs.nom}, entrée le ${dateFr(rs.bail.debut)} (dans ${pl(joursEntre(AUJ, rs.bail.debut), "jour")}). D’ici là : travaux et obligations terminés, garantie versée sur un compte bloqué, état des lieux d’entrée fixé, bail enregistré.`, joursEntre(AUJ, rs.bail.debut) <= 21 ? "orange" : "");
    else if (pressenti) { const loyerTot = (+pressenti.loyer_propose || +L.loyer_vise || 0) + (+L.provision_charges || 0), nc = noteCandidat(pressenti, L);
      dit("location", "directeur", `Locataire ${pressenti.statut === "Retenu" ? "retenu" : "pressenti"} pour ${b.nom} : ${pressenti.nom}${pressenti.loyer_propose ? ` à ${eur(pressenti.loyer_propose)}` : ""}. Pas d'annonce tant qu'il confirme. Avant de signer : ${+pressenti.revenus ? `revenus ${eur(+pressenti.revenus)}/mois (${nc.ratio >= 3 ? "suffisants" : "moins de 3 fois le loyer : demander un garant"})` : `ses revenus (au moins 3 fois le loyer charges comprises, soit ${eur(3 * loyerTot)} nets par mois, sinon un garant)`}, un bail écrit et la garantie locative.`); }
    { const autres = cands.filter((c) => c !== pressenti && c.statut !== "Refusé"); if (autres.length) { const bons = autres.filter((c) => noteCandidat(c, L).niveau === "vert"); dit("location", "directeur", `${pl(autres.length, pressenti ? "autre candidat" : "candidat")} pour ${b.nom}, dont ${bons.length} avec des revenus d'au moins 3 fois le loyer.`); } }
    if (et.find((e) => e.id === "assurance" && !e.fait)) { const dem = (S.cfg.suivis || []).find((x) => x.statut === "attente" && (!x.bien || x.bien === b.id) && /assurance/i.test(x.objet || ""));
      dit("location", "secretaire", dem ? `Je ne peux pas louer sans l'attestation d'assurance de l'immeuble : je compte sur ta relance.` : "Sans attestation d'assurance incendie de l'immeuble, je ne peux pas louer : il faut la demander au syndic.", dem ? "" : "orange"); }
  }

  // --- Chasseur ↔ Comptable ---
  const ch = E.chasseur;
  const avis = {};
  if (ch && ch.date) {
    const go = (ch.go || []).slice(0, 3);
    const nbSrc = (ch.sources || []).length;
    if (!go.length) dit("chasseur", "directeur", `Passage du ${dateFr(ch.date)} : ${ch.lus} annonces lues${nbSrc > 1 ? ` sur ${nbSrc} sources` : ""}, rien de sûr à 10 % ou plus pour l'instant${(ch.pepites || []).some((p) => !enchereFinie(p)) ? ", mais des pistes à vérifier" : ""}.`);
    // Le bien le plus proche de la règle commune parmi ceux qu'on peut payer, et ce qui lui manque
    const aPortee = capacite(R, E)?.maintenant?.budget || 0, toutCompris = (b) => b.a_creer?.budget || b.budget || b.prix;
    const vus = [...new Map([...(ch.go || []), ...(ch.surveiller || []), ...(ch.pepites || [])].filter((b) => !enchereFinie(b) && !b.sous_option && (!aPortee || toutCompris(b) <= aPortee)).map((b) => [String(b.id), b])).values()].map((b) => ({ b, o: oeilPatrimoine(b, S.cfg.regle_achat) })).filter((x) => x.o).sort((x, y) => y.o.oui - x.o.oui || y.o.net - x.o.net);
    if (vus.length && !vus[0].o.valide) { const { b, o } = vus[0]; dit("chasseur", "directeur", `Aucun bien ${aPortee ? `à notre portée (${eur(aPortee)} tout compris) ` : ""}ne passe nos quatre questions. Le plus proche : ${b.ville} à ${eur(b.prix)}, ${o.oui} sur 4. Il lui manque : ${[...o.non, ...o.inconnu].map((x) => x.q.toLowerCase() + (x.ok == null ? " (valeur à estimer)" : "")).join(", ")}.${(() => { const p = prixRegle(b, S.cfg.regle_achat); return !p?.prix ? "" : sousMiseAPrix(b, p.prix) ? ` Offre minimum : ${eur(b.prix)}, donc on n'enchérit pas. À revoir seulement si personne n'offre et que le notaire baisse le prix de départ à ${eur(p.prix)} ou moins.` : b.prix > p.prix ? ` Il passerait à ${eur(p.prix)} au plus.` : o.inconnu.length ? ` Il faut qu'il vaille au moins ${eur(p.valeurAuPrix)} après travaux.` : ""; })()}`); }
    // Pour plus tard : avec la capacité attendue une fois les loyers prévus arrivés, un bien qui passe avec 10 % de négociation au plus
    const bientot = capacite(R, E)?.apres?.budget || 0;
    if (bientot > aPortee) { const x = [...new Map([...(ch.surveiller || []), ...(ch.pepites || [])].map((b) => [String(b.id), b])).values()].filter((b) => !enchereFinie(b) && !b.sous_option && !flou(b) && !(b.alertes || []).some((a) => a.bloque) && toutCompris(b) > aPortee && toutCompris(b) <= bientot).map((b) => ({ b, p: prixRegle(b, S.cfg.regle_achat) })).filter(({ b, p }) => p?.prix && !sousMiseAPrix(b, p.prix) && p.prix >= .9 * b.prix).sort((x, y) => x.b.prix / x.p.prix - y.b.prix / y.p.prix)[0];
      if (x) { const r = repli(x.b); dit("chasseur", "directeur", `Pour plus tard, quand les loyers prévus arriveront : ${x.b.ville}, ${eur(x.b.prix)}${x.b.prix > x.p.prix ? `, passerait notre règle à ${eur(x.p.prix)}` : ", passe notre règle"}. Environ ${eur(toutCompris(x.b))} tout compris.${r && r.cashflow < 0 ? ` Risque : si la colocation ne prend pas, il manquerait environ ${eur(-r.cashflow)} par mois.` : ""}`); } }
    const pannes = (ch.sources || []).filter((x) => x.erreur);
    // message_panne (rapport du chasseur) : texte du jour, ou null = panne déjà signalée, on se tait ; absent = ancien format
    const anciennes = pannes.filter((x) => x.message_panne === undefined), textesPanne = pannes.filter((x) => x.message_panne).map((x) => x.message_panne);
    if (anciennes.length) textesPanne.unshift(`Source illisible ce matin : ${anciennes.map((x) => x.nom).join(", ")}. Je réessaie demain.`);
    if (textesPanne.length) dit("chasseur", "directeur", textesPanne.join(" "), "orange");
    const moyens = capacite(R, E)?.maintenant?.budget, pepites = (ch.pepites || []).filter((p) => !enchereFinie(p)).map((p) => ({ ...p, urgent: urgentPour(p, moyens) }));
    for (const p of [...pepites].sort((x, y) => (y.urgent ? 1 : 0) - (x.urgent ? 1 : 0)).slice(0, 6)) {
      const pr = prixRegle(p, S.cfg.regle_achat);
      if (pr && sousMiseAPrix(p, pr.prix) && S.cfg.avis_chasseur?.[p.id]?.avis !== "oui") continue; // offre minimum au-dessus de notre limite : inutile de la proposer
      const trop = moyens > 0 && toutCompris(p) > moyens, hors = !!pr && p.prix > pr.prix;
      const regle = `${hors ? (pr.prix && sousMiseAPrix(p, pr.prix) ? ` Offre minimum : ${eur(p.prix)}, trop cher pour notre règle : on n'enchérit pas, sauf si le notaire baisse le prix de départ.` : pr.prix ? ` Notre règle : ${eur(pr.prix)} au plus.` : " Ne passe pas notre règle, même moins cher.") : ""}${trop ? ` Trop cher pour nous aujourd'hui : environ ${eur(toutCompris(p))} tout compris.` : ""}`;
      const fin = p.fin_enchere ? ` Fin de l'enchère : ${dateFr(p.fin_enchere.slice(0, 10))}${p.fin_enchere.length > 10 ? " à " + p.fin_enchere.slice(11, 16) : ""}.` : "";
      dit("chasseur", "directeur", `${p.urgent ? "URGENT – " : ""}Pépite (score ${p.score}) : ${p.raison} Source : ${[...new Set((p.sources || [{ nom: p.source }]).map((x) => x.nom))].join(" + ")}.${fin}${regle}${(() => { const act = Math.max(p.enchere_actuelle || 0, p.prix || 0); return /dépassée/.test(p.raison || "") ? "" : p.prix_max && act > p.prix_max ? ` Déjà au-dessus du prix qui donne 10 % (${eur(act)}${p.enchere_actuelle ? " en enchère" : ""} pour ${eur(p.prix_max)}) : hors de nos critères à ce prix.` : p.enchere_actuelle ? ` Enchère actuelle : ${eur(p.enchere_actuelle)}.` : ""; })()}`, p.urgent ? "rouge" : hors || trop ? "" : "vert");
    }
    if (pepites.length) dit("directeur", "chasseur", `Bien noté. Les faits viennent des annonces, le reste est ton estimation : on vérifie sur place avant toute offre.`);
    const baisses = [...(ch.go || []), ...(ch.surveiller || [])].filter((b) => b.baisse);
    if (baisses.length) dit("chasseur", "directeur", `Baisse de prix : ${baisses.slice(0, 3).map((b) => `${b.ville} ${eur(b.prix)} (−${b.baisse.pct} %, ${String(b.rendement).replace(".", ",")} % estimé)`).join(" ; ")}. Un vendeur qui baisse est souvent prêt à négocier.`, "orange");
    const vp = [...(ch.go || []), ...(ch.surveiller || [])].filter((b) => b.vente_publique && !enchereFinie(b));
    if (vp.length) dit("chasseur", "directeur", `Vente publique (enchères) : ${vp.slice(0, 3).map((b) => `${b.ville} mise à prix ${eur(b.prix)}`).join(" ; ")}. Vérifier la date et les conditions de vente avant de miser.`);
    // Le chasseur présente les biens à 10 % ; le comptable répond une fois pour tous ceux qu'on ne peut pas suivre (raisons communes), et en détail pour les autres.
    const refus = [];
    for (const b of go) {
      const v = avisAchat(cap, b, S.cfg.regle_achat); avis[b.id] = v;
      if (v.ok) {
        dit("chasseur", "comptable", `${b.ville} : ${b.titre || "bien"} à ${eur(b.prix)}, rendement estimé ${String(b.rendement).replace(".", ",")} %, budget tout compris ~${eur(v.budget)}. On peut se positionner ?`);
        dit("comptable", "chasseur", `Oui, c'est dans nos moyens${v.cfNouveau != null ? ` (cash-flow estimé ${eur(v.cfNouveau)}/mois)` : ""}. Je préviens le directeur.`, "vert");
      } else refus.push({ b, v });
    }
    if (refus.length) {
      const communes = refus[0].v.raisons.filter((r) => refus.every((x) => x.v.raisons.includes(r)));
      dit("chasseur", "comptable", `${pl(refus.length, "bien")} à 10 % ou plus : ${refus.map(({ b, v }) => `${b.ville} ${eur(b.prix)} (${String(b.rendement).replace(".", ",")} %, ~${eur(v.budget)} tout compris)`).join(" ; ")}. On peut se positionner ?`);
      dit("comptable", "chasseur", `Pas maintenant${communes.length ? ` : ${communes.join(" ")}` : ""}${refus.some(({ v }) => v.raisons.length > communes.length) ? ` En plus : ${refus.filter(({ v }) => v.raisons.length > communes.length).map(({ b, v }) => `${b.ville} – ${v.raisons.filter((r) => !communes.includes(r)).join(" ").replace(/\.$/, "")}`).join(" ; ")}.` : ""}`);
    }
  }

  const attente = (S.cfg.messages_directeur || []).filter((m) => m.statut === "nouveau");
  if (attente.length) dit("patron", "directeur", `${pl(attente.length, "message")} de toi en attente : « ${attente[0].texte.slice(0, 90)}${attente[0].texte.length > 90 ? "…" : ""} »`);

  // --- Directeur → toi : 3 points visibles (plus s'il y a plus de 3 urgences), le reste dans « suite » ---
  const points = [], ajoutePoint = (a, texte = a.texte) => points.push({ texte: poli(texte), niveau: a.niveau || "", ...(a.niveau === "rouge" ? {} : titreAlerte(a)) });
  const dejaLoc = new Set();
  // Le directeur dit aussi CE QU'IL FAUT FAIRE et QUAND : la prochaine action prévue sous 3 jours pour ce locataire.
  const action = (loc) => { const r = rappels.find((e) => e.locataire === loc && joursEntre(AUJ, e.rappel) <= 3); if (!r) return ""; const j = joursEntre(AUJ, r.rappel);
    let t = r.texte.replace(/^Décidé le [^:]+:\s*/i, "").replace(/\s*\([^)]*\)/g, "").replace(/\s+([.,;])/g, "$1").trim();
    if (t.length > 220) { t = t.slice(0, 220); t = t.slice(0, t.lastIndexOf(" ")).replace(/[,;:]$/, "") + "…"; }
    return ` → ${j <= 0 ? "aujourd'hui" : j === 1 ? "demain" : "le " + dateFr(r.rappel)} : ${t}`; };
  const sujets = alertesGroupees(R.alertes, R);
  // Toutes les urgences, même deux pour la même personne (ex. une audience et un recommandé à envoyer)
  for (const a of sujets.filter((x) => x.niveau === "rouge")) { const suivi = a.locataire && !dejaLoc.has(a.locataire) && !a.cle.startsWith("proc:") ? action(a.locataire) : ""; if (a.locataire) dejaLoc.add(a.locataire); ajoutePoint(a, a.texte + suivi); }
  const okAchat = Object.entries(avis).find(([, v]) => v.ok);
  if (okAchat) { const b = ch.go.find((x) => String(x.id) === okAchat[0]); ajoutePoint({ cle: "achat", niveau: "vert", texte: `Achat possible : ${b.ville}, ${eur(b.prix)} (${String(b.rendement).replace(".", ",")} % estimé). Demande-moi l'analyse complète avant de visiter.` }); }
  for (const a of sujets.filter((x) => x.niveau === "orange")) ajoutePoint(a);
  if (points.length < 3 && cap.feu !== "vert") ajoutePoint({ cle: "capacite", niveau: "", texte: `Capacité d'achat : en pause (${pl(cap.regles.filter((r) => !r.ok).length, "règle bloque", "règles bloquent")}). Le comptable surveille.` });
  const vus = Math.max(3, points.filter((x) => x.niveau === "rouge").length), priorites = points.slice(0, vus), suite = points.slice(vus);
  return { cap, msgs, note: priorites.map((x) => x.texte), priorites, suite, avis };
}

// ---------- Bulletin : les chiffres de chaque employé (vert = objectif atteint) ----------
export function bulletin(S) {
  const E = S.base, R = S.res, AUJ = R.AUJ;
  const pc = (a, b) => (b ? Math.round((100 * a) / b) : 100);
  const actifs = R.baux.filter((b) => !b.termine);
  const aJour = actifs.filter((b) => !(b.totalDu > 0)).length;
  const attente = (S.cfg.suivis || []).filter((x) => x.statut === "attente");
  const retard = attente.filter((x) => x.relance && x.relance <= AUJ).length;
  const dos = E.archiviste?.dossiers, tot = (l) => (l || []).reduce((a, d) => [a[0] + d.total - d.manque, a[1] + d.total], [0, 0]);
  const [pb, tb] = tot(dos?.biens), [pl, tl] = tot(dos?.locataires);
  const ch = E.chasseur || {}, jCh = ch.date ? Math.round((new Date(AUJ) - new Date(ch.date)) / 864e5) : null;
  const jAr = E.archiviste?.date ? Math.round((new Date(AUJ) - new Date(E.archiviste.date)) / 864e5) : null;
  const vides = R.biens.filter((b) => b.location && !b.loue).length;
  const libres = chambresARelouer(S).filter((c) => c.libre).length;
  return {
    comptable: [["Locataires à jour de loyer", `${aJour}/${actifs.length}`, aJour === actifs.length], ["Loyers en retard", eur(actifs.reduce((a, b) => a + (b.totalDu > 0 ? b.totalDu : 0), 0)), aJour === actifs.length]],
    secretaire: [["Réponses attendues", String(attente.length), true], ["Relances en retard", String(retard), retard === 0]],
    archiviste: [["Dernier contrôle", jAr == null ? "jamais" : jAr === 0 ? "aujourd’hui" : `il y a ${jAr} j`, jAr != null && jAr <= 7], ["Pièces des biens", tb ? `${pb}/${tb} (${pc(pb, tb)} %)` : "–", pc(pb, tb) >= 80], ["Pièces des locataires", tl ? `${pl}/${tl} (${pc(pl, tl)} %)` : "–", pc(pl, tl) >= 80]],
    chasseur: [["Dernier passage", jCh == null ? "jamais" : jCh === 0 ? "aujourd'hui" : `il y a ${jCh} j`, jCh != null && jCh <= 1], ["Annonces lues", String(ch.lus ?? "–"), (ch.lus || 0) > 0], ["Pépites du jour", String((ch.pepites || []).length), true]],
    location: [["Logements à louer", String(vides), true], ["Chambres libres", String(libres), libres === 0]],
  };
}

// ---------- Vue ----------
export function vueSociete(S) {
  const { cap, msgs, priorites, suite } = societe(S);
  const E = S.base, R = S.res;
  const etat = {
    directeur: "chaque matin", comptable: `à jour le ${dateFr(R.genere?.slice(0, 10) || R.AUJ)}`, secretaire: `à jour le ${dateFr(R.genere?.slice(0, 10) || R.AUJ)}`,
    archiviste: E.archiviste?.date ? `contrôle du ${dateFr(E.archiviste.date)}` : "pas encore passé", chasseur: E.chasseur?.date ? `passage du ${dateFr(E.chasseur.date)}` : "pas encore passé", location: "chaque matin",
  };
  const role = { location: "louer le 64", comptable: "loyers, crédits, capacité", secretaire: "courriers, rappels", archiviste: "documents", chasseur: "annonces Immoweb, Immovlan, notaires" };
  const carte = (a) => `<div class="agent"><span class="ico">${icone(a)}</span><div class="qui"><b>${a === "directeur" ? "Directeur" : NOMS[a]}</b><span class="gris petit">${a === "directeur" ? "coordonne, note du matin" : role[a]}</span></div><span class="gris petit n">${a === "directeur" ? "chaque matin" : etat[a]}</span></div>`;
  const m = cap.maintenant, ap = cap.apres, pctT = (x) => (x == null ? "–" : (x * 100).toFixed(0) + " %");
  const DESCR = {
    directeur: "Lit tes messages chaque matin, répartit le travail entre les agents et t'écrit la note du jour.",
    comptable: "Suit les loyers, les factures, les crédits et ta capacité d'achat. Repère les hausses d'abonnements.",
    secretaire: "Prépare les courriers (rappels, mises en demeure, renoms), suit les réponses attendues et les procédures.",
    archiviste: "Contrôle les documents chaque semaine : baux, assurances, attestations, échéances.",
    chasseur: "Cherche chaque matin des biens à acheter (Immoweb, Immovlan, notaires et enchères Biddit) selon ta stratégie et te signale les pépites.",
    location: "Prépare les mises en location : annonces, photos, candidats, chambres à relouer.",
  };
  const sous = S.ssoc || "equipe";
  const travaille = () => true; // tout le monde est au travail, 24 h/24 et 7 j/7
  const seg = `<div class="segments">${[["equipe", "L’équipe"], ["dossiers", "Dossiers"], ["finances", "Finances"]].map(([v, l]) => `<button class="${v === sous ? "actif" : ""}" data-a="segSoc" data-x="${v}">${l}</button>`).join("")}</div>`;
  const consignes = (a) => (S.cfg.messages_directeur || []).filter((m) => m.destinataire === a).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 5);
  const etatMsg = { nouveau: ["orange", "en attente"], lu: ["bleu", "en cours"], fait: ["vert", "fait"] };
  if (sous === "equipe" && S.agent) {
    const a = S.agent, mm = msgs.filter((x) => x.de === a), cc = consignes(a);
    const extra = { directeur: prioritesDuJour(priorites, suite), location: R.biens.filter((b) => b.location && !b.loue).map(blocLocation).join("") + blocChambres(S), comptable: blocAbonnements(S), secretaire: blocSuivis(S) + blocProcedures(S), chasseur: blocChasseur(E.chasseur, S.cfg, capacite(R, E).maintenant.budget), archiviste: blocArchiviste(E.archiviste) }[a] || "";
    return seg + `<p><a href="#" data-a="voirAgent">← Équipe</a></p>
    <div class="carte fiche-agent">${personnage(a, travaille(a))}<div class="ligne"><div><b style="font-size:20px">${PERSOS[a].prenom}</b> <span class="gris">· ${NOMS[a]}</span></div><span class="badge ${travaille(a) ? "vert" : "gris"}">${travaille(a) ? "au travail" : "en pause"}</span></div><div class="gris petit">${etat[a]}</div>
    <p style="margin:12px 0 0">${DESCR[a]}</p><p class="gris petit" style="margin:8px 0 0"><b>Sa part dans l'objectif :</b> ${PART[a]}</p><div class="boutons"><button class="btn principal" data-a="consigneAgent" data-x="${a}">Donner une consigne</button></div></div>
    ${(bulletin(S)[a] || []).length ? `<h2>Son bulletin</h2><div class="equipe">${bulletin(S)[a].map(([l, v, ok]) => `${(() => { const q = String(v).match(/^(\d+)\/(\d+)/); return q ? `<div class="agent" style="display:block"><div class="ligne"><span>${h(l)}</span><b>${q[1]} sur ${q[2]}</b></div><div class="hb-p" style="margin-top:8px"><i class="${ok ? "vert" : "orange"}" style="width:${Math.max(1, 100 * q[1] / (+q[2] || 1)).toFixed(1)}%"></i></div></div>` : `<div class="agent"><div class="qui"><span>${h(l)}</span></div><span class="badge ${ok ? "vert" : "orange"}">${h(v)}</span></div>`; })()}`).join("")}</div>` : ""}
    ${extra}
    <div class="carte groupe">${bloc("dit-" + a, "Ce que dit " + PERSOS[a].prenom, pl(mm.length, "message"), mm.length ? `<div class="fil">${mm.map((x) => `<div class="evt ${x.niveau || ""}"><div><div class="petit gris">à ${PERSOS[x.a]?.prenom || NOMS[x.a] || x.a}</div>${corpsMsg(x, "dit")}</div></div>`).join("")}</div>` : `<p class="gris petit">Rien à signaler aujourd'hui.</p>`)}${bloc("consignes-" + a, "Tes consignes", cc.length ? String(cc.length) : "aucune", cc.length ? `<div class="equipe">${cc.map((m) => { const [c, t] = etatMsg[m.statut] || etatMsg.nouveau; return `<div class="agent"><div class="qui"><span>${h(m.texte)}</span><span class="gris petit">${h(m.date)}${m.reponse ? " · " + h(m.reponse) : ""}</span></div><span class="badge ${c}">${t}</span></div>`; }).join("")}</div>` : `<p class="gris petit">Aucune consigne pour l'instant.</p>`)}</div>`;
  }
  if (sous === "equipe") {
    const ligneMsg = (x) => { const p = PERSOS[x.de]; return `<div class="evt ${x.niveau || ""}"><span class="pastille-av" style="background:${p ? p.habit : "#8b91a1"}">${p ? p.prenom[0] : "•"}</span><div><div class="petit gris">${p ? p.prenom : NOMS[x.de] || x.de} → ${PERSOS[x.a]?.prenom || NOMS[x.a] || x.a}</div>${corpsMsg(x, "eq")}</div></div>`; };
    const nbMsg = (S.cfg.messages_directeur || []).length;
    return seg + prioritesDuJour(priorites, suite) + `<div class="boutons" style="margin:0 0 12px"><button class="btn principal" data-a="ecrireDirecteur">Écrire à Marc</button></div>` + bureauVivant(S, msgs, etat, travaille) + `<p class="gris petit" style="text-align:center">Touche un employé pour voir son travail et lui donner une consigne.</p>
    <div class="carte groupe">${blocRegle(S)}${bloc("tes-messages", "Tes messages", nbMsg ? String(nbMsg) : "", filDirecteur(S))}${bloc("echanges", "Ce que l’équipe se dit", pl(msgs.length, "message"), `<div class="fil">${msgs.map(ligneMsg).join("") || `<p class="gris">Calme plat.</p>`}</div>`)}${bloc("journal", "Journal des jours passés", "", blocJournal(S))}</div>
    <p class="gris petit">Les agents ne contactent personne et ne paient rien : tout ce qui sort passe par toi.</p>`;
  }
  if (sous === "dossiers") {
    const d = blocProcedures(S) + R.biens.filter((b) => b.location && !b.loue).map(blocLocation).join("") + blocChambres(S) + blocSuivis(S);
    return seg + (d.trim() ? d : `<p class="gris">Aucun dossier en cours.</p>`);
  }
  if (sous === "finances") return seg + `<h2 style="margin-top:8px">Capacité d'achat <span class="badge ${cap.feu === "vert" ? "vert" : "orange"}">${cap.feu === "vert" ? "feu vert" : "en pause"}</span></h2>
  <div class="carte">
    <small class="gris">Budget possible aujourd'hui, tout compris</small><div class="gros moyen">${eur(m.budget)}</div>
    ${ap.budget > m.budget ? `<div class="gris petit">${eur(ap.budget)} quand les loyers prévus arrivent</div>` : ""}
    <div class="hb">${jauge("Taux d'endettement", cap.tauxActuel || 0, cap.P.taux_endettement_max, pctT(cap.tauxActuel))}${jauge("Dettes sur la valeur des biens", cap.dettes / cap.valeur, cap.P.ltv_max, pctT(cap.dettes / cap.valeur))}</div>
    <ul class="regles">${cap.regles.map((r) => `<li class="${r.ok ? "oui" : "non"}">${h(r.texte)}</li>`).join("")}</ul>
    ${bloc("mois-capacite", "Chaque mois", "", barres([{ nom: "Revenus du travail", v: cap.revenus, texte: eur(cap.revenus), sous: (cap.parPersonne || []).length > 1 ? cap.parPersonne.map((p) => `${p.nom} ${eur(p.moyenne)}`).join(" · ") : "" }, { nom: "Loyers hors charges", v: cap.loyers, texte: eur(cap.loyers) }, { nom: "Mensualités de crédit", v: cap.mensualites, texte: "− " + eur(cap.mensualites), ton: "neutre", sous: cap.mensualites - S.res.total.credits > 1 ? `${eur(S.res.total.credits)} aujourd'hui, ${eur(cap.mensualites)} quand les différés seront finis` : "" }]) + `<p class="gris petit">Épargne : ${eur(cap.epargne)}, dont la réserve à garder.</p>`)}
    ${bloc("calcul-capacite", "Comment c’est calculé", "", `<p class="gris petit">Calcul du comptable, à la manière d'une banque : toutes les mensualités ≤ ${pctT(cap.P.taux_endettement_max)} des revenus (loyers comptés à ${pctT(cap.P.part_loyers)}, loyer du futur bien compris à ${pctT(cap.P.rendement_nouveau)} de rendement), dettes ≤ ${pctT(cap.P.ltv_max)} de la valeur des biens, réserve de ${cap.P.reserve_mois} mois de mensualités gardée sur l'épargne${cap.garanties ? `, plus ${eur(cap.garanties)} de garanties à rendre aux locataires` : ""}. Le plus bas des deux plafonds l'emporte (aujourd'hui : ${m.limite}). Crédits en différé comptés à leur mensualité pleine. Estimation, pas une décision de banque.</p>`, { simple: true })}
  </div>` + blocProchainAchat(S, cap) + blocAbonnements(S);
  return seg;
}

function filDirecteur(S) {
  const liste = (S.cfg.messages_directeur || []).slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  if (!liste.length) return `<p class="gris petit">Écris ici une info, une question ou une consigne : le directeur la lit chaque matin et la transmet au bon employé.</p>`;
  const etat = { nouveau: ["orange", "en attente"], lu: ["bleu", "en cours"], fait: ["vert", "fait"] };
  return `<div style="display:grid;gap:8px">${liste.map((m) => { const [c, t] = etat[m.statut] || etat.nouveau; return `<div class="carte" style="margin:0;padding:9px 12px">
    <div class="ligne"><b>Toi</b><span class="badge ${c}">${t}</span></div><div class="gris petit">${h(m.date)}</div><div style="margin-top:4px">${h(m.texte)}</div>
    ${m.reponse ? `<div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--bord)"><b>Directeur</b>${m.pour ? ` → ${h(NOMS[m.pour] || m.pour)}` : ""}<div class="gris petit">${h(m.reponse_date || "")}</div><div style="margin-top:4px">${h(m.reponse)}</div></div>` : `<div class="gris petit" style="margin-top:6px">Le directeur le lira demain matin.</div>`}
  </div>`; }).join("")}</div>`;
}

// Étapes qui doivent être finies avant celle-ci
const bloquants = (e, et) => (e.apres || []).map((id) => et.find((x) => x.id === id)).filter((x) => x && !x.fait);
const nomEtape = (e) => e.libelle.split(" (")[0].toLowerCase();
function infoEtape(e, et) {
  const bl = bloquants(e, et), t = [e.prevu ? `prévu le ${dateFr(e.prevu)}` : "", e.cout > 0 ? `reste ${eur(e.cout)} à payer` : "", bl.length ? `après : ${bl.map(nomEtape).join(", ")}` : ""].filter(Boolean).join(" · ");
  return t ? `<span class="gris petit" style="display:block">${h(t)}</span>` : "";
}
// Incohérences du planning : étape en retard, dans le mauvais ordre, ou après la fin annoncée
export function soucisPlanning(L, AUJ) {
  const et = L.etapes || [], out = [];
  for (const e of et) if (!e.fait && e.prevu) {
    if (e.prevu < AUJ) out.push(`« ${nomEtape(e)} » était prévu le ${dateFr(e.prevu)}`);
    for (const a of bloquants(e, et)) if (a.prevu && a.prevu > e.prevu) out.push(`« ${nomEtape(e)} » est prévu le ${dateFr(e.prevu)}, avant « ${nomEtape(a)} » (${dateFr(a.prevu)})`);
    if (e.groupe === "Travaux" && L.fin_travaux_prevue && e.prevu > L.fin_travaux_prevue) out.push(`« ${nomEtape(e)} » est prévu le ${dateFr(e.prevu)}, après la fin des travaux annoncée (${dateFr(L.fin_travaux_prevue)})`);
  }
  return out;
}
function blocLocation(b) {
  const i = (window.__S?.cfg.biens || []).findIndex((x) => x.id === b.id);
  const L = b.location, et = L.etapes || [], faits = et.filter((e) => e.fait).length;
  const groupes = [...new Set(et.map((e) => e.groupe))];
  return `<h2>Location : ${h(b.nom)}</h2><div class="carte">
    <div class="ligne"><div><small class="gris">Loyer visé</small><div class="gros moyen">${eur(L.loyer_vise)}</div><div class="gris petit">+ ${eur(L.provision_charges ?? b.charges ?? 0)} de charges</div></div><div class="n"><small class="gris">Fin des travaux</small><div><b>${L.fin_travaux_prevue ? dateFr(L.fin_travaux_prevue) : "à fixer"}</b></div><button class="btn petit" style="margin-top:6px" data-a="reglerLocation" data-x="${b.id}">Régler</button></div></div>${phases(groupes.map((g) => { const x = et.filter((e) => e.groupe === g); return { nom: g, n: x.filter((e) => e.fait).length, tot: x.length }; }))}
    <div class="boutons" style="margin:8px 0"><button class="btn petit" data-a="annonceLocation" data-x="${b.id}">Annonce</button><button class="btn petit" data-a="photosLocation" data-x="${b.id}">Photos à prendre</button><button class="btn petit" data-a="ajouterCandidat" data-x="${b.id}">+ Candidat</button></div>
    ${blocCandidats(b)}
    ${blocPlancher(b)}
    ${groupes.map((g) => { const L1 = et.filter((e) => e.groupe === g), nf = L1.filter((e) => e.fait).length; return bloc(`loc-${b.id}-${g}`, g, `<span class="${nf === L1.length ? "pos" : ""}">${nf} / ${L1.length}</span>`, et.map((e, j) => [e, j]).filter(([e]) => e.groupe === g).sort(([a], [c]) => (a.apres || []).length - (c.apres || []).length).map(([e, j]) => `<div class="etape"><input type="checkbox" id="et_${b.id}_${j}" data-a="etapeLocation" data-x="${b.id}:${j}"${e.fait ? " checked" : ""}><label for="et_${b.id}_${j}" style="margin:0;flex:1${e.fait ? ";text-decoration:line-through;color:#888" : ""}">${h(e.libelle)}${e.fait ? "" : infoEtape(e, et)}</label>${e.fait ? "" : `<button class="btn petit" data-a="dateEtapeLoc" data-x="${b.id}:${j}" aria-label="Date et prix">${e.prevu || e.cout != null ? "✎" : "Date, prix"}</button>`}</div>`).join("")); }).join("")}
  </div>`;
}
function blocJournal(S) {
  const jours = (S.base.journal || []).slice().reverse();
  if (!jours.length) return `<p class="gris petit">Le journal commence demain matin : chaque jour, la note du directeur et les échanges y sont gardés.</p>`;
  const msgsDuJour = (d) => (S.cfg.messages_directeur || []).filter((m) => (m.date || "").startsWith(d) || (m.reponse_date || "").startsWith(d));
  return `${jours.map((j, i) => { const L = nouveaute(j, jours[i + 1]); return `<details class="carte" style="margin:0 0 8px;padding:9px 12px"><summary><b>${dateFr(j.date)}</b> · capacité ${j.capacite?.feu === "vert" ? "feu vert" : "en pause"} · ${L.length ? pl(L.length, "nouveauté") : "rien de neuf"}</summary>
    ${j.note?.length ? `<p class="petit" style="margin:8px 0 4px"><b>Note</b></p><ol class="petit" style="margin:0;padding-left:18px">${j.note.map((t) => `<li>${h(t)}</li>`).join("")}</ol>` : ""}
    ${msgsDuJour(j.date).map((m) => `<p class="petit" style="margin:6px 0"><b>Toi</b> : ${h(m.texte)}${m.reponse ? `<br><b>Directeur</b> : ${h(m.reponse)}` : ""}</p>`).join("")}
    <p class="petit" style="margin:8px 0 4px"><b>Ce qui a changé</b></p>${L.map((m) => `<div class="petit" style="margin:3px 0">${PERSOS[m.de]?.prenom || NOMS[m.de] || m.de} : ${h(m.texte)}</div>`).join("") || `<p class="gris petit">Mêmes messages que la veille.</p>`}
  </details>`; }).join("")}`;
}

// La secrétaire prépare l'e-mail de relance : il reste à le relire et l'envoyer soi-même.
function mailRelance(S, x) {
  const bl = (S.cfg.baux || {})[x.a] || {}, civ = bl.civilite || "Madame, Monsieur", nom = (bl.nom_courrier || x.a || "").split(" ").slice(-1)[0];
  const quoi = /document/i.test(x.objet) ? "les documents demandés (une photo ou un scan suffit)" : /renouvel/i.test(x.objet) ? "votre réponse au sujet du renouvellement de votre bail (un simple e-mail suffit : « oui, je souhaite rester » ou « non, je pars »)" : "votre réponse";
  const corps = `${civ === "Madame, Monsieur" ? civ : civ + " " + nom},\n\nSauf erreur de notre part, nous n'avons pas encore reçu ${quoi} (notre demande ${x.date_envoi ? "du " + dateFr(x.date_envoi) : "récente"}).\nPourriez-vous nous l'envoyer par retour d'e-mail dans les prochains jours ?\n\nMerci d'avance et bonne journée,\n${[].concat(S.cfg.bailleur?.noms || []).join(" et ")}`;
  return `<a class="btn petit" href="mailto:${encodeURIComponent(bl.email || "")}?subject=${encodeURIComponent("Rappel : " + x.objet)}&body=${encodeURIComponent(corps)}">Écrire la relance</a>`;
}

function blocSuivis(S) {
  const AUJ = S.res.AUJ;
  const liste = (S.cfg.suivis || []).map((x, i) => ({ ...x, i })).filter((x) => x.statut === "attente").sort((a, b) => (a.relance || "9").localeCompare(b.relance || "9"));
  return `<div class="ligne"><h2>Réponses attendues</h2><button class="btn petit" data-a="ajouterSuivi">+ Ajouter</button></div>
  ${liste.length ? `<div style="display:grid;gap:8px">${liste.map((x) => { const retard = x.relance && x.relance <= AUJ; return `<div class="carte" style="margin:0;padding:9px 12px;">
    <div class="ligne"><b>${h(x.a)}</b>${retard ? `<span class="badge orange">à relancer</span>` : ""}</div>
    <div style="margin:4px 0">${h(x.objet)}</div><div class="gris petit">${[x.date_envoi ? "Envoyé le " + dateFr(x.date_envoi) : "", x.relance ? (retard ? "relance prévue le " : "relance le ") + dateFr(x.relance) : ""].filter(Boolean).join(" · ").replace(/^r/, "R")}</div>
    <div class="boutons" style="margin-top:6px"><button class="btn petit" data-a="suiviRecu" data-x="${x.i}">Réponse reçue</button><button class="btn petit" data-a="suiviRelance" data-x="${x.i}">Relancé</button>${retard ? mailRelance(S, x) : ""}</div></div>`; }).join("")}</div>` : `<p class="gris petit">Aucune réponse attendue.</p>`}`;
}

// ---------- Agent de location : annonce et candidats ----------
export function annonceTexte(b) {
  const L = b.location, ch = L.provision_charges ?? b.charges ?? 0;
  const ville = (b.adresse || [])[1] || "";
  const dispo = L.fin_travaux_prevue ? "à partir du " + dateFr(ajoutJours(L.fin_travaux_prevue, 7 * (+L.semaines_avant || 0))) : "rapidement";
  return [
    `À LOUER – ${ville.replace(/^\d+\s*/, "")} : appartement entièrement rénové de ${L.surface} m², ${L.chambres || "?"} chambres`,
    "",
    `Situé ${L.situation || "au rez-de-chaussée d'une petite résidence avec ascenseur"}.`,
    "",
    "L'appartement vient d'être entièrement rénové : électricité neuve, salle de bain neuve, nouveaux châssis, nouveaux sols, cuisine équipée neuve.",
    "",
    "Il comprend :",
    "- un séjour lumineux avec cuisine équipée ;",
    `- ${L.chambres || "?"} chambres ;`,
    "- une salle de bain neuve ;",
    "- un chauffage central (consommation individuelle mesurée).",
    "",
    `Loyer : ${eur(L.loyer_vise)} par mois + ${eur(ch)} de provision de charges (chauffage, communs, ascenseur). Eau et électricité à charge du locataire.`,
    "Garantie locative : 2 mois de loyer.",
    `Disponible ${dispo}.`,
    `PEB : ${L.peb || "[à compléter avant de publier : classe et numéro du certificat, obligatoires]"}.`,
    "",
    "Visites sur rendez-vous. Merci d'indiquer dans votre message votre composition de ménage et les revenus nets du ménage.",
  ].join("\n");
}
export const PHOTOS = ["Séjour (2 angles, lumière du jour)", "Cuisine (vue d'ensemble + plan de travail)", "Chaque chambre", "Salle de bain", "Hall et rangements", "Façade et entrée de la résidence", "Vue depuis les fenêtres", "Compteurs (pour l'état des lieux, pas pour l'annonce)"];
export function noteCandidat(c, L) {
  const total = (+c.revenus || 0) + (c.garant ? (+c.revenus_garant || 0) * 0.5 : 0);
  const loyer = (L.loyer_vise || 0) + (L.provision_charges || 0);
  const ratio = loyer ? total / loyer : 0;
  const niveau = ratio >= 3 && c.dossier_complet ? "vert" : ratio >= 2.5 ? "orange" : "rouge";
  return { ratio, niveau };
}
function blocCandidats(b) {
  const L = b.location, cands = (L.candidats || []).map((c, j) => ({ ...c, j })).sort((a, b2) => noteCandidat(b2, L).ratio - noteCandidat(a, L).ratio);
  if (!cands.length) return "";
  return `<h4 style="margin:10px 0 4px">Candidats</h4>${cands.map((c) => { const n = noteCandidat(c, L); return `<div class="ligne" style="padding:6px 0;border-bottom:1px solid var(--bord)">
    <div><b>${h(c.nom)}</b> <span class="badge ${n.niveau}">${n.ratio ? n.ratio.toFixed(1).replace(".", ",") + " × le loyer" : "revenus ?"}</span><div class="gris petit">${h(c.statut || "Nouveau")}${c.visite ? " · visite le " + dateFr(c.visite) : ""}${c.dossier_complet ? " · dossier complet" : " · dossier incomplet"}${c.garant ? " · garant" : ""}</div></div>
    <span style="white-space:nowrap">${/Retenu|Pressenti/.test(c.statut || "") && !(b.chambres || []).some((x) => x.reserve || x.bail) ? `<button class="btn petit" data-a="creerBail" data-x="${b.id}:${c.j}">Créer son bail</button> ` : ""}<button class="btn petit" data-a="modifierCandidat" data-x="${b.id}:${c.j}">✎</button></span></div>`; }).join("")}
  ${bloc("aide-candidats", "Ce qu’on peut demander", "", `<p class="gris petit">Revenus nets du ménage comparés au loyer + charges (garant compté à moitié). On ne demande que ce que la loi permet : identité, composition de ménage, montant des revenus, preuve de paiement des loyers précédents.</p>`, { simple: true })}`;
}

// Paul : un message par sujet, avec tous les locataires concernés, au lieu d'un message par locataire
export function pointsGroupes(L) {
  const etats = [], gar = [], reste = [];
  for (const t of L) { const i = t.indexOf(" : "), nom = t.slice(0, i), m = t.match(/garantie de (.+?€)/);
    if (/État des lieux d’entrée introuvable/.test(t)) etats.push({ nom, t }); else if (i > 0 && m) gar.push({ nom, montant: m[1], t }); else reste.push(t); }
  if (etats.length > 1) { const rep = etats[0].t.match(/Repère utile : (.*)$/); reste.push(`État des lieux d’entrée introuvable pour ${etats.map((x) => x.nom).join(" et ")}.${rep && etats.every((x) => x.t.includes(rep[0])) ? " " + rep[0] : ""}`); } else reste.push(...etats.map((x) => x.t));
  if (gar.length > 1) reste.push(`${gar.length} garanties locatives sont gardées sur ton compte : ${gar.map((x) => `${x.nom} ${x.montant}`).join(", ")}. La loi wallonne (décret du 15/03/2018, art. 62) demande un compte bloqué au nom du locataire ; en attendant, elles doivent lui rapporter des intérêts.${gar.some((x) => /demander au juge/.test(x.t)) ? ` Pour ${gar.find((x) => /demander au juge/.test(x.t)).nom} : demander au juge de l'imputer sur la dette, pas besoin d'ouvrir un compte.` : ""} Pour les autres : voir avec ta banque.`); else reste.push(...gar.map((x) => x.t));
  return reste;
}

// Loyer plancher : à partir de quand le bien se paie tout seul
export function plancher(b) {
  const mens = (b.credits || []).reduce((t, c) => t + (c.mensualite_pleine || c.mensuel || 0), 0);
  return { mens: Math.round(mens), seuil: Math.round(mens), regle25: Math.round(mens / 0.75) };
}
function blocPlancher(b) {
  const p = plancher(b), L = b.location, cout = b.coutPrevu || b.coutTotal;
  const ligne = (r) => `<tr><td>${eur(r)}</td><td class="n">${cout ? ((r * 12 / cout) * 100).toFixed(1).replace(".", ",") + " %" : "–"}</td><td class="n ${r - p.mens >= 0 ? "pos" : "neg"}">${eur(r - p.mens)}</td><td class="n ${r * 0.75 - p.mens >= 0 ? "pos" : "neg"}">${eur(Math.round(r * 0.75 - p.mens))}</td></tr>`;
  const loyers = [...new Set([L.loyer_vise + 100, L.loyer_vise, L.loyer_vise - 50, L.loyer_vise - 100, p.regle25].map((x) => Math.round(x / 10) * 10))].sort((a, b2) => b2 - a);
  return bloc("plancher-" + b.id, "Quel loyer reste rentable ?", `à partir de ${eur(p.regle25)}`, `<div class="tableau"><table><tr><th>Loyer</th><th class="n">Rendement sur le coût</th><th class="n">Après crédits</th><th class="n">Après crédits et 25 % de frais</th></tr>${loyers.map(ligne).join("")}</table></div>
  <p class="gris petit">Crédits du bien : ${eur(p.mens)}/mois (mensualités pleines après le différé). Les « 25 % de frais » couvrent précompte, entretien, assurance et vide locatif. En dessous de ${eur(p.regle25)}, le bien ne se paie plus entièrement tout seul.</p>`);
}

// ---------- Agent de location : chambres de colocation à relouer ----------
// Annonce d'une chambre environ 2 mois et demi avant (libre le 1er avril -> mi-janvier)
const AVANCE_ANNONCE = 76;
export function chambresARelouer(S) {
  const R = S.res, AUJ = R.AUJ, jMax = Math.max(S.cfg.alertes?.jours_avant_fin_bail || 120, 136), out = [];
  // Provisions trop basses pour les frais réels : la prochaine location part avec la provision conseillée par le comptable
  const conseilCharges = Object.fromEntries(bilanCharges(R).filter((x) => x.couverture != null && x.tropBas).map((x) => [x.bien.id, x.conseil]));
  for (const b of R.biens) for (const ch of b.chambres || []) {
    const baux = R.baux.filter((x) => x.bail.chambre === ch.cle && !x.termine);
    const suivant = baux.some((x) => x.bail.debut > AUJ);
    const actuel = baux.find((x) => x.bail.debut <= AUJ);
    const rel = S.cfg.relocations?.[ch.cle] || {};
    if (rel.decision === "prolonge") continue;
    let libreLe = null, libre = false, ref = actuel;
    if (!actuel && !suivant) { libre = true; libreLe = AUJ; ref = R.baux.filter((x) => x.bail.chambre === ch.cle).sort((a, c) => (c.bail.fin || "").localeCompare(a.bail.fin || ""))[0]; }
    else if (actuel?.bail.fin && actuel.bail.fin >= AUJ && !suivant && joursEntre(AUJ, actuel.bail.fin) <= jMax) libreLe = new Date(Date.parse(actuel.bail.fin) + 864e5).toISOString().slice(0, 10);
    else continue;
    const conseil = ref?.relocation?.loyer || ref?.bail.loyer_base || 0;
    const ancCharges = ref?.bail.provision_charges ?? 0, conseilCh = Math.max(ancCharges, conseilCharges[b.id] || 0);
    const sansRenom = !libre && actuel && !actuel.bail.conge_envoye && !actuel.bail.conge_locataire;
    out.push({ bien: b, cle: ch.cle, sansRenom, bail: actuel?.bail, locataire: actuel?.nom, nom: `${b.nom.split(" – ")[0]} – ${ch.nom}`, libre, libreLe, R: rel, conseil, loyer: rel.loyer_vise || conseil, charges: rel.provision_charges ?? conseilCh, ancCharges, conseilCh, ancien: ref?.bail.loyer_base });
  }
  return out;
}
export function annonceChambre(c) {
  const ville = (c.bien.adresse || [])[1]?.replace(/^\d+\s*/, "") || "";
  const nb = (c.bien.chambres || []).length;
  return [
    `CHAMBRE À LOUER – ${ville} : colocation de ${nb} chambres`,
    "",
    `Chambre disponible ${c.libre ? "immédiatement" : "à partir du " + dateFr(c.libreLe)} dans une colocation de ${nb} personnes.`,
    "Espaces communs partagés : cuisine équipée, séjour, salle de bain.",
    "",
    `Loyer : ${eur(c.loyer)} par mois + ${eur(c.charges)} de provision de charges (chauffage, eau, électricité, internet et entretien des communs), avec un décompte chaque année.`,
    "Garantie locative : 2 mois de loyer.",
    "Bail d'un an, renouvelable.",
    `PEB : ${c.bien.peb || "[à compléter avant de publier : classe et numéro du certificat, obligatoires]"}.`,
    "",
    "Convient aux étudiants comme aux personnes qui travaillent. Visites sur rendez-vous : merci d'indiquer la date d'arrivée souhaitée et vos revenus nets, ou ceux de votre garant.",
  ].join("\n");
}
function blocChambres(S) {
  const L = chambresARelouer(S);
  if (!L.length) return "";
  return `<h2>Chambres à relouer</h2>${L.map((c) => { const Lc = { loyer_vise: c.loyer, provision_charges: c.charges };
    const cands = (c.R.candidats || []).map((x, j) => ({ ...x, j })).sort((a, b) => noteCandidat(b, Lc).ratio - noteCandidat(a, Lc).ratio);
    const k = encodeURIComponent(c.cle);
    return `<div class="carte"><div class="ligne"><h4 style="margin:0">${h(c.nom)}</h4><span class="badge ${c.libre ? "rouge" : "orange"}">${c.libre ? "libre" : "libre le " + dateFr(c.libreLe)}</span></div>
    ${c.sansRenom && c.bail?.renouveler !== false ? `<p style="margin:6px 0"><span class="badge orange">proposer de rester</span> <button class="btn petit" data-a="renouvChambre" data-x="${k}">Lettre de renouvellement</button> <button class="btn petit" data-a="renomEnvoye" data-x="${k}">Il part (congé reçu ou envoyé)</button></p>` : c.sansRenom ? `<p style="margin:6px 0"><span class="badge rouge">renom pas envoyé</span> <button class="btn petit" data-a="renomEnvoye" data-x="${k}">Renom envoyé</button></p>` : c.bail?.conge_envoye ? `<div class="gris petit">Renom envoyé le ${dateFr(c.bail.conge_envoye)}.</div>` : ""}
    <div class="gris petit">Loyer visé ${eur(c.loyer)} + ${eur(c.charges)} de charges${(c.ancien && c.ancien !== c.loyer) || c.ancCharges !== c.charges ? ` (avant : ${eur(c.ancien)} + ${eur(c.ancCharges)})` : ""}${c.conseil && c.loyer !== c.conseil ? ` · conseillé : ${eur(c.conseil)}` : ""}</div>
    <div class="boutons" style="margin:8px 0"><button class="btn petit" data-a="annonceChambre" data-x="${k}">Annonce</button><button class="btn petit" data-a="ajouterCandidatCh" data-x="${k}">+ Candidat</button><button class="btn petit" data-a="reglerChambre" data-x="${k}">Régler</button></div>
    ${cands.length ? cands.map((x) => { const n = noteCandidat(x, Lc); return `<div class="ligne" style="padding:6px 0;border-bottom:1px solid var(--bord)"><div><b>${h(x.nom)}</b> <span class="badge ${n.niveau}">${n.ratio ? n.ratio.toFixed(1).replace(".", ",") + " × le loyer" : "revenus ?"}</span><div class="gris petit">${h(x.statut || "Nouveau")}${x.visite ? " · visite le " + dateFr(x.visite) : ""}${x.garant ? " · garant" : ""}</div></div><span style="white-space:nowrap">${/Retenu|Pressenti/.test(x.statut || "") ? `<button class="btn petit" data-a="creerBailCh" data-x="${k}:${x.j}">Créer son bail</button> ` : ""}<button class="btn petit" data-a="modifierCandidatCh" data-x="${k}:${x.j}">✎</button></span></div>`; }).join("") : `<p class="gris petit">Aucun candidat noté.</p>`}
    </div>`; }).join("")}<p class="gris petit">Pour un étudiant, compte les revenus du garant (parents) dans la fiche. Rien n'est publié ni envoyé automatiquement.</p>`;
}

// ---------- Secrétaire : procédures (juge de paix) ----------
// Les grandes étapes côte à côte, chacune avec son avancement ; la première pas finie est « en cours »
function phases(L) {
  const ici = L.findIndex((x) => x.n < x.tot);
  return `<div class="phases">${L.map((x, i) => `<div class="${x.n >= x.tot ? "fini" : i === ici ? "ici" : ""}"><div class="hb-p"><i class="vert" style="width:${(100 * x.n / (x.tot || 1)).toFixed(1)}%"></i></div><b>${x.n >= x.tot ? "✓ " : ""}${h(x.nom)}</b><small>${x.n} / ${x.tot}</small></div>`).join("")}</div>`;
}
const avancement = (n, tot) => `<div class="hb-p" style="margin-top:10px"><i class="vert" style="width:${Math.max(1, 100 * n / (tot || 1)).toFixed(1)}%"></i></div><div class="gris petit" style="margin:5px 0 8px">${n} étape${n > 1 ? "s" : ""} sur ${tot} faite${n > 1 ? "s" : ""}</div>`;
function quandEtape(q, AUJ) {
  const m = String(q).match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if (!m) return `<small>${h(q)}</small>`;
  const d = `${m[3]}-${m[2]}-${m[1]}`, n = joursEntre(AUJ, d);
  return `<small class="${n <= 0 ? "neg" : n <= 3 ? "orange-t" : ""}">${n < 0 ? "en retard, prévu le " + q : n === 0 ? "aujourd'hui" : n === 1 ? "demain" : n <= 14 ? `dans ${n} jours, le ${q}` : "le " + q}</small>`;
}
function blocProcedures(S) {
  const P = (S.cfg.procedures || []).map((p, i) => ({ ...p, i })).filter((p) => p.statut !== "terminée");
  if (!P.length) return "";
  return `<h2>Procédures en cours</h2>${P.map((p) => { const et = p.etapes || [], faits = et.filter((e) => e.fait).length, b = S.res.baux.find((x) => x.nom === p.locataire);
    return `<div class="carte"><div class="ligne"><h4 style="margin:0">${h(p.type)} – ${h(p.locataire)}</h4><span class="badge ${p.statut === "en attente" ? "gris" : "orange"}">${h(p.statut)}</span></div>
    <div class="gris petit">${b ? "Dû aujourd'hui : " + eur(b.arriere + (b.dettesDues || 0)) : ""}${p.audience ? " · audience le " + dateFr(p.audience) : ""}</div>${avancement(faits, et.length)}
    ${(() => { const li = ([e, j]) => `<label class="pas"><input type="checkbox" data-a="etapeProcedure" data-x="${p.i}:${j}" ${e.fait ? "checked" : ""}><span>${h(e.libelle)}${e.fait && e.date ? `<small>fait le ${dateFr(e.date)}</small>` : e.quand ? quandEtape(e.quand, S.res.AUJ) : ""}</span></label>`, T = et.map((e, j) => [e, j]);
      // Les étapes datées d'abord, dans l'ordre des dates ; les autres gardent leur ordre
      const jour = (e) => { const m = String(e.quand || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? m[3] + m[2] + m[1] : "9"; }, reste = T.filter(([e]) => !e.fait).sort(([a, i], [c, j]) => jour(a).localeCompare(jour(c)) || i - j);
      return reste.slice(0, 3).map(li).join("") + (reste.length > 3 ? bloc("proc-suite-" + p.i, "Ensuite", pl(reste.length - 3, "étape"), reste.slice(3).map(li).join(""), { simple: true }) : "") + (faits ? bloc("proc-faits-" + p.i, "Déjà fait", String(faits), T.filter(([e]) => e.fait).map(li).join(""), { simple: true }) : ""); })()}
    ${p.note ? bloc("proc-note-" + p.i, "Notes du dossier", "", `<p class="gris petit">${h(p.note)}</p>`, { simple: true }) : ""}
    <div class="boutons" style="margin-top:8px"><button class="btn petit" data-a="reglerProcedure" data-x="${p.i}">Régler</button><button class="btn petit" data-a="decompteAudience" data-x="${h(p.locataire)}">Décompte pour l'audience</button></div></div>`; }).join("")}`;
}

// ---------- Comptable : abonnements et contrats ----------
function blocAbonnements(S) {
  const L = abonnements(S.res);
  if (!L.length) return "";
  const pc = (x) => (x == null ? "–" : (x > 0 ? "+" : "") + Math.round(x * 100) + " %");
  const tot = L.reduce((t, a) => t + a.recent, 0);
  const ligne = (a) => ({ nom: `${a.poste} · ${a.nom.split(" – ")[0]}`, v: Math.max(0, a.recent), texte: eur(Math.round(a.recent)), sous: `${a.fournisseur} · ~${eur(a.mois)}/mois${a.parLocataires ? " · payé par les locataires" : a.refacture ? ` · hors ${eur(a.refacture)} refacturés` : ""}`, droite: a.evol6 == null ? "" : `${a.evol6 > 0 ? "▲" : a.evol6 < 0 ? "▼" : ""} ${pc(a.evol6)}`, alerte: a.hausse && !a.parLocataires });
  const T = [...L].sort((a, b) => b.recent - a.recent), max = Math.max(...T.map((a) => a.recent), 1);
  return `<h2>Abonnements et contrats</h2><div class="carte"><small class="gris">12 derniers mois</small><div class="gros moyen">${eur(Math.round(tot))}</div><div class="gris petit">soit ${eur(Math.round(tot / 12))} par mois</div>
  ${barres(T.slice(0, 5).map(ligne), max)}${T.length > 5 ? bloc("abos-suite", `Voir les ${T.length - 5} autres`, "", barres(T.slice(5).map(ligne), max), { simple: true }) : ""}
  ${bloc("abos-aide", "Que veut dire la tendance", "", `<p class="gris petit">Les 6 derniers mois comparés aux mêmes 6 mois de l'an passé, remboursements déduits. En rouge : hausse de plus de 15 %, Claire te propose alors quoi faire.</p>`, { simple: true })}</div>`;
}

// ---------- Le bureau : les employés dessinés et animés ----------
const PERSOS = {
  directeur: { prenom: "Marc", peau: "#e8b896", cheveux: "#3b2a20", habit: "#7c9cff", coiffure: "court", accessoire: "tel" },
  comptable: { prenom: "Claire", peau: "#f1c7a5", cheveux: "#a0522d", habit: "#3ddc97", coiffure: "chignon", accessoire: "calc" },
  secretaire: { prenom: "Inès", peau: "#c98e68", cheveux: "#1d1512", habit: "#ff8fab", coiffure: "long", accessoire: "lettre" },
  archiviste: { prenom: "Paul", peau: "#f0c8a8", cheveux: "#9aa0a8", habit: "#f5b75b", coiffure: "barbe", accessoire: "dossiers" },
  chasseur: { prenom: "Thomas", peau: "#8d5a3b", cheveux: "#120c0a", habit: "#b18cff", coiffure: "boucles", accessoire: "loupe" },
  location: { prenom: "Léa", peau: "#f3d0b5", cheveux: "#e0b45a", habit: "#5fd3f3", coiffure: "queue", accessoire: "cle" },
};
const ACTIVITE = {
  directeur: "Prépare la note du matin", comptable: "Pointe les loyers et les factures", secretaire: "Relit les courriers en attente",
  archiviste: "Classe les documents", chasseur: "Épluche les annonces du jour", location: "Prépare les mises en location",
};
function cheveux(p) {
  const c = p.cheveux;
  switch (p.coiffure) {
    case "chignon": return `<circle cx="80" cy="30" r="7" fill="${c}"/><path d="M66 46c0-10 6-16 14-16s14 6 14 16c-3-6-8-8-14-8s-11 2-14 8z" fill="${c}"/>`;
    case "long": return `<path d="M66 45c0-10 6-15 14-15s14 5 14 15c-2-5-7-7-14-7s-12 2-14 7z" fill="${c}"/>`;
    case "barbe": return `<path d="M68 42c1-8 6-11 12-11s11 3 12 11c-3-3-7-4-12-4s-9 1-12 4z" fill="${c}"/><path d="M69 52c2 10 7 13 11 13s9-3 11-13c-2 4-6 5-11 5s-9-1-11-5z" fill="${c}"/>`;
    case "boucles": return `<g fill="${c}"><circle cx="70" cy="40" r="5"/><circle cx="76" cy="34" r="5.5"/><circle cx="84" cy="34" r="5.5"/><circle cx="90" cy="40" r="5"/><circle cx="80" cy="32" r="5"/></g>`;
    case "queue": return `<path d="M66 46c0-10 6-16 14-16s14 6 14 16c-3-6-8-8-14-8s-11 2-14 8z" fill="${c}"/><path class="queue" d="M93 40c6 2 8 9 5 16-1-6-3-9-6-11z" fill="${c}"/>`;
    default: return `<path d="M66 45c0-10 6-15 14-15s14 5 14 15c-2-5-7-7-14-7s-12 2-14 7z" fill="${c}"/>`;
  }
}
function objet(type) {
  switch (type) {
    case "calc": return `<g transform="translate(112 74)"><rect width="14" height="17" rx="2" fill="#2b3245" stroke="#3d4559"/><rect x="2" y="2" width="10" height="4" rx="1" fill="#3ddc97" class="ecran-calc"/><g fill="#5b6478"><rect x="2" y="8" width="3" height="3" rx=".6"/><rect x="6" y="8" width="3" height="3" rx=".6"/><rect x="10" y="8" width="2.5" height="3" rx=".6"/><rect x="2" y="12" width="3" height="3" rx=".6"/><rect x="6" y="12" width="3" height="3" rx=".6"/></g></g>`;
    case "lettre": return `<g class="vole" transform="translate(112 70)"><rect width="18" height="12" rx="2" fill="#eceef3"/><path d="M0 1l9 6 9-6" stroke="#8b91a1" fill="none" stroke-width="1.3"/></g>`;
    case "dossiers": return `<g transform="translate(110 66)"><rect y="12" width="20" height="5" rx="1" fill="#f5b75b"/><rect x="1" y="7" width="19" height="5" rx="1" fill="#7c9cff"/><rect x="2" y="2" width="17" height="5" rx="1" fill="#3ddc97" class="tiroir"/></g>`;
    case "loupe": return `<g class="balaie" transform="translate(116 72)"><circle r="6" fill="rgba(124,156,255,.18)" stroke="#b18cff" stroke-width="2"/><path d="M4 4l6 6" stroke="#b18cff" stroke-width="2.5" stroke-linecap="round"/></g>`;
    case "cle": return `<g class="balance" transform="translate(118 70)"><circle r="4.5" fill="none" stroke="#f5b75b" stroke-width="2"/><path d="M0 4.5v11M0 11h3M0 14h3" stroke="#f5b75b" stroke-width="2" stroke-linecap="round"/></g>`;
    default: return `<g transform="translate(112 64)"><rect width="9" height="16" rx="2" fill="#2b3245" stroke="#3d4559"/><rect x="1.5" y="2" width="6" height="10" rx="1" fill="#7c9cff" class="ecran-tel"/></g>`;
  }
}
function personnage(a, actif) {
  const p = PERSOS[a];
  return `<svg class="scene${actif ? " actif" : ""}" viewBox="0 0 160 112" aria-hidden="true">
    <ellipse cx="80" cy="104" rx="62" ry="5" fill="rgba(0,0,0,.35)"/>
    <rect x="60" y="40" width="40" height="44" rx="10" fill="#1f2433"/>
    <g class="respire">
      <path d="M58 92c0-17 10-27 22-27s22 10 22 27z" fill="${p.habit}"/>
      <path d="M74 66l6 7 6-7" fill="none" stroke="rgba(0,0,0,.18)" stroke-width="2"/>
      <rect x="76" y="56" width="8" height="10" rx="3" fill="${p.peau}"/>
      <g class="tete">
        ${p.coiffure === "long" ? `<path d="M64 46c0-11 7-17 16-17s16 6 16 17v22c0 3-2 4-5 4H69c-3 0-5-1-5-4z" fill="${p.cheveux}"/>` : ""}
        <circle cx="80" cy="47" r="13" fill="${p.peau}"/>
        ${cheveux(p)}
        <g class="yeux" fill="#1c1c22"><circle cx="75.5" cy="48" r="1.6"/><circle cx="84.5" cy="48" r="1.6"/></g>
        <path d="M76.5 53.5q3.5 2.5 7 0" stroke="#7a4a3a" stroke-width="1.3" fill="none" stroke-linecap="round"/>
        <ellipse class="lueur" cx="80" cy="50" rx="13" ry="12" fill="#7c9cff" opacity="0"/>
      </g>
    </g>
    <rect x="18" y="84" width="124" height="7" rx="3" fill="#2a3142"/>
    <rect x="26" y="91" width="4" height="13" rx="1.5" fill="#222839"/><rect x="130" y="91" width="4" height="13" rx="1.5" fill="#222839"/>
    <g class="bras-g"><rect x="60" y="78" width="13" height="7" rx="3.5" fill="${p.habit}"/><circle cx="72" cy="81.5" r="3.4" fill="${p.peau}"/></g>
    <g class="bras-d"><rect x="87" y="78" width="13" height="7" rx="3.5" fill="${p.habit}"/><circle cx="88" cy="81.5" r="3.4" fill="${p.peau}"/></g>
    <path d="M62 84h36l-3-16H65z" fill="#323a4e"/><circle class="logo" cx="80" cy="76" r="2" fill="#7c9cff"/>
    <g transform="translate(30 72)"><rect width="10" height="12" rx="2" fill="#eceef3"/><path d="M10 3h2a3 3 0 0 1 0 6h-2" stroke="#eceef3" stroke-width="1.6" fill="none"/>
      <path class="vapeur" d="M3 -2c-2-3 2-4 0-7M7 -2c-2-3 2-4 0-7" stroke="#8b91a1" stroke-width="1.2" fill="none" stroke-linecap="round"/></g>
    ${objet(p.accessoire)}
  </svg>`;
}
function momentJournee(d = new Date()) {
  // L'équipe travaille 24 h/24, 7 j/7 : seule l'ambiance change avec l'heure.
  const hr = d.getHours(), we = d.getDay() === 0 || d.getDay() === 6;
  if (hr >= 22 || hr < 6) return { cle: "nuit", titre: "Équipe de nuit · tout le monde bosse", ouvert: true };
  if (hr < 8) return { cle: "aube", titre: "Petit matin · l'équipe prépare ta journée", ouvert: true };
  if (hr < 12) return { cle: "jour", titre: (we ? "Week-end · " : "") + "Matinée · l'équipe est au travail", ouvert: true };
  if (hr < 14) return { cle: "jour", titre: (we ? "Week-end · " : "") + "Midi · on mange au bureau, ça continue", ouvert: true };
  if (hr < 19) return { cle: "jour", titre: (we ? "Week-end · " : "") + "Après-midi · l'équipe est au travail", ouvert: true };
  return { cle: "soir", titre: "Soirée · l'équipe continue", ouvert: true };
}
// Le titre d'une alerte sur une ligne, et son détail. Le texte de l'alerte (e-mail, notifications) ne change pas
export function titreAlerte(a) {
  if (a.titre) return { titre: a.titre, detail: a.detail };
  const t = String(a.texte), k = a.cle.split(":")[0], tout = (titre) => ({ titre, detail: t }); let m;
  if (k === "audience" && (m = t.match(/^(Audience au juge de paix) \([^)]*\) – ([^,]+),/))) return tout(`${m[1]} ${m[2]}`);
  if (k === "audience" && a.cle.endsWith(":suite")) return tout("Audience passée : noter le résultat");
  if (k === "fin" && (m = t.match(/^(Bail de .+?) \(.*?\) : (fin le \S+?)[,. ]/))) return tout(`${m[1]} : ${m[2]}`);
  if (k === "ech" && a.locataire && (m = t.match(/^.*? : ([\s\S]+)$/))) return tout(`${a.locataire} : ${titreCourt(m[1], true).titre.replace(/^./, (x) => x.toLowerCase())}`);
  if (k === "suivi" && (m = t.match(/^Pas encore de réponse de (.+?) \(/))) return tout(`Pas encore de réponse : ${m[1]}`);
  return titreCourt(t);
}
// Une alerte par sujet : partagé par l'accueil, les priorités de Marc et la note du matin
export function alertesGroupees(A, res) {
  // même personne, même jour : l'échéance du bail suffit, le rappel reste dans Bureau → Suivi
  A = A.filter((a) => !(a.cle.startsWith("rappel:") && a.locataire && A.some((x) => x.cle.startsWith("ech:") && x.locataire === a.locataire && x.quand === a.quand)));
  // Un rappel porte le nom de son sujet, pas sa date : « Copropriété : demain · … »
  A = A.map((a) => {
    const m = a.cle.startsWith("rappel:") && a.quand && a.texte.match(/^Rappel \d\S+(?: \([^)]*\))? : ([\s\S]+)$/); if (!m) return a;
    const n = joursEntre(res.AUJ, a.quand), q = n < 0 ? "En retard" : n === 0 ? "Aujourd'hui" : n === 1 ? "Demain" : "Le " + dateFr(a.quand), s = m[1].match(/^(.{4,60}?) : ([\s\S]+)$/);
    const e = (res.cfg?.evenements || []).find((x) => "rappel:" + x.id === a.cle), c = e ? titreRappel(e, res.cfg.evenements) : titreCourt(m[1]);
    return { ...a, titre: c.titre, detail: q + (c.detail ? " · " + c.detail : ""), texte: s ? `${s[1]} : ${q} · ${s[2].charAt(0).toUpperCase() + s[2].slice(1)}` : `Rappel ${q.toLowerCase()} : ${m[1]}` };
  });
  for (const p of A.filter((a) => a.cle.startsWith("proc:"))) {
    const nom = p.cle.split(":")[1], imp = A.find((a) => a.cle.startsWith("impaye:" + nom + ":")), ech = A.find((a) => a.cle.startsWith("ech:" + nom + ":")), b = res.baux.find((x) => x.nom === nom);
    if (!imp || !b) continue;
    const m = p.texte.match(/ – (à faire )?(.+?) : ([\s\S]+)$/), quoi = (m ? m[3] : p.texte).replace(/\s*Déjà fait \?.*$/, ""), e = ech?.texte.match(/ – (\d{2}\/\d{2})\/\d{4}.*? : ([\s\S]+)$/);
    const G = { ...p, texte: `${nom} · ${eur(Math.round(b.totalDu))} dus : ${m ? m[2].charAt(0).toUpperCase() + m[2].slice(1) + ", " : ""}${quoi}${e ? ` Le ${e[1]} : ${e[2].charAt(0).toLowerCase() + e[2].slice(1)}` : ""}` };
    A = A.filter((a) => a !== imp && a !== ech).map((a) => (a === p ? G : a));
  }
  const doc = A.filter((a) => /^archiv:.*:\d+$/.test(a.cle)); if (doc.length < 2) return A;
  const court = doc.map((a) => a.texte.split(/ \(| notée |\. /)[0].replace(/\.$/, "")), G = { cle: "archiv", niveau: "orange", texte: `${doc.length} points à régler dans tes dossiers : ${court.join(" ; ")}.` };
  return A.filter((a) => a === doc[0] || !(doc.includes(a) || /^archiv:.*:bleu$/.test(a.cle))).map((a) => (a === doc[0] ? G : a));
}
function prioritesDuJour(points, suite) {
  if (!points.length) return `<div class="prio calme"><span class="pastille-av" style="background:${PERSOS.directeur.habit}">M</span><div><b>Marc</b><div class="petit">Rien d'urgent aujourd'hui, la société tourne.</div></div></div>`;
  // Une urgence se lit en entier ; le reste tient sur une ligne
  const un = (x, i) => { const m = x.niveau === "rouge" && x.texte.match(/^(.{6,70}?) : ([\s\S]+)$/); return `<li class="${x.niveau}"><span class="num">${i + 1}</span>${x.niveau === "rouge" ? `<span class="urg">${m ? `<b>${h(m[1])}</b>${h(m[2].charAt(0).toUpperCase() + m[2].slice(1))}` : h(x.texte)}</span>` : ligne1("prio-" + x.titre, x, x.detail ? `<p>${h(x.detail)}</p>` : "")}</li>`; };
  return `<div class="prio"><div class="prio-tete"><span class="pastille-av" style="background:${PERSOS.directeur.habit}">M</span><div><b>Les priorités de Marc</b><div class="petit gris">Ce que tu dois regarder aujourd'hui</div></div></div>
    <ol>${points.map(un).join("")}</ol>${suite.length ? bloc("prio-suite", suite.length === 1 ? "Voir le dernier point" : `Voir les ${suite.length} autres points`, "", `<ol>${suite.map((x, i) => un(x, i + points.length)).join("")}</ol>`, { simple: true }) : ""}</div>`;
}
// Un message de l'équipe : sa première phrase sur une ligne, le reste au toucher. Un message rouge reste entier
const corpsMsg = (x, cle) => { const c = titreCourt(x.texte); return x.niveau === "rouge" ? `<div>${h(x.texte)}</div>` : ligne1(`${cle}-${x.de}-${c.titre}`, c, c.detail ? `<p>${h(c.detail)}</p>` : ""); };
// Journal : seulement ce qui a changé depuis la veille (et tout ce qui est rouge). Le journal enregistré reste complet
export const nouveaute = (jour, veille) => { const deja = new Set((veille?.msgs || []).map((m) => m.de + m.texte)); return (jour.msgs || []).filter((m) => m.niveau === "rouge" || !deja.has(m.de + m.texte)); };
function bureauVivant(S, msgs, etat, aujourdhuiTravaille) {
  const mj = momentJournee();
  const ordre = ["directeur", "comptable", "secretaire", "archiviste", "chasseur", "location"];
  const tache = (a) => { const m = msgs.find((x) => x.de === a); return m ? m.texte : ACTIVITE[a]; };
  const poste = (a, grand) => {
    const actif = mj.ouvert && aujourdhuiTravaille(a), p = PERSOS[a];
    const repos = mj.ouvert ? "En pause · " + etat[a] : mj.cle === "nuit" ? "Rentré · " + (aujourdhuiTravaille(a) ? "travail du jour fait" : "rien aujourd'hui") : "Arrive vers 8 h";
    return `<div class="poste${grand ? " grand" : ""}${actif ? "" : " pause"} cliquable" data-a="voirAgent" data-x="${a}">
      ${personnage(a, actif)}
      <div class="bulle"${actif ? ` data-taches="${h(JSON.stringify([...new Set([ACTIVITE[a], ...msgs.filter((x) => x.de === a).map((x) => x.texte)])]))}"` : ""}><span class="statut ${actif ? "on" : ""}"></span><span class="txt">${h(actif ? tache(a) : repos)}</span></div>
      <div class="nom"><b>${p.prenom}</b><span>${NOMS[a]}</span></div>
    </div>`;
  };
  return `<div class="open-space ${mj.cle}"><div class="horloge"><span class="lampe"></span>${mj.titre}<b>${new Date().toTimeString().slice(0, 5)}</b></div>
    <div class="postes">${ordre.map((a) => poste(a)).join("")}</div>
  </div>`;
}

