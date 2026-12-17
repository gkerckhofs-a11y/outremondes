import { foundingHouse } from '../lib/feudal-v54'
import { administrationHref } from '../lib/palace-routes'
import { notFound } from 'next/navigation'
import { canonicalRoles } from '../lib/dynasty-assignment'
import { canManageHouseCasting, castingOfficeKind, pendingCanonicalInvitation } from '../lib/casting-reservations'
import { one, pool, rows, type Actor } from '../lib/db'
import { Area, Btn, Empty, Form, Input, Page, Panel, Portrait, Select, type R } from './shared'
import { CopyLink } from './copy-link'

export const houseCastingPath='/jeu/ma-maison?onglet=compagnons&salon=casting'
export const crownCastingPath='/regie/casting?vue=couronne'

function PublicCharacterLink({role}:{role:R}) {
  if(!role.public_profile) return <small>Fiche publique non publiée</small>
  const href='/personnages/'+role.person
  return <div className="casting-public-link"><a href={href}>Voir la fiche publique</a><CopyLink href={href} label="Copier le lien public"/></div>
}

export async function CanonicalInvitationPage({a}:{a:Actor}) {
  const reservation=await pendingCanonicalInvitation(pool(),a.id)
  if(!reservation) notFound()
  const existing=await one(pool(),'SELECT 1 FROM people WHERE account=$1',[a.id])
  return <Page title="Ton personnage est réservé" kicker="Casting d’Outreciel">
    <Panel title={reservation.name}>
      <p>Maison {reservation.house_name}</p>
      {existing ? <p role="status">Ton compte a déjà une fiche. La Régie doit examiner le rattachement.</p> :
       reservation.canonical_accepted_at ? <p role="status">Ton accord est enregistré. Le responsable du casting doit maintenant confirmer ton attribution. Tu n’as pas besoin de créer une autre fiche ni de rejoindre une Maison.</p> :
        <Form action="casting-invitation" back="/accueil" values={{operation:'accepter',invitation:reservation.id,confirmer:'oui'}}>
          <p>En acceptant, tu choisis d’interpréter {reservation.name}. Ta Maison sera rattachée avec ta fiche. {reservation.preapproved?'Le rattachement est prévu dès ton accord.':'Le responsable du casting confirmera ensuite ton attribution.'}</p>
          <Btn>Accepter le rôle de {reservation.name}</Btn>
        </Form>}
      <Form action="casting-invitation" back="/accueil" values={{operation:'refuser',invitation:reservation.id}}>
        <Btn quiet>Refuser l’invitation</Btn>
      </Form>
    </Panel>
  </Page>
}

export async function CastingReservations({roles,back,house,crown=false,selectedRole,selectedAccount}:{roles:R[];back:string;house?:string;crown?:boolean;selectedRole?:string;selectedAccount?:string}) {
  const all=await rows(pool(),`SELECT i.id,i.email,i.expires,i.canonical_accepted_at,i.canonical_approved_by,
    a.id recipient,a.id IS NOT NULL registered,a.verified,a.suspended,
    EXISTS(SELECT FROM people pp WHERE pp.account=a.id) has_sheet,
    EXISTS(SELECT FROM seats s WHERE s.account=a.id AND s.house<>i.house) other_house,d.ref,p.sheet->>'nom' name,
    h.name house_name,(t.person=p.id) titulaire
    FROM invitations i JOIN dynasty_roles d ON d.candidate=i.canonical_role
    JOIN people p ON p.id=d.person JOIN houses h ON h.id=i.house
    LEFT JOIN accounts a ON a.email=i.email
    LEFT JOIN titles t ON t.house=i.house AND t.ended_at IS NULL
    WHERE ($1::text IS NULL OR i.house=$1) AND NOT i.revoked AND i.used_by IS NULL
      AND i.expires>now() ORDER BY i.canonical_accepted_at NULLS LAST,i.expires`,[house??null])
  const matches=(ref:string,holder:boolean)=> (castingOfficeKind(ref,holder)!=='maison')===crown
  const invitations=house?all.filter(i=>matches(i.ref,i.titulaire)):all
  const blocked=(i:R)=>i.has_sheet||i.other_house||i.suspended
  const status=(i:R)=>house&&!i.canonical_accepted_at?'Accord attendu':blocked(i)?'Rattachement à examiner':!i.registered?'Inscription attendue':!i.verified?'Adresse à vérifier':i.canonical_accepted_at?'Accord reçu · à activer':'Compte vérifié · accord attendu'
  const candidates=roles.filter(r=>!r.account&&!r.assigned&&r.state==='distribution'&&matches(r.ref,r.title_person===r.person&&!r.title_ended_at)
    && !invitations.some(i=>i.ref===r.ref))
  const assigned=roles.filter(r=>(r.account||r.assigned)&&matches(r.ref,r.title_person===r.person&&!r.title_ended_at))
  const rolesByRef=new Map(roles.map(r=>[r.ref,r]))
  const editLink=(r:R)=>!house&&<p><a href={'/regie/casting?canon='+r.candidate}>Modifier le canon</a></p>
  const invitationHref=(candidate:string)=>back+(back.includes('?')?'&':'?')+'role='+encodeURIComponent(candidate)+'#invitation-personnage'
  return <Panel title="Fiches et invitations">
    <p>Le lien public présente le personnage. Le lien d’invitation réserve ce rôle à l’adresse e-mail du joueur choisi.</p>
    <p>L’invitation nominative expire après sept jours. Le joueur utilise cette même adresse pour se connecter et accepter le rôle. Aucun titre ni mandat supplémentaire n’est accordé par le lien.</p>
    <div className="palace-casting-counts"><div><small>Disponibles</small><strong>{candidates.length}</strong></div><div><small>En attente d’accord</small><strong>{invitations.filter(i=>!i.canonical_accepted_at).length}</strong></div><div><small>Acceptés</small><strong>{invitations.filter(i=>i.canonical_accepted_at).length}</strong></div><div><small>Déjà rattachés</small><strong>{assigned.length}</strong></div></div>
    {invitations.length>0&&<h3 id="reservations">Invitations en cours</h3>}
    {invitations.map(i=><details className="record palace-casting-reservation" key={i.id} id={'reservation-'+i.id} open={Boolean(i.canonical_accepted_at || selectedAccount&&i.recipient===selectedAccount)}>
      <summary>{i.name} · {i.house_name} · {status(i)}</summary>
      <p>{i.email} · expiration le {i.expires.toLocaleDateString('fr-BE',{timeZone:'Europe/Brussels'})}</p>
      {rolesByRef.has(i.ref)&&<PublicCharacterLink role={rolesByRef.get(i.ref)!}/>}
      {blocked(i)&&(!house||i.canonical_accepted_at)?<p>La Régie doit examiner le compte avant toute attribution. Aucune fiche existante ne sera remplacée.</p>:
        !i.canonical_accepted_at&&<>
          <p>{house?'Le joueur doit accepter son rôle avec l’adresse invitée.':i.registered?'Le joueur doit ouvrir son accueil avec l’adresse invitée et accepter le rôle.':'Transmets le lien nominatif au joueur. Il devra utiliser cette adresse.'}</p>
          {(house||i.registered)&&<CopyLink href="/accueil" label="Copier le lien vers l’accueil du joueur"/>}
          {i.canonical_approved_by?<p>Activation prévue dès l’accord du joueur.</p>:<Form action="casting-invitation" back={back} values={{operation:'prevalider',invitation:i.id}}>
            <Btn>Autoriser le rattachement dès son accord</Btn>
          </Form>}
        </>}
      {!blocked(i)&&i.verified&&i.canonical_accepted_at&&<Form action="casting-invitation" back={back} values={{operation:'attribuer',invitation:i.id,confirmer:'oui'}}>
        {!house&&castingOfficeKind(i.ref,i.titulaire)==='ducal'&&<label className="check"><input type="checkbox" name="duc" value="oui"/> Désigner aussi le titulaire ducal.</label>}
        <details><summary>Ajouter un motif à la décision</summary><Area label="Motif de la décision (facultatif)" name="motif" max={1000}/></details>
        <Btn>Activer {i.name} et le rattacher à la Maison {i.house_name}</Btn>
      </Form>}
      <details className="palace-danger"><summary>Révoquer la réservation</summary><Form action="casting-invitation" back={back} values={{operation:'revoquer',invitation:i.id}}><Btn quiet>Révoquer la réservation</Btn></Form></details>
    </details>)}
    {candidates.length>0&&<section><h3>Personnages disponibles</h3><div className="palace-casting-grid">{candidates.map(r=><article key={r.candidate}><Portrait id={r.portrait} name={r.name}/><div><strong>{r.name}</strong><small>Maison {r.house_name} · Disponible</small>{r.role&&<p>{r.role}</p>}<PublicCharacterLink role={r}/>{editLink(r)}<a className="button secondary" href={invitationHref(r.candidate)}>Inviter ce personnage</a></div></article>)}</div></section>}
    {candidates.length>0&&<section id="invitation-personnage"><h3>Créer un lien d’invitation</h3><Form action="casting-invitation" back={back} values={{operation:'reserver'}}>
      <Select label="Personnage à réserver" name="role" required value={candidates.some(r=>r.candidate===selectedRole)?selectedRole:''} items={candidates.map(r=>[r.candidate,r.name+' · '+r.house_name])}/>
      <Input label="Adresse e-mail du joueur" name="email" type="email" max={254} required/>
      <label className="check"><input type="checkbox" name="automatique" value="oui" defaultChecked/> Activer le personnage et sa Maison dès que le joueur accepte. Décoche pour confirmer toi-même après son accord.</label>
      <Btn>Réserver et créer le lien d’invitation</Btn>
    </Form></section>}
    {!candidates.length&&!invitations.length&&<Empty>Aucune fiche disponible ni réservation en cours.</Empty>}
    {assigned.length>0&&<details className="record"><summary>Personnages déjà rattachés ({assigned.length})</summary><div className="palace-casting-grid">{assigned.map(r=><article key={r.candidate}><Portrait id={r.portrait} name={r.name}/><div><strong>{r.name}</strong><small>Maison {r.house_name} · {r.state==='actif'?'Actif':'Rattaché'}</small><PublicCharacterLink role={r}/>{editLink(r)}</div></article>)}</div></details>}
  </Panel>
}

export async function RecruitmentCasting({a,house,showHelp=false}:{a:Actor;house:string;showHelp?:boolean}) {
  if(!foundingHouse(house)) return null
  const access=await canManageHouseCasting(pool(),a,house)
  if(!access && !showHelp) return null
  return <Panel title="Casting des personnages canoniques">
    {access ? <>
      <p>Choisissez un rôle de la Maison pour inviter la personne qui l’incarnera ou suivre une réservation.</p>
      <a className="button" href={houseCastingPath}>Inviter un personnage canonique</a>
    </> : <p>Pour inviter un joueur à reprendre un personnage canonique, contactez la Régie. Elle peut accorder le mandat « Casting de la Maison » à un membre actif. Les administrateurs de la Maison disposent aussi de cet accès.</p>}
  </Panel>
}

export async function HouseCasting({a,house,selectedRole}:{a:Actor;house:string;selectedRole?:string}) {
  if(!await canManageHouseCasting(pool(),a,house)) notFound()
  return <Page title="Casting de la Maison" kicker="Administration">
    <p><a href={administrationHref('recrutement')}>Retour au recrutement</a></p>
    <CastingReservations roles={await canonicalRoles(pool(),house)} house={house} back={houseCastingPath} selectedRole={selectedRole}/>
  </Page>
}
