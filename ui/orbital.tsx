import { OrbitalOrder } from './orbital-order'
import { orbitalOrderSheet, landingOrderSheet } from '../lib/orbital-order'
import { publishedFormationImages } from '../lib/formation-commissions'
import { commissionLink } from '../lib/formation-art'
import { StudioPrint } from './formation-studio'
import { notFound } from 'next/navigation'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { activeMember, latestCycle } from '../lib/economy-ledger'
import { commandRight, isLord, warMap } from '../lib/war-command'
import { publicWorlds } from '../lib/atlas'
import { mayReadStrength } from '../lib/war-visibility'
import { orbitalCycle } from '../lib/war-orbit'
import { transportNetwork } from '../lib/marches'
import { warHref } from '../lib/palace-routes'
import { Btn, Empty, Form, Input, Page, Panel, Select } from './shared'
import { MobilisationPrices, WarAuraFunding, WarRewardPlan } from './war-aura'


type Choice = [string,string]

export async function OrbitalDesk({a,withinPalace=false,focus,tableSystem,section,embedded=false}:{a:Actor;withinPalace?:boolean;focus?:string;tableSystem?:string;section?:string;embedded?:boolean}) {
  const back=focus&&tableSystem?'/jeu/ma-maison?onglet=guerre&orbite=1&systeme='+encodeURIComponent(tableSystem)+'&formation='+encodeURIComponent(focus)+'#commandement-orbital':withinPalace?warHref(section??'logistique')+(focus?'&formation='+encodeURIComponent(focus):''):'/jeu/flottilles'
  const db=pool(),cycle=await latestCycle(db),person=await activeMember(db,a.id)
  if(!cycle || !person || !await orbitalCycle(db,cycle.number)){if(embedded)return <Panel title="Flottilles"><Empty>Le commandement orbital n’est pas accessible pour ce cycle.</Empty></Panel>;notFound()}
  const {systems,systemById,adjacent,orbitId}=await transportNetwork(db)
  const name=(system:string)=>systemById.get(system)?.name??system
  const n=cycle.number,canSign=await isLord(db,person),visible=new Set((await publicWorlds(db)).map(w=>w.id))
  const commands=!section||section==='ordres',identity=!section||section==='etat-major',maintenance=!section||section==='logistique'
  const sites=(await warMap(db,n)).filter(s=>!s.protected&&(s.frontier||visible.has(s.id)||s.holder===person.house))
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
  const content=<>{!withinPalace && <nav className="subnav"><a href={warHref()}>Table de guerre</a><a href="/jeu/armees">Conseil de guerre</a><a href="/jeu/intendance">Chantiers et dépôts</a></nav>}
    <Panel title={commands?'Ordres des flottilles':maintenance?'Logistique des flottilles':'Flottilles en station'}>{!fleet.length && <Empty>Pour lancer votre première flottille, il faut un chantier naval en activité et une escadre financée par l’Intendance.</Empty>}
    {commands&&cycle.trading && <MobilisationPrices/>}
    {await Promise.all(fleet.filter(g=>!focus||g.id===focus).map(async g=>{
      const right=await commandRight(db,a.id,g.id,n)
      if(section&&g.house!==person.house&&!right&&!(maintenance&&gateKeeper))return null
      const sheet=commands&&right && cycle.trading?await orbitalOrderSheet(db,a.id,g.id,n):undefined
      const next=systems.filter(s=>adjacent(g.orbit,s.id)),local=sites.filter(s=>orbitId(s.system)===g.orbit)
      const neighbours=next.map(s=>[s.id,s.name] as Choice)
      const units=right || (canSign && g.house===person.house) ? await rows(db,`SELECT u.id,c.version,c.release,c.priority FROM war_units u
        LEFT JOIN war_upkeep_choices c ON c.unit=u.id AND c.cycle=$2 WHERE u.army=$1 AND u.retired IS NULL ORDER BY u.born,u.id`,[g.id,n]):[]
      return <article className="article" id={g.id} key={g.id}><h3>{g.name}</h3><p>{g.banner} · {name(g.orbit)} · {mayReadStrength({projection:false,command:!!right,ownLord:canSign&&g.house===person.house})?g.size+' '+(g.size===1?'escadre':'escadres'):'Effectif non communiqué'}</p>{g.description && <p>{g.description}</p>}<StudioPrint house={g.house} kind="flotte" picture={pictures.get(g.id)}/>{g.house===person.house && <a href={commissionLink(g.id)}>Illustration de la flotte</a>}
        {withinPalace && <p><a href={warHref()+'&orbite=1&systeme='+encodeURIComponent(g.orbit)}>Voir cette flottille sur la Table de guerre</a></p>}
        {sheet && <details className="record" open={sheet.draft}><summary>Préparer un ordre orbital</summary><OrbitalOrder sheet={sheet} back={back} formationName={g.name}/></details>}
        {commands&&right && cycle.trading && <><WarAuraFunding a={a} cycle={n} army={g.id} back={back}/><WarRewardPlan a={a} cycle={n} army={g.id} back={back}/></>}
        {cycle.trading && units.length>0 && canSign && g.house===person.house && (identity||maintenance) && <details><summary>{identity&&maintenance?'Nom, commandement et entretien':identity?'Identité et commandement':'Entretien des escadres'}</summary>
          {identity&&<Form action="guerre" back={back} values={{operation:'nommer',cycle:n,groupe:g.id}}><Input name="nom" label="Nom de la flottille" value={g.name} required/><label>Histoire de la flottille<textarea name="description" rows={3} maxLength={600} defaultValue={g.description}/></label><Btn>Enregistrer la fiche</Btn></Form>}
          {identity&&right && <Form action="guerre" back={back} values={{operation:'officiers',cycle:n,groupe:g.id,version:right.revision}}>
            <Select name="officier" label="Amiral" value={right.officer??''} items={officers.map(p=>[p.account,p.name])}/><Select name="suppleant" label="Suppléant" value={right.deputy??''} items={officers.map(p=>[p.account,p.name])}/><Btn>Nommer le commandement</Btn></Form>}
          {maintenance&&units.map((u,i)=><Form action="guerre" back={back} key={u.id} values={{operation:'entretien',cycle:n,groupe:g.id,unite:u.id,version:u.version??0}}>
            <Select name="choix" label={'Escadre '+(i+1)} value={u.release?'licencier':'conserver'} items={['conserver','licencier']}/>
            <Input name="priorite" type="number" label="Priorité d’entretien" value={String(u.priority??999)}/><Btn>Enregistrer</Btn></Form>)}</details>}
        {maintenance&&cycle.trading && gateKeeper && <details><summary>Autorisation des Passeurs</summary><Form action="orbite" back={back} values={{operation:'passage',cycle:n,groupe:g.id}}>
          <Select name="destination" label="Porte d’arrivée" items={neighbours} required/><Select name="depot" label="Dépôt des Passeurs au départ" items={local.map(s=>[s.id,s.name])} required/>
          <Select name="actif" label="Autorisation pour ce cycle" items={['oui','non']} required/><Btn>Consigner</Btn></Form></details>}
      </article>
    }))}</Panel>
    {commands&&cycle.trading && await Promise.all(localArmies.filter(p=>p.house===person.house).map(async p=>{
      const right=await commandRight(db,a.id,p.id,n)
      if(!right||right.loan)return null
      const sheet=await landingOrderSheet(db,a.id,p.id,n)
      if(!sheet)return null
      return <section id={'embarquement-'+p.id} key={p.id}><Panel title={'Embarquement · '+p.name}>
        <p>Les deux formations doivent sceller des ordres concordants et disposer du passage autorisé.</p>
        <WarAuraFunding a={a} cycle={n} army={p.id} back={back}/><WarRewardPlan a={a} cycle={n} army={p.id} back={back}/>
        <OrbitalOrder sheet={sheet} back={back} formationName={p.name}/>
      </Panel></section>
    }))}
    {maintenance&&cycle.trading && canSign && ownZones.length>0 && houses.length>0 && <Panel title="Droits de transit militaire"><Form action="orbite" back={back} values={{operation:'transit',cycle:n}}>
      <Select name="systeme" label="Zone contrôlée" items={ownZones.map(s=>[s,name(s)])} required/><Select name="maison" label="Maison bénéficiaire" items={houses.map(h=>[h.id,h.name])} required/>
      <Select name="actif" label="Autoriser ce cycle" items={['oui','non']} required/><Btn>Signer</Btn></Form></Panel>}
  </>
  return embedded||tableSystem?content:<Page title="Commandement orbital" kicker={'Cycle '+n}>{content}</Page>
}
