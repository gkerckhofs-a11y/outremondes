import {randomUUID} from 'node:crypto'
import {notFound} from 'next/navigation'
import {origin} from '../lib/auth'
import {auraBalance,auraEnabled} from '../lib/aura'
import {catalogue,skills} from '../lib/catalogue'
import {allowed,pool,transaction,type Actor} from '../lib/db'
import {available,economyTest,personalAccount} from '../lib/economy-ledger'
import {nexusDesk,nexusOffice,nexusOfficeDesk,nexusPath,nexusQrDesk,nexusQrEnabled,nexusTarget} from '../lib/nexus'
import {nexusEnabled,NEXUS} from '../lib/nexus-rules'
import {listPossessions} from '../lib/possessions'
import {secretsOpen} from '../lib/secrets'
import {secretsPath} from '../lib/secrets-rules'
import {comptoirEnabled,comptoirPath} from '../lib/comptoirs-rules'
import {qrDrawing} from '../lib/encounter-qr'
import {Area,Btn,Empty,Form,Input,LinkBtn,Page,Panel,Portrait,Select,type R,type Search} from './shared'
import {NexusScanner} from './nexus-scanner'
import {NexusStasisClock,ShieldControl} from './nexus-clock'
const date=(v:Date|string)=>new Date(v).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})
const time=(v:Date|string|null)=>v?new Date(v).getTime():0
const confirm=(label:string)=><label className="check"><input type="checkbox" name="confirmation" value="oui" required/>{label}</label>
const values=(operation:string,extra:Record<string,string|number>={})=>({operation,reference:randomUUID(),...extra})
const currency=(asset:string)=>asset==='I'?'Aura':'crédits'
const serviceLabels:Record<string,string>={stabiliser:'Premiers soins',soigner:'Médecine',reparer:'Réparation'}
const statusLabels:Record<string,string>={proposed:'Proposé',accepted:'En cours',done:'Réalisé',refused:'Refusé',cancelled:'Annulé',expired:'Échu',pending:'En attente',paid:'Payé'}
const skillActions:Record<string,[string,string][]>={
 MEDECINE:[['Santé et patients','/jeu/sante?origine=personnage']],ATELIER:[['Mon atelier','/jeu/ateliers?origine=personnage']],
 CARTOGRAPHIE:[['Mes expéditions','/jeu/exploration?origine=personnage']],NAVIGATION:[['Mes voyages','/jeu/voyages?origine=personnage']],
 NEGOCE:[['Comptoirs','/jeu/comptoirs']],HERALDIQUE:[['Atelier des lignages','/jeu/lignages?origine=personnage']],
 ARTS:[['Mon bureau de métier','/personnage?onglet=carriere']],RECHERCHE:[['Mes recherches','/personnage?onglet=carriere']]
}
function SkillSummary({p}:{p:R}){
 const job=catalogue.jobs.find(j=>j.id===p.profession)
 const acquired=(p.skills||[]) as string[]
 const shortcuts=[...new Map(acquired.flatMap(s=>skillActions[s]||[])).entries()]
 return <Panel title="Mon métier et mes compétences">
  <h3>{job?.name||'Métier à définir'}</h3>
  <div className="nexus-skill-grid">{acquired.map(id=>{const s=skills.get(id);return <details key={id} className="record"><summary>{s?.name||id}</summary><p>{s?.description||'Consultez votre bureau de métier.'}</p><a href="/bibliotheque/wiki">Encyclopédie des compétences</a></details>})}</div>
  <div className="actions"><a href="/personnage?onglet=carriere">Mon bureau de métier</a>{shortcuts.map(([name,href])=><a key={href} href={href}>{name}</a>)}</div>
 </Panel>
}
function ServiceForm({token,kind,back}:{token:string;kind:string;back:string}){
 return <Form action="nexus-v1" back={back} values={values('proposer-service',{cible:token,type:kind})}>
   <h3>{serviceLabels[kind]}</h3>
   {kind==='soigner'?<Select name="quantite" label="Points de vie à restaurer" required items={['1','2','3']}/>:null}
   <p>{kind==='stabiliser'?'Une minute de simulation consentie, sans coût en Aura.':kind==='soigner'?'Deux minutes et 1 Aura de votre réserve par PV. Le patient confirme la scène.':'Deux minutes et 1 Aura pour restaurer le point de l’armure équipée.'}</p>
   <Btn>Proposer l’intervention</Btn>
 </Form>
}
function Target({target,p,full,aura}:{target:R;p:R;full:boolean;aura:boolean}){
 const self=target.id===p.id,back=nexusPath+'&cible='+encodeURIComponent(target.qr_token)
 return <Panel title="Interaction avec un personnage">
   <div className="nexus-target">
     {target.published&&target.portrait&&<Portrait id={target.portrait} name={target.name}/>}
     <div><h3>{target.name}</h3>{target.house_name&&<p>{target.house_name}</p>}{target.published&&<a href={'/personnages/'+target.id}>Consulter sa fiche publique</a>}</div>
   </div>
   {!self&&<div className="nexus-grid">{(full?['virement','demande-paiement']:['virement']).map(op=><Form key={op} action="nexus-v1" back={back} values={values(op,{cible:target.qr_token})}>
     <h3>{op==='virement'?'Transférer':'Demander un paiement'}</h3>
     <Select name="devise" label="Devise" required items={aura?[['I','Aura'],['C','Crédits']]:[['C','Crédits']]}/>
     <Input name="quantite" type="number" label="Montant" required/>
     <Input name="motif" label="Motif facultatif" max={200}/>
     {confirm(op==='virement'?'Je confirme le montant et le destinataire.':'Je confirme cette demande ; aucun prélèvement automatique.')}
     <Btn>{op==='virement'?'Confirmer le transfert':'Envoyer la demande'}</Btn>
   </Form>)}</div>}
   {full&&<div className="nexus-grid">
     {!self&&p.skills?.includes('PREMIERS_SOINS')&&<ServiceForm token={target.qr_token} kind="stabiliser" back={back}/>}
     {p.skills?.includes('MEDECINE')&&<ServiceForm token={target.qr_token} kind="soigner" back={back}/>}
     {p.skills?.includes('ATELIER')&&<ServiceForm token={target.qr_token} kind="reparer" back={back}/>}
   </div>}
   {!self&&full&&<p><a href="/jeu/possessions?vue=echanges">Transmettre une possession selon les règles d’échange</a></p>}
   <a href={nexusPath}>Fermer cette interaction</a>
 </Panel>
}
function QrTransfers({p,v,q,target,full,aura}:{p:R;v:R;q:Search;target:R|null;full:boolean;aura:boolean}){
 const hp=Number(v.hp),qr=qrDrawing(origin()+nexusPath+'&cible='+v.qr_token)
 return <section aria-labelledby="nexus-qr-title">
   <h2 id="nexus-qr-title">Virements par QR code</h2>
   {q.cible&&!target&&<Panel title="Interaction indisponible"><p>Le QR est invalide, révoqué ou inaccessible.</p></Panel>}
   {target&&hp>0&&<Target target={target} p={p} full={full} aura={aura}/>}
   <div className="nexus-grid">
    <Panel title="Mon QR code"><figure className="nexus-qr"><svg role="img" aria-label="QR personnel du personnage" viewBox={'0 0 '+qr.size+' '+qr.size} width="190" height="190"><rect fill="white" width={qr.size} height={qr.size}/><path fill="black" d={qr.path}/></svg><figcaption><code>{v.qr_token}</code></figcaption></figure><p>Le QR identifie votre personnage. Il n’autorise aucun prélèvement ni soin sans consentement.</p>
     {hp>0&&<Form action="nexus-v1" back={nexusPath} values={values('renouveler-qr')}><Btn quiet>Révoquer et renouveler le QR</Btn></Form>}
     {full&&hp>0&&p.skills?.includes('MEDECINE')&&<a href={nexusPath+'&cible='+v.qr_token}>Me soigner moi-même</a>}
    </Panel>
    <Panel title="Scanner"><NexusScanner/></Panel>
   </div>
 </section>
}

export async function MonNexus({a,p,q}:{a:Actor;p:R;q:Search}){
 const db=pool(),pilot=await economyTest(db),secrets=await secretsOpen(db)
 const qrEnabled=pilot&&nexusQrEnabled()
 const aura=pilot&&(qrEnabled||nexusEnabled())&&await auraEnabled(db)
 const enabled=nexusEnabled()&&aura
 const possessions=pilot?await listPossessions(db,p.id):[]
 if(!enabled){
  const v=qrEnabled?await transaction(client=>nexusQrDesk(client,a,p.id)):null
  const target=v&&q.cible?await nexusTarget(db,a,q.cible):null
  return <>
   <Panel title="Mon Nexus"><p>Votre tableau de bord personnel. Le module de santé, de bouclier et d’interactions de terrain sera ouvert après sa recette.</p><div className="actions"><a href="/personnage?onglet=patrimoine">Ma bourse et mes possessions</a><a href="/personnage?onglet=dignites">Mes dignités</a><a href="/jeu/rencontres">Mes rencontres</a>{pilot&&comptoirEnabled()&&<a href={comptoirPath}>Les Comptoirs de l’Imperium</a>}{secrets&&<a href={secretsPath+'?origine=personnage'}>L’Astrolabe · Les Secrets</a>}<a href={nexusPath+'&vue=parametres'}>Paramètres du personnage</a></div></Panel>
   {v&&<QrTransfers p={p} v={v} q={q} target={target} full={false} aura={aura}/>}
   <SkillSummary p={p}/>
   {possessions.length>0&&<Panel title="Mes possessions"><ul>{possessions.slice(0,6).map(item=><li key={item.id}><a href={'/jeu/possessions?objet='+item.id}>{item.name}</a> · {item.available} disponible(s)</li>)}</ul><a href="/jeu/possessions">Voir toutes mes possessions</a></Panel>}
 </>
 }
 const d=await transaction(client=>nexusDesk(client,a,p.id))
 const [wallet,credits,target]=await Promise.all([auraBalance(db,a,p.id),available(db,personalAccount(p.id),'C'),q.cible?nexusTarget(db,a,q.cible):null])
 const arm=d.gear.find(g=>g.possession===d.v.armour&&g.kind==='armure')
 const hp=Number(d.v.hp),state=d.incident?.state==='expired'?'Décès à confirmer':d.incident?'Stase du Souffle':d.v.stabilized?'Stabilisé':hp===0?'Hors combat':hp===1?'Grièvement blessé':hp===2?'Blessé':'En pleine santé'
 const mode=q.vue==='rencontre'
 const deadline=d.incident?time(d.incident.began_at)+Math.min(NEXUS.maxMinutes,Math.max(NEXUS.freeMinutes,Number(d.incident.minutes)+(wallet?.available??0)))*NEXUS.minute:0
 return <div className={'nexus-dashboard'+(mode?' nexus-field-mode':'')}>
   <div className="actions nexus-top-actions"><LinkBtn href={mode?nexusPath:nexusPath+'&vue=rencontre'}>{mode?'Retour au tableau de bord':'Mode Rencontre GN'}</LinkBtn><a href={nexusPath+'&vue=parametres'}>Paramètres du personnage</a><a href="/jeu/sante?origine=personnage">Scènes de santé</a>{comptoirEnabled()&&<a href={comptoirPath}>Les Comptoirs de l’Imperium</a>}{secrets&&<a href={secretsPath+'?origine=personnage'}>L’Astrolabe · Les Secrets</a>}</div>
   <section aria-label="État du personnage" className="nexus-stat-grid">
    <article className="panel nexus-stat"><h2>Points de vie</h2><strong className="nexus-number">{hp} / {NEXUS.hp}</strong><meter min={0} max={NEXUS.hp} value={hp} aria-label="Points de vie"/><p>{state}</p></article>
    <article className="panel nexus-stat"><h2>Points d’armure</h2><strong className="nexus-number">{arm?.integrity??0} / {arm?NEXUS.armour:0}</strong><p>{arm?arm.name+(arm.integrity?' · intacte':' · à réparer'):'Aucune armure équipée'}</p></article>
    <article className="panel nexus-stat"><h2>Aura disponible</h2><strong className="nexus-number">{wallet?.available??0}</strong><p>{wallet?.reserved??0} réservée(s) · {wallet?.total??0} au total</p><a href="#nexus-aura">Historique et Oracle</a></article>
    <article className="panel nexus-stat"><h2>Crédits</h2><strong className="nexus-number">{credits}</strong><a href="/jeu/intendance?vue=personnel">Consulter ma bourse</a></article>
   </section>
   {d.incident&&<Panel title={state}>
     {d.incident.state==='expired'?<p role="alert">La stase est échue. La Régie doit reconnaître le décès ou corriger un incident attesté. Aucun soin ni transfert tardif ne peut rouvrir cette stase.</p>:<><p role="alert">Vous êtes hors combat. Montrez votre QR à vos compagnons et demandez les secours. Aura sacrifiée : {d.incident.burned}.</p><NexusStasisClock serverNow={d.now} nextAt={time(d.incident.next_at)} deadline={deadline}/></>}
   </Panel>}
   <QrTransfers p={p} v={d.v} q={q} target={target} full aura/>
   {d.gear.filter(g=>g.kind==='bouclier').map(g=><Panel key={g.possession} title={g.name+' · Bouclier nobiliaire'}><ShieldControl item={g.possession} reference={randomUUID()} serverNow={d.now} activeUntil={time(g.active_until)} cooldownUntil={Math.max(time(g.cooldown_until),time(d.v.shield_lock_until))} eligible={d.hasNobility&&hp>0}/></Panel>)}
   <Panel title="Mon équipement">
     {d.gear.filter(g=>g.kind==='armure').map(g=><article key={g.possession} className="article"><h3>{g.name}</h3><p>{g.integrity}/1 protection · {g.possession===arm?.possession?'Équipée':'Non équipée'}</p>
       {hp>0&&<Form action="nexus-v1" back={nexusPath} values={values(g.possession===arm?.possession?'retirer-armure':'equiper',{objet:g.possession})}><Btn quiet>{g.possession===arm?.possession?'Retirer':'Équiper'}</Btn></Form>}
     </article>)}
     {!d.gear.length&&<Empty>Aucun équipement de protection qualifié.</Empty>}
     <a href="/jeu/possessions">Inventaire complet</a>
   </Panel>
   <Panel title="Interventions médicales et réparations">
     {!d.services.length&&<Empty>Aucune intervention en cours.</Empty>}
     {d.services.map(r=><article className="article" key={r.id}><h3>{serviceLabels[r.kind]} · {statusLabels[r.state]}</h3><p>{r.provider_name} → {r.patient_name} · {r.units} unité(s) · {r.cost} Aura du prestataire.</p>
       {r.ready_at&&r.state==='accepted'&&<p>Validation possible après {date(r.ready_at)}.</p>}
       {r.patient===p.id&&['proposed','accepted'].includes(r.state)&&<><Form action="nexus-v1" back={nexusPath} values={values(r.state==='proposed'?'accepter-service':'achever-service',{demande:r.id})}>{confirm(r.state==='proposed'?'Je consens à cette scène fictive.':'Je confirme que la scène est achevée.')}<Btn>{r.state==='proposed'?'Accepter et démarrer':'Confirmer l’intervention'}</Btn></Form><Form action="nexus-v1" back={nexusPath} values={values('refuser-service',{demande:r.id})}><Btn quiet>Refuser ou me retirer</Btn></Form></>}
       {r.provider===p.id&&['proposed','accepted'].includes(r.state)&&<Form action="nexus-v1" back={nexusPath} values={values('annuler-service',{demande:r.id})}><Btn quiet>Annuler l’intervention</Btn></Form>}
     </article>)}
   </Panel>
   <Panel title="Demandes de paiement">
     {!d.payments.length&&<Empty>Aucune demande de paiement.</Empty>}
     {d.payments.map(r=><article key={r.id} className="article"><h3>{r.units} {currency(r.asset)} · {statusLabels[r.state]}</h3><p>{r.requester_name} réclame à {r.payer_name}{r.memo?' · '+r.memo:''}</p>
       {r.state==='pending'&&r.payer===p.id&&<><Form action="nexus-v1" back={nexusPath} values={values('payer',{demande:r.id})}>{confirm('Je confirme le débit de '+r.units+' '+currency(r.asset)+'.')}<Btn>Payer</Btn></Form><Form action="nexus-v1" back={nexusPath} values={values('refuser-paiement',{demande:r.id})}><Btn quiet>Refuser</Btn></Form></>}
       {r.state==='pending'&&r.requester===p.id&&<Form action="nexus-v1" back={nexusPath} values={values('annuler-paiement',{demande:r.id})}><Btn quiet>Annuler</Btn></Form>}
     </article>)}
   </Panel>
   <Panel title="Missions d’aventure habilitées">
     <p>Les dégâts sont déclarés seulement après un affrontement autorisé et validé, en zone sûre. Les duels d’honneur conservent leur propre compteur.</p>
     {!d.missions.length&&<Empty>Aucune mission de terrain ouverte pour votre personnage.</Empty>}
     {d.missions.map(m=><article key={m.id} className="article"><h3>{m.proposal||'Mission '+m.id.slice(0,8)}</h3><p>{m.explanation} · {m.lethal?'Risque mortel annoncé':'Sans mortalité mécanique'}</p>
       {hp>0&&(d.consents.some(c=>c.mission===m.id)?<Form action="nexus-v1" back={nexusPath} values={values('degats',{mission:m.id})}><Select label="Touches conventionnelles validées" name="quantite" required items={['1','2','3','4']}/>{confirm('Je confirme ces dégâts après la phase et selon l’arbitrage.')}<Btn>Enregistrer les dégâts</Btn></Form>:<Form action="nexus-v1" back={nexusPath} values={values('consentir-mission',{mission:m.id})}>{confirm('J’accepte les règles et les conséquences annoncées pour cette mission.') }<Btn>Accepter la mission</Btn></Form>)}
     </article>)}
     <a href="/jeu/rencontres">Carnet des rencontres</a>
   </Panel>
   <Panel title="Mes possessions">{!possessions.length?<Empty>Aucune possession inscrite.</Empty>:<ul className="personal-register">{possessions.slice(0,8).map(item=><li key={item.id}><strong><a href={'/jeu/possessions?objet='+item.id}>{item.name}</a></strong> · {item.available} disponible(s){item.condition?' · '+item.condition:''}</li>)}</ul>}<div className="actions"><a href="/jeu/possessions">Toutes mes possessions</a><a href="/jeu/possessions?vue=echanges">Échanges et comptoir</a></div></Panel>
   <SkillSummary p={p}/>
   {!mode&&<Panel title="Mes activités"><div className="actions"><a href="/personnage?onglet=dignites">Dignités</a><a href="/personnage?onglet=chroniques">Chroniques</a><a href="/jeu/rencontres">Rencontres et missions</a><a href="/jeu/correspondances">Correspondances</a><a href="/jeu/exploration?origine=personnage">Expéditions</a></div></Panel>}
 </div>
}
export async function NexusOffice({a}:{a:Actor}){
 const db=pool()
 if(!await allowed(db,a,'régie'))notFound()
 if(!nexusEnabled()||!await economyTest(db)||!await auraEnabled(db))return <Page title="Régie du Nexus"><Panel>Le module est fermé. Sa mise en service exige la recette et l’activation explicite de la campagne.</Panel><a href="/regie">Retour à la Régie</a></Page>
 const d=await transaction(client=>nexusOfficeDesk(client,a))
 return <Page title="Régie du Nexus" kicker="Santé, équipements et stases"><div className="actions"><a href="/regie">Retour à la Régie</a><a href="/regie/nexus">Décès et Aura</a><a href="/regie/possessions">Registre des possessions</a></div>
   <Panel title="Missions autorisées">{!d.missions.length&&<Empty>Aucune mission prévalidée.</Empty>}{d.missions.map(m=><article className="article" key={m.id}><h3>{m.proposal||m.id}</h3><p>{m.state} · {m.lethal===null?'Aucune politique Nexus':m.lethal?'Risque mortel':'Sans mortalité mécanique'}</p><Form action="nexus-v1" back={nexusOffice} values={values('autoriser-mission',{mission:m.id})}><Select name="mortelle" label="Risque mortel" items={ [['non','Non'],['oui','Oui, annoncé explicitement']] } required/><Area name="motif" label="Règles et conséquences annoncées" required/><Btn>Enregistrer la politique de mission</Btn></Form></article>)}</Panel>
   <Panel title="Qualifier un équipement existant"><p>Aucune attribution automatique. Le mode d’acquisition du bouclier nobiliaire reste à définir.</p>{d.gear.filter(g=>!g.kind).length>0&&<Form action="nexus-v1" back={nexusOffice} values={values('qualifier-objet')}><Select name="objet" label="Équipement individuel déjà inscrit" items={d.gear.filter(g=>!g.kind).map(g=>[g.id,g.name+' · '+g.owner] as [string,string])} required/><Select name="type" label="Qualification" items={ [['armure','Armure conventionnelle'],['bouclier','Bouclier nobiliaire rare']] } required/><Area name="motif" label="Justification" required/><Btn>Qualifier sans créer de nouvel objet</Btn></Form>}<ul>{d.gear.filter(g=>g.kind).map(g=><li key={g.id}>{g.name} · {g.owner} · {g.kind}</li>)}</ul></Panel>
   <Panel title="Registre vital">{d.vitals.map(v=><article key={v.person} className="article"><h3>{v.name} · {v.hp}/3 PV</h3>{v.stasis&&<p>{v.stasis==='expired'?'Stase échue : décès à confirmer':'Stase active'} · {v.burned} Aura sacrifiée.</p>}
     <Form action="nexus-v1" back={nexusOffice} values={values('corriger',{personne:v.person})}><Select name="pv" label="PV corrigés" items={['1','2','3']} required/><Area name="motif" label="Motif obligatoire (incident, arbitrage)" required/><Btn quiet>Corriger avec trace</Btn></Form>
     {v.stasis==='expired'&&<Form action="nexus-v1" back={nexusOffice} values={values('deces',{personne:v.person})}><Area name="motif" label="Motif du décès attesté par l’arbitre" required/><Btn>Reconnaître le décès définitif</Btn></Form>}
   </article>)}</Panel>
 </Page>
}
