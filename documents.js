// Documents envoyés depuis le téléphone : photos réduites puis chiffrées, rangées ensuite par le PC dans le bon dossier.
// qui : "locataire" (va dans le dossier du bail) ou "bien". sous : numéro du sous-dossier du bien ; sans numéro : « 00 À classer ».
export const TYPES_DOC = [
  { id: "edl", nom: "État des lieux d'entrée", qui: "locataire", sous: "04" },
  { id: "bail", nom: "Bail signé", qui: "locataire", sous: "04" },
  { id: "assur", nom: "Attestation assurance incendie", qui: "locataire", sous: "04" },
  { id: "garantie", nom: "Garantie locative", qui: "locataire", sous: "04" },
  { id: "envoi", nom: "Preuve d'envoi recommandé", qui: "locataire", sous: "04" },
  { id: "sortie", nom: "État des lieux de sortie", qui: "locataire", sous: "04" },
  { id: "facture", nom: "Facture de charges", qui: "bien", sous: "07" },
  { id: "travaux", nom: "Devis ou facture de travaux", qui: "bien", sous: "05" },
  { id: "elec", nom: "Attestation de conformité électrique", qui: "bien", sous: "03" },
  { id: "peb", nom: "Certificat PEB", qui: "bien", sous: "03" },
  { id: "immeuble", nom: "Assurance de l'immeuble", qui: "bien", sous: "06" },
  { id: "autre", nom: "Autre document", qui: "tous", sous: "" },
];
export const typeDoc = (id) => TYPES_DOC.find((t) => t.id === id) || TYPES_DOC[TYPES_DOC.length - 1];
export const TAILLE_MAX = 12e6; // octets, toutes pages comprises

const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

// Photo : 2 000 pixels au plus, en JPEG (la position GPS de la photo disparaît au passage). PDF : envoyé tel quel.
export async function preparerFichier(f) {
  if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) return { type: "pdf", taille: f.size, donnees: b64(new Uint8Array(await f.arrayBuffer())) };
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(`« ${f.name} » n'est ni une photo ni un PDF`)); i.src = url; });
    const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.82));
    return { type: "jpg", taille: blob.size, donnees: b64(new Uint8Array(await blob.arrayBuffer())) };
  } finally { URL.revokeObjectURL(url); }
}
