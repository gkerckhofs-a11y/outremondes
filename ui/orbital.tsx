import { publishedFormationImages } from '../lib/formation-commissions'
import { commissionLink } from '../lib/formation-art'
import { StudioPrint } from './formation-studio'
import { notFound } from 'next/navigation'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { activeMember, latestCycle } from '../lib/economy-ledger'
import { commandRight, isLord, warMap } from '../lib/war-command'
import { publicWorlds } from '../lib/atlas'
import { adjacent, orbitId, orbitalCycle } from '../lib/war-orbit'
import { systems, systemById } from '../lib/gate-network'
import { Btn, Empty, Form, Input, Page, Panel, Select } from './shared'

const name=(system:string)=>systemById.get(system)?.name??system
type Choice = [string,string]

export async function OrbitalDesk({a,withinPalace=false,focus,tableSystem}:{a:Actor;withinPalace?:boolean;focus?:string;tableSystem?:string}) {
  const back=focus&&tableSystem?'/jeu/ma-maison?onglet=guerre&orbite=1&systeme='+encodeURIComponent(tableSystem)+'&formation='+encodeURIComponent(focus)+'#commandement-orbital':withinPalace?'/jeu/ma-maison?onglet=guerre&salon=logistique'+(focus?'&formation='+encodeURIComponent(focus):''):'/jeu/flottilles'
  const db=pool(),cycle=await latestCycle(db),person=await activeMember(db,a.id)
  if(!cycle || !person || !await orbitalCycle(db,cycle.number)) notFound()
  const n=cycle.number,canSign=await isLord(db,person),visible=new Set((await publicWorlds(db)).map(w=>w.id))
  const sites=(await warMap(db,n)).filter(s=>!s.protected&&(visible.has(s.id)||s.holder===person.house))
  const fleet=await rows(db,`SELECT g.id,g.house,h.name AS banner,g.orbit,g.description,coalesce(g.display_name,'Flottille de '||h.name) AS name,
    count(u.id)::int size FROM war_groups g JOIN war_units u ON u.army=g.id AND u.retired IS NULL
    JOIN houses h ON h.id=g.house WHERE g.orbit IS NOT NULL AND (h.listed OR g.house=$1) GROUP BY g.id,h.name ORDER BY g.orbit`,[person.house])
  const pictures=await publishedFormationImages(db,fleet.map(g=>g.id))
  const controls=await rows(db,'SELECT * FROM war_orbit_control')
  const ownZones=controls.filter(s=>s.holder===person.house).map(s=>s.system)
  const houses=canSign?await rows(db,'SELECT h.id,h.name FROM eco_modes m JOIN houses h ON h.id=m.house WHERE m.cycle=$1 AND h.id<>$2 AND h.listed ORDER BY h.name',[n,person.house]):[]
  const gateKeeper=await allowed(db,a,'régie')||await allowed(db,a,'réserver-passage','passeurs')
  const localArmies=await rows(db,`SELECT g.id,g.house,f.system_name AS system,coalesce(g.display_name,'Légion de '||f.name) AS name
    FROM war_groups g JOIN fiefs f ON f.id=g.place JOIN houses h ON h.id=g.house WHERE f.id=ANY($1) AND (h.listed OR g.house=$2) ORDER BY g.id`,[sites.map(s=>s.id),person.house])
  const officers=canSign?await rows(db,"SELECT account,name FROM pro_players WHERE house=$1 AND 'COMMANDEMENT'=ANY(skills) ORDER BY name,id",[person.house]):[]
  const content=<>{!withinPalace && <nav className="subnav"><a href="/jeu/table-de-guerre">Table de guerre</a><a href="/jeu/armees">Conseil de guerre</a><a href="/jeu/intendance">Chantiers et dépôts</a></nav>}
    <Panel title="Flottilles en station">{!fleet.length && <Empty>Le premier lancement demande un chantier naval actif et une escadre financée depuis l’Intendance.</Empty>}
    {await Promise.all(fleet.filter(g=>!focus||g.id===focus).map(async g=>{
      const right=await commandRight(db,a.id,g.id,n)
      const previous=right?await one(db,'SELECT revision,instructions FROM war_orders WHERE cycle=$1 AND army=$2',[n,g.id]):undefined
      const draft=right?await one(db,'SELECT instructions,priority FROM war_order_drafts WHERE cycle=$1 AND army=$2 AND author=$3',[n,g.id,a.id]):undefined
      const next=systems.filter(s=>adjacent(g.orbit,s.id)),local=sites.filter(s=>orbitId(s.system)===g.orbit)
      const troopTargets=sites.filter(s=>next.some(z=>z.id===orbitId(s.system)))
      const neighbours=next.map(s=>[s.id,s.name] as Choice)
      const units=right || (canSign && g.house===person.house) ? await rows(db,`SELECT u.id,c.version,c.release,c.priority FROM war_units u
        LEFT JOIN war_upkeep_choices c ON c.unit=u.id AND c.cycle=$2 WHERE u.army=$1 AND u.retired IS NULL ORDER BY u.born,u.id`,[g.id,n]):[]
      const modes:{action:string;label:string;targets?:Choice[];groups?:Choice[]}[]=[
        {action:'tenir',label:'Tenir'}, {action:'défendre',label:'Défendre'},
        {action:'réorganiser',label:'Réorganiser les escadres',targets:ownZones.includes(g.orbit)?neighbours.filter(([id])=>ownZones.includes(id)):[]},
        {action:'naviguer',label:'Naviguer',targets:neighbours.filter(([id])=>ownZones.includes(id))},
        {action:'attaquer',label:'Attaquer une orbite',targets:right?.mode==='Expansion'?neighbours.filter(([id])=>!ownZones.includes(id)):[]},
        {action:'soutenir',label:'Soutenir',targets:neighbours,groups:fleet.filter(p=>p.id!==g.id).map(p=>[p.id,p.name])},
        {action:'transporter',label:'Transporter une légion',targets:troopTargets.map(s=>[s.id,s.name]),groups:localArmies.filter(p=>orbitId(p.system)===g.orbit).map(p=>[p.id,p.name])},
        {action:'bloquer',label:'Bloquer un fief',targets:ownZones.includes(g.orbit)?local.filter(s=>s.controller!==g.house && (right?.mode==='Expansion'||s.holder===g.house)).map(s=>[s.id,s.name]):[]},
      ]
      const repli=neighbours.filter(([id])=>ownZones.includes(id))
      return <article className="article" id={g.id} key={g.id}><h3>{g.name}</h3><p>{g.banner} · {name(g.orbit)} · {g.size} escadre(s)</p>{g.description && <p>{g.description}</p>}<StudioPrint kind="flotte" picture={pictures.get(g.id)}/>{g.house===person.house && <a href={commissionLink(g.id)}>Illustration de la flotte</a>}
        {right && <p>Ordre en cours · {previous?.instructions.action??'tenir'}{draft && ' · Brouillon personnel : '+draft.instructions.action}</p>}
        {right && cycle.trading && modes.filter(m=>(!right.loan||['tenir','défendre'].includes(m.action))&&(!m.targets||m.targets.length)&&(!m.groups||m.groups.length)).map(m=>
          <details className="record" key={m.action} open={draft?.instructions.action===m.action}><summary>{m.label}</summary><Form action="orbite" back={back} values={{operation:'ordre',groupe:g.id,cycle:n,version:previous?.revision??0,ordre:m.action}}>
            {local.some(s=>s.holder===g.house&&s.controller===g.house)&&<Select name="depot" label="Dépôt de vivres dans le système de départ"
              value={(draft??previous)?.instructions.depot??right.depot} items={local.filter(s=>s.holder===g.house&&s.controller===g.house).map(s=>[s.id,s.name])}/>}
            {m.targets && <Select name="cible" label="Destination" value={draft?.instructions.action===m.action?draft.instructions.target:undefined} items={m.targets} required/>}
            {m.action==='réorganiser' && <fieldset><legend>Escadres à transférer</legend>
              {units.map((unit,i)=><label key={unit.id}><input type="checkbox" name={'escadre_'+unit.id} value="oui" defaultChecked={draft?.instructions.action===m.action && draft.instructions.detach?.includes(unit.id)}/>Escadre {i+1}</label>)}
              <small>Laissez les cases vides pour accepter des escadres entrantes. Une zone occupée demande deux ordres concordants. Un détachement vers une zone libre doit laisser une escadre au départ et disposer d’un dépôt à l’arrivée.</small></fieldset>}
            {m.groups && <Select name="principal" label={m.action==='transporter'?'Légion à embarquer':'Flottille soutenue'} value={draft?.instructions.action===m.action?draft.instructions.principal:undefined} items={m.groups} required/>}
            {m.action==='soutenir' && <Select name="camp" label="Opération soutenue" value={draft?.instructions.side} items={['attaque','défense']} required/>}
            {m.action==='transporter' && <p>Le commandant de la légion doit confirmer la même destination et cette flottille. Chaque escadre transporte une cohorte.</p>}
            {repli.length>0 && <><Select name="repli1" label="Premier repli" value={draft?.instructions.retreats?.[0]} items={repli}/><Select name="repli2" label="Second repli" value={draft?.instructions.retreats?.[1]} items={repli}/></>}
            <Input name="priorite" label="Priorité budgétaire" value={String(draft?.priority??100)} type="number" required/>
            <p>{['attaquer','naviguer','soutenir','transporter'].includes(m.action)?'1 C de mobilisation. Le passage effectué transfère 3 C aux Passeurs et consomme 1 N de leur réserve.':m.action==='réorganiser'?'Si des escadres traversent, le départ coûte 1 C de mobilisation, 3 C et 1 N aux conditions des Passeurs. La réception seule est gratuite.':m.action==='bloquer'?'Mobilisation · 1 C.':'Aucun coût de mouvement.'}</p>
            <button className="btn quiet" name="brouillon" value="oui">Enregistrer le brouillon</button><Btn>Sceller cet ordre</Btn></Form></details>)}
        {cycle.trading && units.length>0 && canSign && g.house===person.house && <details><summary>Nom, commandement et entretien</summary>
          <Form action="guerre" back={back} values={{operation:'nommer',cycle:n,groupe:g.id}}><Input name="nom" label="Nom de la flottille" value={g.name} required/><label>Notice RP<textarea name="description" rows={3} maxLength={600} defaultValue={g.description}/></label><Btn>Enregistrer la fiche</Btn></Form>
          {right && <Form action="guerre" back={back} values={{operation:'officiers',cycle:n,groupe:g.id,version:right.revision}}>
            <Select name="officier" label="Amiral" value={right.officer??''} items={officers.map(p=>[p.account,p.name])}/><Select name="suppleant" label="Suppléant" value={right.deputy??''} items={officers.map(p=>[p.account,p.name])}/><Btn>Nommer le commandement</Btn></Form>}
          {units.map((u,i)=><Form action="guerre" back={back} key={u.id} values={{operation:'entretien',cycle:n,groupe:g.id,unite:u.id,version:u.version??0}}>
            <Select name="choix" label={'Escadre '+(i+1)} value={u.release?'licencier':'conserver'} items={['conserver','licencier']}/>
            <Input name="priorite" type="number" label="Priorité d’entretien" value={String(u.priority??999)}/><Btn>Enregistrer</Btn></Form>)}</details>}
        {cycle.trading && gateKeeper && <details><summary>Réservation technique des Passeurs</summary><Form action="orbite" back={back} values={{operation:'passage',cycle:n,groupe:g.id}}>
          <Select name="destination" label="Porte d’arrivée" items={neighbours} required/><Select name="depot" label="Dépôt des Passeurs au départ" items={local.map(s=>[s.id,s.name])} required/>
          <Select name="actif" label="Autorisation pour ce cycle" items={['oui','non']} required/><Btn>Consigner</Btn></Form></details>}
      </article>
    }))}</Panel>
    {cycle.trading && await Promise.all(localArmies.filter(p=>p.house===person.house).map(async p=>{
      const right=await commandRight(db,a.id,p.id,n)
      const carriers=fleet.filter(f=>f.orbit===orbitId(p.system))
      if(!right||right.loan||!carriers.length)return null
      const previous=await one(db,'SELECT revision FROM war_orders WHERE cycle=$1 AND army=$2',[n,p.id])
      const targets=sites.filter(s=>adjacent(orbitId(p.system)??'',orbitId(s.system)??''))
      const retreats=sites.filter(s=>s.system===p.system && s.controller===p.house && s.id!==right.place).map(s=>[s.id,s.name] as Choice)
      return <Panel key={p.id} title={'Embarquement · '+p.name}>{['marcher','attaquer'].map(action=>{
        const legal=targets.filter(s=>action==='marcher'?s.controller===p.house:s.controller!==p.house && (right.mode==='Expansion'||s.holder===p.house))
        return legal.length>0 && <Form key={action} action="orbite" back={back} values={{operation:'embarquer',ordre:action,cycle:n,groupe:p.id,version:previous?.revision??0}}>
          <Select name="flottille" label="Flottille convenue" items={carriers.map(f=>[f.id,f.name])} required/><Select name="cible" label={action==='marcher'?'Débarquement ami':'Objectif de l’assaut'} items={legal.map(s=>[s.id,s.name])} required/>
          <Select name="repli1" label="Premier repli" items={retreats}/><Select name="repli2" label="Second repli" items={retreats}/><Btn>Sceller l’embarquement</Btn></Form>})}</Panel>
    }))}
    {cycle.trading && canSign && ownZones.length>0 && houses.length>0 && <Panel title="Droits de transit militaire"><Form action="orbite" back={back} values={{operation:'transit',cycle:n}}>
      <Select name="systeme" label="Zone contrôlée" items={ownZones.map(s=>[s,name(s)])} required/><Select name="maison" label="Maison bénéficiaire" items={houses.map(h=>[h.id,h.name])} required/>
      <Select name="actif" label="Autoriser ce cycle" items={['oui','non']} required/><Btn>Signer</Btn></Form></Panel>}
  </>
  return tableSystem?content:<Page title="Commandement orbital" kicker={'Cycle '+n}>{content}</Page>
}
