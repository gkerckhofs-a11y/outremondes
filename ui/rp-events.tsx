import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { activeGuest, type EventView } from '../lib/encounter-access'
import { signatures } from '../lib/encounter-events'
import { clock, eventUrl, formatChoices, formatLabel, encounterCategories, meetingsHome, meetingsProposal, fieldDesk, season } from '../lib/encounter-formats'
import { collectiveEnabled } from '../lib/collective-expeditions'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { member, uuid } from '../lib/politics'
import { economyTest } from '../lib/economy-ledger'
import { adultForRp, organizerTerms, publishedMeetingAgenda, rpAgenda, rpDesk, rpEditions, rpQueue, rpRegie } from '../lib/rp-events'
import { Area, Btn, Empty, Form, Input, LinkBtn, Page, Panel, Select, type Search } from './shared'
import { Tick } from './encounter-common'
import { RpImagePicker } from './rp-image-picker'
import { LegalAgeDialog } from './legal-age-dialog'
const states: Record<string,string> = {
  draft:'Brouillon', submitted:'En attente de la Régie', changes:'À compléter', rejected:'Refusée',
  published:'Approuvée', withdrawn:'Retirée',
}

function AdultForm({ back }: { back: string }) {
  return <Form action="rendez-vous-rp" back={back} values={{operation:'attester'}}>
    <LegalAgeDialog/>
    <Btn>Consulter les rencontres à venir</Btn>
  </Form>
}

function EncounterFormats({collective}:{collective:boolean}) {
  return <section className="meeting-format-guide" aria-labelledby="formats-rencontre">
    <h2 id="formats-rencontre">Quelle rencontre souhaitez-vous organiser ?</h2>
    <p>Les rencontres sont au cœur d’Outreciel. Pas besoin d’attendre un grand événement : quelques personnages réunis pour une soirée peuvent faire avancer leur histoire. Ces formats sont des idées de jeu, pas des obligations ni des droits de fonction.</p>
    <div className="meeting-format-grid">
      {encounterCategories.map(category=><article className="panel meeting-format-category" key={category.title}>
        <h3>{category.title}</h3><p>{category.description}</p>
        <ul>{category.types.map(([kind,description])=><li key={kind}>
          <strong><a href={meetingsProposal+'&type='+encodeURIComponent(kind)+(kind==='Expédition'?'#organiser-expedition':'#formulaire-rencontre')}>{formatLabel(kind)}</a></strong>
          <span>{description}</span>
        </li>)}</ul>
      </article>)}
    </div>
    <Panel title="Organiser une expédition" id="organiser-expedition">
      <p>Une grande expédition est une aventure de groupe. Le chef, un Explorateur, constitue un équipage de deux à six personnages, obtient l'accord de chacun, organise le financement et fixe le rendez-vous. La Régie prépare ou autorise la mission.</p>
      <p>Les participants peuvent se réunir autour d'une table ou jouer à distance. Les métiers et les compétences donnent à chacun sa place dans l'aventure : les phases de la mission demandent la Cartographie et la contribution d'un autre personnage en Navigation, Analyse ou Recherche.</p>
      <p>Les préparatifs et les contributions sont consignés dans le Nexus. Le départ exige le budget réuni et la répartition des récompenses signée. Les découvertes sont reconnues séparément par la Régie ; leur publication est distincte de leur reconnaissance.</p>
      <p>Une escorte ne se limite pas aux chevaliers : des légionnaires ou des gardes impériaux peuvent aussi trouver leur place dans une expédition. La chevalerie demeure exceptionnelle. Le cadre de toute scène physique, ses rôles et ses consignes doivent être établis avec l'organisation avant le jeu.</p>
      <p><strong>Trois parcours distincts :</strong> les petits sites relèvent du carnet d'exploration individuel ; les expéditions collectives relèvent de la préparation de l'équipage ; la revendication et la colonisation relèvent de la stratégie de la Maison. Une invitation à une rencontre ne lance pas une mission, ne révèle pas un monde et n'accorde aucun droit de conquête.</p>
      <div className="actions">
        {collective?<a href="/jeu/professions?vue=expeditions&origine=personnage">Préparer ou retrouver une expédition collective</a>:<span>La préparation des expéditions collectives dépend de l'ouverture de ce module de campagne.</span>}
        <a href="/jeu/exploration?origine=personnage">Carnet d'exploration individuelle</a>
        <a href="/jeu/ma-maison?onglet=guerre">Salle de guerre de ma Maison</a>
        <a href={meetingsProposal+'&type='+encodeURIComponent('Expédition')+'#formulaire-rencontre'}>Proposer le rendez-vous de mon expédition</a>
      </div>
      <p>Le sceau de présence d'une rencontre physique, s'il est approuvé par la Régie, reste indépendant des récompenses d'une découverte.</p>
    </Panel>
    <p>Vous pouvez choisir une rencontre physique, en ligne ou hybride, ouverte aux membres ou réservée à vos invités.</p>
  </section>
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
  const target = existing ? meetingsProposal+'&rencontre='+event : meetingsProposal
  const adult=await adultForRp(db,a.id)
  const preselected = formatChoices.some(([id])=>id===q.type) ? q.type : undefined
  return <Page title="Proposer une rencontre" kicker="Rencontres GN">
    <p className="actions"><a href={meetingsHome}>← À venir</a><a href="#formulaire-rencontre">Accéder au formulaire</a><a href="#mes-propositions">Mes propositions</a>
      {existing && <a href={meetingsProposal}>Nouvelle proposition</a>}</p>
    {!existing && <EncounterFormats collective={await collectiveEnabled(db)}/>}
    <section className="meeting-process" aria-labelledby="rencontre-demarche">
      <h2 id="rencontre-demarche">Comment proposer votre rencontre ?</h2>
      <ol>
        <li><strong>Imaginez.</strong> Choisissez votre format, votre date, votre lieu et les personnages concernés.</li>
        <li><strong>Proposez.</strong> Rédigez votre invitation et, si nécessaire, demandez un kit à la Régie. Vous pouvez enregistrer un brouillon.</li>
        <li><strong>Validation.</strong> La Régie examine votre proposition. Les rencontres ouvertes aux membres ne sont inscrites dans l’agenda qu’après approbation ; les rencontres privées restent sur invitation.</li>
      </ol>
      <p>Pour les rencontres physiques ou hybrides, vous restez responsable de l’organisation réelle et des consignes du lieu. Un kit ou un sceau de présence ne vaut pas coorganisation. <a href="/securite">Consignes de sécurité et de consentement</a>.</p>
    </section>
    <Panel id="formulaire-rencontre" title={existing ? 'Suivi de la proposition' : 'Votre projet de rencontre'}>
      {existing && <p><strong>{states[existing.state]}</strong>{existing.reason && ' · '+existing.reason}</p>}
      {existing?.state==='published' && <p><a href={eventUrl(event)}>Ouvrir la rencontre approuvée</a></p>}
      {existing && ['draft','submitted'].includes(existing.state) && <Form action="rendez-vous-rp" back={target}
        values={{rencontre:event,operation:'retirer'}}><Btn quiet>Retirer la proposition</Btn></Form>}
      {existing?.state!=='submitted' && <Form action="rendez-vous-rp" multipart back={target}
        values={{rencontre:event,version:existing?.edition ?? 0}}>
        {!adult && <LegalAgeDialog/>}
        <Input name="titre" label="Titre de l’événement" max={140} value={fields.titre} required/>
        <Select name="format" label="Type de rencontre" items={formatChoices} value={fields.format || preselected} required/>
        <Select name="modalite" label="Mode de rencontre" items={['physique','en ligne','hybride']} value={content.format} required/>
        <Area name="texte" label="Texte de l’invitation" value={fields.texte} max={2500} required/>
        <Input name="debut" type="datetime-local" label="Début (heure de Bruxelles)" value={fields.debut} required/>
        <Input name="fin" type="datetime-local" label="Fin (heure de Bruxelles)" value={fields.fin} required/>
        <Input name="lieu" label="Commune ou lieu à annoncer" value={fields.lieu} max={160}/>
        <Area name="pratique" label="Lieu exact et informations réservées aux invités" value={fields.pratique} max={1200}/>
        <Select name="portee" label="Visibilité" items={[[ 'ouverte','Ouvert aux membres' ],[ 'cartons','Privé, sur invitation' ]]}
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
          <legend>Attestations pour les rencontres sur place ou hybrides</legend>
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
    <Panel title="Mes propositions" id="mes-propositions">
      {mine.length ? <ul>{mine.map(row=><li key={row.event}>
        <a href={meetingsProposal+'&rencontre='+row.event}>{row.content.fields.titre}</a> · {states[row.state] || row.state}
      </li>)}</ul> : <Empty>Aucune proposition enregistrée.</Empty>}
    </Panel>
  </Page>
}

function UsefulLinks({links}: {links: {title:string;href:string}[]}) {
  return links.length>0 && <ul>{links.map((link,index)=><li key={index}><a href={link.href} rel="noreferrer noopener">{link.title}</a></li>)}</ul>
}

export async function RpAgendaPage({a}: {a:Actor}) {
  const db=pool()
  if (!await economyTest(db) || !await member(db,a.id)) notFound()
  const upcoming = await publishedMeetingAgenda(db,a)
  const archive = upcoming===null ? [] : (await rpAgenda(db,a.id)).filter(event=>
    event.state!=='publié' || new Date(event.ends_at)<=new Date())
  return <Page title="Rencontres GN" kicker="Vie impériale" intro="Un conseil autour d’une table, un banquet, un bal ou une expédition : retrouvez les prochaines occasions de faire vivre votre personnage.">
    <nav className="actions" aria-label="Mes rencontres personnelles">
      <a href={fieldDesk}>Mes rencontres et carnet</a>
      <a href={season}>Saison mondaine et invitations</a>
    </nav>
    {upcoming!==null ? <>
      <section aria-labelledby="rencontres-a-venir" className="meeting-agenda">
        <h2 id="rencontres-a-venir">À venir</h2>
        <p>Les rencontres publiées et accessibles à votre personnage, classées par date. Les cartons privés figurent dans vos invitations.</p>
        {upcoming.length ? <div className="meeting-agenda-grid">{upcoming.map(event=><article key={event.event} className="panel meeting-agenda-card">
          {event.image && <img className="meeting-cover" src={'/media/'+event.image} alt="" loading="lazy"/>}
          <div className="meeting-agenda-body">
            <p className="meeting-date">{clock(event.starts_at)} – {clock(event.ends_at)}</p>
            <h3><a href={eventUrl(event.event)}>{event.title}</a></h3>
            <p className="meta">{formatLabel(event.kind)} · {event.organizer}{event.audience==='maison'?' · Réservé à ma Maison':''}</p>
            {(event.public_place || event.modality) && <p>{[event.public_place,event.modality].filter(Boolean).join(' · ')}</p>}
            <p>{event.invitation.slice(0,240)}{event.invitation.length>240?'…':''}</p>
            {event.has_qr && <p className="meta">Sceau de résonance prévu</p>}
            <LinkBtn href={eventUrl(event.event)} quiet>Voir la rencontre</LinkBtn>
          </div>
        </article>)}</div> : <Panel><Empty>Aucune rencontre publiée à venir pour le moment.</Empty><LinkBtn href={meetingsProposal}>Proposer une rencontre</LinkBtn></Panel>}
      </section>
      {archive.length>0 && <details className="panel"><summary>Archives des rendez-vous</summary>
        <ul>{archive.map(event=><li key={event.event}><a href={eventUrl(event.event)}>{event.title}</a> · {clock(event.starts_at)}
          {event.state==='annulé'?' · Annulé':' · Terminé'}</li>)}</ul>
      </details>}
    </> : <Panel title="Accès aux rencontres"><AdultForm back={rpDesk}/></Panel>}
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
  return <Panel title="Informations pratiques">
    {edition.image && !v.e.cancelled && <img className="possession-picture" alt="" src={'/media/'+edition.image}/>}
    {v.e.cancelled ? <p>Rendez-vous annulé.</p> : <UsefulLinks links={edition.content.links}/>}
    {edition.content.kit && v.host && (edition.kit_approved_at ?
      <a href={eventUrl(id,'kit-rp')}>Ouvrir mon kit de rencontre</a> : <p>Kit demandé à la Régie.</p>)}
    {hasQr && v.live && <p>Sceau de résonance prévu</p>}
    {open && <p>{interest.length} {interest.length===1?'personne intéressée':'personnes intéressées'}</p>}
    {v.host && interest.length>0 && <ul>{interest.map((player,index)=><li key={index}>{player.name}</li>)}</ul>}
    {open && v.live && v.e.current && !v.host && <Form action="rendez-vous-rp" back={eventUrl(id)}
      values={{rencontre:id,operation:interest.some(player=>player.account===a.id)?'se-retirer':'participer'}}>
      <p>Vous signalez ici votre intérêt. Pour réserver une place, suivez le lien d’inscription de l’organisateur s’il est indiqué. La présence se confirme séparément.</p>
      <Btn>{interest.some(player=>player.account===a.id)?'Retirer mon intention de participer':'Je souhaite participer'}</Btn>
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
