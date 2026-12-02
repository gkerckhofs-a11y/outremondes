import { randomUUID } from 'node:crypto'
import { pool, rows, type Actor } from '../lib/db'
import { memberSql } from '../lib/politics'
import { receptionKinds } from '../lib/social'
import { Area, Btn, Empty, Form, Input, Panel, Select } from './shared'
const back='/jeu/politique?vue=saison'
export async function SocialCalendar({a,house}:{a:Actor;house:string}) {
  const db=pool()
  const events=await rows(db,`SELECT r.id,r.title,r.kind,r.invitation,r.starts_at,r.cancelled,r.host=$1 AS mine,
    r_host.sheet->>'nom' host_name,g.reply,
    CASE WHEN NOT r.cancelled AND (r.host=$1 OR g.reply='accepté') THEN r.practical END practical
    FROM social_receptions r JOIN people r_host ON r_host.account=r.host
    LEFT JOIN social_guests g ON g.reception=r.id AND g.guest=$1
    WHERE r.host=$1 OR g.guest=$1 ORDER BY r.cancelled,r.starts_at`,[a.id])
  const invitations=await rows(db,`SELECT g.guest,g.reception,g.reply,p.sheet->>'nom' name FROM social_guests g
    JOIN social_receptions r ON r.id=g.reception JOIN people p ON p.account=g.guest
    WHERE r.host=$1 ORDER BY name`,[a.id])
  const contacts=(await rows(db,memberSql+' AND (p.published OR p.house=$1) AND p.account<>$2 ORDER BY name',[house,a.id])).map(p=>[p.account,p.name] as [string,string])
  return <><details className="panel"><summary>Organiser une réception</summary>
    <Form action="social" back={back} values={{operation:'recevoir',id:randomUUID()}}>
      <Select label="Type de réception" name="format" items={receptionKinds} required/>
      <Input name="titre" label="Nom de la réception" required max={140}/><Input name="debut" type="datetime-local" label="Date et heure de Bruxelles" required/>
      <Area name="texte" label="Carton d’invitation en personnage" required/><Area name="pratique" label="Lieu et consignes hors-jeu, visibles après acceptation"/>
      <Btn>Créer la réception</Btn></Form></details>
    <h2>Mon calendrier</h2>{!events.length&&<Empty>Vos réceptions et vos invitations apparaîtront ici.</Empty>}
    {events.map(e=><Panel key={e.id} title={e.title}><p>{e.kind} · {e.host_name} · {new Date(e.starts_at).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})} (Bruxelles)</p>
      <p className="political-prose">{e.invitation}</p>{e.practical&&<p className="political-prose"><strong>Informations pratiques</strong><br/>{e.practical}</p>}
      {e.cancelled?<p>Réception annulée.</p>:e.mine?<><Form action="social" back={back} values={{operation:'inviter',id:e.id}}><Select label="Inviter un personnage" name="destinataire" items={contacts} required/><Btn>Envoyer le carton</Btn></Form>
      <ul>{invitations.filter(g=>g.reception===e.id).map(g=><li key={g.guest}>{g.name} · {g.reply}</li>)}</ul>
      <Form action="social" back={back} values={{operation:'annuler',id:e.id}}><Btn quiet>Annuler la réception</Btn></Form></>:
      <Form action="social" back={back} values={{operation:'répondre',id:e.id}}><p>Votre réponse · {e.reply}</p><div className="actions"><Btn choice="accepté">Accepter</Btn><Btn choice="décliné" quiet>Décliner</Btn></div></Form>}
    </Panel>)}</>
}
