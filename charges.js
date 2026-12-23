// Comptable : les provisions de charges des locataires couvrent-elles les frais réels ?
// Sur les 12 derniers mois, pour chaque logement loué par chambre, compare les provisions dues
// aux frais récupérables relevés, et repère les gros postes NON récupérables qui ressemblent à des charges
// (chauffage, eau, provision versée à un tiers, régularisation) : ils sont peut-être oubliés au décompte.
// Aucune donnée personnelle ici (fichier public) : tout vient des données chiffrées.
import { decompte, ajoutJours } from "./calcul.js";

const r2 = (n) => Math.round(n * 100) / 100;
const RESSEMBLE_CHARGE = /provision|charge|chauffage|mazout|gaz|eau|r[ée]gul|communs|entretien/i;

export function bilanCharges(res) {
  const AUJ = res.AUJ, dd = ajoutJours(AUJ, -364);
  const recup = new Set(res.cfg.postes.filter((p) => p.recuperable).map((p) => p.nom));
  const out = [];
  for (const bien of res.cfg.biens.filter((b) => (b.chambres || []).length)) {
    const d = decompte(res, bien.id, dd, AUJ);
    if (!d || !d.occupants?.length) continue;
    // Moins de 3 mois de location : trop tôt pour juger les provisions
    const cles = new Set(bien.chambres.map((c) => c.cle)), debut = res.baux.filter((b) => cles.has(b.bail.chambre)).map((b) => b.bail.debut).sort()[0];
    if (!debut || debut > ajoutJours(AUJ, -90)) continue;
    const reel = r2(d.totalFactures || 0);
    const provisions = r2(d.occupants.reduce((s, o) => s + (o.provisions || 0), 0));
    const supplements = r2(d.occupants.reduce((s, o) => s + (o.supplementPaye || 0), 0));
    const autres = {};
    for (const f of res.factures.filter((f) => f.bien === bien.id && f.date >= dd && f.date <= AUJ && !recup.has(f.poste) && RESSEMBLE_CHARGE.test(f.poste)))
      autres[f.poste] = r2((autres[f.poste] || 0) + f.montant);
    // Provision versée à un tiers dont on connaît la répartition (ex. : mazout, eau, communs payés via le voisin) :
    // sa part récupérable compte dans les frais réels (estimation tirée du dernier décompte), l'assurance reste au propriétaire.
    const viaTiers = [];
    for (const p of res.cfg.postes.filter((p) => p.repartition_annuelle?.bien === bien.id && autres[p.nom] != null)) {
      const { bien: _b, source, ...parts } = p.repartition_annuelle;
      const total = r2(Object.values(parts).reduce((a, b) => a + b, 0));
      viaTiers.push({ poste: p.nom, verse: autres[p.nom], recuperable: total, parts, source });
      delete autres[p.nom];
    }
    const reelTotal = r2(reel + viaTiers.reduce((a, v) => a + v.recuperable, 0));
    const verifies = new Set(res.cfg.postes.filter((p) => p.verifie).map((p) => p.nom));
    const aVerifier = Object.entries(autres).filter(([poste, t]) => t >= 200 && !verifies.has(poste)).map(([poste, total]) => ({ poste, total }));
    // Frais annoncés par un fournisseur pour l'année à venir (cfg.frais_prevus) : remplacent le poste des 12 derniers mois pour conseiller la bonne provision
    const prevus = (res.cfg.frais_prevus || []).filter((x) => x.bien === bien.id && x.annuel > 0 && res.cfg.postes.find((p) => p.nom === x.poste)?.recuperable && (!x.jusquau || x.jusquau >= AUJ));
    const reelPrevu = r2(prevus.reduce((s, x) => s - (d.postes?.[x.poste] || 0) + x.annuel, reelTotal)), nb = Math.max(1, bien.chambres.length);
    const conseil = Math.ceil(Math.max(reelTotal, reelPrevu) / 12 / nb / 5) * 5;
    const couvPrevue = Math.round(100 * provisions / Math.max(reelTotal, reelPrevu, 1)), tropBas = couvPrevue < 90; // jugé sur l'année à venir aussi : le conseil ne change pas quand une vieille facture sort des 12 mois
    out.push({ bien, tropBas, prevus, reelPrevu, conseil, dd, df: AUJ, reel: reelTotal, reelFactures: reel, viaTiers, provisions, supplements, ecart: r2(provisions - reelTotal), couverture: reelTotal ? Math.round((provisions / reelTotal) * 100) : null, aVerifier });
  }
  return out;
}

// Comptable : le précompte immobilier de chaque bien a-t-il été payé dans les 13 derniers mois ?
// Un bien acheté cette année est exclu (le précompte de l'année est réglé chez le notaire).
export function controlePrecompte(res) {
  const AUJ = res.AUJ, depuis = ajoutJours(AUJ, -395), an = +AUJ.slice(0, 4);
  return res.cfg.biens.map((b) => {
    const p = res.factures.filter((f) => f.bien === b.id && /pr[ée]compte/i.test(f.poste) && f.date >= depuis);
    return { bien: b, paiements: p.length, total: r2(p.reduce((s, f) => s + f.montant, 0)), dernier: p.map((f) => f.date).sort().pop() || null, achatCetteAnnee: b.achat?.annee === an };
  }).filter((x) => !x.achatCetteAnnee && !(x.bien.achat?.annee === an - 1 && AUJ.slice(5, 7) < "12")); // l'année qui suit l'achat, l'avertissement n'arrive qu'à l'automne
}
