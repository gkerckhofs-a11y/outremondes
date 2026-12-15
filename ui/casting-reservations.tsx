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
       reservation.canonical_accepted_at ? <p role="status">Ton accord est enregistré. Ton personnage sera disponible dès la confirmation de l’attribution.</p> :
        <Form action="casting-invitation" back="/accueil" values={{operation:'accepter',invitation:reservation.id}}>
          <label><input type="checkbox" name="confirmer" value="oui" required/> J’accepte d’interpréter ce personnage.</label>
          <Btn>Accepter le rôle</Btn>
        </Form>}
      <Form action="casting-invitation" back="/accueil" values={{operation:'refuser',invitation:reservation.id}}>
        <Btn quiet>Refuser l’invitation</Btn>
      </Form>
    </Panel>
  </Page>
}

export async function CastingReservations({roles,back,house,crown=false,selectedRole}:{roles:R[];back:string;house?:string;crown?:boolean;selectedRole?:string}) {
  const all=await rows(pool(),`SELECT i.id,i.email,i.expires,i.canonical_accepted_at,d.ref,p.sheet->>'nom' name,
    h.name house_name,(t.person=p.id) titulaire
    FROM invitations i JOIN dynasty_roles d ON d.candidate=i.canonical_role
    JOIN people p ON p.id=d.person JOIN houses h ON h.id=i.house
    LEFT JOIN titles t ON t.house=i.house AND t.ended_at IS NULL
    WHERE ($1::text IS NULL OR i.house=$1) AND NOT i.revoked AND i.used_by IS NULL
      AND i.expires>now() ORDER BY i.expires`,[house??null])
  const matches=(ref:string,holder:boolean)=> (castingOfficeKind(ref,holder)!=='maison')===crown
  const invitations=all.filter(i=>matches(i.ref,i.titulaire))
  const candidates=roles.filter(r=>!r.account&&!r.assigned&&r.state==='distribution'&&matches(r.ref,r.title_person===r.person&&!r.title_ended_at)
    && !invitations.some(i=>i.ref===r.ref))
  const assigned=roles.filter(r=>(r.account||r.assigned)&&matches(r.ref,r.title_person===r.person&&!r.title_ended_at))
  const rolesByRef=new Map(roles.map(r=>[r.ref,r]))
  const editLink=(r:R)=>!house&&<p><a href={'/regie/casting?canon='+r.candidate}>Modifier le canon</a></p>
  const invitationHref=(candidate:string)=>back+(back.includes('?')?'&':'?')+'role='+encodeURIComponent(candidate)+'#invitation-personnage'
  return <Panel title="Fiches et invitations">
    <p>Le lien public présente le personnage. Le lien d’invitation réserve ce rôle à l’adresse e-mail du joueur choisi.</p>
    <p>L’invitation nominative expire après sept jours. Le joueur accepte son rôle depuis son compte vérifié, puis tu confirmes l’attribution.</p>
    <div className="palace-casting-counts"><div><small>Disponibles</small><strong>{candidates.length}</strong></div><div><small>En attente d’accord</small><strong>{invitations.filter(i=>!i.canonical_accepted_at).length}</strong></div><div><small>Acceptés</small><strong>{invitations.filter(i=>i.canonical_accepted_at).length}</strong></div><div><small>Déjà rattachés</small><strong>{assigned.length}</strong></div></div>
    {candidates.length>0&&<section><h3>Personnages disponibles</h3><div className="palace-casting-grid">{candidates.map(r=><article key={r.candidate}><Portrait id={r.portrait} name={r.name}/><div><strong>{r.name}</strong><small>Maison {r.house_name} · Disponible</small>{r.role&&<p>{r.role}</p>}<PublicCharacterLink role={r}/>{editLink(r)}<a className="button secondary" href={invitationHref(r.candidate)}>Inviter ce personnage</a></div></article>)}</div></section>}
    {candidates.length>0&&<section id="invitation-personnage"><h3>Créer un lien d’invitation</h3><Form action="casting-invitation" back={back} values={{operation:'reserver'}}>
      <Select label="Personnage à réserver" name="role" required value={candidates.some(r=>r.candidate===selectedRole)?selectedRole:''} items={candidates.map(r=>[r.candidate,r.name+' · '+r.house_name])}/>
      <Input label="Adresse e-mail du joueur" name="email" type="email" max={254} required/>
      <Btn>Réserver et créer le lien d’invitation</Btn>
    </Form></section>}
    {!candidates.length&&!invitations.length&&<Empty>Aucune fiche disponible ni réservation en cours.</Empty>}
    {invitations.map(i=><details className="record palace-casting-reservation" key={i.id}>
      <summary>{i.name} · {i.house_name} · {i.canonical_accepted_at?'Rôle accepté':'En attente de l’accord'}</summary>
      <p>{i.email} · expiration le {i.expires.toLocaleDateString('fr-BE',{timeZone:'Europe/Brussels'})}</p>
      {rolesByRef.has(i.ref)&&<PublicCharacterLink role={rolesByRef.get(i.ref)!}/>}
      {i.canonical_accepted_at&&<Form action="casting-invitation" back={back} values={{operation:'attribuer',invitation:i.id}}>
        {crown&&castingOfficeKind(i.ref,i.titulaire)==='ducal'&&<label className="check"><input type="checkbox" name="duc" value="oui"/> Désigner aussi le titulaire ducal.</label>}
        <Area label="Motif de la décision (facultatif)" name="motif" max={1000}/>
        <label className="check"><input type="checkbox" name="confirmer" value="oui" required/> Je confirme l’attribution et l’activation du personnage.</label>
        <Btn>Attribuer et activer le personnage</Btn>
      </Form>}
      <details className="palace-danger"><summary>Révoquer la réservation</summary><Form action="casting-invitation" back={back} values={{operation:'revoquer',invitation:i.id}}><Btn quiet>Révoquer la réservation</Btn></Form></details>
    </details>)}
    {assigned.length>0&&<details className="record"><summary>Personnages déjà rattachés ({assigned.length})</summary><div className="palace-casting-grid">{assigned.map(r=><article key={r.candidate}><Portrait id={r.portrait} name={r.name}/><div><strong>{r.name}</strong><small>Maison {r.house_name} · {r.state==='actif'?'Actif':'Rattaché'}</small><PublicCharacterLink role={r}/>{editLink(r)}</div></article>)}</div></details>}
  </Panel>
}

export async function HouseCasting({a,house,selectedRole}:{a:Actor;house:string;selectedRole?:string}) {
  if(!await canManageHouseCasting(pool(),a,house)) notFound()
  return <Page title="Casting de la Maison" kicker="Administration">
    <p><a href="/jeu/ma-maison?onglet=compagnons">Retour à l’administration</a></p>
    <CastingReservations roles={await canonicalRoles(pool(),house)} house={house} back={houseCastingPath} selectedRole={selectedRole}/>
  </Page>
}
