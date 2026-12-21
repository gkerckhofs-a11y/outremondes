import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { activeGuest, type EventView } from '../lib/encounter-access'
import { signatures } from '../lib/encounter-events'
import { clock, eventUrl, formatChoices, formatLabel, encounterCategories, encounterMode, encounterModeLabels, meetingAttendanceAura, meetingsHome, meetingsProposal, fieldDesk, season } from '../lib/encounter-formats'
import { collectiveEnabled } from '../lib/collective-expeditions'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { activePlayer,member, uuid } from '../lib/politics'
import { economyTest } from '../lib/economy-ledger'
import { adultForRp, organizerTerms, publishedMeetingAgenda, rpAgenda, rpDesk, rpEditions, rpQueue, rpRegie } from '../lib/rp-events'
import { Area, Btn, Empty, Form, Input, LinkBtn, Page, Panel, Select, type Search } from './shared'
import { Tick } from './encounter-common'
import { RpImagePicker } from './rp-image-picker'
import { LegalAgeDialog } from './legal-age-dialog'
import { EncounterTypePicker } from './encounter-type-picker'
import { FormOptions } from './form-options'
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

function MeetingAura() {
  return <aside className="meeting-aura" aria-label="Aura des rencontres">
    <strong>+{meetingAttendanceAura} points d’Aura par personnage participant</strong>
    <p>Quelle que soit la forme de la rencontre, salon ou aventure, une présence éligible rapporte toujours {meetingAttendanceAura} points d’Aura. La Régie valide la rencontre et remet le QR de présence. Le barème actuel prévoit au minimum trois présences distinctes et un gain par personnage et par cycle. Une simple inscription ne vaut pas présence.</p>
    <p>La prime de présence est indépendante des récompenses de découverte ou des autres actions de jeu.</p>
  </aside>
}

function EncounterFormats({collective}:{collective:boolean}) {
  return <section className="meeting-format-guide" aria-labelledby="formats-rencontre">
    <h2 id="formats-rencontre">Les grandes histoires commencent parfois autour d’une simple table.</h2>
    <p>Outreciel est un univers qui vit au rythme de ses joueurs. Il n’est pas nécessaire d’attendre un grand rassemblement pour retrouver votre personnage, poursuivre ses ambitions et écrire une nouvelle page de son histoire.</p>
    <p>Un salon, un jardin, une auberge, une forêt ou un château peuvent devenir, le temps de quelques heures, le théâtre de votre aventure.</p>
    <p>Que vous souhaitiez réunir quelques amis ou organiser un événement plus ambitieux, deux grandes formes de rencontres s’offrent à vous.</p>
    <div className="meeting-experiences">
      <article className="meeting-experience">
        <img src="/art/portail/v510/banquet-diplomatique-960.webp" alt="Un banquet diplomatique dans l’Imperium." width={960} height={540} loading="lazy" decoding="async"/>
        <div className="meeting-experience-body">
          <h2>Les rencontres de salon</h2>
          <p className="eyebrow">Faites vivre l’Imperium.</p>
          <p>Les rencontres de salon privilégient les relations entre personnages, la diplomatie, les intrigues, la vie culturelle et les traditions de l’Imperium.</p>
          <p>Elles sont imaginées et organisées par les joueurs eux-mêmes. Chacun peut prendre l’initiative de réunir des personnages autour d’un projet, d’une ambition ou simplement du plaisir de se retrouver.</p>
          <h3>Imaginez…</h3>
          <ul>
            <li>Un conseil de Maison pour préparer l’avenir de vos domaines.</li>
            <li>Un banquet diplomatique pour sceller une alliance.</li>
            <li>Un grand bal réunissant plusieurs Maisons.</li>
            <li>Un mariage dynastique ou une cérémonie religieuse.</li>
            <li>Un marché où artisans et négociants proposent leurs services.</li>
            <li>Un colloque scientifique pour confronter des découvertes.</li>
            <li>Une réunion secrète à la lueur des bougies.</li>
          </ul>
          <p>Ces rencontres sont l’occasion de faire vivre vos métiers, vos relations, vos ambitions et vos rivalités.</p>
          <p>Leur richesse naît avant tout de ce que vous choisissez d’y jouer.</p>
          <LinkBtn href={meetingsProposal+'&experience=salon#formulaire-rencontre'}>Proposer une rencontre de salon</LinkBtn>
        </div>
      </article>
      <article className="meeting-experience">
        <img src="/art/rencontres/aventure-premier-contact.webp" alt="Une expédition impériale dialogue avec les représentants d’une civilisation oubliée, tandis que des savants étudient les vestiges et des soldats en casque colonial assurent l’escorte." width={1280} height={853} loading="lazy" decoding="async"/>
        <div className="meeting-experience-body">
          <h2>Les rencontres d’aventure</h2>
          <p className="eyebrow">Partez à la découverte de l’inconnu.</p>
          <p>Au-delà des mondes familiers de l’Imperium s’étendent des territoires oubliés, des civilisations isolées et des vestiges dont l’origine se perd dans les siècles.</p>
          <p>Les rencontres d’aventure s’articulent principalement autour des expéditions. Un Explorateur réunit un équipage, sollicite des soutiens, prépare son voyage et invite les personnages dont les compétences pourront contribuer à la réussite de la mission.</p>
          <p>Ces aventures peuvent s’articuler autour de trois grandes dimensions.</p>
          <h3>La diplomatie</h3>
          <p>Rencontrez les peuples isolés depuis la fermeture des Portes du Ciel. Découvrez leurs coutumes, leurs croyances et leurs aspirations. Négociez leur coopération, leur indépendance ou leur rapprochement avec l’Imperium.</p>
          <h3>La découverte</h3>
          <p>Explorez des lieux mystérieux, étudiez des vestiges, déchiffrez des inscriptions, recherchez des ressources et rassemblez les fragments d’une histoire oubliée.</p>
          <h3>L’action</h3>
          <p>Protégez votre équipage, portez secours à une population, affrontez une rébellion ou faites face à des pirates et des renégats réfugiés aux frontières de l’espace impérial.</p>
          <p>Toutes les aventures ne se résolvent pas par les armes. Le talent d’un diplomate, les connaissances d’un chercheur ou l’ingéniosité d’un artisan peuvent s’avérer aussi déterminants que le courage d’un légionnaire.</p>
          <LinkBtn href={meetingsProposal+'&experience=aventure&type='+encodeURIComponent('Expédition')+'#formulaire-rencontre'}>Proposer une rencontre d’aventure</LinkBtn>
        </div>
      </article>
    </div>
    <Panel title="Le Kit Orga" id="kit-orga">
      <p>Vous souhaitez organiser une aventure sans devoir en inventer vous-même le scénario ?</p>
      <p>En concertation avec la Régie, vous pourrez solliciter un Kit Orga adapté à votre expédition.</p>
      <p>Celui-ci pourra comprendre le dossier de la planète explorée, la description des populations locales, les personnages secondaires, les intrigues, les documents et indices à découvrir, les événements susceptibles de survenir ainsi que les consignes nécessaires à leur résolution.</p>
      <p>Le kit fournit la matière narrative de la rencontre. À vous de lui donner vie, et aux joueurs d’en écrire le dénouement.</p>
      <p>Les résultats de l’aventure pourront, après validation par la Régie, enrichir durablement l’univers d’Outreciel.</p>
    </Panel>
    <details className="panel" id="organiser-expedition"><summary>Préparer une expédition dans le Nexus</summary>
      <p>Le chef, un Explorateur, constitue un équipage de deux à six personnages, obtient l’accord de chacun, organise le financement et fixe le rendez-vous. La Régie prépare ou autorise la mission.</p>
      <p>Les phases demandent la Cartographie et la contribution d’un autre personnage en Navigation, Analyse ou Recherche. Avant le départ, l’équipage réunit le budget et signe la répartition des récompenses. La découverte, sa reconnaissance et sa publication sont des étapes distinctes.</p>
      <p>Des légionnaires et des gardes impériaux peuvent accompagner l’équipage sans banaliser la chevalerie. Toute scène physique reste soumise aux conditions de sécurité et au consentement des participants.</p>
      <p>Les explorations de petits sites, les missions collectives et la revendication ou colonisation d’un monde restent distinctes. Une invitation ne lance pas une mission, ne révèle pas un monde et n’accorde aucun droit de conquête.</p>
      <div className="actions">
        {collective?<a href="/jeu/professions?vue=expeditions&origine=personnage">Préparer ou retrouver une expédition collective</a>:<span>La préparation des expéditions collectives dépend de l’ouverture de ce module de campagne.</span>}
        <a href="/jeu/exploration?origine=personnage">Carnet d’exploration individuelle</a>
        <a href="/jeu/ma-maison?onglet=guerre">Salle de guerre de ma Maison</a>
      </div>
    </details>
    <details className="panel"><summary>Tous les formats de rencontre</summary>
      <div className="meeting-format-grid">
        {encounterCategories.map(category=><article className="panel meeting-format-category" key={category.title}>
          <h3>{category.title}</h3><p>{category.description}</p>
          <ul>{category.types.map(([kind,description])=><li key={kind}>
            <strong><a href={meetingsProposal+'&type='+encodeURIComponent(kind)+'&experience='+encounterMode(undefined,kind)+'#formulaire-rencontre'}>{formatLabel(kind)}</a></strong><span>{description}</span>
          </li>)}</ul>
        </article>)}
      </div>
    </details>
    <section className="meeting-process" aria-labelledby="rencontre-histoire">
      <h2 id="rencontre-histoire">De la rencontre à l’Histoire</h2>
      <p>Les rencontres de salon donnent naissance à de nouvelles expéditions. Les rencontres d’aventure rapportent des découvertes qui alimentent les intrigues, les négociations et les ambitions des Maisons.</p>
      <p>Une découverte scientifique peut provoquer un colloque. Une rencontre avec une civilisation inconnue peut diviser la Chambre des Lords. Un artefact mystérieux peut susciter une nouvelle expédition.</p>
      <p>Ainsi, de rencontre en rencontre, les joueurs écrivent ensemble l’Histoire de l’Imperium.</p>
    </section>
    <MeetingAura/>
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
  const initialMode=encounterMode(existing?content.experience:q.experience,fields.format||preselected)
  return <Page title="Proposer une rencontre" kicker="Rencontres GN">
    <p className="actions"><a href={meetingsHome}>← À venir</a><a href="#formulaire-rencontre">Accéder au formulaire</a><a href="#mes-propositions">Mes propositions</a>
      {existing && <a href={meetingsProposal}>Nouvelle proposition</a>}</p>
    {!existing && <EncounterFormats collective={await collectiveEnabled(db)}/>}
    <section className="meeting-process" aria-labelledby="rencontre-demarche">
      <h2 id="rencontre-demarche">Organisez votre rencontre</h2>
      <p>Décrivez votre projet à la Régie à l’aide du formulaire ci-dessous.</p>
      <p>Vous pourrez annoncer une rencontre ouverte aux joueurs ou réservée à vos invités, solliciter un Kit Orga et demander un QR de présence pour l’attribution des {meetingAttendanceAura} points d’Aura aux participants éligibles.</p>
      <p>Après approbation, votre rencontre ouverte pourra rejoindre le calendrier impérial.</p>
      <p><strong>À vous de faire vivre Outreciel.</strong></p>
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
        <EncounterTypePicker key={event+':'+initialMode+':'+(fields.format||preselected||'')} initialMode={initialMode} initialFormat={fields.format||preselected} initialKit={existing?Boolean(content.kit):undefined}/>
        <Select name="modalite" label="Modalité de rencontre" items={['physique','en ligne','hybride']} value={content.format} required/>
        <Area name="texte" label="Texte de l’invitation" value={fields.texte} max={2500} required/>
        <Input name="debut" type="datetime-local" label="Début (heure de Bruxelles)" value={fields.debut} required/>
        <Input name="fin" type="datetime-local" label="Fin (heure de Bruxelles)" value={fields.fin} required/>
        <Input name="lieu" label="Commune ou lieu à annoncer" value={fields.lieu} max={160}/>
        <Area name="pratique" label="Lieu exact et informations réservées aux invités" value={fields.pratique} max={1200}/>
        <Select name="portee" label="Visibilité" items={[[ 'ouverte','Ouvert aux membres' ],[ 'cartons','Privé, sur invitation' ]]}
          value={fields.portee || 'cartons'} required/>
        <Select name="signature" label="Signature de l’événement" items={await signatures(db,actor)} value={fields.signature} required/>
        <FormOptions label="Précisions facultatives (consignes, coût, capacité)" important={Boolean(fields.acces||fields.frais||fields.jauge)}>
        <Area name="acces" label="Conditions d’âge et consignes" max={600} value={fields.acces}/>
        <Input name="frais" label="Coût éventuel" max={200} value={fields.frais}/>
        <Input name="jauge" label="Capacité indicative" type="number" value={fields.jauge}/>
        </FormOptions>
        <RpImagePicker existing={existing?.image ? '/media/'+existing.image : undefined}/>
        <Tick name="droits" label="Je dispose des droits sur l’image et de l’accord des personnes identifiables."/>
        <details className="record" open={Boolean(content.links?.length)}>
          <summary>Liens utiles</summary>
          {[1,2,3].map((n)=><div key={n} className="actions">
            <Input name={'lien-titre-'+n} label={'Intitulé du lien '+n} value={content.links?.[n-1]?.title} max={80}/>
            <Input name={'lien-url-'+n} type="url" label={'Adresse du lien '+n} value={content.links?.[n-1]?.href} max={1000}/>
          </div>)}
        </details>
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
  const db=pool(),player=await activePlayer(db,a.id)
  if (!await economyTest(db) || !player) notFound()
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
        <p><strong>+{meetingAttendanceAura} Aura</strong> par présence éligible, en salon comme en aventure, selon les conditions de présence du cycle.</p>
        {upcoming.length ? <div className="meeting-agenda-grid">{upcoming.map(event=><article key={event.event} className="panel meeting-agenda-card">
          {event.image && <img className="meeting-cover" src={'/media/'+event.image} alt="" loading="lazy"/>}
          <div className="meeting-agenda-body">
            <p className="meeting-date">{clock(event.starts_at)} – {clock(event.ends_at)}</p>
            <h3><a href={eventUrl(event.event)}>{event.title}</a></h3>
            <p className="meta">{event.experience&&encounterModeLabels[encounterMode(event.experience,event.kind)]+' · '}{formatLabel(event.kind)} · {event.organizer}{event.audience==='maison'?' · Réservé à ma Maison':''}</p>
            {(event.public_place || event.modality) && <p>{[event.public_place,event.modality].filter(Boolean).join(' · ')}</p>}
            <p>{event.invitation.slice(0,240)}{event.invitation.length>240?'…':''}</p>
            {event.has_qr && <p className="meta">Sceau de résonance prévu</p>}
            <LinkBtn href={eventUrl(event.event)} quiet>Voir la rencontre</LinkBtn>
          </div>
        </article>)}</div> : <Panel><Empty>Aucune rencontre publiée à venir pour le moment.</Empty>{player.house&&<LinkBtn href={meetingsProposal}>Proposer une rencontre</LinkBtn>}</Panel>}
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
      <p>{item.content.experience&&encounterModeLabels[encounterMode(item.content.experience,item.content.fields.format)]+' · '}{item.content.fields.portee==='ouverte'?'Agenda des membres':'Sur invitation'} · {item.content.format} · {item.content.fields.lieu}</p>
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
