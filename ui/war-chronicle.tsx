import { WarOfficePage } from './war-deck'
import { latestCycle } from '../lib/economy-ledger'
import { warEnabled } from '../lib/war-command'
import { randomUUID } from 'node:crypto'
import { publicWorlds } from '../lib/atlas'
import { pool,one,rows,type Actor } from '../lib/db'
import { individualModule } from '../lib/individual-modules'
import { auraEnabled } from '../lib/aura'
import { intelligenceAuraTerms } from '../lib/war-intelligence'
import { Btn,Form,Input,Panel,Select } from './shared'
export async function WarChronicle({a}:{a:Actor}) {
  const db=pool(),agent=await one(db,'SELECT id,profession,house FROM pro_players WHERE account=$1',[a.id])
  const active=await individualModule(db,'renseignement'),back='/jeu/chroniques-militaires',worlds=await publicWorlds(db)
  const aura=await auraEnabled(db),terms=await intelligenceAuraTerms(db)
  const targets=active && agent?.profession==='ECLAIREUR_COURTIER'?await rows(db,`SELECT g.id,g.house,coalesce(g.display_name,f.name) name FROM war_groups g
    JOIN fiefs f ON f.id=g.place JOIN houses h ON h.id=g.house AND h.listed WHERE f.id=ANY($1) ORDER BY name`,[worlds.map(w=>w.id)]):[]
  const cover=agent?await one(db,'SELECT signature FROM war_covers WHERE person=$1',[agent.id]):null
  const reports=agent?await rows(db,'SELECT * FROM war_intelligence WHERE agent=$1 ORDER BY cycle DESC',[agent.id]):[]
  const glory=await rows(db,`SELECT r.cycle,h.name,g.display_name,coalesce(p.sheet->>'nom','') AS general,v.points,v.result
    FROM war_glory v JOIN war_command_roll r USING(cycle,army) JOIN eco_cycles c ON c.number=r.cycle AND c.state='publié'
    JOIN houses h ON h.id=r.house AND h.listed JOIN war_groups g ON g.id=r.army LEFT JOIN people p ON p.id=r.person
    ORDER BY r.cycle DESC,h.name,r.army`)
  const [cycle,operations] = await Promise.all([latestCycle(db), warEnabled(db)])
  return <WarOfficePage current="renseignement" cycle={cycle} operations={operations}>
    <Panel title="Livre des Gloires">{!glory.length && <p>Aucun fait d’armes n’a encore été publié.</p>}{glory.map((g,i)=><p key={i}>Cycle {g.cycle} · {g.name} · {g.display_name||'Légion'} · {g.general||'Charge vacante'} · {g.result} · {g.points} prestige militaire</p>)}</Panel>
    {active && agent?.profession==='ECLAIREUR_COURTIER' && <Panel title="Signature de couverture">{cover?<p>{cover.signature}</p>:
      <Form action="renseignement" back={back} values={{operation:'couverture',cycle:active.cycle}}><Input name="signature" label="Nom de couverture pour vos rapports" required/><Btn>Déposer la signature</Btn></Form>}</Panel>}
    {!!targets.length && active && aura && !terms && <Panel title="Renseignement privé"><p>Les missions de renseignement reprendront dès que leur coût en Aura sera fixé.</p></Panel>}
    {!!targets.length && active && (!aura || terms) && <Panel title="Renseignement privé">{['observer','protéger'].map(task=>{
      const choices=targets.filter(t=>task==='protéger'?t.house===agent!.house:t.house!==agent!.house)
      return choices.length>0 && <Form key={task} action="renseignement" back={back} values={{id:randomUUID(),operation:task,cycle:active.cycle,...(terms?{politique:terms.version}:{})}}>
        <Select name="groupe" label={task==='protéger'?'Protéger une légion de la Maison':'Observer une légion adverse'} items={choices.map(g=>[g.id,g.name])} required/>
        <Btn>{terms?`Engager la mission · 1 C et ${terms.points} points d’Aura`:'Engager la mission · 1 C et les PA d’analyse'}</Btn></Form>})}</Panel>}
    {!!reports.length && <Panel title="Vos rapports datés">{reports.map(r=><article key={r.id}><h3>Cycle {r.cycle} · {r.army}</h3>
      <p>{r.task==='protéger'?'Protection en place.':r.strength?r.strength+(r.strength===1?' cohorte':' cohortes')+' au moment du relevé.':'Renseignement indisponible.'}</p>
      {r.strength && <Form action="renseignement" back={back} values={{operation:'transmettre',id:r.id}}><Input name="destinataire" label="Référence du personnage destinataire" required/><Select name="signature" label="Signature de la missive" items={[[ 'nom','Nom du personnage'],['anonyme','Correspondant anonyme'],...(cover?[[ 'couverture',cover.signature] as [string,string]]:[])]}/><Btn>Transmettre par missive</Btn></Form>}</article>)}</Panel>}
  </WarOfficePage>
}
