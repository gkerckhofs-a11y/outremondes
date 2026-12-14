import {secretsOpen} from '../lib/secrets'
import {secretsPath,secretsOfficePath} from '../lib/secrets-rules'
import {randomUUID} from 'node:crypto'
import {notFound} from 'next/navigation'
import {origin} from '../lib/auth'
import {allowed,pool,type Actor} from '../lib/db'
import {qrDrawing} from '../lib/encounter-qr'
import {comptoirAvailable,comptoirDesk,comptoirOfficeDesk} from '../lib/comptoirs'
import {businessEnabled,businessPath} from '../lib/comptoirs-business-rules'
import {businessOverview} from '../lib/comptoirs-business'
import {ExceptionalPanels} from './comptoirs-exceptionnels'
import {Observatory} from './comptoirs-observatoire'
import {comptoirCatalogue,comptoirRecipes,comptoirPath,comptoirOfficePath,itemByNumber,itemByModel,recipeId,restoredHealth,comptoirIllustration,imperialShops,imperialShop,imperialShopFor,foundingStock,eligibleFoundingStock,type ImperialShop} from '../lib/comptoirs-rules'
import {Btn,Empty,Form,Input,Area,Page,Panel,Select,type Search,type R} from './shared'
const categories=[['equipement','Armurerie et instruments'],['prestige','Prestige'],['preparation','Grand Grimoire'],['composant-biologique','Herbier des Mondes'],['composant-mineral','Matières de l’Imperium']]
const categoryName=(c:string)=>categories.find(([key])=>key===c)?.[1]??c
const amount=(raw:string|undefined)=>/^\d{1,4}$/.test(raw??'')?Number(raw):0
const confirm=(label:string)=><label className="check"><input type="checkbox" name="confirmation" value="oui" required/>{label}</label>
const values=(operation:string,extra:Record<string,string|number>={})=>({operation,reference:randomUUID(),...extra})
const fmt=(value:number)=>value.toLocaleString('fr-BE')
function Qr({number}:{number:number}){
 const qr=qrDrawing(origin()+comptoirPath+'?numero='+number)
 return <details className="record"><summary>QR de la référence · GN</summary><figure className="comptoir-qr"><svg role="img" aria-label="QR vers la fiche commerciale" viewBox={'0 0 '+qr.size+' '+qr.size} width="150" height="150"><rect fill="white" width={qr.size} height={qr.size}/><path fill="black" d={qr.path}/></svg><figcaption>Consultez le stock et le prix en vigueur avant toute confirmation.</figcaption></figure></details>
}
function ItemArt({item,stock}:{item:typeof comptoirCatalogue[number];stock?:R}){
 const src=stock?.illustration||comptoirIllustration(item.number)
 return src?<img className="comptoir-art" alt={item.name} src={src} width={1000} height={1000} loading="lazy" decoding="async"/>:<div className="comptoir-art comptoir-placeholder"><span aria-hidden="true">✧</span><small>Illustration à intégrer</small></div>
}
function ShopArt({shop}:{shop:ImperialShop}){
 return shop.art?<img className="comptoir-shop-art" src={shop.art} alt={'Intérieur de '+shop.name} width={1280} height={720} loading="lazy" decoding="async"/>:<div className="comptoir-shop-art comptoir-placeholder" aria-hidden="true"><span>✧</span></div>
}
export async function Comptoirs({a,q}:{a:Actor;q:Search}){
 const db=pool()
 if(!await comptoirAvailable(db))return <Page title="Les Comptoirs de l’Imperium"><Panel>Le nouveau comptoir est en préparation. La bourse stratégique et les échanges existants restent distincts.</Panel><p><a href="/jeu/possessions?vue=echanges">Marché des possessions</a> · <a href="/jeu/comptoirs">Bourse des matières</a></p></Page>
 const d=await comptoirDesk(db,a)
 const selected=itemByNumber(amount(q.numero)),stock=selected?d.stock.find(x=>x.number===selected.number):undefined
 const qty=amount(q.quantite),query=(q.q||'').trim().toLocaleLowerCase('fr'),filter=q.categorie
 const shop=imperialShop(q.boutique||''),selectedShop=selected?imperialShopFor(selected.number):undefined
 const visible=comptoirCatalogue.filter(x=>(!query||x.name.toLocaleLowerCase('fr').includes(query))&&(!filter||x.category===filter)&&(!shop||shop.numbers.includes(x.number)))
 const view=['savoirs','achats','soins'].includes(q.vue)?q.vue:'boutique'
 return <Page title="Les Comptoirs de l’Imperium" kicker="Les richesses de la Concorde" intro="Commerce civil · Crédits RP uniquement">
  <nav className="subnav" aria-label="Les Comptoirs"><a href={comptoirPath} aria-current={view==='boutique'?'page':undefined}>Comptoir impérial</a><a href="/jeu/possessions?vue=echanges">Marché et commandes</a><a href="/jeu/encheres">Enchères</a>{businessEnabled()&&<><a href={businessPath+'?vue=enseignes'}>Enseignes</a><a href={businessPath}>Mes affaires</a><a href={businessPath+'?vue=contrats'}>Contrats</a><a href={businessPath+'?vue=gazette'}>Gazette commerciale</a></>}<a href={comptoirPath+'?vue=savoirs'}>Savoirs</a><a href={comptoirPath+'?vue=achats'}>Mes achats</a><a href={comptoirPath+'?vue=soins'}>Préparations</a>{await secretsOpen(db)&&<a href={secretsPath+'?vue=echoppes'}>Les Échoppes des Secrets</a>}<a href="/jeu/comptoirs">Bourse stratégique</a><a href="/personnage?onglet=nexus">Mon Nexus</a></nav>
  <Panel title="Ma bourse"><strong className="eco-figure">{fmt(d.credits)} C</strong><p>Crédits personnels disponibles. Les prix de référence n’imposent aucun tarif aux commerçants.</p>{!d.active&&<p>Le registre des possessions est fermé pour ce cycle : consultation uniquement.</p>}</Panel>
  {view==='boutique'&&businessEnabled()&&<ExceptionalPanels a={a}/>}
  {view==='boutique'&&selected&&<Panel title={selected.name}>
    <div className="comptoir-detail"><ItemArt item={selected} stock={stock}/><div>
     {selectedShop&&<p><a href={comptoirPath+'?boutique='+selectedShop.id}>{selectedShop.name}</a> · Comptoir impérial</p>}<p>{categoryName(selected.category)} · {selected.rarity}</p><p>{selected.effect}</p>{selected.provenance&&<p>Provenance proposée : {selected.provenance}</p>}
     <p><strong>{stock?.price??selected.price} C</strong> · {stock?.selling?stock.stock+' en stock':'Hors vente'}</p>
     {stock?.selling&&stock.stock>0&&d.active&&!selected.deferred&&!selected.exceptional&&d.hp>0&&<>
      <form className="form" action={comptoirPath} method="get"><input type="hidden" name="numero" value={selected.number}/><label>Quantité<input name="quantite" type="number" min={1} max={Math.min(1000,stock.stock)} step={1} defaultValue={qty||1} required/></label><Btn>Calculer le montant</Btn></form>
      {qty>=1&&qty<=Math.min(1000,stock.stock)&&stock.price*qty<=1000000&&<Form action="comptoirs-v60" back={comptoirPath+'?vue=achats'} values={values('acheter',{numero:selected.number,quantite:qty,prix:stock.price,revision:stock.revision,version:stock.version})}>
       <h3>Confirmer l’achat</h3><p>Comptoir impérial → {d.p.name} · {qty} × {selected.name} · Total : <strong>{fmt(qty*stock.price)} C</strong></p>
       {qty*stock.price<=d.credits?<>{confirm('J’accepte ce prix total et le transfert à mon personnage.')}<Btn>Acheter</Btn></>:<p>Crédits insuffisants.</p>}
      </Form>}
     </>}
     <Qr number={selected.number}/><a href={selectedShop?comptoirPath+'?boutique='+selectedShop.id:comptoirPath}>Retour à la boutique</a>
    </div></div>
  </Panel>}
  {view==='boutique'&&!selected&&!shop&&<Panel title="Les boutiques impériales">
    <p>Six enseignes fondatrices, distinctes des commerces tenus par les personnages. Leurs marchandises relèvent du même registre et des mêmes tarifs impériaux.</p>
    <div className="comptoir-shop-grid">{imperialShops.map(s=>{const available=d.stock.filter(r=>s.numbers.includes(r.number)&&r.selling&&r.stock>0).length;return <article key={s.id} className="comptoir-product"><a href={comptoirPath+'?boutique='+s.id}><ShopArt shop={s}/><h3>{s.name}</h3></a><p>{s.description}</p><p className="comptoir-meta">{available} référence(s) disponible(s)</p><a href={comptoirPath+'?boutique='+s.id}>Entrer dans la boutique</a></article>})}</div>
  </Panel>}
  {view==='boutique'&&!selected&&<Panel title={shop?.name??'Catalogue fondateur'}>
    {shop&&<><div className="comptoir-shop-banner"><ShopArt shop={shop}/></div><p>{shop.description}</p><a href={comptoirPath}>Toutes les boutiques</a></>}
    {!d.stock.length&&<p>Le catalogue est consultable ; aucun modèle ni stock n’a encore été mis en circulation.</p>}
    <form className="form comptoir-filter" method="get" action={comptoirPath}>{shop&&<input type="hidden" name="boutique" value={shop.id}/>}<Input name="q" label="Rechercher un objet" value={q.q||''}/><Select name="categorie" label="Collection" items={categories.map(([x,y])=>[x,y] as [string,string])} empty="Toutes" value={filter||''}/><Btn>Filtrer</Btn></form>
    <div className="comptoir-grid">{visible.map(c=>{const s=d.stock.find(x=>x.number===c.number);return <article key={c.number} className="comptoir-product"><a href={comptoirPath+'?numero='+c.number}><ItemArt item={c} stock={s}/><h3>{c.name}</h3></a><p className="comptoir-meta">Nº {c.number} · {c.rarity}{!shop&&' · '+(imperialShopFor(c.number)?.name??'')}</p><p>{c.effect}</p><p><strong>{s?.price??c.price} C</strong> · {c.deferred?'Différé':c.exceptional?'Exceptionnel':s?.selling?s.stock+' en stock':'Hors vente'}</p><a href={comptoirPath+'?numero='+c.number}>Consulter la fiche</a></article>})}</div>
  </Panel>}
  {view==='achats'&&<Panel title="Mes achats au Comptoir impérial">{!d.receipts.length?<Empty>Aucun achat enregistré.</Empty>:<ul>{d.receipts.map(r=><li key={r.id}>{new Date(r.created_at).toLocaleString('fr-BE')} · {r.quantity} × {itemByNumber(r.reference)?.name} · {r.quantity*r.unit_price} C · <a href="/jeu/possessions">Mes possessions</a></li>)}</ul>}</Panel>}
  {view==='soins'&&<Panel title="Mes préparations curatives"><p>PV : {d.hp}/3. Les préparations ne mettent jamais fin à la stase. Aucune Aura n’est consommée à l’usage.</p>{d.items.filter(x=>x.identified&&x.available>0&&[16,17].includes(itemByModel(x.model||'')?.number??0)).map(x=>{const c=itemByModel(x.model!)!;const after=restoredHealth(d.hp,c.number);return <article key={x.id} className="article"><h3>{x.name}</h3><p>{x.available} disponible(s)</p>{d.health&&d.active&&after!==null&&<Form action="comptoirs-v60" back={comptoirPath+'?vue=soins'} values={values('utiliser',{objet:x.id})}>{confirm('Consommer une unité et restaurer '+(after-d.hp)+' PV.')}{c.number===17&&d.hp===2&&<label className="check"><input type="checkbox" name="perte" value="oui" required/>Je confirme la perte du PV excédentaire.</label>}<Btn>Utiliser</Btn></Form>}</article>})}<a href="/jeu/sante">Scènes de santé et soins</a></Panel>}
  {view==='savoirs'&&<Panel title="Grand Grimoire et Registre des Ingénieurs-Artisans">
    <p>{d.used}/2 savoirs d’initiation acquis. Les autres savoirs sont transmis par la Régie ou, lorsque le module est ouvert, par un fabricant habilité.</p>{businessEnabled()&&<a href={businessPath+'?vue=savoirs'}>Transmissions commerciales</a>}
    {!d.production&&<p>Production V6.0 fermée.</p>}<a href="/jeu/ateliers">Ouvrir mon atelier</a>
    {comptoirRecipes.map(r=>{const c=itemByNumber(r.output)!,known=d.known.includes(recipeId(r.output)),eligible=r.discipline==='artisanat'?d.p.profession==='INGENIEUR_ARTISAN':d.p.profession==='MEDECIN'&&d.apothecary;return <article key={r.output} className="article"><h3>{c.name}</h3><p>{r.ingredients.map(i=>i.units+' × '+itemByNumber(i.number)?.name).join(' · ')}</p><p>{r.aura} Aura · {r.quantity} unité(s) · {known?'Savoir acquis':r.starter?'Initiation proposée':'Transmission nécessaire'}</p>{d.production&&d.stock.length===50&&eligible&&r.starter&&!known&&d.used<2&&<Form action="comptoirs-v60" back={comptoirPath+'?vue=savoirs'} values={values('initiation',{numero:r.output})}><Btn>Choisir ce savoir gratuit</Btn></Form>}</article>})}
  </Panel>}
 </Page>
}
export async function ComptoirOffice({a,q}:{a:Actor;q:Search}){
 const db=pool()
 if(!await allowed(db,a,'régie'))notFound()
 if(!await comptoirAvailable(db))return <Page title="Régie des Comptoirs"><Panel>Le module est fermé. La recette requiert une campagne de test et OUTRECIEL_COMPTOIRS_V60=1. Aucune donnée n’est créée à l’ouverture de cette page.</Panel></Page>
 const d=await comptoirOfficeDesk(db,a),n=amount(q.numero)
 const selected=d.stock.find(x=>x.number===n),c=itemByNumber(n)
 const business=businessEnabled()?await businessOverview(db,a):null
 const pending=foundingStock.filter(c=>{const r=d.stock.find(x=>x.number===c.number);return r&&eligibleFoundingStock({revision:r.revision,stock:r.stock,selling:r.selling,price:r.price},c.price)})
 return <Page title="Régie des Comptoirs" kicker="Observatoire économique V6.0">
   <nav className="subnav"><a href="/regie">Régie</a><a href={comptoirPath}>Boutique</a><a href="/regie/possessions">Modèles et illustrations</a><a href="/regie/ateliers">Recettes et transmissions</a><a href="/regie/exploration">Sites de récolte</a>{await secretsOpen(db)&&<a href={secretsOfficePath}>Registre des Secrets</a>}{businessEnabled()&&<a href={comptoirOfficePath+'?vue=observatoire'}>Observatoire par cycle</a>}</nav>
   <Panel title="Référentiels fondateurs"><p>{comptoirCatalogue.filter(x=>d.stock.find(r=>r.number===x.number)?.illustration||comptoirIllustration(x.number)).length}/{comptoirCatalogue.length} références illustrées.</p><p>{d.stock.length}/50 références importées. Import explicite, sans création d’objet, de crédit ni de stock. Les homonymes existants exigent un rapprochement avant import.</p><Form action="comptoirs-v60" back={comptoirOfficePath} values={values('importer')}>{confirm('Je confirme l’import du catalogue et des plans fondateurs dans les registres existants.')}<Btn>Importer les références</Btn></Form></Panel>
   <Panel title="Approvisionnement des boutiques fondatrices">
    <p>Les six boutiques partagent le registre impérial. Aucun réassort automatique. Les tarifs et quantités de départ proviennent du catalogue V6.0.</p>
    <ul className="comptoir-register">{imperialShops.map(s=>{const p=pending.filter(c=>s.numbers.includes(c.number));const active=d.stock.filter(r=>s.numbers.includes(r.number)&&r.selling&&r.stock>0);return <li key={s.id}><strong>{s.name}</strong><span>{active.length} référence(s) en vente · {p.reduce((sum,c)=>sum+c.suggestedStock,0)} unité(s) initiales proposées</span></li>})}</ul>
    {d.stock.length!==comptoirCatalogue.length?<p>Importez d’abord le référentiel fondateur ci-dessus.</p>:pending.length?<Form action="comptoirs-v60" back={comptoirOfficePath} values={values('stock-fondateur')}><p>{pending.length} référence(s) vierges · {pending.reduce((sum,c)=>sum+c.suggestedStock,0)} unité(s). Les références déjà gérées ou épuisées ne seront jamais réapprovisionnées par cette commande.</p>{confirm('Je confirme cet approvisionnement unique des boutiques impériales.')}<Btn>Achalander les boutiques</Btn></Form>:<p>Aucune référence vierge à approvisionner. Les stocks restent modifiables individuellement.</p>}
   </Panel>
   <Panel title="Observatoire · Comptoir impérial"><div className="nexus-stat-grid"><article><h3>Transactions</h3><strong>{d.summary?.transactions??0}</strong></article><article><h3>Crédits encaissés</h3><strong>{d.summary?.credits??0} C</strong></article><article><h3>Unités vendues</h3><strong>{d.summary?.units??0}</strong></article><article><h3>Fabrications achevées</h3><strong>{d.produced}</strong></article></div><p>Les ventes privées, compagnies et contrats ne sont pas inclus dans cet agrégat.</p></Panel>
   {business&&q.vue==='observatoire'&&<Observatory a={a} cycle={q.cycle}/>}
   {business&&<Panel title="Observatoire · Commerce des joueurs"><p>{business.shops} enseigne(s) · {business.companies} compagnie(s) active(s) · {business.trades} échanges personnels conclus · {business.volume} C échangés dans le registre existant.</p><a href={businessPath+'?vue=gazette'}>Gazette commerciale</a> · <a href="/regie/comptoirs-creations">Inventions et recettes nouvelles</a> · <a href="/regie/comptoirs-litiges">Litiges et arbitrages</a></Panel>}
   {selected&&c&&!c.deferred&&!c.exceptional&&<Panel title={'Stock · '+c.name}>
    <p>Suggestion de départ : {c.suggestedStock} unités, {c.price} C. Validez le barème réel ; aucun réassort automatique.</p>
    <Form action="comptoirs-v60" back={comptoirOfficePath} values={values('stock',{numero:n,revision:selected.revision})}><Input name="stock" type="number" label="Stock total disponible" value={String(selected.stock)} required/><Input name="prix" type="number" label="Prix par unité (C)" value={String(selected.price)} required/><Select name="vente" label="Autoriser la vente" items={ [['non','Fermée'],['oui','Ouverte']] } value={selected.selling?'oui':'non'} required/><Area name="motif" label="Motif de la modification" required/><Btn>Enregistrer avec trace</Btn></Form>
   </Panel>}
   <Panel title="Stocks et tarifs"><ul className="comptoir-register">{d.stock.map(r=>{const o=itemByNumber(r.number)!,sale=d.sales.find(x=>x.reference===r.number);return <li key={r.number}><span>Nº {r.number} · <strong>{o.name}</strong> · {r.price} C · {r.stock} en stock · {sale?.units??0} vendue(s) · {r.illustration||comptoirIllustration(r.number)?'Illustrée':'Illustration manquante'}</span>{o.deferred||o.exceptional?<small>Hors vente ordinaire</small>:<a href={comptoirOfficePath+'?numero='+r.number}>Modifier</a>}</li>})}</ul></Panel>
   {businessEnabled()?<ExceptionalPanels a={a} staff/>:<Panel title="Les trois anneaux fondateurs"><p>Registre exceptionnel fermé.</p><ul>{d.rings.map(r=><li key={r.slot}>Nº {r.slot} · {r.channel} · {r.item?'Exemplaire enregistré':'Non attribué'}</li>)}</ul></Panel>}
 </Page>
}
