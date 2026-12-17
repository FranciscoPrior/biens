// Courriers types (rappel, mise en demeure, quittance, décompte de charges).
// Utilisé par l'application et par la page "Tableau de bord.html". Besoin d'une variable globale D
// (bailleur, aujourdhui, locataires) et, en option, de window.apresCourrier(type, nom, details).
(function () {
const MOIS=["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
const nomMois=m=>MOIS[+m.slice(5,7)-1]+" "+m.slice(0,4);
const dFr=d=>d?d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4):"";
const dLong=d=>{const j=+d.slice(8,10);return (j===1?"1er":j)+" "+MOIS[+d.slice(5,7)-1]+" "+d.slice(0,4)};
const eur=n=>new Intl.NumberFormat("fr-BE",{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+" €";
const h=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const plus=(d,n)=>new Date(Date.parse(d)+n*864e5).toISOString().slice(0,10);
const B=()=>D.bailleur;
const nomFamille=L=>L.nom_courrier.split(" ").slice(-1)[0];

function preparerBoite(){
  if(document.getElementById("cfond"))return;
  const st=document.createElement("style");
  st.textContent='#cfond{display:none;position:fixed;inset:0;background:rgba(0,0,0,.35);align-items:flex-start;justify-content:center;padding:40px 12px;overflow:auto;z-index:50}'+
  '#cboite{background:#fff;border-radius:12px;max-width:640px;width:100%;padding:20px 22px;font:15px/1.45 "Segoe UI",system-ui,sans-serif;color:#1f2328}'+
  '#cboite h2{margin:0 0 6px;font-size:19px}#cboite label{display:block;margin:10px 0 4px;color:#6b7078;font-size:13px}'+
  '#cboite input,#cboite select,#cboite textarea{font:inherit;width:100%;padding:6px 8px;border:1px solid #e3e1dc;border-radius:6px}'+
  '#cboite .actions{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}#cboite button{font:inherit;font-size:14px;border:1px solid #e3e1dc;background:#f6f5f2;border-radius:6px;padding:6px 12px;cursor:pointer}'+
  '#cboite .principal{background:#1f2328;color:#fff;border-color:#1f2328}#cboite .gris{color:#6b7078;font-size:13px}';
  document.head.appendChild(st);
  const f=document.createElement("div");f.id="cfond";f.innerHTML='<div id="cboite"></div>';document.body.appendChild(f);
  f.addEventListener("click",e=>{if(e.target.id==="cfond")fermer()});
}
function fermer(){document.getElementById("cfond").style.display="none"}
function boite(titre,champs,fabrique){
  preparerBoite();
  const el=document.getElementById("cboite");
  el.innerHTML="<h2>"+h(titre)+"</h2>"+champs+'<div class="actions"><button id="cannuler">Annuler</button><button class="principal" id="cgo">Ouvrir le courrier</button></div>';
  document.getElementById("cfond").style.display="flex";
  document.getElementById("cannuler").onclick=fermer;
  document.getElementById("cgo").onclick=()=>{const c=fabrique();if(c){ouvrir(titre,c.html||c);fermer();if(window.apresCourrier)window.apresCourrier(c.type,c.nom,c.details||"");}};
}
function entete(L,recommande){
  const b=B();
  return '<div class="exp">'+h(b.noms)+"<br>"+b.adresse.map(h).join("<br>")+"<br>"+h(b.telephone)+" · "+h(b.email)+"</div>"+
   '<div class="dest">'+h(L.civilite)+" "+h(L.nom_courrier)+"<br>"+(L.adresse_courrier||L.adresse).map(h).join("<br>")+"</div>"+
   '<div class="date">'+h(b.ville_signature)+", le "+dLong(D.aujourdhui)+"</div>"+(recommande?"<p><b>Recommandé avec accusé de réception</b></p>":"");
}
const signature=L=>"<p>Veuillez agréer, "+h(L.civilite)+", l'expression de nos salutations distinguées.</p><p class=\"sig\">"+h(B().noms)+"</p>";
function tableau(lignes,total,entetes){
  const n=lignes[0]?lignes[0].length:2;
  return "<table>"+(entetes?"<tr>"+entetes.map((e,i)=>"<th"+(i?' class="n"':"")+">"+h(e)+"</th>").join("")+"</tr>":"")+
   lignes.map(l=>"<tr>"+l.map((c,i)=>i===0?"<td>"+h(c)+"</td>":'<td class="n">'+(typeof c==="number"?eur(c):h(c))+"</td>").join("")+"</tr>").join("")+
   (total!=null?'<tr class="tot"><td colspan="'+(n-1)+'">Total</td><td class="n">'+eur(total)+"</td></tr>":"")+"</table>";
}
// Les rapports (pas les lettres) : police nette, chiffres clés en haut, lisible aussi sur téléphone
const STYLE_RAPPORT='body{font:10pt/1.5 "Segoe UI",system-ui,-apple-system,Roboto,sans-serif;color:#1b2030;-webkit-print-color-adjust:exact;print-color-adjust:exact}h1{font-size:19pt!important;letter-spacing:-.02em;margin:0 0 2px;line-height:1.2}h1+p{color:#667;margin-top:0}h2{font-size:12.5pt!important;margin:.9cm 0 .1cm;break-after:avoid}'+
  'table{font-size:9.5pt;font-variant-numeric:tabular-nums}td,th{padding:7px 6px;border-bottom:1px solid #e6e8ee;vertical-align:top}th{color:#667;font-size:8.5pt}td:first-child{width:30%}td:first-child:nth-last-child(2){width:auto}td small{display:block;color:#667;font-size:8.5pt}tr{break-inside:avoid}.tot td{border-top:1.5px solid #1b2030;border-bottom:0}'+
  '.cles{display:grid;grid-template-columns:repeat(auto-fit,minmax(3.4cm,1fr));gap:10px;margin:16px 0 6px}.cles div{background:#f3f5fa;border-radius:10px;padding:11px 13px}.cles small{display:block;color:#667;font-size:8.5pt}.cles b{font-size:15pt;letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap}.cles .pos{color:#0b7a4b}.cles .neg{color:#b3261e}'+
  '.part2{display:flex;gap:3px;height:12px;margin:14px 0 6px}.part2 i{display:block;border-radius:6px}.leg{display:flex;flex-wrap:wrap;gap:4px 18px;font-size:9pt;color:#445}'+
  '@media(max-width:640px){body{margin:12px auto;padding:0 14px}table{display:block;overflow-x:auto}td,th{padding:7px 5px}.barre{margin-bottom:18px}}';
function ouvrir(titre,corps,rapport){
  const w=window.open("","_blank");
  if(!w){alert("La fenêtre du courrier a été bloquée : autorise les fenêtres pour cette page.");return;}
  w.document.write('<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">'+(rapport?'<meta name="viewport" content="width=device-width,initial-scale=1">':'')+'<title>'+h(titre)+'</title><style>'+
  'body{font:11.5pt/1.5 Georgia,"Times New Roman",serif;color:#111;max-width:17cm;margin:1.5cm auto;padding:0 1cm}'+
  '.exp{margin-bottom:1.2cm}.dest{margin-left:9cm;margin-bottom:1cm}.date{text-align:right;margin-bottom:.8cm}'+
  'table{border-collapse:collapse;width:100%;margin:.4cm 0}td,th{padding:4px 6px;border-bottom:1px solid #ccc;text-align:left}th{font-weight:normal;color:#555}.n{text-align:right;white-space:nowrap}.tot td{font-weight:bold;border-top:2px solid #111}'+
  '.sig{margin-top:1.2cm}.barre{position:sticky;top:0;background:#fffbe6;border:1px solid #e8d48a;padding:8px 12px;font:13px system-ui;margin-bottom:1cm;border-radius:6px}'+
  (rapport?STYLE_RAPPORT:'')+'.barre button{font:600 13px system-ui;background:#2f5bea;color:#fff;border:0;border-radius:8px;padding:8px 14px;margin:4px 0;cursor:pointer}@media print{.barre{display:none}body{margin:0 auto;padding:0}}</style></head><body>'+
  '<div class="barre">Relis '+(rapport?'le document':'le courrier')+' (tu peux cliquer dans le texte pour le corriger), puis <button onclick="print()">Imprimer / Enregistrer en PDF</button></div>'+
  '<div contenteditable="true">'+corps+"</div></body></html>");
  w.document.close();
}
function lignesDues(L){
  const l=L.impayes.map(m=>["Loyer + provision de charges, "+nomMois(m.mois),m.reste]);
  for(const d of L.dettes) l.push([d.libelle+(d.echeance?" (échue le "+dFr(d.echeance)+")":""),d.reste]);
  return l;
}
// Chambre d'une colocation ou logement entier (appartement, maison) : bons mots et bons articles
const lieu=L=>String(L.chambreNom||"chambre");
const voyelle=L=>/^[aeiouyéèh]/i.test(lieu(L)), masc=L=>/^(logement|studio|duplex|kot)/i.test(lieu(L));
const leLieu=L=>voyelle(L)?"l'"+lieu(L):(masc(L)?"le ":"la ")+lieu(L), duLieu=L=>voyelle(L)?"de l'"+lieu(L):masc(L)?"du "+lieu(L):"de la "+lieu(L), auLieu=L=>voyelle(L)?"à l'"+lieu(L):masc(L)?"au "+lieu(L):"à la "+lieu(L);
const dansLogement=L=>L.entier?" situé"+(/^(maison|chambre)/i.test(lieu(L))?"e ":" "):" du logement situé ";
const objetBail=L=>(L.entier?"bail de résidence principale":"bail de colocation")+(L.date_signature?" du "+dLong(L.date_signature):"")+", "+(L.chambreNom||"");

// Lettre de décompte détaillée. postes = [{poste, total, base, jours, joursPeriode, part}]
function lettreDecompte(L,{dd,df,postes,provisions,lim,mode}){
  const reel=Math.round(postes.reduce((s,p)=>s+p.part,0)*100)/100;
  const solde=Math.round((reel-provisions)*100)/100;
  const explication=mode==="occupants"
    ?"Chaque frais est réparti à parts égales entre les occupants, en fonction du nombre de jours de présence de chacun."
    :"Chaque frais est réparti à parts égales entre les chambres du logement, puis au prorata de vos jours de présence sur la période.";
  const lignes=postes.map(p=>[p.poste,p.total,p.individuel?"à votre seule charge":mode==="occupants"?p.jours+" j":eur(p.base)+" × "+p.jours+"/"+p.joursPeriode,p.part]);
  return entete(L,false)+"<p><b>Objet : décompte des charges – période du "+dFr(dd)+" au "+dFr(df)+"</b></p><p>"+h(L.civilite)+" "+h(nomFamille(L))+",</p>"+
   "<p>Conformément à votre bail, vous trouverez ci-dessous le décompte des charges relatif "+h(auLieu(L))+" pour la période du "+dFr(dd)+" au "+dFr(df)+". "+explication+" Les justificatifs peuvent être consultés sur simple demande.</p>"+
   tableau(lignes,null,["Poste","Total du logement","Calcul","Votre part"])+
   tableau([["Total de vos charges réelles",reel],["Provisions dues sur la période",-provisions]],solde)+
   (solde>0.005?"<p>Nous vous invitons à verser le solde de <b>"+eur(solde)+"</b> sur le compte "+h(B().compte_loyers)+" avant le "+dLong(lim)+", avec la communication « Régularisation charges "+h(nomFamille(L))+" ».</p>":
    solde<-0.005?"<p>Les provisions dépassent vos charges réelles : nous vous rembourserons <b>"+eur(-solde)+"</b> par virement.</p>":"<p>Les provisions couvrent exactement les charges : aucun solde n'est dû.</p>")+signature(L);
}

window.courrier=function(type,nom){
  const L=D.locataires[nom];
  const b=B();
  if(type==="rappel"){
    const lignes=lignesDues(L);
    boite("Rappel de loyer – "+nom,'<label>Payer avant le</label><input type="date" id="lim" value="'+plus(D.aujourdhui,8)+'">'+
      (lignes.length?"":'<p class="gris">Aucun montant impayé n\'est visible pour '+h(nom)+'. Vérifie avant d\'envoyer.</p>'),()=>{
      const lim=document.getElementById("lim").value; const tot=lignes.reduce((s,l)=>s+l[1],0);
      return {type:"Rappel de loyer",nom,details:eur(tot),html:entete(L,false)+"<p><b>Objet : rappel – loyer non reçu – "+h(objetBail(L))+"</b></p><p>"+h(L.civilite)+" "+h(nomFamille(L))+",</p>"+
      "<p>Sauf erreur de notre part, nous n'avons pas encore reçu le paiement suivant :</p>"+tableau(lignes,tot)+
      "<p>Il s'agit peut-être d'un simple oubli. Nous vous remercions de bien vouloir verser la somme de <b>"+eur(tot)+"</b> sur le compte "+h(b.compte_loyers)+
      " au plus tard le "+dLong(lim)+". Si le paiement a été fait entre-temps, merci de ne pas tenir compte de ce courrier.</p>"+
      "<p>En cas de difficulté, n'hésitez pas à nous contacter pour en parler.</p>"+signature(L)};});
  }
  if(type==="demeure"){
    const lignes=lignesDues(L);
    boite("Mise en demeure – "+nom,'<label>Délai de paiement (date limite)</label><input type="date" id="lim" value="'+plus(D.aujourdhui,10)+'">'+
      '<label>Communication du virement</label><input id="com" value="Arriérés '+h(nomFamille(L))+" "+h(L.chambreNom||"")+'">'+
      '<label>Ajouter un paragraphe (démarches amiables déjà faites, etc.)</label><textarea id="extra" rows="3"></textarea>',()=>{
      const lim=document.getElementById("lim").value,com=document.getElementById("com").value,extra=document.getElementById("extra").value.trim();
      const tot=lignes.reduce((s,l)=>s+l[1],0);
      if(!lignes.length&&!confirm("Aucun impayé visible pour "+nom+". Ouvrir quand même ?"))return null;
      const dp=L.dernierPaiement?"<p>Votre dernier paiement, de "+eur(L.dernierPaiement.montant)+", date du "+dLong(L.dernierPaiement.date)+".</p>":"";
      return {type:"Mise en demeure",nom,details:eur(tot)+", délai "+dFr(lim),html:entete(L,true)+"<p><b>Objet : mise en demeure – loyers et charges impayés – "+h(objetBail(L))+"</b></p><p>"+h(L.civilite)+" "+h(nomFamille(L))+",</p>"+
      "<p>Nous sommes vos bailleurs pour "+h(leLieu(L))+dansLogement(L)+L.adresse.map(h).join(" à ")+", en vertu du bail prenant effet le "+dLong(L.debut)+(L.fin?" et se terminant le "+dLong(L.fin):"")+".</p>"+
      "<p>Ce bail vous oblige à payer chaque mois, au plus tard le 1er, un loyer et une provision de charges, soit actuellement "+eur(L.loyerActuel)+". À ce jour, les montants suivants restent impayés :</p>"+tableau(lignes,tot)+dp+
      (extra?"<p>"+h(extra).replace(/\n/g,"<br>")+"</p>":"")+
      "<p>Par la présente, nous vous mettons en demeure de payer la somme de <b>"+eur(tot)+"</b> sur le compte "+h(b.compte_loyers)+", avec la communication « "+h(com)+" », au plus tard le <b>"+dLong(lim)+"</b>. Les loyers suivants restent dus normalement, le 1er de chaque mois.</p>"+
      "<p>Si vous ne pouvez pas payer la totalité dans ce délai, nous restons ouverts à un plan d'apurement écrit, à nous proposer dans le même délai. Le CPAS peut aussi, selon votre situation, intervenir dans des arriérés de loyer.</p>"+
      "<p>À défaut de paiement ou d'accord écrit dans ce délai, nous saisirons sans autre avis le juge de paix compétent afin d'obtenir le paiement des sommes dues, augmentées des intérêts au taux légal depuis chaque échéance, ainsi que, le cas échéant, la résolution du bail.</p>"+signature(L)};});
  }
  if(type==="documents"){
    const DOCS=[["assur","l'attestation de votre assurance incendie (risques locatifs), obligatoire en Wallonie, pour l'année en cours"],
      ["garantie","l'attestation de votre garantie locative (compte bloqué ouvert à votre nom ou garantie bancaire)"],
      ["pacte","une copie signée du pacte de colocation"],
      ["bail","une copie de votre exemplaire signé du bail (nous ne retrouvons plus le nôtre)"],
      ["edl","une copie de votre exemplaire signé de l'état des lieux d'entrée"]];
    boite("Demande de documents – "+nom,DOCS.map(([k,t],i)=>'<label style="display:flex;gap:8px;align-items:flex-start;font-weight:normal"><input type="checkbox" id="doc_'+k+'"'+(i<1?" checked":"")+'> '+h(t.charAt(0).toUpperCase()+t.slice(1))+'</label>').join("")+
      '<label>Merci de répondre avant le</label><input type="date" id="lim" value="'+plus(D.aujourdhui,15)+'">',()=>{
      const choix=DOCS.filter(([k])=>document.getElementById("doc_"+k).checked), lim=document.getElementById("lim").value;
      if(!choix.length){alert("Coche au moins un document.");return null;}
      return {type:"Demande de documents",nom,details:choix.length+(choix.length>1?" documents":" document")+", réponse avant le "+dFr(lim),html:entete(L,false)+"<p><b>Objet : documents à nous transmettre – "+h(objetBail(L))+"</b></p><p>"+h(L.civilite)+" "+h(nomFamille(L))+",</p>"+
      "<p>Dans le cadre de la mise à jour de nos dossiers, pourriez-vous nous transmettre :</p><ul>"+choix.map(([,t])=>"<li>"+h(t)+"</li>").join("")+"</ul>"+
      "<p>Une photo ou un scan envoyé par e-mail à "+h(B().email)+" suffit, <b>avant le "+dLong(lim)+"</b>.</p>"+
      "<p>Merci d'avance pour votre aide. Nous restons à votre disposition pour toute question.</p>"+signature(L)};});
  }
  if(type==="renouvellement"){
    if(!L.fin){alert("Pas de date de fin pour le bail de "+nom+".");return;}
    if(L.renouveler===false&&!confirm("Le bail de "+nom+" est marqué « pas de renouvellement ». Ouvrir quand même ?"))return;
    const lim=plus(L.fin,-91), t15=plus(D.aujourdhui,15), rep=[plus(lim,-45)].map(d=>d<t15?t15:d).map(d=>d>plus(lim,-7)?plus(lim,-7):d)[0];
    boite("Proposition de renouvellement – "+nom,
      '<label>Réponse souhaitée avant le</label><input type="date" id="rep" value="'+rep+'">'+
      '<label>Formule proposée</label><select id="form">'+(L.prolongation&&L.prolongation.possible?'<option value="prolong">Prolonger le bail court jusqu\'au '+dFr(L.prolongation.nouvelleFin)+' (mêmes conditions)</option>':'')+'<option value="neuf">Nouveau bail de 9 ans</option></select>',()=>{
      const r=document.getElementById("rep").value, f=document.getElementById("form").value, m=12;
      const nf=(L.prolongation&&L.prolongation.nouvelleFin)||new Date(Date.UTC(+L.fin.slice(0,4),+L.fin.slice(5,7)-1+m,+L.fin.slice(8,10))).toISOString().slice(0,10);
      const offre=f==="prolong"
        ?"<p>Nous vous proposons de <b>prolonger votre bail"+(L.prolongation&&!L.prolongation.unAn?"":" d'un an")+"</b>, soit jusqu'au <b>"+dLong(nf)+"</b>, aux mêmes conditions (loyer et provision de charges inchangés : "+eur(L.loyerActuel)+" par mois). Toutes les autres clauses du bail restent d'application.</p>"
        :"<p>Nous vous proposons de <b>continuer la location avec un nouveau bail de 9 ans</b> à partir du "+dLong(plus(L.fin,1))+", aux mêmes conditions de loyer et de provision de charges ("+eur(L.loyerActuel)+" par mois). Comme pour tout bail de 9 ans, vous pourrez y mettre fin à tout moment avec un préavis de 3 mois.</p>";
      return {type:"Proposition de renouvellement",nom,details:(f==="prolong"?"prolongation jusqu'au "+dFr(nf):"nouveau bail de 9 ans")+", réponse avant le "+dFr(r),html:entete(L,false)+"<p><b>Objet : fin de votre bail le "+dLong(L.fin)+" – proposition de renouvellement – "+h(objetBail(L))+"</b></p><p>"+h(L.civilite)+" "+h(nomFamille(L))+",</p>"+
      "<p>Votre bail pour "+h(leLieu(L))+" prend fin le "+dLong(L.fin)+". Nous sommes satisfaits de notre collaboration et serions heureux que vous restiez.</p>"+offre+
      (f==="prolong"?"<p>Si vous êtes d'accord, il vous suffit de nous répondre <b>par e-mail à "+h(B().email)+", avant le "+dLong(r)+"</b>, en écrivant que vous acceptez la prolongation de votre bail jusqu'au "+dLong(nf)+" aux mêmes conditions. Votre e-mail vaudra accord écrit ; nous vous confirmerons la prolongation par retour d'e-mail.":"<p>Si vous êtes d'accord, il vous suffit de nous répondre <b>par e-mail à "+h(B().email)+", avant le "+dLong(r)+"</b> ; nous vous enverrons ensuite le nouveau bail à signer.")+" Si vous préférez partir à la fin du bail, merci de nous le confirmer par écrit, au plus tard le "+dLong(lim)+" (3 mois avant la fin), afin que nous puissions organiser l'état des lieux de sortie.</p>"+
      "<p>Nous restons à votre disposition pour en parler.</p>"+signature(L)};});
  }
  if(type==="conge"){
    if(!L.fin){alert("Pas de date de fin pour le bail de "+nom+" : un bail de 9 ans ne se termine pas avec cette lettre.");return;}
    const der=plus(L.fin,-91), trop=D.aujourdhui>der;
    boite("Congé (fin du bail court) – "+nom,'<label>Date de la lettre (jour du dépôt à la poste)</label><input type="date" id="dcg" value="'+D.aujourdhui+'">'+
      '<p class="gris">'+(trop?"⚠ Le délai de 3 mois avant la fin du bail ("+dFr(L.fin)+") est dépassé : ce congé risque de ne pas être valable. Demande conseil avant de l\'envoyer.":"À envoyer en recommandé, pour qu\'il arrive au plus tard le "+dFr(der)+" (3 mois avant la fin du bail, le "+dFr(L.fin)+"). Deux exemplaires sont préparés : un à envoyer, un à garder avec la preuve de dépôt. Signez tous les deux.")+"</p>",()=>{
      const dcg=document.getElementById("dcg").value||D.aujourdhui, dus=lignesDues(L).length>0, colo=L.entier?"bail de résidence principale de courte durée":"bail de colocation de courte durée";
      const qui=String(b.noms).split(/ et /), lettre=ex=>'<div style="text-align:right;font:9pt system-ui;color:#666">'+ex+"</div>"+entete(L,false).replace(dLong(D.aujourdhui),dLong(dcg))+"<p><b>Recommandé</b></p><p><b>Objet : congé – "+colo+(L.date_signature?" du "+dLong(L.date_signature):"")+(L.entier?"":", "+h(lieu(L)))+"</b></p><p>"+h(L.civilite)+" "+h(nomFamille(L))+",</p>"+
      "<p>Vous occupez "+h(leLieu(L))+dansLogement(L)+L.adresse.map(h).join(" à ")+" en vertu d'un "+colo+(L.date_signature?" conclu le "+dLong(L.date_signature):"")+", du "+dLong(L.debut)+" au "+dLong(L.fin)+".</p>"+
      "<p>Par la présente, et conformément aux règles applicables aux baux de courte durée en Région wallonne, nous vous notifions notre <b>congé</b> : nous ne souhaitons pas poursuivre la location au-delà de son terme. Le bail prendra donc fin le <b>"+dLong(L.fin)+"</b>, date à laquelle vous devrez avoir libéré les lieux et remis toutes les clés.</p>"+
      "<p>Nous prendrons contact avec vous pour fixer la date de l'état des lieux de sortie.</p>"+
      "<p>Ce congé ne vous dispense pas du paiement des loyers et charges jusqu'à la fin du bail"+(dus?", ni des arriérés encore dus. Il est donné sans préjudice de nos autres droits, notamment d'une procédure en résiliation du bail et en paiement introduite ou à introduire devant le juge de paix":"")+".</p>"+
      "<p>Veuillez agréer, "+h(L.civilite)+", nos salutations distinguées.</p><p class=\"sig\" style=\"display:flex;justify-content:space-around\">"+qui.map(q=>"<span>"+h(q)+"</span>").join("")+"</p>";
      return {type:"Congé du bail",nom,details:"fin le "+dFr(L.fin)+", daté du "+dFr(dcg)+" – à envoyer en recommandé",html:lettre("Exemplaire à envoyer")+'<div style="page-break-before:always;break-before:page;margin-top:2cm"></div>'+lettre("Copie à conserver")};});
  }
  if(type==="quittance"){
    if(!L.moisPayes.length){alert("Aucun mois entièrement payé n'est visible pour "+nom+".");return;}
    const opts=L.moisPayes.slice().reverse().map(m=>'<option value="'+m.mois+'">'+nomMois(m.mois)+" – "+eur(m.montant)+"</option>").join("");
    boite("Quittance de loyer – "+nom,'<label>Mois</label><select id="mq">'+opts+"</select>",()=>{
      const m=document.getElementById("mq").value, mt=L.moisPayes.find(x=>x.mois===m).montant;
      const prov=L.provision_charges||0;
      const fin=new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7),0)).toISOString().slice(0,10);
      return {type:"Quittance",nom,details:nomMois(m),html:entete(L,false)+"<p><b>Objet : quittance de loyer – "+nomMois(m)+"</b></p>"+
      "<p>Nous soussignés, "+h(b.noms)+", bailleurs, déclarons avoir reçu de "+h(L.civilite)+" "+h(L.nom_courrier)+" la somme de <b>"+eur(mt)+"</b> pour la location "+h(duLieu(L))+dansLogement(L)+L.adresse.map(h).join(" à ")+", pour la période du "+dFr(m+"-01")+" au "+dFr(fin)+".</p>"+
      tableau([["Loyer",mt-prov],["Provision pour charges",prov]],mt)+
      "<p>Cette quittance est délivrée sous réserve de tous nos droits et ne libère le locataire que pour la période indiquée.</p><p class=\"sig\">"+h(b.noms)+"</p>"};});
  }
  if(type==="indexation"){
    const X=L.indexation;
    if(!X||X.enAttente||!X.loyer){alert("Pas d'indexation calculable pour "+nom+" (anniversaire hors bail ou indice pas encore publié).");return;}
    const n2=x=>String(x.toFixed(2)).replace(".",",");
    const premier=d=>{const [a,m]=d.slice(0,7).split("-").map(Number);return (m===12?(a+1)+"-01":a+"-"+String(m+1).padStart(2,"0"))+"-01";};
    const defaut=D.aujourdhui<X.anniv?(X.anniv.slice(8)==="01"?X.anniv:premier(X.anniv)):premier(D.aujourdhui);
    boite("Indexation du loyer – "+nom,'<label>Nouveau loyer applicable à partir du</label><input type="date" id="dx" value="'+defaut+'">'+
      '<p class="gris">Loyer de base '+eur(X.base)+" × "+n2(X.iN)+" / "+n2(X.iD)+" = <b>"+eur(X.loyer)+"</b>. Tu peux réclamer au plus 3 mois en arrière à partir de cette lettre ; ici le loyer indexé démarre au premier mois qui suit.</p>",()=>{
      const dx=document.getElementById("dx").value, prov=L.provision_charges||0, sup=L.supplement||0, tot=X.loyer+sup+prov;
      return {type:"Indexation du loyer",nom,details:eur(X.base)+" → "+eur(X.loyer)+" dès le "+dFr(dx),html:entete(L,false)+"<p><b>Objet : indexation du loyer – "+h(objetBail(L))+"</b></p><p>"+h(L.civilite)+" "+h(nomFamille(L))+",</p>"+
      "<p>Votre bail a pris effet le "+dLong(L.debut)+". Comme le permet la réglementation wallonne sur le bail d'habitation, nous vous informons de l'indexation annuelle de votre loyer à la date anniversaire du bail ("+dLong(X.anniv)+").</p>"+
      "<p>Le calcul se fait avec l'indice santé publié par Statbel (base 2013) :</p>"+
      tableau([["Loyer de base prévu au bail",X.base],["Indice de départ ("+nomMois(X.depart)+", mois précédant la conclusion du bail)",n2(X.iD)],["Nouvel indice ("+nomMois(X.nouveau)+", mois précédant l'anniversaire)",n2(X.iN)],["Loyer indexé : "+eur(X.base)+" × "+n2(X.iN)+" / "+n2(X.iD),X.loyer]])+
      "<p>À partir du "+dLong(dx)+", le montant mensuel à verser sur le compte "+h(b.compte_loyers)+" sera donc de :</p>"+
      tableau([["Loyer indexé",X.loyer],...(sup?[["Supplément (inchangé)",sup]]:[]),["Provision pour charges (inchangée)",prov]],tot)+
      "<p>Nous vous remercions d'adapter votre ordre permanent en conséquence. Toutes les autres conditions du bail restent inchangées.</p>"+
      "<p>Nous restons bien entendu à votre disposition pour toute question.</p>"+signature(L)};});
  }
  if(type==="audience"){
    boite("Décompte pour l'audience – "+nom,'<label>Date de l\'audience</label><input type="date" id="dau" value="'+(L.procedure&&L.procedure.audience||D.aujourdhui)+'">'+
      '<p class="gris">Montants dus d\'après les comptes, avec les loyers qui tombent d\'ici l\'audience. S\'il paie entre-temps, refais ce décompte.</p>',()=>{
      const dau=document.getElementById("dau").value||D.aujourdhui;
      // Les loyers échus entre aujourd'hui et l'audience (dus le 1er du mois, jusqu'à la fin du bail)
      const aVenir=(L.moisAttendus||[]).filter(m=>m.mois<=dau.slice(0,7));
      for(let m=D.aujourdhui.slice(0,7);;){const [a,x]=m.split("-").map(Number);m=x===12?(a+1)+"-01":a+"-"+String(x+1).padStart(2,"0");
        if(m>dau.slice(0,7)||(L.fin&&m+"-01">L.fin))break;aVenir.push({mois:m,reste:L.loyerActuel});}
      const lignes=lignesDues(L).concat(aVenir.map(m=>["Loyer + provision de charges, "+nomMois(m.mois)+" (échéance du "+dFr(m.mois+"-01")+")",m.reste])), tot=lignes.reduce((s,l)=>s+l[1],0);
      return {type:"Décompte pour l'audience",nom,details:eur(tot),html:"<h2 style=\"font-size:14pt\">Décompte actualisé des sommes dues</h2>"+
      "<p>Bailleurs : "+h(b.noms)+"<br>Locataire : "+h(L.civilite)+" "+h(L.nom_courrier)+"<br>Bien : "+h(L.chambreNom||"")+", "+L.adresse.map(h).join(", ")+"<br>Bail : "+h(objetBail(L))+", du "+dLong(L.debut)+(L.fin?" au "+dLong(L.fin):"")+"<br>Audience du "+dLong(dau)+"</p>"+
      tableau(lignes,tot,["Échéance","Reste dû"])+
      (L.dernierPaiement?"<p>Dernier paiement reçu : "+eur(L.dernierPaiement.montant)+" le "+dLong(L.dernierPaiement.date)+".</p>":"")+
      "<p>Montant mensuel du bail : "+eur(L.loyerActuel)+" (loyer et provision de charges), payable le 1er de chaque mois. Garantie locative : "+(L.caution?eur(L.caution)+", détenue par les bailleurs ; nous demandons qu'elle soit imputée sur les sommes dues (avec ses intérêts), le solde restant à charge du locataire":"–")+".</p>"+
      "<p>À ces montants s'ajoutent les intérêts moratoires au taux légal depuis chaque échéance, et les frais de procédure.</p><p>Établi le "+dLong(D.aujourdhui)+".</p><p class=\"sig\">"+h(b.noms)+"</p>"};});
  }
  if(type==="decompte"){
    if(window.ouvrirDecompteAppli){window.ouvrirDecompteAppli(nom);return;}
    alert("Le décompte de charges se prépare dans l'application (onglet Charges), qui répartit les factures au prorata des jours de présence.");
  }
};
window.Courriers={lettreDecompte,ouvrir,eur,dFr,nomMois};
})();
