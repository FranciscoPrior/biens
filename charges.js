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
    const reel = r2(d.totalFactures || 0);
    const provisions = r2(d.occupants.reduce((s, o) => s + (o.provisions || 0), 0));
    const autres = {};
    for (const f of res.factures.filter((f) => f.bien === bien.id && f.date >= dd && f.date <= AUJ && !recup.has(f.poste) && RESSEMBLE_CHARGE.test(f.poste)))
      autres[f.poste] = r2((autres[f.poste] || 0) + f.montant);
    const aVerifier = Object.entries(autres).filter(([, t]) => t >= 200).map(([poste, total]) => ({ poste, total }));
    out.push({ bien, dd, df: AUJ, reel, provisions, ecart: r2(provisions - reel), couverture: reel ? Math.round((provisions / reel) * 100) : null, aVerifier });
  }
  return out;
}
