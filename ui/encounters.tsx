import {reportHref} from '../lib/content-safety'
import {FollowHere} from './nexus-inbox'
import {storyMembership,cabinet} from '../lib/destinees'
import { Handouts } from './destinees'
import { SectionTabs } from './section-tabs'
import { notFound } from 'next/navigation'
import { pool, rows, one, allowed, type Actor } from '../lib/db'
import { activePlayer, member, memberSql, independentSql, uuid } from '../lib/politics'
import { profile, skillName, guilds, chapters } from '../lib/professional'
import { economyTest, latestCycle } from '../lib/economy-ledger'
import { analysisAuraPrice } from '../lib/professional-salons'
import { Decision } from './professional-common'
import { activityPointPrices } from '../lib/individual-pa'
import { eventAccess, type EventView, type GuestActor } from '../lib/encounter-access'
import { signatures } from '../lib/encounter-events'
import { readProp } from '../lib/encounter-props'
import { clock, eventUrl, fieldDesk, fieldOffice, formatLabel, season, meetingsHome, meetingsProposal } from '../lib/encounter-formats'
import { rooms } from '../lib/court'
import { Area, Empty, Input, Page, Panel, Select, type Search } from './shared'
import { PrintReading } from './professional-print'
import { Act, EventFields, options } from './encounter-common'
import { rankLabel } from '../lib/identity'
import { Connection } from './encounter-connection'
import { Scan } from './encounter-scan'
import { hostMeetingClaims, hostMeetingRequest, hostSeal, meetingRules, meetingSealPreview } from '../lib/aura-meetings'
import { origin } from '../lib/auth'
import { qrDrawing } from '../lib/encounter-qr'
import { Stationery } from './encounter-paper'
import { Programme } from './encounter-programme'
import { Workshop } from './encounter-workshop'
import { Missions } from './encounter-missions'
import { RpAgendaPage, RpEventDetails } from './rp-events'
import { rpProposal } from '../lib/rp-events'
function Invitation({ v }: { v: EventView }) {
  const { e, host, reply, admitted, live } = v,
    id = e.event
  const sign =
    e.signature === 'maison'
      ? e.house_name
      : guilds[e.signature] ||
        chapters[e.signature] ||
        (e.titled ? rankLabel('LORD', e.address) + ' ' : '') + e.host_name
  return (
    <Panel title="Carton d’invitation">
      <p className="gn-signature">{sign}</p>
      <p className="political-prose">{e.invitation}</p>
      <p>
        {clock(e.starts_at)} – {clock(e.ends_at)} (Bruxelles){e.public_place && ' · ' + e.public_place}
      </p>
      {e.fees && <p>Frais annoncés · {e.fees}</p>}
      {e.access_notes && <p>Accessibilité · {e.access_notes}</p>}
      {e.capacity && <p>Jauge · {e.capacity} invités</p>}
      {admitted && live && e.current && (
        <>
          <p className="political-prose">
            <strong>Adresse et accès</strong>
            <br />
            {e.practical || 'L’hôte communiquera les précisions.'}
          </p>
          {e.contact && <p>Contact · {e.contact}</p>}
        </>
      )}
      {!host && (
        <p>
          <strong>{reply ? 'Votre réponse · ' + reply : 'Vous pouvez demander une place.'}</strong>
        </p>
      )}
      {!host && live && e.current && (
        <div className="actions no-print">
          {!['accepté', 'en attente', 'demande'].includes(reply || '') && (
            <Act
              event={id}
              op="répondre"
              values={{ choix: 'accepté' }}
              label={
                reply === 'place proposée'
                  ? 'Confirmer la place proposée'
                  : e.admission === 'sur demande' && !reply
                  ? 'Demander une place'
                  : 'Accepter le carton'
              }
            />
          )}
          {reply && !['décliné', 'désisté'].includes(reply) && (
            <Act
              event={id}
              op="répondre"
              values={{ choix: admitted ? 'désisté' : 'décliné' }}
              label={admitted ? 'Me désister' : 'Décliner le carton'}
            />
          )}
        </div>
      )}
      {e.report && <p className="political-prose">Compte rendu · {e.report}</p>}
    </Panel>
  )
}
async function Host({ a, v }: { a: GuestActor; v: EventView }) {
  const db = pool(),
    { e, host, live, power } = v,
    id = e.event,
    guests = power('accueil')
      ? await rows(
          db,
          `SELECT g.guest,g.reply,p.sheet->>'nom' name,coalesce(o.checked_in,false) present FROM social_guests g JOIN people p ON p.account=g.guest LEFT JOIN gn_guest_options o ON o.account=g.guest AND o.event=g.reception WHERE g.reception=$1 ORDER BY name`,
          [id]
        )
      : [],
    confirmed = guests.filter((g) => g.reply === 'accepté'),
    contacts =
      power('accueil') && live
        ? await rows(
            db,
            memberSql + ' AND (p.published OR p.house=$1) AND p.account<>$2 UNION ALL '+independentSql+' AND p.published AND p.account<>$2 ORDER BY name',
            [a.house, e.host]
          )
        : []
  return (
    <>
      {host && (
        <Panel title="Organiser la rencontre">
          {e.managed_rp && <p><a href={rpProposal+'&rencontre='+id}>Suivre ou modifier la proposition</a></p>}
          {!e.managed_rp && e.state === 'brouillon' && (
            <Act
              event={id}
              op="publier"
              values={{ version: e.revision }}
              label="Publier dans la Saison mondaine"
            />
          )}
          {!e.managed_rp && ['brouillon', 'publié'].includes(e.state) && (
            <details className="record">
              <summary>Modifier le carton</summary>
              <p>
                Si vous modifiez le lieu, la date, les destinataires ou les frais,
                les invités devront confirmer de nouveau leur présence.
              </p>
              <Act
                event={id}
                op="modifier"
                values={{ version: e.revision }}
                label="Enregistrer le carton"
              >
                <EventFields e={e} signers={await signatures(db, a)} />
              </Act>
            </details>
          )}
          <details className="record">
            <summary>Reprendre ce format à une autre date</summary>
            <Act event={id} op="dupliquer" label="Préparer un nouveau brouillon">
              <Input type="datetime-local" name="debut" label="Nouveau début à Bruxelles" required />
              <Input type="datetime-local" name="fin" label="Nouvelle fin à Bruxelles" required />
            </Act>
          </details>
          {['brouillon', 'publié'].includes(e.state) && (
            <details className="record">
              <summary>Clôture et annulation</summary>
              {live && e.begun && (
                <Act event={id} op="clore" values={{ version: e.revision }} label="Clore la rencontre">
                  <Area name="bilan" label="Compte rendu de la rencontre" />
                </Act>
              )}
              <Act
                event={id}
                op="annuler"
                values={{ version: e.revision }}
                label="Annuler la rencontre"
              />
            </details>
          )}
        </Panel>
      )}
      {power('accueil') && live && e.current && (
        <Panel title="Livre des invités">
          <details className="record" open={!guests.length}>
            <summary>Adresser un carton</summary>
            <Act event={id} op="inviter" label="Envoyer le carton">
              <Select
                name="destinataire"
                label="Invité à contacter"
                items={options(contacts, 'account')}
                required
              />
            </Act>
          </details>
          {guests.map((g) => (
            <div key={g.guest} className="record">
              <strong>{g.name}</strong> · {g.reply}
              {g.present && ' · arrivé sur place'}
              {g.reply === 'demande' && (
                <div className="actions">
                  {['accepté', 'décliné'].map((x) => (
                    <Act
                      key={x}
                      event={id}
                      op="admettre-demande"
                      values={{ destinataire: g.guest, choix: x }}
                      label={x === 'accepté' ? 'Admettre la demande' : 'Décliner la demande'}
                    />
                  ))}
                </div>
              )}
              {g.reply === 'accepté' && !g.present && (
                <Act
                  event={id}
                  op="présence"
                  values={{ destinataire: g.guest }}
                  label={'Noter l’arrivée de ' + g.name}
                />
              )}
            </div>
          ))}
          {host && confirmed.length > 0 && (
            <details className="record">
              <summary>Déléguer une fonction</summary>
              <Act event={id} op="déléguer" label="Enregistrer la délégation">
                <Select
                  name="destinataire"
                  label="Coorganisateur"
                  items={options(confirmed, 'guest')}
                  required
                />
                <Select
                  name="portee"
                  label="Fonction déléguée"
                  items={['accueil', 'programme', 'atelier']}
                  required
                />
                <Select
                  name="choix"
                  label="Mandat"
                  items={[
                    ['oui', 'Accorder jusqu’à la fin'],
                    ['non', 'Révoquer'],
                  ]}
                  required
                />
              </Act>
            </details>
          )}
        </Panel>
      )}
    </>
  )
}
async function Today({ a, v }: { a: GuestActor; v: EventView }) {
  const db = pool(),
    { e, admitted, live, host, power } = v,
    id = e.event,
    messages = admitted
      ? await rows(
          db,
          'SELECT id,body,kind,posted_at FROM gn_messages WHERE event=$1 AND NOT hidden ORDER BY posted_at DESC',
          [id]
        )
      : []
  const next =
    admitted && live && e.current
      ? await one(
          db,
          `SELECT label,r.starts_at+p.starts*interval '1 minute' t FROM gn_programme p JOIN social_receptions r ON r.id=p.event WHERE p.event=$1 AND NOT p.withdrawn AND r.starts_at+(p.starts+p.duration)*interval '1 minute'>now() ORDER BY p.starts,p.id LIMIT 1`,
          [id]
        )
      : null
  return (
    <>
      {next && (
        <Panel title="À l’affiche">
          <strong>{next.label}</strong>
          <p>
            {clock(next.t)} · <a href={eventUrl(id, 'programme')}>Consulter le programme</a>
          </p>
        </Panel>
      )}
      <Invitation v={v} />
      {!host&&<p><a href={reportHref(eventUrl(id))}>Signaler un contenu ou un comportement lié à cette rencontre</a></p>}
      {e.managed_rp && <RpEventDetails v={v} a={a}/>}
      {admitted && live && e.current && (
        <Panel title="Sur place">
          <FollowHere a={a} topic={'rencontre/'+id} back={eventUrl(id)}/>
          {messages.map(x => (
            <p key={x.id} id={'message-'+x.id}>
              <strong>{x.kind}</strong> · {x.body} <small>{clock(x.posted_at)}</small> · <a href={reportHref(eventUrl(id)+'#message-'+x.id)}>Signaler</a>
            </p>
          ))}
          <details className="record">
            <summary>Consignes et interruption du jeu</summary>
            <p>
              Chacun peut dire « STOP JEU » et quitter la scène. Le signal oral s’applique immédiatement.
              Le carnet permet aussi de suspendre l’exercice pour tous.
            </p>
            {!e.paused && <Act event={id} op="stop" label="Suspendre le jeu" />}
            <Act event={id} op="incident" label="Envoyer à la régie">
              <Area name="texte" label="Signalement confidentiel à la régie" required />
            </Act>
          </details>
          {power('programme') && (
            <details className="record">
              <summary>Adresser une annonce aux invités</summary>
              <Act event={id} op="annonce" label="Diffuser l’annonce">
                <Select
                  name="genre"
                  label="Rubrique de l’annonce"
                  items={['programme', 'pratique']}
                  required
                />
                <Area name="texte" label="Texte de l’annonce" required />
              </Act>
            </details>
          )}
          {!host && (
            <details className="record">
              <summary>Mes préférences de rendez-vous</summary>
              <Act event={id} op="annuaire" label="Enregistrer ma préférence">
                <Select
                  name="choix"
                  label="Apparaître dans le carnet des participants"
                  value={
                    (
                      await one(
                        db,
                        'SELECT in_directory FROM gn_guest_options WHERE event=$1 AND account=$2',
                        [id, a.id]
                      )
                    )?.in_directory
                      ? 'oui'
                      : 'non'
                  }
                  items={[
                    ['non', 'Rester discret'],
                    ['oui', 'Recevoir des demandes de rendez-vous'],
                  ]}
                />
              </Act>
            </details>
          )}
        </Panel>
      )}
      {(host || power('accueil')) && <Host a={a} v={v} />}
      {host && <MeetingSeal a={a} event={id} canRequest={live && e.current} />}
    </>
  )
}
async function MeetingSeal({ a, event, canRequest }: { a: Actor; event: string; canRequest: boolean }) {
  const db = pool()
  if (!await meetingRules(db)) return null
  const seal = await hostSeal(db, a, event)
  const pending = await hostMeetingRequest(db, a, event)
  const claims = await hostMeetingClaims(db, a, event)
  const url = canRequest && seal && !seal.revoked ? origin() + fieldDesk + '?sceau=' + seal.token : ''
  const drawing = url ? qrDrawing(url) : null
  const claimLabels = {
    rewarded: 'récompensée',
    capped: 'plafond atteint',
    forfeited: 'présence enregistrée, prime perdue',
    provisional: 'provisoire',
  }
  return <Panel id="qr-presence" title="Sceau de résonance · présence">
    <p>Les invités admis sur place peuvent scanner ce code QR pendant la rencontre. Dès que le nombre de présences requis est atteint, chaque personnage admissible reçoit sa prime une seule fois.</p>
    {drawing && <figure className="gn-qr">
      <svg role="img" aria-label="QR de présence de la rencontre" viewBox={`0 0 ${drawing.size} ${drawing.size}`} shapeRendering="crispEdges">
        <rect width={drawing.size} height={drawing.size} fill="white"/><path d={drawing.path} fill="#111"/>
      </svg><figcaption>
        <p>{seal?.reward} points d’Aura par présence éligible · minimum {seal?.minimum} présences.</p>
        <a href={url}>Ouvrir le sceau de présence</a>{' · '}
        <a download="outreciel-presences.svg" href={'data:image/svg+xml,' + encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 ${drawing.size} ${drawing.size}" shape-rendering="crispEdges"><rect width="${drawing.size}" height="${drawing.size}" fill="white"/><path d="${drawing.path}" fill="#111"/></svg>`
        )}>Télécharger le QR</a>
      </figcaption>
    </figure>}
    {drawing && <Act event={event} op="sceau-révoquer" label="Révoquer ce QR"/>}
    {canRequest && !drawing && (pending ? <p role="status">Demande transmise à la Régie. Le QR apparaîtra ici après validation.</p> :
      <Act event={event} op="sceau-demander" label="Demander un QR à la Régie">
        <Area name="projet" label="Quelle rencontre souhaitez-vous organiser ?" max={2000} required />
      </Act>)}
    {claims.length>0 && <details className="record"><summary>Présences déclarées ({claims.length})</summary>
      <ul>{claims.map((claim,i) => <li key={i}>{claim.name} · {claimLabels[claim.state]}</li>)}</ul>
    </details>}
  </Panel>
}
export async function Encounters({ a, q }: { a: Actor; q: Search }) {
  const db = pool()
  if (!(await economyTest(db))) notFound()
  const m = await activePlayer(db, a.id)
  if (!m) notFound()
  const p = { ...a, person: m.person, house: m.house, name: m.name },
    view = q.vue || 'accueil'
  if ('sceau' in q) {
    const seal = await meetingSealPreview(db, a, q.sceau)
    return <Page title="Présence et Aura" room={rooms.saison}>
      <Panel title={seal?.title || 'Sceau indisponible'}>
        {!seal ? <p>Ce sceau est indisponible pour votre personnage.</p> : <>
          <p>Résonance proposée : {seal.reward} points d’Aura lorsque {seal.minimum} personnes admissibles ont confirmé leur présence.</p>
          {seal.capped && !seal.status && <p>Votre plafond de gain est atteint pour ce cycle. Vous pouvez confirmer votre présence sans nouveau gain.</p>}
          {seal.status==='rewarded' ? <p role="status">Votre Aura a été attribuée pour cette rencontre.</p> :
            seal.status==='capped' ? <p role="status">Votre plafond de rencontres récompensées est atteint pour ce cycle.</p> :
            seal.status==='provisional' ? <p role="status">Présence enregistrée, en attente des autres participants.</p> :
            seal.open ? <Act event={seal.event} op="résonance" values={{sceau:q.sceau}} label="Confirmer ma présence"/> :
            <p>Vous ne pouvez pas confirmer votre présence pour le moment.</p>}
        </>}
        <p><a href={fieldDesk}>Revenir aux rencontres</a></p>
      </Panel>
    </Page>
  }
  if ('code' in q) {
    const read = await readProp(db, p, q.code)
    if (!read)
      return (
        <Page title="Lecture du support" room={rooms.saison}>
          <Panel>
            <p>Ce support est indisponible pour votre personnage.</p>
            <a href={season}>Revenir à la Saison mondaine</a>
          </Panel>
          <Scan />
        </Page>
      )
    const { card, prop, event } = read,
      me = await profile(db, p.person),
      cycle = await latestCycle(db)
    const paPrices = cycle?.trading ? await activityPointPrices(db, cycle.number) : null
    const price = await analysisAuraPrice(db), terms = price?.terms
    return (
      <Page title={card.title} room={rooms.saison} kicker={event.title}>
        <div className="gn-reading">
          <Panel title="Ma fiche de lecture">
            <p>{card.brief}</p>
            <p>
              Provenance · {card.source} · édition {prop.version}
            </p>
            {card.notes.map((x) => (
              <p key={x.skill}>
                <strong>
                  {skillName(x.skill)}
                  {x.transmitted ? ' · lecture transmise' : ''}
                </strong>{' '}
                · {x.note}
              </p>
            ))}
            {card.technique && me?.skills.includes(card.technique) && (
              <>
                <p>{card.question}</p>
                {card.reading?.result && <p>{card.reading.result}</p>}
                {price && !terms && <p>L’analyse approfondie sera accessible dès que le barème d’Aura sera en vigueur.</p>}
                {(!price || terms) && cycle?.trading &&
                  (!card.reading || ['retirée', 'écartée'].includes(card.reading.state)) && (
                    <Act
                      event={event.event}
                      view="atelier"
                      op="approfondir"
                      values={{ code: prop.code, cycle: cycle.number, ...(terms && { aura_version: terms.version, aura_points: terms.points }) }}
                      label={terms ? 'Réserver cette analyse' : paPrices ? `Réserver cette analyse · ${paPrices.analyse} PA` : 'Consacrer mon action à l’analyse'}
                    >
                      {terms && <Decision name="aura_accord" label={`Je réserve ${terms.points} points d’Aura pour le résultat de l’analyse.`} />}
                    </Act>
                  )}
                {cycle?.trading && card.reading?.state === 'engagée' && (
                  <Act
                    event={event.event}
                    view="atelier"
                    op="retirer-lecture"
                    values={{ code: prop.code, cycle: cycle.number, analyse: card.reading.id }}
                    label="Retirer ma demande d’analyse"
                  />
                )}
              </>
            )}
            {prop.shareable && me && card.notes.some((x) => me.skills.includes(x.skill)) && (
              <details className="record no-print">
                <summary>Confier une lecture par missive</summary>
                <Act
                  event={event.event}
                  view="atelier"
                  op="transmettre-note"
                  values={{ code: prop.code, version: prop.version }}
                  label="Transmettre cette lecture"
                >
                  <Select
                    name="competence"
                    label="Lecture à confier"
                    items={card.notes
                      .filter((x) => me.skills.includes(x.skill))
                      .map((x) => [x.skill, skillName(x.skill)])}
                    required
                  />
                  <Select
                    name="personne"
                    label="Destinataire inscrit au carnet"
                    items={options(
                      await rows(
                        db,
                        `SELECT p.id,p.name FROM pro_players p WHERE p.id<>$2 AND (p.account=$3 OR EXISTS(SELECT FROM gn_guest_options o JOIN social_guests g ON g.reception=o.event AND g.guest=o.account WHERE o.account=p.account AND o.event=$1 AND o.in_directory AND g.reply='accepté')) ORDER BY p.name`,
                        [event.event, me.id, event.host]
                      )
                    )}
                    required
                  />
                </Act>
              </details>
            )}
            {prop.level === 'C' && (
              <p>
                <a href="/jeu/professions?vue=chapitres">Consulter la garde au chapitre</a>
              </p>
            )}
            <div className="no-print actions">
              <PrintReading />
              <a href={eventUrl(event.event, 'atelier')}>Revenir aux indices</a>
            </div>
          </Panel>
        </div>
      </Page>
    )
  }
  if (!q.rencontre) {
    if (view === 'rendez-vous') return <RpAgendaPage a={a}/>
    if (view === 'nouvelle'&&!p.house)return <Page title="Préparer une rencontre"><Panel>La préparation nécessite une Maison reconnue. <a href={meetingsHome}>Participer à une rencontre</a></Panel></Page>
    if (view === 'nouvelle')
      return (
        <Page title="Préparer une rencontre" kicker="Saison mondaine" room={rooms.saison}>
          <p>
            <a href={season}>Retour au calendrier</a>
          </p>
          <Panel title="Mon carton">
            <Act op="nouvelle" label="Préparer le brouillon">
              <EventFields signers={await signatures(db, p)} />
            </Act>
          </Panel>
        </Page>
      )
    const current = await rows(
      db,
      `SELECT e.event,r.title,r.kind,r.starts_at FROM gn_events e JOIN social_receptions r ON r.id=e.event LEFT JOIN social_guests g ON g.reception=e.event AND g.guest=$1 WHERE (r.host=$1 OR g.reply IN ('accepté','invité','demande','attente')) AND e.state='publié' AND e.ends_at>now() ORDER BY r.starts_at`,
      [p.id]
    )
    return (
      <Page title="Mon carnet de rencontre" kicker="Saison mondaine" room={rooms.saison}>
        {await one(db,storyMembership,[a.id])&&<a href={cabinet}>Cabinet des Destinées</a>}
        <nav className="actions">
          <a href={meetingsHome}>Rencontres à venir</a>
          {p.house&&<a href={meetingsProposal}>Proposer une rencontre</a>}
          <a href={season}>Saison mondaine et invitations</a>
          {p.house&&<a href={fieldDesk + '?vue=nouvelle'}>Préparer un carnet de rencontre</a>}
        </nav>
        <Panel title="Mes rencontres et invitations">
          {current.length ? (
            <ul>
              {current.map((r) => (
                <li key={r.event}>
                  <a href={eventUrl(r.event)}>{r.title}</a> · {clock(r.starts_at)}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Les rencontres confirmées apparaîtront ici.</Empty>
          )}
        </Panel>
        <Scan />
      </Page>
    )
  }
  if (!uuid(q.rencontre)) notFound()
  const v = await eventAccess(db, p, q.rencontre)
  if (!v) notFound()
  const { e, admitted } = v,
    id = e.event,
    paper = view === 'papier',
    plates = view === 'planches'
  if (view==='kit-rp') {
    if (!v.host || !e.managed_rp || e.cancelled || !(await one(db,
      "SELECT 1 FROM rp_event_editions_v51 WHERE event=$1 AND state='published' AND kit_approved_at IS NOT NULL",[id]))) notFound()
    return <Page title="Kit de rencontre" kicker={e.title} room={rooms.saison}>
      <div className="actions no-print"><PrintReading/><a href={eventUrl(id)}>Retour à la rencontre</a></div>
      <Panel title={e.title}>
        <p>{formatLabel(e.kind)} · {clock(e.starts_at)} – {clock(e.ends_at)} · Référence {id}</p>
        <p>Avant la rencontre, annoncez les conditions d’accueil, les règles de consentement et les consignes adaptées au lieu et aux participants, y compris les mineurs accueillis physiquement.</p>
        <p>Pendant la rencontre, expliquez le signal STOP JEU et la possibilité de quitter une scène. Présentez le sceau sur place si la Régie en a remis un.</p>
        <p>Après la rencontre, signalez tout incident ou présence à régulariser à la Régie. L’organisateur assume les démarches et assurances applicables à sa rencontre.</p>
        <a href="/contact">Contacter l’organisation</a>
      </Panel>
      <Handouts v={v}/>
      <MeetingSeal a={a} event={id} canRequest={v.live && e.current}/>
    </Page>
  }
  if (
    !['accueil', 'programme', 'atelier', 'missions', 'papier', 'planches', 'papeterie'].includes(view) ||
    (view !== 'accueil' && !admitted) ||
    (plates && !v.power('atelier'))
  )
    notFound()
  const menu = [
    ['accueil', 'Aujourd’hui'],
    ...(admitted
      ? [
          ['programme', 'Programme et carnet'],
          ['atelier', 'Indices'],
          ['missions', 'Mes missions'],
        ]
      : []),
  ]
  return (
    <Page
      title={e.title}
      kicker={formatLabel(e.kind) + ' · ' + e.state}
      room={{ ...rooms.saison, arms: { id: e.host_house, name: e.house_name, image: e.image } }}
    >
      <a className="gn-back no-print" href={season}>
        Retour à la Saison mondaine
      </a>
      <Connection />
      {e.paused && admitted && (
        <p role="status" className="notice error">
          STOP JEU · rencontre suspendue. La reprise sera annoncée par la régie.
        </p>
      )}
      {!paper && !plates && view !== 'papeterie' && (
        <SectionTabs className="gn-tabs" level={3} label="Rubriques de la rencontre" current={view} items={menu.map(([key,label])=>({id:key,label,href:eventUrl(id,key)}))}/>
      )}
      {view==='accueil'&&<Handouts v={v}/>}
      {view === 'accueil' && <Today a={p} v={v} />}
      {view === 'programme' && <Programme a={p} v={v} />}
      {(view === 'atelier' || plates) && <Workshop a={p} v={v} paper={plates} />}
      {view === 'missions' && <Missions a={p} v={v} />}
      {view === 'papeterie' && <Stationery a={p} v={v} kind={q.feuille || 'visite'} />}
      {paper && (
        <>
          <div className="actions no-print">
            <PrintReading />
            <a href={eventUrl(id, 'programme')}>Retour au carnet</a>
          </div>
          <p>Carton personnel de {p.name}</p>
          <Invitation v={v} />
          <Programme a={p} v={v} paper />
        </>
      )}
      {admitted && !paper && !plates && view !== 'papeterie' && (
        <nav className="gn-links no-print" aria-label="Actes du personnage">
          <a href="/jeu/personnage">Mon personnage</a>
          <a href="/jeu/politique">Actes et votes</a>
          <a href="/jeu/professions">Comptoirs professionnels</a>
          {(await allowed(db, a, 'régie')) && <a href={fieldOffice + '?rencontre=' + id}>Régie</a>}
        </nav>
      )}
    </Page>
  )
}
