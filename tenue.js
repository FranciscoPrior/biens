// Le projet tient-il ? Ce que les biens à louer laissent chaque mois, impôt compris, à trois moments :
//   aujourd'hui (locataires qui paient seulement), tout loué, puis quand les crédits en différé passent à leur mensualité pleine.
// Calcul prudent : loyers et frais d'aujourd'hui, sans hausse. Aucune donnée dans ce fichier.
import { ajoutJours, ajoutMois, fraisLoue, r2 } from "./calcul.js";
import { impotsBiens } from "./comptable.js";
import { bilanCharges } from "./charges.js";

// Loyers en retard de plus d'un mois dans un bien : on ne compte pas dessus
export const loyerAbsent = (R, b) => { const cles = new Set((b.chambres || []).map((c) => c.cle)); return r2(R.baux.filter((x) => !x.termine && cles.has(x.bail.chambre) && x.totalDu > (x.loyerActuel || 0)).reduce((t, x) => t + (x.loyerActuel || 0), 0)); };

export function tenueProjet(R) {
  const L = R.biens.filter((b) => !/principale/i.test(b.type || "")), loues = L.filter((b) => b.loue), prep = L.filter((b) => !b.loue && b.loyer_prevu);
  if (!loues.length) return null;
  const enPlace = R.baux.filter((b) => !b.termine), som = (l, f) => l.reduce((t, x) => t + (f(x) || 0), 0);
  // Précompte d'un bien tout juste acheté : même rapport au revenu cadastral que sur les biens déjà imposés
  const pre = (b) => Math.max(som(R.factures.filter((f) => f.bien === b.id && /pr[ée]compte/i.test(f.poste) && f.date >= ajoutJours(R.AUJ, -395)), (f) => f.montant), som((R.cfg.frais_prevus || []).filter((x) => x.bien === b.id && /pr[ée]compte/i.test(x.poste)), (x) => x.annuel));
  const ref = loues.filter((b) => +b.revenu_cadastral > 0 && pre(b) > 0), taux = ref.length ? som(ref, pre) / som(ref, (b) => +b.revenu_cadastral) : 0;
  // Hausse déjà annoncée par un fournisseur (cfg.frais_prevus), régularisations passées comprises dans la comparaison
  const hausse = som((R.cfg.frais_prevus || []).filter((x) => loues.some((b) => b.id === x.bien && b.chargesReelles != null) && x.annuel > 0 && (!x.jusquau || x.jusquau >= R.AUJ)), (x) => Math.max(0, x.annuel - som(R.factures.filter((f) => f.bien === x.bien && (f.poste === x.poste || f.poste.startsWith(x.poste + " –")) && f.date > ajoutJours(R.AUJ, -365)), (f) => f.montant)));
  // Biens sans 12 mois de vraies factures (à louer, ou loués depuis peu) : assurance et précompte ajoutés à l'estimation
  const neufs = [...prep, ...loues.filter((b) => b.chargesReelles == null && b.location?.frais_loue?.length)];
  const assur = som(neufs, (b) => { const F = R.factures.filter((f) => f.bien === b.id && /assurance/i.test(f.poste) && f.date > ajoutJours(R.AUJ, -95)); return som(F, (f) => f.montant) / 3; });
  const frais = r2(som(L, (b) => b.charges) + assur + hausse / 12 + som(neufs, (b) => pre(b) ? 0 : taux * (+b.revenu_cadastral || 0) / 12)), impot = r2(impotsBiens(R, +R.AUJ.slice(0, 4) + 1).bas / 12);
  const credits = som(L, (b) => b.totalCredits), differes = L.flatMap((b) => b.credits).filter((c) => c.enDiffere && c.mensualite_pleine > (c.mensualite || 0));
  const pleins = credits + som(differes, (c) => c.mensualite_pleine - (c.mensualite || 0)), finDiff = differes.map((c) => c.interets_seuls_jusquau).sort().pop();
  const retard = r2(som(enPlace.filter((b) => b.totalDu > (b.loyerActuel || 0)), (b) => b.loyerActuel)), actuel = som(loues, (b) => b.loyerAttendu);
  const futurs = prep.map((b) => ({ nom: b.nom.split(" – ")[0].replace(/^\S+ (?=\S+ \d)/, ""), frais: b.charges || 0, plus: (mois) => r2(fraisLoue(b, mois) + Math.max(0, (+b.location?.provision_charges || 0) - (b.charges || 0))), loyer: (+b.location?.loyer_vise || +b.loyer_prevu) + (+b.location?.provision_charges || 0), des: b.location?.fin_travaux_prevue ? ajoutJours(b.location.fin_travaux_prevue, 7 * (+b.location.semaines_avant || 0)) : "" }));
  const tout = actuel + som(futurs, (x) => x.loyer), nb = som(loues, (b) => b.nbActifs), moyen = nb ? actuel / nb : 0;
  const suite = (mois) => som(loues.filter((b) => b.chargesReelles == null), (b) => Math.max(0, fraisLoue(b, mois) - fraisLoue(b, R.AUJ.slice(0, 7)))), plus = (mois) => som(futurs, (x) => x.plus(mois)) + suite(mois), E = (cle, nom, quand, loyers, cr, sup = 0) => ({ cle, nom, quand, loyers: r2(loyers), credits: r2(cr), frais: r2(frais + sup), impot, reste: r2(loyers - cr - frais - sup - impot) });
  const etapes = [E("now", "Aujourd'hui", "", actuel - retard, credits)];
  if (futurs.length) etapes.push(E("loue", "Tout est loué", futurs.map((x) => x.des).sort().pop() || "", tout, credits, plus((futurs.map((x) => x.des).sort().pop() || "").slice(0, 7))));
  if (differes.length) etapes.push(E("plein", "Crédits à plein", finDiff, tout, pleins, plus((finDiff || "").slice(0, 7))));
  const fin = etapes.at(-1), chocs = [{ nom: "Une chambre vide", v: r2(fin.reste - moyen) }, ...futurs.map((x) => ({ nom: `${x.nom} vide`, v: r2(fin.reste - x.loyer) }))];
  // Ce qui peut s'ajouter au fil des changements de locataires, sans toucher aux baux en cours
  const pistes = [], indice = som(enPlace, (b) => Math.max(0, b.relocation?.gain || 0));
  const prov = som(bilanCharges(R), (c) => Math.max(0, c.conseil * c.bien.chambres.length - (loues.find((b) => b.id === c.bien.id)?.provisions || 0)));
  if (indice >= 1) pistes.push({ nom: "Loyers remis à l'indice", v: r2(indice) });
  if (prov >= 1) pistes.push({ nom: "Provisions au niveau des vraies charges", v: r2(prov) });
  const loue = etapes.find((e) => e.cle === "loue"), nbMois = loue?.quand && fin.cle === "plein" ? Math.max(0, Math.round((Date.parse(fin.quand) - Date.parse(loue.quand)) / 2629800000)) : 0;
  const avecPistes = r2(fin.reste + som(pistes, (x) => x.v)), reserve = Math.max(0, Math.round(Array.from({ length: nbMois }, (_, i) => loue.reste + plus(loue.quand.slice(0, 7)) - plus(ajoutMois(loue.quand.slice(0, 7), i))).reduce((t, x) => t + x, 0))), partFrais = tout ? (fin.frais + impot - som(loues, (b) => b.provisions) - som(prep, (b) => +b.location?.provision_charges || 0)) / (tout - som(loues, (b) => b.provisions) - som(prep, (b) => +b.location?.provision_charges || 0)) : null;
  const avantImpot = r2(etapes[0].reste + impot); // ce que les biens à louer laissent ou coûtent aujourd'hui, chaque mois
  return { avantImpot, impot, pistes, avecPistes, nbMois, reserve, partFrais, etapes, retard, futurs, chocs, moyen: r2(moyen), pire: Math.min(...etapes.slice(etapes.length > 1 ? 1 : 0).map((e) => e.reste)), moisVides: moyen > 0 ? Math.max(0, r2(12 * fin.reste / moyen)) : 0 };
}
