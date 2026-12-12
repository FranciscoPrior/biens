// Chiffrement des données (AES-GCM 256, clé dérivée du code secret par PBKDF2-SHA256).
// Identique sur le PC (Node) et dans le navigateur. Les données sont compressées puis chiffrées :
// GitHub ne voit qu'une suite d'octets illisible.
const ITERATIONS = 310000;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function flux(u8, Transform) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new Transform("gzip"))).arrayBuffer()); }
async function cle(code, sel, iter) {
  const base = await crypto.subtle.importKey("raw", enc.encode(code), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: sel, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export async function chiffrer(objet, code) {
  const sel = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await cle(code, sel, ITERATIONS);
  const donnees = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, await flux(enc.encode(JSON.stringify(objet)), CompressionStream)));
  return JSON.stringify({ v: 1, iter: ITERATIONS, sel: b64(sel), iv: b64(iv), donnees: b64(donnees) });
}
export async function dechiffrer(texte, code) {
  const p = JSON.parse(texte);
  const k = await cle(code, deB64(p.sel), p.iter);
  let clair;
  try { clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deB64(p.iv) }, k, deB64(p.donnees)); }
  catch { throw new Error("Code incorrect"); }
  return JSON.parse(dec.decode(await flux(new Uint8Array(clair), DecompressionStream)));
}
