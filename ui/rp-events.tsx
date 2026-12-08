import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { activeGuest, type EventView } from '../lib/encounter-access'
import { signatures } from '../lib/encounter-events'
import { clock, eventUrl, formats } from '../lib/encounter-formats'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { member, uuid } from '../lib/politics'
import { economyTest } from '../lib/economy-ledger'
import { adultForRp, organizerTerms, rpAgenda, rpDesk, rpEditions, rpProposal, rpQueue, rpRegie } from '../lib/rp-events'
import { Area, Btn, Empty, Form, Input, LinkBtn, Page, Panel, Select, type Search } from './shared'
import { Tick } from './encounter-common'
import { RpImagePicker } from './rp-image-picker'
const states: Record<string,string> = {
  draft:'Brouillon', submitted:'En attente de la Régie', changes:'À compléter', rejected:'Refusée',
  published:'Approuvée', withdrawn:'Retirée',
}
const defaultArt = '/art/fresques/complainte-au-port-lecture.webp'

function AdultForm({ back }: { back: string }) {
  return <Form action="rendez-vous-rp" back={back} values={{operation:'attester'}}>
    <label><input type="checkbox" name="majeur" value="oui" required /> Je confirme avoir 18 ans révolus.</label>
    <Btn>Accéder aux Rendez-vous RP</Btn>
  </Form>
}

export async function RpProposalPage({a,q}: {a:Actor;q:Search}) {
  const db=pool()
  if (!await economyTest(db) || !await member(db,a.id)) notFound()
  const actor = await activeGuest(db,a)
  const mine = await rpEditions(db,a.id)
  const existing = q.rencontre ? mine.find(row=>row.event===q.rencontre) : null
  if (q.rencontre && !existing) notFound()
  const content = existing?.content || {}
  const fields = content.fields || {}
  const account = await one(db,'SELECT email FROM accounts WHERE id=$1',[a.id])
  const event = existing?.event || randomUUID()
  const target = existing ? rpProposal+'&rencontre='+event : rpProposal
  const adult=await adultForRp(db,a.id)
  return <Page title="Proposer un événement" kicker="Rendez-vous RP">
    <nav className="actions"><a href="/contact">Contact général</a><a href={rpDesk}>Rendez-vous RP</a>
      {existing && <a href={rpProposal}>Nouvelle proposition</a>}</nav>
    <Panel title="Mes propositions">
      {mine.length ? <ul>{mine.map(row=><li key={row.event}>
        <a href={rpProposal+'&rencontre='+row.event}>{row.content.fields.titre}</a> · {states[row.state] || row.state}
      </li>)}</ul> : <Empty>Aucune proposition enregistrée.</Empty>}
    </Panel>
    <Panel title={existing ? 'Suivi de la proposition' : 'Votre projet de rencontre'}>
      <p>Vous préparez un banquet, un bal, un conseil ou une expédition ? Proposez votre projet à la Régie pour les Rendez-vous RP et demandez un kit si nécessaire.</p>
      <p>La validation concerne l’annonce ou le support de jeu. L’organisation physique de la rencontre relève de son responsable.</p>
      {existing && <p><strong>{states[existing.state]}</strong>{existing.reason && ' · '+existing.reason}</p>}
      {existing?.state==='published' && <p><a href={eventUrl(event)}>Ouvrir la rencontre approuvée</a></p>}
      {existing && ['draft','submitted'].includes(existing.state) && <Form action="rendez-vous-rp" back={target}
        values={{rencontre:event,operation:'retirer'}}><Btn quiet>Retirer la proposition</Btn></Form>}
      {existing?.state!=='submitted' && <Form action="rendez-vous-rp" multipart back={target}
        values={{rencontre:event,version:existing?.edition ?? 0}}>
        {!adult && <label><input type="checkbox" name="majeur" value="oui" required /> Je confirme avoir 18 ans révolus.</label>}
        <Input name="titre" label="Titre de l’événement" max={140} value={fields.titre} required/>
        <Select name="format" label="Type de rencontre" items={Object.keys(formats)} value={fields.format} required/>
        <Select name="modalite" label="Mode de rencontre" items={['physique','en ligne','hybride']} value={content.format} required/>
        <Area name="texte" label="Présentation immersive" value={fields.texte} max={2500} required/>
        <Input name="debut" type="datetime-local" label="Début à Bruxelles" value={fields.debut} required/>
        <Input name="fin" type="datetime-local" label="Fin à Bruxelles" value={fields.fin} required/>
        <Input name="lieu" label="Commune ou lieu publiable" value={fields.lieu} max={160}/>
        <Area name="pratique" label="Lieu exact et informations réservées aux invités" value={fields.pratique} max={1200}/>
        <Select name="portee" label="Visibilité" items={[[ 'ouverte','Rendez-vous RP, ouvert aux membres' ],[ 'cartons','Privé, sur invitation' ]]}
          value={fields.portee || 'cartons'} required/>
        <Select name="signature" label="Signature de l’événement" items={await signatures(db,actor)} value={fields.signature} required/>
        <Area name="acces" label="Conditions d’âge et consignes" max={600} value={fields.acces}/>
        <Input name="frais" label="Coût éventuel" max={200} value={fields.frais}/>
        <Input name="jauge" label="Capacité indicative" type="number" value={fields.jauge}/>
        <RpImagePicker existing={existing?.image ? '/media/'+existing.image : undefined}/>
        <Tick name="droits" label="Je dispose des droits sur l’image et de l’accord des personnes identifiables."/>
        <details className="record" open={Boolean(content.links?.length)}>
          <summary>Liens utiles</summary>
          {[1,2,3].map((n)=><div key={n} className="actions">
            <Input name={'lien-titre-'+n} label={'Intitulé du lien '+n} value={content.links?.[n-1]?.title} max={80}/>
            <Input name={'lien-url-'+n} type="url" label={'Adresse du lien '+n} value={content.links?.[n-1]?.href} max={1000}/>
          </div>)}
        </details>
        <Tick name="kit" label="Demander un kit de rencontre à la Régie" checked={content.kit}/>
        <fieldset>
          <legend>Organisation réelle et attestations pour une rencontre physique ou hybride</legend>
          <p>Adresse de contact réservée à la Régie · {account?.email}</p>
          <Input name="responsable" label="Nom du responsable réel" value={content.contact} max={160}/>
          {Object.entries(organizerTerms).map(([name,label])=><Tick key={name} name={name} label={label}
            checked={content.declarations?.includes(name)}/>)}
        </fieldset>
        <div className="actions">
          <button className="button secondary" name="operation" value="brouillon">Enregistrer un brouillon</button>
          <button className="button" name="operation" value="soumettre">Envoyer ma proposition</button>
        </div>
      </Form>}
    </Panel>
  </Page>
}

function UsefulLinks({links}: {links: {title:string;href:string}[]}) {
  return links.length>0 && <ul>{links.map((link,index)=><li key={index}><a href={link.href} rel="noreferrer noopener">{link.title}</a></li>)}</ul>
}

export async function RpAgendaPage({a}: {a:Actor}) {
  const db=pool()
  if (!await economyTest(db) || !await member(db,a.id)) notFound()
  const approved = await adultForRp(db,a.id) ? await rpAgenda(db,a.id) : null
  const upcoming = approved?.filter(item=>item.state==='publié' && new Date(item.ends_at)>new Date())
  const archive = approved?.filter(item=>!upcoming?.includes(item))
  return <Page title="Rendez-vous RP" kicker="Saison mondaine">
    <nav className="actions"><a href="/jeu/rencontres">Mes rencontres</a><LinkBtn href={rpProposal}>Proposer un événement</LinkBtn></nav>
    {approved ? <>
      <Panel title="À venir">
        {upcoming?.length ? <div className="pro-grid">{upcoming.map(event=><article key={event.event} className="pro-card">
          <img className="possession-picture" src={event.image ? '/media/'+event.image : defaultArt} alt="" loading="lazy"/>
          <h3><a href={eventUrl(event.event)}>{event.title}</a></h3>
          <p>{event.kind} · {event.organizer} · {clock(event.starts_at)} · {event.public_place || event.content.format}</p>
          <p>{event.invitation.slice(0,200)}</p>
          {event.has_qr && <p>Sceau de résonance prévu</p>}
        </article>)}</div> : <Empty>Aucun rendez-vous annoncé.</Empty>}
      </Panel>
      {Boolean(archive?.length) && <Panel title="Archives des rendez-vous">
        <ul>{archive!.map(event=><li key={event.event}><a href={eventUrl(event.event)}>{event.title}</a> · {clock(event.starts_at)}
          {event.state==='annulé'?' · Annulé':' · Terminé'}</li>)}</ul>
      </Panel>}
    </> : <Panel title="Accès aux Rendez-vous RP"><AdultForm back={rpDesk}/></Panel>}
  </Page>
}

export async function RpEventDetails({v,a}: {v:EventView;a:Actor}) {
  if (!v.e.managed_rp) return null
  const db=pool(), id=v.e.event
  const edition=await one(db,"SELECT * FROM rp_event_editions_v51 WHERE event=$1 AND state='published'",[id])
  if (!edition) return null
  const open=v.e.audience==='ouverte'
  const interest=await rows(db,`SELECT p.account,p.sheet->>'nom' name FROM rp_event_interests_v51 i JOIN people p ON p.id=i.person
    WHERE i.event=$1 ORDER BY name`,[id])
  const hasQr=await one(db,'SELECT 1 FROM aura_meeting_seals WHERE event=$1 AND issued_revision=$2 AND approval IS NOT NULL AND NOT revoked',[id,v.e.revision])
  return <Panel title="Rendez-vous RP">
    {edition.image && !v.e.cancelled && <img className="possession-picture" alt="" src={'/media/'+edition.image}/>}
    {v.e.cancelled ? <p>Rendez-vous annulé.</p> : <UsefulLinks links={edition.content.links}/>}
    {edition.content.kit && v.host && (edition.kit_approved_at ?
      <a href={eventUrl(id,'kit-rp')}>Ouvrir mon kit de rencontre</a> : <p>Kit demandé à la Régie.</p>)}
    {hasQr && v.live && <p>Sceau de résonance prévu</p>}
    {open && <p>{interest.length} {interest.length===1?'personne intéressée':'personnes intéressées'}</p>}
    {v.host && interest.length>0 && <ul>{interest.map((player,index)=><li key={index}>{player.name}</li>)}</ul>}
    {open && v.live && v.e.current && !v.host && <Form action="rendez-vous-rp" back={eventUrl(id)}
      values={{rencontre:id,operation:interest.some(player=>player.account===a.id)?'se-retirer':'participer'}}>
      <p>Cette intention ne réserve pas de place et ne valide pas votre présence. Suivez le lien d’inscription de l’organisateur s’il est indiqué.</p>
      <Btn>{interest.some(player=>player.account===a.id)?'Retirer ma participation':'Je souhaite participer'}</Btn>
    </Form>}
  </Panel>
}

export async function RpRegiePage({a,q}: {a:Actor;q:Search}) {
  const db=pool()
  if (!await economyTest(db) || !await allowed(db,a,'régie')) notFound()
  if (q.rencontre && !uuid(q.rencontre)) notFound()
  const proposals=await rpQueue(db,a,q.rencontre)
  return <Page title="Propositions d’événements" kicker="Régie des rencontres">
    <nav className="actions"><a href="/regie/rencontres">Rencontres et sceaux d’Aura</a><a href={rpRegie}>Toutes les propositions</a></nav>
    {!proposals.length && <Empty>Aucune proposition à afficher.</Empty>}
    {proposals.map(item=><Panel key={item.event+'/'+item.edition} title={item.content.fields.titre}>
      <p>{item.cancelled?'Annulé':states[item.state]} · {item.organizer} · {clock(item.content.start)} – {clock(item.content.end)}</p>
      <p>{item.content.fields.portee==='ouverte'?'Agenda des membres':'Sur invitation'} · {item.content.format} · {item.content.fields.lieu}</p>
      {item.image && <img className="possession-picture" alt="" src={'/media/'+item.image}/>}
      <p className="political-prose">{item.content.fields.texte}</p>
      <UsefulLinks links={item.content.links}/>
      <details className="record"><summary>Coordonnées et déclarations privées</summary>
        <p>{item.content.contact} · {item.email}</p><p>{item.content.fields.pratique}</p>
        <p>Charte {item.content.declarationVersion}</p>
        <ul>{item.content.declarations.map((key:keyof typeof organizerTerms)=><li key={key}>{organizerTerms[key]}</li>)}</ul>
      </details>
      <p>{item.kit_approved_at?'Kit approuvé':item.content.kit?'Kit demandé':'Aucune demande de kit'} · {item.has_qr?'Sceau approuvé':'Sceau à traiter séparément'}</p>
      {item.state==='published' && item.content.kit && !item.kit_approved_at &&
        <Form action="régie-rendez-vous" back={rpRegie+'&rencontre='+item.event}
          values={{rencontre:item.event,version:item.edition,operation:'kit-approuver'}}>
          <Btn>Approuver le kit de rencontre</Btn>
        </Form>}
      {item.reason && <p>{item.reason}</p>}
      {item.state==='published' && item.event_state==='publié' && !item.cancelled &&
        <details className="record"><summary>Annuler le rendez-vous</summary>
          <Form action="régie-rendez-vous" back={rpRegie+'&rencontre='+item.event}
            values={{rencontre:item.event,version:item.edition,operation:'annuler'}}>
            <Area name="motif" label="Motif privé de l’annulation" max={1000} required/>
            <Btn>Confirmer l’annulation</Btn>
          </Form>
        </details>}
      {item.state==='submitted' && <Form action="régie-rendez-vous" back={rpRegie+'&rencontre='+item.event}
        values={{rencontre:item.event,version:item.edition}}>
        <Area name="motif" label="Motif de la demande de complément ou du refus" max={1000}/>
        <div className="actions">
          <button className="button" name="operation" value="publier">Approuver la proposition</button>
          <button className="button secondary" name="operation" value="complément">Demander un complément</button>
          <button className="button secondary" name="operation" value="refuser">Refuser</button>
        </div>
      </Form>}
    </Panel>)}
  </Page>
}
