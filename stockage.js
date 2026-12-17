// Accès au dépôt de données (GitHub, ou dossier local pour les essais). Même code sur le PC (Node) et le GSM.
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

export class DepotGitHub {
  constructor({ proprietaire, depot, jeton }) { this.base = `https://api.github.com/repos/${proprietaire}/${depot}/contents/`; this.jeton = jeton; this.shas = {}; }
  async appel(chemin, options = {}, accept = "application/vnd.github+json", essai = 1) {
    const r = await fetch(this.base + chemin.split("/").map(encodeURIComponent).join("/") + (options.method ? "" : `?t=${Date.now()}`), {
      ...options, cache: "no-store",
      headers: { Accept: accept, Authorization: `Bearer ${this.jeton}`, "X-GitHub-Api-Version": "2022-11-28", ...(options.body ? { "Content-Type": "application/json" } : {}) },
    });
    if (r.status === 404) return null;
    if (r.status >= 500 && essai < 3) { await new Promise((ok) => setTimeout(ok, 1500 * essai)); return this.appel(chemin, options, accept, essai + 1); } // souci passager de GitHub : on réessaie
    if (!r.ok) throw new Error(`GitHub ${r.status} (${options.method || "lecture"} ${chemin || "liste"}) : ${(await r.text()).slice(0, 200)}`);
    return r;
  }
  async lister(dossier) {
    const r = await this.appel(dossier);
    if (!r) return [];
    const liste = await r.json();
    for (const f of liste) this.shas[f.path] = f.sha;
    return liste.filter((f) => f.type === "file").map((f) => f.path).sort();
  }
  async lire(chemin) { const r = await this.appel(chemin, {}, "application/vnd.github.raw+json"); return r ? r.text() : null; }
  async sha(chemin) {
    const dossier = chemin.includes("/") ? chemin.slice(0, chemin.lastIndexOf("/")) : "";
    if (!(chemin in this.shas)) await this.lister(dossier);
    return this.shas[chemin];
  }
  async ecrire(chemin, texte, message = "mise à jour") {
    const corps = { message, content: b64(typeof texte === "string" ? enc.encode(texte) : texte) };
    const sha = await this.sha(chemin);
    if (sha) corps.sha = sha;
    let r = await this.appel(chemin, { method: "PUT", body: JSON.stringify(corps) }).catch(async (e) => {
      if (!/ 409| 422/.test(e.message)) throw e; // version changée entre-temps : on relit le sha et on réessaie
      delete this.shas[chemin]; const s = await this.sha(chemin); if (s) corps.sha = s; else delete corps.sha;
      return this.appel(chemin, { method: "PUT", body: JSON.stringify(corps) });
    });
    const j = await r.json(); this.shas[chemin] = j.content?.sha; return true;
  }
  async supprimer(chemin, message = "traité") {
    const sha = await this.sha(chemin);
    if (!sha) return;
    await this.appel(chemin, { method: "DELETE", body: JSON.stringify({ message, sha }) });
    delete this.shas[chemin];
  }
}

// Pour les essais sur le PC : même interface, servie par appli/essai.mjs
export class DepotLocal {
  constructor(base = "/depot/") { this.base = base; }
  async lister(dossier) { const r = await fetch(this.base + dossier + "?liste=1", { cache: "no-store" }); return r.ok ? r.json() : []; }
  async lire(chemin) { const r = await fetch(this.base + chemin, { cache: "no-store" }); return r.ok ? r.text() : null; }
  async ecrire(chemin, texte) { const r = await fetch(this.base + chemin, { method: "PUT", body: texte }); if (!r.ok) throw new Error("écriture impossible"); return true; }
  async supprimer(chemin) { await fetch(this.base + chemin, { method: "DELETE" }); }
}
export { dec as decodeur };
