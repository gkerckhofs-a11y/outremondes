import {reportHref} from '../lib/content-safety'
import {dailyAgenda} from '../lib/daily-agenda'
import {latestCycle} from '../lib/economy-ledger'
import {ImperialCalendar} from './imperial-calendar'
import { randomUUID } from 'node:crypto'
import { pool, rows, type Actor } from '../lib/db'
import { memberSql,independentSql } from '../lib/politics'
import { receptionKinds } from '../lib/social'
import { Area, Btn, Empty, Form, Input, Panel, Select } from './shared'
import {economyTest} from '../lib/economy-ledger'
import {eventUrl,fieldDesk,meetingsHome,meetingsProposal} from '../lib/encounter-formats'
import {Act} from './encounter-common'
import { ceremonialsPath } from '../lib/ceremonial-rules'
const back='/jeu/politique?vue=saison'
export async function SocialCalendar({a,house}:{a:Actor;house:string|null}) {
  const db=pool(), pilot=await economyTest(db)
  const [day,cycle]=await Promise.all([house?dailyAgenda(db,a.id,house,pilot):{agenda:[],actions:[]},pilot?latestCycle(db):undefined])
  const dates=[...day.agenda,...day.actions.filter(i=>i.when&&!day.agenda.some(e=>e.key===i.key))]
  if(cycle?.trading)dates.push({key:'cycle',when:cycle.ends,label:'Clôture du cycle '+cycle.number,href:'/jeu'})
  const events=await rows(db,`SELECT r.id,r.title,r.kind,r.invitation,r.starts_at,r.cancelled,r.host=$1 AS mine,
    r_host.sheet->>'nom' host_name,g.reply,e.state AS meeting,
    CASE WHEN e.event IS NULL AND NOT r.cancelled AND (r.host=$1 OR g.reply='accepté') THEN r.practical END practical
    FROM social_receptions r JOIN people r_host ON r_host.account=r.host
    LEFT JOIN social_guests g ON g.reception=r.id AND g.guest=$1 LEFT JOIN gn_events e ON e.event=r.id
    WHERE ((e.event IS NULL AND (r.host=$1 OR g.guest=$1)) OR ($3 AND (r.host=$1 OR e.state<>'brouillon' AND (g.guest=$1 OR e.state='publié' AND e.ends_at>now() AND (e.audience='ouverte' OR e.audience='maison' AND e.house_scope=$2)))))
      AND (NOT EXISTS(SELECT FROM rp_event_editions_v51 v WHERE v.event=e.event) OR
        ((r.host=$1 OR g.guest=$1) AND EXISTS(SELECT FROM rp_adult_attestations_v51 age WHERE age.account=$1)))
      AND (e.event IS NOT NULL OR NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.owner=$1 AND b.contact=r.host))
      ORDER BY r.cancelled,r.starts_at`,[a.id,house,pilot])
  const invitations=await rows(db,`SELECT g.guest,g.reception,g.reply,p.sheet->>'nom' name FROM social_guests g
    JOIN social_receptions r ON r.id=g.reception JOIN people p ON p.account=g.guest
    WHERE r.host=$1 ORDER BY name`,[a.id])
  const contacts=(await rows(db,memberSql+' AND (p.published OR p.house=$1) AND p.account<>$2 UNION ALL '+independentSql+' AND p.published AND p.account<>$2 ORDER BY name',[house,a.id])).map(p=>[p.account,p.name] as [string,string])
  return <><ImperialCalendar now={new Date().toISOString()} items={dates.flatMap(i=>i.when?[{key:i.key,title:i.label,href:i.href,at:i.when.toISOString(),format:i.format,reply:i.reply,audience:i.audience}]:[])}/><div className="actions"><a href={ceremonialsPath} className="button secondary">Registre des cérémonials et étiquette</a></div>{pilot&&<div className="actions"><a className="button" href={meetingsHome}>Rencontres à venir</a>{house&&<><a href={meetingsProposal}>Proposer une rencontre</a><a href={fieldDesk+'?vue=nouvelle'}>Préparer un carnet de rencontre</a></>}<a href={fieldDesk}>Ouvrir mon carnet de rencontre</a></div>}{house&&<details className="panel"><summary>Organiser une réception</summary>
    <Form action="social" back={back} values={{operation:'recevoir',id:randomUUID()}}>
      <Select label="Type de réception" name="format" items={receptionKinds} required/>
      <Input name="titre" label="Nom de la réception" required max={140}/><Input name="debut" type="datetime-local" label="Date et heure de Bruxelles" required/>
      <Area name="texte" label="Carton d’invitation" required/><Area name="pratique" label="Lieu et consignes pratiques, communiqués aux invités après acceptation"/>
      <Btn>Créer la réception</Btn></Form></details>}
    <h2>Mes cartons et réceptions</h2>{!events.length&&<Empty>Vous n’avez encore ni réception prévue ni invitation.</Empty>}
    {events.map(e=><Panel key={e.id} title={e.title} id={'reception-'+e.id}><p>{e.kind} · {e.host_name} · {new Date(e.starts_at).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})} (Bruxelles)</p>
      <p className="political-prose">{e.invitation}</p>{e.practical&&<p className="political-prose"><strong>Informations pratiques</strong><br/>{e.practical}</p>}
      {!e.mine&&<details><summary>Signalement et protection</summary><a href={reportHref('/jeu/politique?vue=saison#reception-'+e.id)}>Signaler cette réception</a>{!e.meeting&&<Form action="social" back={back} values={{operation:'bloquer-reception',id:e.id}}><Btn quiet>Bloquer cet organisateur</Btn></Form>}</details>}
      {e.meeting?<p><a className="button secondary" href={eventUrl(e.id)}>Ouvrir la rencontre</a> · {e.meeting}{e.reply&&' · '+e.reply}</p>:e.cancelled?<p>Réception annulée.</p>:e.mine?<><Form action="social" back={back} values={{operation:'inviter',id:e.id}}><Select label="Inviter un personnage" name="destinataire" items={contacts} required/><Btn>Envoyer le carton</Btn></Form>
      {pilot&&<Act event={e.id} op="préparer" label="Préparer le programme de cette réception"/>}<ul>{invitations.filter(g=>g.reception===e.id).map(g=><li key={g.guest}>{g.name} · {g.reply}</li>)}</ul>
      <Form action="social" back={back} values={{operation:'annuler',id:e.id}}><Btn quiet>Annuler la réception</Btn></Form></>:
      <Form action="social" back={back} values={{operation:'répondre',id:e.id}}><p>Votre réponse · {e.reply}</p><div className="actions"><Btn choice="accepté">Accepter</Btn><Btn choice="décliné" quiet>Décliner</Btn></div></Form>}
    </Panel>)}</>
}
