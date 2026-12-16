// Le projet tient-il ? Ce que les biens à louer laissent chaque mois, impôt compris, à trois moments :
//   aujourd'hui (locataires qui paient seulement), tout loué, puis quand les crédits en différé passent à leur mensualité pleine.
// Calcul prudent : loyers et frais d'aujourd'hui, sans hausse. Aucune donnée dans ce fichier.
import { ajoutJours, r2 } from "./calcul.js";
import { impotsBiens } from "./comptable.js";

export function tenueProjet(R) {
  const L = R.biens.filter((b) => !/principale/i.test(b.type || "")), loues = L.filter((b) => b.loue), prep = L.filter((b) => !b.loue && b.loyer_prevu);
  if (!loues.length) return null;
  const enPlace = R.baux.filter((b) => !b.termine), som = (l, f) => l.reduce((t, x) => t + (f(x) || 0), 0);
  // Précompte d'un bien tout juste acheté : même rapport au revenu cadastral que sur les biens déjà imposés
  const pre = (b) => som(R.factures.filter((f) => f.bien === b.id && /pr[ée]compte/i.test(f.poste) && f.date >= ajoutJours(R.AUJ, -395)), (f) => f.montant);
  const ref = loues.filter((b) => +b.revenu_cadastral > 0 && pre(b) > 0), taux = ref.length ? som(ref, pre) / som(ref, (b) => +b.revenu_cadastral) : 0;
  const frais = r2(som(L, (b) => b.charges) + som(prep, (b) => pre(b) ? 0 : taux * (+b.revenu_cadastral || 0) / 12)), impot = r2(impotsBiens(R, +R.AUJ.slice(0, 4) + 1).bas / 12);
  const credits = som(L, (b) => b.totalCredits), differes = L.flatMap((b) => b.credits).filter((c) => c.enDiffere && c.mensualite_pleine > (c.mensualite || 0));
  const pleins = credits + som(differes, (c) => c.mensualite_pleine - (c.mensualite || 0)), finDiff = differes.map((c) => c.interets_seuls_jusquau).sort().pop();
  const retard = r2(som(enPlace.filter((b) => b.totalDu > (b.loyerActuel || 0)), (b) => b.loyerActuel)), actuel = som(loues, (b) => b.loyerAttendu);
  const futurs = prep.map((b) => ({ nom: b.nom.split(" – ")[0].replace(/^\S+ (?=\S+ \d)/, ""), loyer: (+b.location?.loyer_vise || +b.loyer_prevu) + (+b.location?.provision_charges || 0), des: b.location?.fin_travaux_prevue ? ajoutJours(b.location.fin_travaux_prevue, 7 * (+b.location.semaines_avant || 0)) : "" }));
  const tout = actuel + som(futurs, (x) => x.loyer), nb = som(loues, (b) => b.nbActifs), moyen = nb ? actuel / nb : 0;
  const E = (cle, nom, quand, loyers, cr) => ({ cle, nom, quand, loyers: r2(loyers), credits: r2(cr), frais, impot, reste: r2(loyers - cr - frais - impot) });
  const etapes = [E("now", "Aujourd'hui", "", actuel - retard, credits)];
  if (futurs.length) etapes.push(E("loue", "Tout est loué", futurs.map((x) => x.des).sort().pop() || "", tout, credits));
  if (differes.length) etapes.push(E("plein", "Crédits à plein", finDiff, tout, pleins));
  const fin = etapes.at(-1), chocs = [{ nom: "Une chambre vide", v: r2(fin.reste - moyen) }, ...futurs.map((x) => ({ nom: `${x.nom} vide`, v: r2(fin.reste - x.loyer) }))];
  return { etapes, retard, futurs, chocs, moyen: r2(moyen), pire: Math.min(...etapes.slice(etapes.length > 1 ? 1 : 0).map((e) => e.reste)), moisVides: moyen > 0 ? Math.max(0, r2(12 * fin.reste / moyen)) : 0 };
}
