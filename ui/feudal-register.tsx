import { launchEnabled } from '../lib/feudal-v54'
import { rankLabel } from '../lib/identity'
import { randomUUID } from 'node:crypto'
import { oathNames, oathAuthority, isDucal, docketUrl } from '../lib/feudal-dossiers'
import { one, pool, rows, type Actor } from '../lib/db'
import { Emblem, Empty, Panel, Form, Input, Select, Area, Btn, type R } from './shared'
const when=(d:Date)=>d.toLocaleDateString('fr-BE',{timeZone:'Europe/Brussels'})
function HouseCard({h,label}:{h:R;label:string}) {
  return <article className="oath-house"><Emblem id={h.id} name={h.name} image={h.image}/>
    <div><small>{label}</small><strong>{h.listed?<a href={'/maisons/'+h.id}>{h.name}</a>:h.name}</strong>
    {h.rank ? <span>{rankLabel(h.rank)}{h.renegade?' · Renégat':''}</span> : isDucal(h.id) && <span>Maison ducale</span>}{h.leader && <span>{h.leader}</span>}</div></article>
}
export function OathForm({action,choices,previous}:{action:string;choices?:R[];previous?:R}){
  return <Form action="politique" back={previous?docketUrl(previous.id):'/jeu/ma-maison?onglet=vassalite'} values={{operation:'serment',document:randomUUID(),nature:action,precedent:previous?.id??''}}>
    {!previous && action!=='rompre' && <Select label={action==='inféoder'?'Maison à inféoder':'Maison suzeraine sollicitée'} name="maison" items={(choices||[]).map(h=>[h.id,h.name])} required/>}
    <Input name="titre" label="Objet du dossier" value={previous?.title} max={140} required/>
    <Area name="texte" label="Motif, conditions et garanties proposées" value={previous?.body} rows={5} required/>
    <Btn>{previous?'Soumettre la contre-proposition':'Soumettre au Conseil'}</Btn>
  </Form>
}
export async function FeudalRegister({a,house,lord}:{a:Actor;house:string;lord:boolean}) {
  const db=pool(), home=(await one(db,'SELECT * FROM houses WHERE id=$1',[house]))!
  const modern=await launchEnabled(db)
  const houses=await rows(db,`SELECT h.id,h.name,h.listed,h.image,h.overlord,h.state,CASE WHEN $3 THEN r.rank END rank,CASE WHEN $3 THEN r.renegade ELSE false END renegade,
    (SELECT p.sheet->>'nom' FROM titles t JOIN people p ON p.id=t.person WHERE t.house=h.id AND t.ended_at IS NULL AND (p.published OR p.house=$1) LIMIT 1) leader
    FROM houses h LEFT JOIN house_ranks_v54 r ON r.id=h.id WHERE h.state IN ('reconnu','historique') AND (h.listed OR h.id=$1 OR h.id=$2 OR h.overlord=$1) ORDER BY h.name`,[house,home.overlord,modern])
  const active=await rows(db,`SELECT o.*,h.name vassal,l.name liege,p.sheet->>'nom' signer_name FROM homages o JOIN houses h ON h.id=o.house
    JOIN houses l ON l.id=o.overlord LEFT JOIN people p ON p.account=o.signer AND (p.published OR p.house=$1)
    WHERE $1 IN(o.house,o.overlord) AND h.state IN ('historique','reconnu') ORDER BY o.house,o.version DESC`,[house])
  const pending=await rows(db,`SELECT id,title,state,version,effective_at FROM political_texts WHERE kind='serment'
    AND (sponsor_house=$1 OR dispatched_at IS NOT NULL AND $1 IN(first_house,second_house)) ORDER BY created_at DESC`,[house])
  const find=(id:string)=>houses.find(h=>h.id===id)
  const branches=(id:string,seen:Set<string>):R[]=>houses.filter(h=>h.overlord===id&&!seen.has(h.id))
  function descendants(id:string,seen:Set<string>,depth:number):React.ReactNode {
    const children=branches(id,seen)
    if(!children.length)return null
    return <ul className="oath-branches">{children.map(h=>{const next=new Set([...seen,h.id]);return <li key={h.id}><HouseCard h={h} label={depth===1?'Vassale directe':'Vassale indirecte · degré '+depth}/>
      {branches(h.id,next).length>0 && <details><summary>Déplier les vassaux de {h.name}</summary>{descendants(h.id,next,depth+1)}</details>}</li>})}</ul>
  }
  const forbidden=new Set<string>([house])
  for(const id of forbidden) for(const h of branches(id,forbidden))forbidden.add(h.id)
  const lordChoices=houses.filter(h=>h.listed&&!forbidden.has(h.id)&&h.id!==home.overlord)
  const ancestors=new Set<string>([house]);let parent=home.overlord
  while(parent && !ancestors.has(parent)){ancestors.add(parent);parent=find(parent)?.overlord}
  const vassalChoices=houses.filter(h=>h.listed&&!isDucal(h.id)&&!ancestors.has(h.id)&&h.overlord!==house)
  const may=await oathAuthority(db,a,house,lord)
  const own=find(house)??home,direct=branches(house,new Set([house]))
  return <><Panel title="Arbre des serments"><p>Votre rang et vos liens féodaux sont issus des serments reconnus. Une alliance diplomatique ne crée pas de vassalité.</p><div className="palace-feudal-facts"><div><small>Rang reconnu</small><strong>{own.rank?rankLabel(own.rank):isDucal(house)?'Maison ducale':'Non renseigné'}</strong></div><div><small>Vassales directes</small><strong>{direct.length}</strong></div><div><small>Statut</small><strong>{own.renegade?'Renégat':isDucal(house)?'Serment impérial':home.overlord?'Sous allégeance':'Sans suzerain direct'}</strong></div></div><div className="palace-oath-tree"><div className="palace-oath-tier">
    {(isDucal(house)||(modern&&find(house)?.rank==='DUC'))?<article className="oath-house"><img src="/art/heraldique/ecu-imperial.webp" alt="Armes de l’Imperium" width="48"/><div><small>Suzerain institutionnel</small><strong>Imperium</strong></div></article>:
      home.overlord && find(home.overlord)?<HouseCard h={find(home.overlord)!} label="Suzerain direct"/>:<p>Aucun suzerain direct enregistré.</p>}
    </div><div className="palace-oath-tier palace-oath-self"><HouseCard h={own} label="Ma Maison"/></div><div className="palace-oath-descendants">{descendants(house,new Set([house]),1)||<Empty>Aucune Maison vassale directe.</Empty>}</div></div><p><a href="/jeu/ma-maison?onglet=conseil">Délibérations du Conseil</a> · <a href="/regles">Consulter les règles de rang et de serment</a></p>
  </Panel>
  {may && <Panel title="Saisir le Conseil">{Object.entries(oathNames).map(([action,label])=><details key={action} className={'record'+(action==='rompre'?' palace-danger':'')}><summary>{label}</summary>
    {modern&&action==='rompre'&&!isDucal(house)&&home.overlord?(lord?<Form action="maison-v54" back="/jeu/ma-maison?onglet=vassalite" values={{operation:'renier',maison:house}}><p>La rupture est immédiate. Votre rang sera recalculé; elle ne déclenche pas automatiquement une guerre.</p><Area name="motif" label="Motif de la rupture" required/><label><input type="checkbox" name="confirmer" value="oui" required/> Je renie mon allégeance actuelle.</label><Btn quiet>Renier mon allégeance</Btn></Form>:<p>Seul le seigneur de la Maison peut renier son allégeance.</p>):action==='demander' && isDucal(house)?<p>Votre serment ducal vous rattache directement à l’Imperium.</p>:
      action==='rompre' && !isDucal(house) && !home.overlord?<p>Aucun serment à renier.</p>:
      <><p>{action==='rompre'?'L’ouverture du dossier ne vous délie pas de votre serment. Pour y mettre fin, il faut constater un accord des deux parties, l’arrivée du terme, un jugement ou une rupture reconnue.':'Précisez vos conditions. Les Conseils en délibéreront avant toute signature.'}</p>
      {action==='rompre' && isDucal(house) && <p>Une demande de rupture du serment ducal exige un arbitrage impérial sur la procédure de sécession et ses conséquences.</p>}
      <OathForm action={action} choices={action==='demander'?lordChoices:vassalChoices}/></>}</details>)}</Panel>}
  <Panel title="Dossiers du Conseil">{pending.length?pending.map(d=><p key={d.id}><a href={docketUrl(d.id)}>{d.title}</a> · v{d.version} · {d.effective_at?'Acte effectif':d.state}</p>):<Empty>Aucun dossier féodal.</Empty>}</Panel>
  <Panel title="Actes d’hommage et obligations">{active.length?active.map(h=><details key={h.house+h.version} className="record"><summary>{h.vassal} → {h.liege} · v{h.version} · {h.decision}</summary><p>{h.clauses}</p><small>{when(h.created_at)}{h.signer_name && ' · Signataire '+h.signer_name}</small>{h.reason && <p>{h.reason}</p>}</details>):<Empty>Aucun acte d’hommage consigné.</Empty>}</Panel></>
}
