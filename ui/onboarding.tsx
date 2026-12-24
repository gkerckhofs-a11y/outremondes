import {actionQueue} from '../lib/nexus-actions'
import {actionPath} from '../lib/nexus-action-summary'
import {PendingActions} from './pending-actions'
import {earlyDraft} from '../lib/early-draft'
import {DraftSave} from './draft-save'
import {admission} from '../lib/house-membership'
import {ActivationCard,FinishSheet} from './activation'
import {houseLabel,missingFields} from '../lib/activation'
import { effectiveMandatesSql } from '../lib/house-mandates'
import { opening } from '../lib/prelaunch'
import { launchMode } from '../lib/feudal-v54'
import { castingOfficeKind } from '../lib/casting-reservations'
import { CanonicalInvitationPage, crownCastingPath, houseCastingPath } from './casting-reservations'
import { CopyLink } from './copy-link'
import { FamilyLinkPreview } from './family-link-preview'
import {performerBrief} from '../lib/dynasty-casting'
import { ownDeathRequest } from '../lib/aura-death'
import { publicFamily } from '../lib/community'
import { ActiveCharacter, ArchivedCharacter } from './character-dossier'
import { characterHref } from '../lib/character-routes'
import { member } from '../lib/politics'
import { houseRoom } from '../lib/court'
import { Armorial } from './armorial'
import { defaultArms, studioArms } from '../lib/armorial'
import { drawingsFor } from '../lib/armorial-server'
import { steps, WorldSelection, AllegianceCards } from './founding-steps'
import { activeChoice } from '../lib/reservations'
import { Plate } from './world-atlas'
import { rankLabel } from '../lib/identity'
import { IdentityFields, IdentityDetails } from './identity'
import { notFound, redirect } from 'next/navigation'
import { catalogue, skills } from '../lib/catalogue'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { seat, publicStates } from '../lib/recruit'
import { banRoles, beliefs, circleLabel, circles, getPerson } from '../lib/characters'
import { digest, origin } from '../lib/auth'
import {
  Form,
  Input,
  Area,
  Select,
  Btn,
  LinkBtn,
  Page,
  Panel,
  Empty,
  Portrait,
  type R,
  type Search,
} from './shared'
import { latestDeclaration } from '../lib/nobility'
import { situationNames, claimStates } from '../lib/nobility-labels'
import { ClaimEditor, PrivateNobility } from './nobility'
import { JobPicker } from './jobs'
function FirstSteps({draft,found,editing=false,waiting=false}:{draft:R;found:boolean;editing?:boolean;waiting?:boolean}){
  const missing=missingFields(draft.sheet)
  const job=catalogue.jobs.find(j=>j.id===draft.sheet.métier)
  const begun=draft.revision>1
  return <Panel title={!begun?'Bienvenue dans l’Imperium':missing.length?'Votre personnage prend forme':'Votre fiche est prête'}>
    <p>Vous pouvez créer et modifier votre personnage dès maintenant. <strong>Validez votre fiche pour commencer à jouer Sans Maison.</strong> Vous pourrez rencontrer les recruteurs et postuler auprès d’une Maison{found?' ou préparer une fondation tout en jouant':'. Les nouvelles fondations sont actuellement suspendues'}.</p>
    <ol><li>✓ Compte créé</li><li>{missing.length?'○':'✓'} Fiche complétée</li><li>○ Personnage activé</li><li>Facultatif : {waiting?'Réponse de la Maison attendue':'Rejoindre une Maison'}</li></ol>
    {editing && missing.length>0&&<details><summary>Champs à compléter ({missing.length})</summary><ul>{missing.map(x=><li key={x.label}><a href={'/personnage?etape='+x.step}>{x.label}</a></li>)}</ul></details>}
    {!editing&&<LinkBtn href={'/personnage?etape='+(missing[0]?.step??4)}>{begun?'Reprendre ma fiche':'Créer mon personnage'}</LinkBtn>}
    {editing&&<div className="actions"><LinkBtn href="/maisons">Découvrir les Maisons</LinkBtn>{found&&<LinkBtn quiet href="/fondation">Fonder ma Maison</LinkBtn>}<a href="/accueil">Mes candidatures</a></div>}
    {waiting&&<p>En attendant, enrichissez votre fiche, explorez <a href="/atlas">l’Atlas</a> ou consultez <a href="/bibliotheque">la bibliothèque</a>.</p>}
    {(draft.seeking||draft.sheet.nom&&job&&draft.sheet.présentation)&&<Form action="disponibilite" back={editing?'/personnage?etape=4':'/accueil'}>
      <p>{draft.seeking?'Les recruteurs voient':'Si vous le souhaitez, les recruteurs pourront voir'} uniquement votre nom de personnage, votre métier et votre présentation publique. Vos secrets restent privés.</p>
      <Btn quiet choice={draft.seeking?'non':'oui'}>{draft.seeking?'Retirer mon profil du recrutement':'Je recherche une Maison'}</Btn>
    </Form>}
  </Panel>
}
export async function Dashboard({ a }: { a: Actor }) {
  const db = pool(),
    p = await getPerson(db, a.id)
  if (p?.state === 'actif' && await member(db,a.id)) redirect('/jeu')
  const s = await seat(db, a.id)
  const joined=await admission(db,a.id)
  const draft=!s&&!p?await earlyDraft(db,a.id):null
  const applications = await rows(
    db,
    'SELECT x.*,h.name FROM applications x JOIN houses h ON h.id=x.house WHERE x.account=$1 ORDER BY x.created_at DESC',
    [a.id],
  )
  const access = await rows(db, `SELECT role,scope FROM ${effectiveMandatesSql} rights WHERE account=$1`, [a.id])
  const pending=await actionQueue(a.id,a.elevated)
  const room = s?.house ? await houseRoom(db, s.house) : undefined
  const gates=await opening(db)
  return (
    <Page
      room={room}
      title={p?.state==='actif'?(s?'Mon projet de Maison':'Trouver ma Maison'):'Votre entrée dans l’Imperium'}
      kicker={room ? houseLabel(room.name) : 'Premiers pas'}
    >
      {draft&&<FirstSteps draft={draft} found={gates.found} waiting={applications.some(x=>['envoyée','précision'].includes(x.state))}/>}
      {s&&<ActivationCard a={a}/>}
      {pending.length>0&&<PendingActions items={pending} compact/>}
      <a href="/jeu/casting">Les dynasties et mes candidatures</a>
      {!s&&p?.state==='actif'&&<Panel title="Personnage sans Maison"><p>Votre aventure a commencé. Vous pouvez jouer et rechercher une Maison à votre rythme.</p><div className="actions"><LinkBtn href="/jeu">Aujourd’hui</LinkBtn><LinkBtn href="/jeu/politique?vue=sans-maison">Salon des Sans Maison</LinkBtn></div><Form action="disponibilite" back="/accueil"><Btn quiet choice={p.seeking_house?'non':'oui'}>{p.seeking_house?'Retirer mon profil du recrutement':'Je recherche une Maison'}</Btn></Form></Panel>}
      {s ? (
        <Panel title={(await one(db, 'SELECT name FROM houses WHERE id=$1', [s.house]))?.name}>
          <p>
            {p?.state==='actif'&&!p.house?'Votre place dans le projet est confirmée. Vous restez Sans Maison et pouvez continuer à jouer jusqu’à la reconnaissance.':joined?'Vous êtes membre de cette Maison.':'Votre place est confirmée.'}
          </p>
          <div className="actions">
            {joined?<><LinkBtn href="/jeu/ma-maison">Accéder à ma Maison</LinkBtn><a href="/personnage">Ouvrir ma fiche</a></>:<><LinkBtn href="/personnage">Ouvrir ma fiche</LinkBtn><a href={'/fondation/'+s.house}>Consulter mon projet</a></>}
          </div>
          <details>
            <summary>Libérer ma place</summary>
            <p>
              Votre fiche et votre patrimoine sont conservés. Si vous êtes le fondateur, l’abandon libère aussi les
              compagnons du projet.
            </p>
            <Form action="quitter" back="/accueil">
              <Btn quiet>Confirmer le retrait</Btn>
            </Form>
          </details>
        </Panel>
      ) : (
        <div className="cols">
          <Panel title="Rejoindre une Maison">
            <p>Présentez votre candidature à une Maison qui recrute. Son accord vous rattache automatiquement. Si elle vous invite, vous restez libre d’accepter ou de décliner.</p>
            <LinkBtn href="/maisons">Voir les Maisons</LinkBtn>
          </Panel>
          {gates.found&&<Panel title="Fonder une Maison">
            <p>Réunissez au moins cinq compagnons sous votre propre bannière.</p>
            <LinkBtn href="/fondation" quiet>
              Préparer une fondation
            </LinkBtn>
          </Panel>}
        </div>
      )}
      {applications.length > 0 && (
        <Panel title="Mes candidatures et propositions">
          {applications.map((x) => (
            <div className="article" key={x.id} id={'candidature-'+x.id}>
              <b>{x.name}</b> · {x.state==='proposée'&&new Date(x.expires)<=new Date()?'offre expirée':x.state}
              {x.state==='proposée'&&<p>Réponse avant le {new Date(x.expires).toLocaleDateString('fr-BE')}.</p>}
              <p>{x.response}</p>
              {['envoyée', 'proposée', 'précision'].includes(x.state) && (x.state!=='proposée'||new Date(x.expires)>new Date()) && (
                <Form action="candidature" back="/accueil" values={{ id: x.id }}>
                  {x.state === 'précision' && <Area name="message" label="Votre précision" />}
                  <div className="actions">
                    {x.state === 'proposée' && <Btn choice="confirmer">Confirmer ma place</Btn>}
                    {x.state === 'précision' && <Btn choice="préciser">Envoyer la précision</Btn>}
                    <Btn choice="retirer" quiet>
                      {x.recruiter_offer?'Décliner':'Retirer'}
                    </Btn>
                    {!x.recruiter_offer&&<Btn choice="relancer" quiet>Relancer</Btn>}
                  </div>
                </Form>
              )}
            </div>
          ))}
        </Panel>
      )}
      <nav className="subnav">
        <a href={actionPath}>Actions en attente ({pending.length})</a>
        <a href="/jeu/notifications">Toutes les notifications</a>
        <a href="/aide">Demander de l’aide</a>
        {access.some((x) => ['recruter', 'hommage'].includes(x.role)) && (
          <a href="/recrutement">Recrutement et hommages</a>
        )}
        {access.some((x) =>
          ['régie', 'support', 'modération', 'comptes', 'éditer'].includes(x.role),
        ) && <a href="/regie">Régie</a>}
        {access.some((x) => x.role === 'héraut') && (
          <a href="/regie/noblesse">Mes dossiers de lignage</a>
        )}
        <a href="/compte">Mon compte</a>
      </nav>
    </Page>
  )
}
export async function Invitation({
  raw,
  a,
  created = false,
}: {
  raw: string
  a: Actor | null
  created?: boolean
}) {
  const key =
    raw === 'reprise' && a
      ? (await one(pool(), 'SELECT resume_digest FROM accounts WHERE id=$1', [a.id]))?.resume_digest
      : digest(raw)
  const x = await one(
    pool(),
    `SELECT h.name,h.id,i.used_by,i.revoked,i.expires,i.proposed_job,i.proposed_mandate,i.canonical_role,i.email,i.issuer,
       d.ref canonical_ref,EXISTS(SELECT 1 FROM titles t WHERE t.house=i.house AND t.person=d.person AND t.ended_at IS NULL) canonical_title_holder
     FROM invitations i JOIN houses h ON h.id=i.house
     LEFT JOIN dynasty_roles d ON d.candidate=i.canonical_role WHERE i.digest=$1`,
    [key],
  )
  if (!x || x.used_by || x.revoked || new Date(x.expires) <= new Date())
    return (
      <Page title="Invitation indisponible">
        <p>Demandez une nouvelle invitation à la personne qui vous accueille.</p>
        <a href="/accueil">Mon parcours</a>
      </Page>
    )
  const path = '/invitation/' + raw
  if(x.canonical_role) {
    if(created && a && a.id===x.issuer) {
      const back = await allowed(pool(),a,'régie')
        ? (castingOfficeKind(x.canonical_ref,x.canonical_title_holder)==='maison' ? '/regie/casting' : crownCastingPath)
        : houseCastingPath
      return <Page title="Votre lien de casting" kicker="Invitation nominative">
        <Panel><label>Lien à partager<input style={{width:'100%'}} readOnly value={origin()+path}/></label>
          <CopyLink href={origin()+path}/>
          <p>Transmets le lien uniquement à son destinataire. Il expire dans les sept jours suivant sa création.</p>
          <a href={back}>Retour au casting</a>
        </Panel></Page>
    }
    if(a && await one(pool(),'SELECT 1 FROM accounts WHERE id=$1 AND email=$2 AND verified',[a.id,x.email]))
      return <CanonicalInvitationPage a={a}/>
    return <Page title="Invitation de casting" kicker="Outreciel"><Panel>
      <p>Utilise l’adresse qui a reçu cette invitation. Après la vérification de ton compte, accepte ton personnage depuis l’accueil. Sa Maison est déjà choisie.</p>
      <div className="actions"><LinkBtn href={'/inscription?suite='+encodeURIComponent(path)}>Créer mon compte</LinkBtn>
        <LinkBtn href={'/connexion?suite='+encodeURIComponent(path)} quiet>Se connecter</LinkBtn></div>
    </Panel></Page>
  }
  return (
    <Page
      title={created ? 'Votre lien d’invitation' : 'Invitation de la Maison ' + x.name}
      kicker="Accueil personnel"
    >
      <Panel>
        {(x.proposed_job||x.proposed_mandate)&&<p>Proposition d’accueil : {catalogue.jobs.find(j=>j.id===x.proposed_job)?.name||''}{x.proposed_mandate?' · Mandat '+x.proposed_mandate:''}. Le mandat reste soumis à la validité de l’invitation et aux règles du métier.</p>}
        {created ? (
          <>
            <p>
              Transmettez ce lien individuel au compagnon invité. Il expire le{' '}
              {new Date(x.expires).toLocaleDateString('fr-BE')}.
            </p>
            <label>
              Lien à partager
              <input style={{ width: '100%' }} readOnly value={origin() + path} />
            </label>
            <a href="/accueil">Retour à mon espace</a>
          </>
        ) : a ? (
          <Form action="rejoindre" values={{ jeton: raw }} back={path}>
            <p>Vous pouvez confirmer librement votre place dans la Maison {x.name}.</p>
            <Btn>Accepter l’invitation</Btn>
          </Form>
        ) : (
          <div className="actions">
            <LinkBtn href={'/inscription?suite=' + encodeURIComponent(path)}>
              Créer mon compte
            </LinkBtn>
            <LinkBtn href={'/connexion?suite=' + encodeURIComponent(path)} quiet>
              Se connecter
            </LinkBtn>
          </div>
        )}
      </Panel>
    </Page>
  )
}
function HouseFields({ h }: { h?: R }) {
  const arms = studioArms(h?.composition ?? defaultArms)
  return (
    <>
      <Input label="Nom de la Maison" name="nom" max={64} value={h?.name} required />
      <Input label="Devise" name="devise" max={160} value={h?.motto} required />
      <Input label="Couleurs de la Maison" name="couleurs" value={h?.colors} required />
      <Area label="Description des armes" name="armes" value={h?.arms} required />
      <Area label="Présentation de la Maison" name="présentation" value={h?.description} required />
      <Armorial initial={arms} initialDrawings={drawingsFor(arms)} />
    </>
  )
}
function Allegiance({ h }: { h?: R }) {
  return (
    <Select
      name="suzerain"
      label="Maison ducale protectrice"
      items={catalogue.houses.map((h) => [h.id, h.name])}
      value={h?.overlord}
      required
    />
  )
}
export async function Foundation({
  id,
  a,
  requested,
  q = {},
}: {
  id?: string
  a: Actor
  requested?: string
  q?: Search
}) {
  const db = pool(),
    s = await seat(db, a.id)
  if(!id&&!s&&!(await opening(db)).found) return <Page title="Campagne fondatrice"><Panel><p>Les nouvelles fondations sont suspendues. Les projets déjà engagés restent accessibles.</p><LinkBtn href="/maisons">Voir les Maisons</LinkBtn></Panel></Page>
  if (!id && s) {
    const mine = await one(db, 'SELECT founder FROM houses WHERE id=$1', [s.house])
    if (mine?.founder === a.id) redirect('/fondation/' + s.house)
    return (
      <Page title="Votre Maison">
        <p>Vous occupez déjà une place dans une Maison.</p>
        <LinkBtn href="/accueil">Mon parcours</LinkBtn>
      </Page>
    )
  }
  if (!id)
    return (
      <Page title="Fonder une Maison" kicker="Le premier hommage">
        <div className="foundation-editor">
          <Panel>
            <Form back="/fondation" action="fondation">
              <p className="eyebrow">Étape 1 sur 6 · Allégeance</p>
              <AllegianceCards />
              <Allegiance />
              <Btn>Ouvrir le projet de Maison</Btn>
            </Form>
          </Panel>
        </div>
      </Page>
    )
  const h = await one(
    db,
    'SELECT h.*,d.composition,d.lineage,d.branch,d.origins,d.pending_image FROM houses h LEFT JOIN founding_designs d ON d.house=h.id WHERE h.id=$1',
    [id],
  )
  if (!h) notFound()
  if (publicStates.includes(h.state)) {
    const title = await one(db, 'SELECT id,name FROM fiefs WHERE ancestral=$1', [id])
    if (s?.house === h.id && !title && h.founder === a.id)
      return (
        <Page title={h.name} kicker="Accueil protégé">
          <WorldSelection h={h} lead q={q} />
          <LinkBtn href="/jeu">Revenir à mon agenda</LinkBtn>
        </Page>
      )
    return (
      <Page title={'Maison ' + h.name}>
        {s?.house === h.id && title && (
          <Panel title="Votre domaine ancestral">
            <p>
              Votre Maison est investie sur <a href={'/atlas/' + title.id}>{title.name}</a>.
            </p>
          </Panel>
        )}
        {h.listed && <LinkBtn href={'/maisons/' + h.id}>Ouvrir la fiche de Maison</LinkBtn>}
        {s?.house === h.id && (
          <LinkBtn href="/jeu/ma-maison">Ouvrir le palais de ma Maison</LinkBtn>
        )}
      </Page>
    )
  }
  if (s?.house !== id && !(await allowed(db, a, 'régie'))) notFound()
  const lead = h.founder === a.id,
    back = '/fondation/' + h.id
  const members = await rows(
    db,
    "SELECT s.account,s.agreement,a.alias,public_rp_identity(p.sheet)->>'formeAdresse' address,(a.verified AND NOT a.suspended AND (a.kind='player' OR (a.kind='test' AND (SELECT kind FROM campaign)='test'))) admissible,p.state,p.sheet->>'nom' nom FROM seats s JOIN accounts a ON a.id=s.account LEFT JOIN people p ON p.account=s.account WHERE s.house=$1 ORDER BY s.confirmed_at",
    [id],
  )
  const hom = await one(db, 'SELECT * FROM homages WHERE house=$1 ORDER BY version DESC LIMIT 1', [
    id,
  ])
  const claimants = lead
    ? await rows(
        db,
        `SELECT p.id,p.sheet->>'nom' nom FROM people p JOIN LATERAL (SELECT * FROM lineage_declarations WHERE person=p.id ORDER BY revision DESC LIMIT 1) d ON true WHERE (p.state='approuvé' AND p.house=$1 OR EXISTS(SELECT FROM independent_players i JOIN seats s ON s.account=i.account WHERE i.id=p.id AND s.house=$1)) AND d.lineage=$1 AND d.situation='LINEAGE' AND d.consent AND d.status='PENDING' ORDER BY nom`,
        [id],
      )
    : []
  const invites = lead
    ? await rows(
        db,
        'SELECT id,expires,revoked,used_by FROM invitations WHERE house=$1 ORDER BY expires DESC',
        [id],
      )
    : []
  const draw = await activeChoice(db, id),
    waiting = await one(db, 'SELECT protected FROM welcome_waitlist WHERE house=$1', [id])
  const places = await one(db, 'SELECT * FROM founding_places WHERE house=$1', [id])
  const suggested = draw?.status === 'active' || waiting?.protected ? (h.motto ? 4 : 3) : 2
  const step = Math.max(1, Math.min(6, Number(requested) || suggested))
  const names = steps
  const stepUrl = (n: number) => back + '?etape=' + n
  return (
    <Page
      title={h.name === 'Projet ' + h.id ? 'Fonder une Maison' : h.name}
      kicker="Fondation"
      intro={'État du dossier · ' + h.state + (h.reason ? ' · ' + h.reason : '')}
    >
      <nav className="subnav steps" aria-label="Étapes de fondation">
        {names.map((n, i) => (
          <a key={n} aria-current={step === i + 1 ? 'step' : undefined} href={stepUrl(i + 1)}>
            {i + 1}. {n}
          </a>
        ))}
      </nav>
      {step >= 4 && draw && (
        <aside className="founding-context">
          {draw.record?.image && <Plate id={draw.fief} alt={draw.record.alt} />}
          <div>
            <strong>{draw.name}</strong>
            <p>{draw.system_name} · Monde fondateur</p>
          </div>
        </aside>
      )}
      {step === 2 && <WorldSelection h={h} lead={lead} q={q} />}
      {step === 3 && draw && (
        <Panel title={'Monde fondateur · ' + draw.name}>
          {draw.record && (
            <div className="atlas-spread">
              {draw.record.image && <Plate id={draw.fief} alt={draw.record.alt} />}
              <div>
                <p>{draw.record.custom}</p>
                <p>{draw.record.dress}</p>
                <p>
                  Suggestions libres · {draw.record.palette?.join(', ')} ·{' '}
                  {draw.record.figures?.join(', ')}
                </p>
                {draw.record.image && (
                  <a href={'/atlas/' + draw.fief}>Consulter la fiche du monde</a>
                )}
              </div>
            </div>
          )}
        </Panel>
      )}
      {[1, 3, 4].includes(step) && (
        <Panel title={names[step - 1]}>
          {lead && ['projet', 'correction', 'refusé'].includes(h.state) ? (
            step !== 1 && draw?.status !== 'active' && !waiting?.protected ? (
              <a href={stepUrl(2)}>Choisir le monde fondateur</a>
            ) : (
              <Form
                action="étape-fondation"
                back={stepUrl(step)}
                values={{ maison: id, revision: h.revision, étape: step }}
              >
                {step === 1 ? (
                  <>
                    <AllegianceCards />
                    <Allegiance h={h} />
                  </>
                ) : step === 3 ? (
                  <HouseFields h={{ ...h, name: h.name === 'Projet ' + h.id ? '' : h.name }} />
                ) : (
                  <>
                    <Input
                      name="lignage"
                      label="Nom de famille ou de lignage"
                      value={h.lineage || h.name}
                    />
                    <Input name="branche" label="Branche éventuelle" value={h.branch} />
                    <Area name="origines" label="Histoire des origines" value={h.origins} />
                    <Input name="capitale" label="Capitale projetée" value={places?.capital} />
                    <Input name="palais" label="Palais projeté" value={places?.palace} />
                    <a href="/personnage?etape=2">
                      Proposer des liens dans le registre généalogique
                    </a>
                  </>
                )}
                <Btn>Enregistrer et continuer</Btn>
              </Form>
            )
          ) : (
            <p>{step === 1 ? h.overlord : step === 3 ? h.description : h.origins}</p>
          )}
          {step === 3 && lead && (draw?.status === 'active' || waiting?.protected) && (
            <>
              <ImageForm back={stepUrl(3)} house={id} />
              {h.pending_image && <p>Blason importé en attente de relecture.</p>}
            </>
          )}
        </Panel>
      )}
      {step === 5 && (
        <p>
          Monde du projet ·{' '}
          {draw?.name || (waiting?.protected ? 'Accueil protégé accepté' : 'Choix à confirmer')}
        </p>
      )}
      <div className="cols">
        {step === 5 && (
          <Panel title="Les compagnons">
            <p>
              <strong>
                {members.filter((m) => m.admissible && m.agreement === h.terms_revision).length} / 6
              </strong>{' '}
              personnes confirmées au minimum.
            </p>
            {members.map((m) => (
              <p key={m.account}>
                {m.nom || m.alias} · {m.state}
                {m.agreement !== h.terms_revision ? ' · à reconfirmer' : ''}
                {m.account === h.founder
                  ? ' · À la fondation de la Maison · Titre proposé : ' +
                    rankLabel('LORD', m.address)
                  : ''}
              </p>
            ))}
            <a href="/personnage">Préparer mon personnage</a>
            {s && s.agreement !== h.terms_revision && (
              <Form
                action="reconfirmer"
                back={back}
                values={{ maison: id, termes: h.terms_revision }}
              >
                <p>Le suzerain ou les clauses ont changé. Relisez l’hommage de cette page.</p>
                <Btn>Reconfirmer ma place</Btn>
              </Form>
            )}
            {lead && (
              <>
                <hr />
                <Form action="inviter" back={stepUrl(5)} values={{ maison: id }}>
                  <Input
                    name="email"
                    type="email"
                    label="Réserver le lien à une adresse (facultatif)"
                  />
                  <Btn>Créer une invitation individuelle</Btn>
                </Form>
                {invites
                  .filter((i) => !i.revoked && !i.used_by && new Date(i.expires) > new Date())
                  .map((i) => (
                    <Form
                      key={i.id}
                      action="inviter"
                      back={back}
                      values={{ maison: id, révoquer: i.id }}
                    >
                      <Btn quiet>Révoquer le lien {i.id.slice(0, 6)}</Btn>
                    </Form>
                  ))}
              </>
            )}
          </Panel>
        )}
        {step === 6 && (
          <Panel title="L’hommage ducal">
            {hom ? (
              <>
                <p>
                  Version {hom.version} · {hom.decision}
                </p>
                <p className="prose">{hom.clauses}</p>
                {hom.reason && <p>{hom.reason}</p>}
              </>
            ) : (
              <Empty>Aucun hommage proposé.</Empty>
            )}
            {lead && (
              <Form
                action="hommage"
                back={stepUrl(6)}
                values={{ maison: id, revision: h.revision }}
              >
                <Area
                  name="clauses"
                  label="Protection, obligations, durée et révision"
                  value={hom?.clauses}
                  required
                />
                <Btn choice="proposer">Proposer cette version</Btn>
              </Form>
            )}
          </Panel>
        )}
      </div>
      {step === 6 && (
        <Panel title="Premier fief">
          <p>
            {draw
              ? 'Monde choisi · ' + draw.name
              : waiting?.protected
                ? 'Accueil protégé accepté.'
                : 'Le choix du monde doit être confirmé.'}
          </p>
          <p>
            En cas d’accueil protégé, la Régie vise à vous attribuer un premier fief en deux cycles au plus.
          </p>
        </Panel>
      )}
      {step === 6 && !lead && (
        <Panel title="Investiture">
          <p>{h.state}</p>
        </Panel>
      )}
      {step === 6 && lead && (
        <>
          <Panel title="Présenter la Maison à la régie">
            <Form
              action="soumettre-maison"
              back={stepUrl(6)}
              values={{ maison: id, revision: h.revision }}
            >
              <fieldset>
                <legend>Personnages inclus dans l’acte</legend>
                {members.map((m) => (
                  <label className="check" key={m.account}>
                    <input
                      type="checkbox"
                      name="membres"
                      value={m.account}
                      defaultChecked={
                        ['approuvé','actif'].includes(m.state) && m.admissible && m.agreement === h.terms_revision
                      }
                      disabled={
                        !['approuvé','actif'].includes(m.state) || !m.admissible || m.agreement !== h.terms_revision
                      }
                    />
                    {m.nom || m.alias} · {m.state}
                  </label>
                ))}
              </fieldset>
              <Input
                name="nomLignage"
                label="Nom du lignage fondateur"
                value={h.lineage || h.name}
                max={100}
                required
              />
              <fieldset>
                <legend>Membres nobles proposés pour le lignage initial</legend>
                <p>
                  Cochez chaque demande à inclure dans l’acte avec l’accord de la personne concernée.
                  Vous pouvez laisser la liste vide.
                </p>
                {claimants.map((m) => (
                  <label className="check" key={m.id}>
                    <input type="checkbox" name="nobles" value={m.id} />
                    {m.nom}
                  </label>
                ))}
              </fieldset>
              <Btn>Soumettre le dossier</Btn>
            </Form>
          </Panel>
          <DirectoryForm h={h} back={back} />
          <a href="/recrutement">Traiter les candidatures au projet</a>
        </>
      )}
    </Page>
  )
}
export function DirectoryForm({ h, back }: { h: R; back: string }) {
  return (
    <details className="record">
      <summary>Publication et recrutement de la Maison</summary>
      <Form action="annuaire" back={back} values={{ maison: h.id }}>
        <label className="check">
          <input type="checkbox" name="visible" value="oui" defaultChecked={h.listed} />
          Publier la Maison dans l’annuaire.
        </label>
        <label className="check">
          <input type="checkbox" name="ouvert" value="oui" defaultChecked={h.open} />
          Ouvrir les candidatures.
        </label>
        <Input name="langue" label="Langue des échanges" value={h.preferences.langue} />
        <Input name="orientation" label="Style de la Maison" value={h.preferences.orientation} />
        <Input name="métiers" label="Métiers recherchés" value={h.preferences.métiers} />
        <label className="check">
          <input
            type="checkbox"
            name="débutants"
            value="oui"
            defaultChecked={h.preferences.débutants}
          />
          Accueil des débutants
        </label>
        <label className="check">
          <input
            type="checkbox"
            name="rencontres"
            value="oui"
            defaultChecked={h.preferences.rencontres}
          />
          Notre Maison propose des rencontres facultatives sur place.
        </label>
        <Btn>Enregistrer les préférences</Btn>
      </Form>
    </details>
  )
}
export function ImageForm({ back, house }: { back: string; house?: string }) {
  return (
    <Form action="image" back={back} multipart values={house ? { maison: house } : {}}>
      <label>
        {house ? 'Blason' : 'Portrait'} (JPEG, PNG ou WebP, 5 Mo maximum)
        <input type="file" name="image" accept="image/jpeg,image/png,image/webp" required />
      </label>
      {house && (
        <label>
          <input type="checkbox" name="droits" value="oui" required />
          Je dispose des droits de diffusion de ce blason original et respecte les armes historiques
          réservées.
        </label>
      )}
      <Btn quiet>Enregistrer l’image</Btn>
    </Form>
  )
}
export async function Character({ a, q }: { a: Actor; q: Search }) {
  const db = pool(),
    p = await getPerson(db, a.id) ?? await earlyDraft(db,a.id),
    s = await seat(db, a.id)
  if (p?.state === 'historique' && (await ownDeathRequest(db, a, p.id))?.state === 'recognized')
    return ArchivedCharacter({a,p,q})
  const cast=await performerBrief(db,a.id)
  if(cast && (!s||!p))return <Page title={cast.name} kicker="Mon personnage"><Panel title="Mon rôle"><a href={'/personnages/'+cast.person}>Consulter ma fiche de dynastie</a><p><a href="/jeu/casting">Mon dossier confidentiel</a></p></Panel></Page>
  if (!p || (!p.early && !s && !(p.state==='actif' && !p.house && await launchMode(db)!=='legacy')))
    return (
      <Page title="Créer mon personnage">
        <Panel>
          <p>Confirmez d’abord votre place dans une Maison ou un projet de fondation.</p>
          <LinkBtn href="/accueil">Choisir ma Maison</LinkBtn>
        </Panel>
      </Page>
    )
  const sh = p.sheet,
    step = Math.max(1, Math.min(4, parseInt(q.etape) || (missingFields(sh)[0]?.step ?? 4))),
    labels = ['Identité', 'Histoire et famille', 'Métier et rumeurs', 'Relecture']
  const declaration = !p.early && step === 4 ? await latestDeclaration(db, p.id) : null
  if (p.state === 'actif') return <ActiveCharacter a={a} p={p} q={q}
    nobility={<PrivateNobility person={p.id} home={p.house??s?.house} edit={Boolean(p.house||s?.house)}/>}
    family={<FamilyForms a={a} p={p}/>}
    edit={<Panel title="Modifier mon identité">
            <Form action="fiche" back={characterHref('identite','modifier')} values={{ revision: p.revision, modifierPublication: 'oui' }}>
              <Input label="Nom du personnage" name="nom" value={sh.nom} required max={80} />
              <p>Inscrivez uniquement le nom du personnage. Son titre apparaîtra séparément.</p>
              <Input name="naissance" label="Année de naissance du personnage (facultative)" value={sh.naissance} />
              <Input name="décès" label="Année du décès du personnage (le cas échéant)" value={sh.décès} />
              <Select
                name="vie"
                label="Statut du personnage"
                value={sh.vie || (sh.décès ? 'décédé' : '')}
                empty="Choisir un statut"
                items={[['vivant', 'En vie'], ['décédé', 'Décédé']]}
              />
              <Area name="présentation" label="Présentation publique" value={sh.présentation} />
              <details className="record">
                <summary>Genre, pronoms et affichage du titre</summary>
                <IdentityFields sheet={sh} />
              </details>
              <label className="check">
                <input
                  type="checkbox"
                  name="publication"
                  value="oui"
                  defaultChecked={p.published}
                />
                Autoriser la publication de ma fiche de personnage.
              </label>
              <div className="actions"><Btn>Enregistrer</Btn><a href={characterHref('identite')}>Annuler</a></div>
            </Form>
            <ImageForm back={characterHref('identite','modifier')} />
          </Panel>}
  />
  const modern=await launchMode(db)!=='legacy'
  if (!['brouillon', 'correction', 'refusé'].includes(p.state))
    return (
      <Page title={sh.nom || 'Mon personnage'} kicker="Fiche en cours">
        <Panel>
          <p>
            État de votre fiche · <b>{p.state}</b>.
          </p>
          <p>
            {p.state === 'approuvé'
              ? 'Votre personnage rejoindra sa Maison dès qu’elle sera reconnue.'
              : p.state==='soumis' && modern ? 'Votre fiche est prête. Confirmez-la pour poursuivre votre entrée en jeu.' : 'La régie examine la version soumise.'}
          </p>
          {p.state==='soumis'&&modern&&<Form action="fiche-reprendre-v54" back="/personnage"><Btn>Valider définitivement mon personnage</Btn></Form>}
          <a href="/accueil">Retrouver mon parcours</a>
        </Panel>
        <PrivateNobility person={p.id} home={p.house} edit />
        <FamilyForms a={a} p={p} />
      </Page>
    )
  const home=await one(db,`SELECT h.name,h.state,EXISTS(SELECT FROM applications x WHERE x.house=h.id AND x.account=$1 AND x.state='acceptée') accepted FROM houses h WHERE h.id=$2`,[a.id,p.house])
  return (
    <Page title="Créer mon personnage" kicker={'Étape ' + step + ' sur 4'}>
      {p.early?step===4?<FirstSteps draft={p} found={(await opening(db)).found} editing/>:
        <p className="notice">Votre fiche reste modifiable. Validez-la pour commencer votre aventure. <a href="/accueil">Mon parcours</a></p>:<FinishSheet sheet={sh} house={home?.accepted?home.name:undefined} modern={modern} recognized={publicStates.includes(home?.state)} step={step}/>}
      <nav className="subnav">
        {labels.map((l, i) => (
          <a
            aria-current={i + 1 === step ? 'step' : undefined}
            key={l}
            href={'/personnage?etape=' + (i + 1)}
          >
            {i + 1}. {l}
          </a>
        ))}
      </nav>
      <div className="narrow">
        <Panel title={labels[step - 1]} id="etape-fiche">
          {p.review && <p className="notice">{p.review}</p>}
          <Form
            action="fiche"
            back={'/personnage?etape=' + step}
            values={{ revision: p.revision, étape: step }}
          >
            {step < 4 && <DraftSave key={p.id+'-'+step+'-'+p.revision} step={step}/>}
            {step === 1 ? (
              <>
                <Input
                  label="Année de naissance du personnage (facultative)"
                  name="naissance"
                  value={sh.naissance}
                />
                <Input name="décès" label="Année du décès du personnage (le cas échéant)" value={sh.décès} />
                <Select
                  name="vie"
                  label="Statut du personnage"
                  value={sh.vie || (sh.décès ? 'décédé' : '')}
                  empty="Choisir un statut"
                  items={[['vivant', 'En vie'], ['décédé', 'Décédé']]}
                />
                <Input label="Nom du personnage" name="nom" value={sh.nom} />
                <Input
                  label="Monde d’origine"
                  name="origine"
                  value={sh.origine}
                  placeholder="Un monde de l’Atlas ou une origine à examiner"
                />
                <IdentityFields sheet={sh} />
                <Area label="Présentation publique" name="présentation" value={sh.présentation} />
                <Select
                  name="portrait"
                  label="Portrait (facultatif)"
                  value={sh.portrait}
                  empty="Sans portrait"
                  items={[
                    ['duc', 'Portrait de cour'],
                    ['chevalier', 'Portrait de chevalier'],
                    ['emissaires', 'Émissaires de Sereïm'],
                    ...(sh.portrait?.length === 36
                      ? [[sh.portrait, 'Mon portrait importé'] as [string, string]]
                      : []),
                  ]}
                />
              </>
            ) : step === 2 ? (
              <>
                <Select
                  name="croyance"
                  label="Croyance (facultative)"
                  items={beliefs}
                  value={sh.croyance}
                />
                {!p.early&&<ClaimEditor person={p.id} home={p.house} />}
                <details className="record"><summary>Besoin d’inspiration pour votre histoire ?</summary>
                  <p>Qui vous a ouvert les portes de la Maison ? Que lui devez-vous encore ? Donnez à votre personnage une raison de solliciter un autre joueur.</p>
                  <p>« Mon frère a disparu lors d’une traversée. Je cherche un Passeur qui accepterait de rouvrir le registre des départs. »</p>
                </details>
                <Area label="Histoire du personnage · privée" name="histoire" value={sh.histoire} />
                <Area label="Ambition · privée" name="ambition" value={sh.ambition} />
                <Area
                  label="Prétention particulière à examiner (facultative)"
                  name="prétention"
                  value={sh.prétention}
                />
              </>
            ) : step === 3 ? (
              <>
                <JobPicker
                  jobs={catalogue.jobs}
                  skills={catalogue.skills}
                  job={sh.métier}
                  extra={sh.complément}
                />
                <Select
                  label="Fonction de ban souhaitée (facultative)"
                  name="ban"
                  value={sh.ban}
                  items={banRoles}
                  empty="Aucune fonction de ban"
                />
                {[
                  'Une rumeur favorable',
                  'Une rumeur ambiguë',
                  'Une rumeur qui pourrait provoquer une rencontre',
                ].map((l, i) => (
                  <fieldset key={l}>
                    <legend>{l}</legend>
                    <Area
                      label="Texte de la rumeur"
                      name={'rumeur' + (i + 1)}
                      value={sh['rumeur' + (i + 1)]}
                    />
                    <Select
                      name={'cercle' + (i + 1)}
                      label="Diffusion proposée après validation"
                      items={circles.map(value => [value, circleLabel(value)])}
                      value={sh['cercle' + (i + 1)] || 'Régie'}
                    />
                  </fieldset>
                ))}
              </>
            ) : (
              <>
                {!p.early&&<><h3>Ma déclaration de situation</h3>
                <p>
                  {declaration
                    ? (situationNames[declaration.situation as keyof typeof situationNames] ||
                        'Ancienne prétention') +
                      ' · ' +
                      claimStates[declaration.status]
                    : 'Suite par défaut'}
                </p>
                <a href="/personnage?etape=2">Revoir ma déclaration privée</a></>}
                <h3>Aperçu de la fiche publique</h3>
                {!p.early&&<label className="check">
                  <input
                    type="checkbox"
                    name="publication"
                    value="oui"
                    defaultChecked={p.published}
                  />
                  Autoriser la publication de ma fiche de personnage à l’activation, si ma Maison figure dans
                  l’annuaire.
                </label>}
                <Portrait id={sh.portrait} name={sh.nom} />
                <p>
                  <b>{sh.nom}</b> · {sh.origine} ·{' '}
                  {catalogue.jobs.find((j) => j.id === sh.métier)?.name}
                </p>
                <p>{sh.présentation}</p>
                <IdentityDetails identity={p.public_identity} />
                <details>
                  <summary>Contenu privé transmis à la régie</summary>
                  <p>{sh.histoire}</p>
                  <p>{sh.ambition}</p>
                  {[1, 2, 3].map((i) => (
                    <p key={i}>
                      {sh['rumeur' + i]} · {circleLabel(sh['cercle' + i])}
                    </p>
                  ))}
                </details>
                <p>
                  Compétence complémentaire ·{' '}
                  {skills.get(sh.complément)?.name || 'à choisir'}.
                </p>
              </>
            )}
            <div className="actions">
              {step < 4 ? (
                <Btn choice="suivant">Enregistrer et continuer</Btn>
              ) : (
                missingFields(sh).length?<a className="button" href={'/personnage?etape='+missingFields(sh)[0].step}>Compléter les champs manquants</a>:
                p.early&&!modern?<LinkBtn href="/accueil">Choisir ma Maison</LinkBtn>:<Btn choice="soumettre">{modern?'Valider définitivement mon personnage':'Soumettre à la régie'}</Btn>
              )}
              <Btn quiet choice="enregistrer">
                Enregistrer le brouillon
              </Btn>
            </div>
          </Form>
        </Panel>
        {step === 1 && (
          <Panel title="Importer mon portrait">
            <ImageForm back="/personnage" />
          </Panel>
        )}
        {!p.early && step === 2 && <FamilyForms a={a} p={p} />}
      </div>
    </Page>
  )
}
async function FamilyForms({ a, p }: { a: Actor; p: R }) {
  const back=p.state==='actif'?characterHref('lignage'):'/personnage?etape=2'
  const db = pool(),
    others = await rows(
      db,
      `SELECT p.id,coalesce(nullif(p.sheet->>'nom',''),a.alias) nom FROM people p LEFT JOIN accounts a ON p.account=a.id
    WHERE p.id<>$1 AND (p.house=$2 OR (p.published AND p.state IN ('actif','historique') AND EXISTS(SELECT 1 FROM houses h WHERE h.id=p.house AND h.listed))) ORDER BY nom`,
      [p.id, p.house],
    )
  const links = await rows(
    db,
    `SELECT f.*,coalesce(c.version,1) version,coalesce(pa.sheet->>'nom','Compagnon') nom_a,coalesce(pb.sheet->>'nom','Compagnon') nom_b FROM family f LEFT JOIN family_cases c ON c.link=f.id JOIN people pa ON f.a=pa.id JOIN people pb ON f.b=pb.id WHERE f.a=$1 OR f.b=$1`,
    [p.id],
  )
  const visible = p.state === 'actif' ? await publicFamily(db, p.id, true, true) : []
  const recognizedParents = new Set(visible.filter(l => l.b===p.id && ['filiation','adoption'].includes(l.kind)).map(l=>l.a))
  const siblings = new Map(visible.filter(l=>l.b!==p.id && recognizedParents.has(l.a) &&
    ['filiation','adoption'].includes(l.kind)).map(l=>[l.b,l.nom_b]))
  return (
    <Panel title="Famille et lignage">
      {p.state === 'actif' && <FamilyCircle person={p} links={links} siblings={siblings}/>}
      <nav className="actions">{p.state === 'actif' && <a href="/jeu/ma-maison/lignage">Lignage de ma Maison</a>}
        <a href="/jeu/registre">Ouvrir le registre généalogique impérial</a>
        <a href="/jeu/lignages">Explorer l’Atelier des lignages</a></nav>
      <p>
        Un lien familial suppose l’accord de chacun. Vous pouvez poursuivre la fondation
        sans attendre les réponses.
      </p>
      {others.length > 0 && (
        <Form action="famille" back={back} values={{ choix: 'proposer' }}>
          <FamilyLinkPreview name={p.sheet.nom || 'Votre personnage'}
            people={others.map(other=>({id:other.id,name:other.nom}))}/>
          <Input name="branche" label="Branche cadette éventuelle" />
          <Area name="source" label="Origine du lien ou pièce de référence (facultative)" max={800}/>
          <details className="record"><summary>Date et transmission du nom pour une union</summary>
            <Input name="annee" label="Année du mariage (si connue)"/>
            <Input name="transmission" label="Nom transmis (facultatif)" max={100}/>
            <Area name="motifTransmission" label="Motif de la transmission" max={800}/>
          </details>
          <label>
            <input type="checkbox" name="secret" value="oui" /> Garder le lien confidentiel après
            reconnaissance
          </label>
          <Btn>Proposer le lien</Btn>
        </Form>
      )}
      {links.map((l) => (
        <div key={l.id} className="article">
          <p>
            {l.nom_a} · {l.kind} · {l.nom_b} ({l.state})
          </p>
          {['proposé', 'consenti'].includes(l.state) && (
            <Form
              action="famille"
              back={back}
              values={{ id: l.id, version: l.version }}
            >
              <div className="actions">
                {l.proposed_by !== a.id && <Btn choice="accepter">Accepter</Btn>}
                <Btn choice="refuser" quiet>
                  Refuser ou retirer
                </Btn>
              </div>
            </Form>
          )}
        </div>
      ))}
    </Panel>
  )
}

function FamilyCircle({ person, links, siblings }: { person: R; links: R[]; siblings: Map<string,string> }) {
  const groups = [
    { label: 'Parents', personFirst: false, kinds: ['filiation','adoption'] },
    { label: 'Unions et concubinages', personFirst: undefined, kinds: ['union','concubinage'] },
    { label: 'Enfants', personFirst: true, kinds: ['filiation','adoption'] },
  ] as const
  const recognized = links.filter(link=>link.state==='reconnu')
  return <section aria-label="Mon cercle familial" className="personal-family">
    <h3>{person.sheet.nom}</h3>
    <div>{groups.map(({ label, personFirst, kinds }) => {
      const relatives = recognized.filter(l=>(kinds as readonly string[]).includes(l.kind) &&
        (personFirst===undefined || (l.a===person.id)===personFirst))
      return <section key={label}><h4>{label}</h4>
        {relatives.length ? <ul>{relatives.map(relative=><li key={relative.id}>
          {relative.a===person.id ? relative.nom_b : relative.nom_a} <small>· {relative.kind==='union'?'Mariage':relative.kind}</small>
        </li>)}</ul> : <p>Aucun lien reconnu.</p>}
      </section>
    })}
    {siblings.size > 0 && <section><h4>Fratrie attestée</h4>
      <ul>{[...siblings].map(([id,name])=><li key={id}>{name}</li>)}</ul>
    </section>}</div>
  </section>
}
