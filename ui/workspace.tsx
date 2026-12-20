import {freePlayer} from '../lib/early-draft'
import {ActivationCard} from './activation'
import {welcomeTitle,reminderTitle,finalPath,editableSheet} from '../lib/activation'
import { effectiveMandatesSql } from '../lib/house-mandates'
import { RecruitmentCasting } from './casting-reservations'
import { businessEnabled,businessPath } from '../lib/comptoirs-business-rules'
import { canRecruitHouse } from '../lib/recruit'
import { characterHref } from '../lib/character-routes'
import { oracleReader } from '../lib/oracle-recipe'
import { revelationAccess } from '../lib/oracle-revelations'
import { AuraSalesDesk } from './aura-sales'
import { warEnabled } from '../lib/war-command'
import { available, economyTest, latestCycle, personalAccount } from '../lib/economy-ledger'
import { activityPoints } from '../lib/individual-pa'
import { auraBalance, auraEnabled, auraHistory, ownAuraReservations } from '../lib/aura'
import { ownAuraRadiance } from '../lib/aura-radiance'
import { ownDeathRequest } from '../lib/aura-death'
import { distributionOffice } from '../lib/individual-distribution'
import { creditLetterDesk } from '../lib/individual-credit'
import { individualModule } from '../lib/individual-modules'
import { explorationSiteOffice } from '../lib/exploration-sites'
import { ActivityBalance, argentierDesk } from './individual-treasury'
import { rankLabel } from '../lib/identity'
import { helpReply } from '../lib/help'
import { notFound, redirect } from 'next/navigation'
import { catalogue } from '../lib/catalogue'
import { one, pool, rows, type Actor } from '../lib/db'
import { editionImageList, type EditionImage } from '../lib/edition-images'
import { EditionImageInput } from './edition-image-input'
import { IllustratedText } from './edition-gallery'
import { activePassage, wikiPassages } from '../lib/wiki-passages'
import { canIllustrateWiki, illustrationMandate, wikiByCategory, wikiRights, wikiSections } from '../lib/wiki'
import { wikiCoauthorList, wikiIllustratorList } from '../lib/wiki-editorial'
import { editorial, publicWorks } from '../lib/community'
import { mayDraftGazette } from '../lib/profession-rights'
import { complainteAuraPrice, complainteRecognitionOptions } from '../lib/edition-aura'
import { getPerson } from '../lib/characters'
import {
  Empty,
  Form,
  Input,
  Area,
  Select,
  Btn,
  LinkBtn,
  Page,
  Panel,
  type R,
  type Search,
} from './shared'

export async function Terminal({ a, section, personal }: { a: Actor; section?: string; personal?: 'nexus' | 'patrimoine' | 'cloture' }) {
  const db = pool(),
    p = await getPerson(db, a.id)
  if (section === 'notifications') {
    const n = await rows(
      db,
      `SELECT n.id,n.body,n.seen,n.created_at,t.id dossier FROM notifications n LEFT JOIN political_texts t ON t.id=n.political_document AND EXISTS(SELECT FROM people p JOIN seats s ON s.account=p.account AND s.house=p.house WHERE p.account=$1 AND p.state='actif' AND s.state='actif' AND (p.house=t.sponsor_house OR t.dispatched_at IS NOT NULL AND p.house IN (t.first_house,t.second_house))) WHERE n.account=$1 ORDER BY n.created_at DESC`,
      [a.id],
    )
    return (
      <Page title="Mes notifications">

        <Panel>
          {n.length ? (
            n.map((x) => (
              <div className="article" key={x.id}>
                <p>{x.body.startsWith(welcomeTitle)?<><strong>{welcomeTitle}</strong><br/>{x.body.slice(welcomeTitle.length)}</>:x.body}</p>
                {p?.house&&editableSheet(p.state)&&(x.body.startsWith(welcomeTitle)||x.body.startsWith(reminderTitle))&&<p><LinkBtn href={finalPath(p.sheet)}>Finaliser mon personnage</LinkBtn></p>}
                {x.body.startsWith('Premiers pas à la tête de votre Maison ·') && <p><a className="button" href="/jeu/ma-maison#guide-baron">Ouvrir le guide du baron et de la baronne</a></p>}
                {x.dossier && <a href={'/jeu/politique?vue=conseil&dossier='+x.dossier}>Consulter le dossier du Conseil</a>}
                {x.body==='Une missive vous attend dans les Correspondances.' && <p><a href="/jeu/correspondances">Ouvrir les missives reçues</a></p>}
                {x.body==='Un carton vous attend dans la Saison mondaine.' && <p><a href="/jeu/politique?vue=saison">Consulter mes invitations</a></p>}
                <small>
                  {new Date(x.created_at).toLocaleString('fr-BE')} · {x.seen ? 'Lue' : 'Nouvelle'}
                </small>
                {!x.seen && (
                  <Form action="lu" back="/jeu/notifications" values={{ id: x.id }}>
                    <Btn quiet>Marquer comme lue</Btn>
                  </Form>
                )}
              </div>
            ))
          ) : (
            <Empty>Aucune notification.</Empty>
          )}
        </Panel>
      </Page>
    )
  }
  if(p?.state==='historique' &&
    await one(db,'SELECT 1 FROM aura_death_recognitions WHERE person=$1',[p.id])) {
    const [history,request]=await Promise.all([auraHistory(db,a,p.id),ownDeathRequest(db,a,p.id)])
    return <Page title="Archives de mon Nexus" kicker={p.sheet.nom}>
      <Panel title="Décès reconnu">
        <p>Le Nexus de ce personnage est clos. Son Aura non engagée est retournée au Souffle. Ses actes restent consignés.</p>
        {request?.reason && <p>Décision de la Régie : {request.reason}</p>}
        <details><summary>Historique privé</summary>
          {history.length ? <ul>{history.map(entry=><li key={entry.id}>
            {new Date(entry.created_at).toLocaleString('fr-BE')} · {entry.label} · {Number(entry.delta)>0?'+':''}{entry.delta} points d’Aura
          </li>)}</ul> : <p>Aucune opération.</p>}
        </details>
      </Panel>
    </Page>
  }
  if (p?.state !== 'actif')
    return (
      <Page title={await auraEnabled(db) ? 'Votre Nexus' : 'Votre terminal'}>
        <ActivationCard a={a}/>
        <Panel>
          <p>{await auraEnabled(db) ? 'Le Nexus' : 'Le terminal'} s’ouvre à l’activation de votre personnage.</p>
          <LinkBtn href="/accueil">Reprendre mon parcours</LinkBtn>
        </Panel>
      </Page>
    )
  if (!personal) redirect(characterHref(await auraEnabled(db) ? 'nexus' : 'patrimoine'))
  if (personal === 'cloture') {
    if (!await auraBalance(db, a, p.id)) return <Panel title="Clôture du Nexus"><Empty>La démarche est indisponible.</Empty></Panel>
    const deathRequest = await ownDeathRequest(db, a, p.id)
    return <Panel title="Décès du personnage et clôture du Nexus">
        <p>Pour faire reconnaître le décès de votre personnage, adressez une demande à la Régie. Elle motivera sa décision. La mention « décédé » sur la fiche ne suffit pas à clore le Nexus.</p>
        <p>Si la Régie reconnaît le décès, le Nexus se ferme. L’Aura disponible retourne au Souffle. Les récompenses acquises qui n’ont pas encore été versées sont perdues.</p>
        <p>Les mises déjà déposées restent valables pour le scrutin en cours. Les biens et les titres suivent leurs propres règles de transmission.</p>
        {deathRequest?.state==='requested' ? <>
          <p>Demande envoyée le {new Date(deathRequest.requested_at).toLocaleString('fr-BE')} · en attente de décision.</p>
          <Form action="aura-deces" back={characterHref('identite', 'cloture')} values={{operation:'retirer',personne:p.id}}>
            <Btn quiet>Retirer ma demande</Btn>
          </Form>
        </> : <>
          {deathRequest?.state==='rejected' && <p>Demande refusée par la Régie : {deathRequest.reason}</p>}
          <Form action="aura-deces" back={characterHref('identite', 'cloture')} values={{operation:'demander',personne:p.id}}>
            <Area label="Contexte du décès (facultatif)" name="note" max={1000}/>
            <label><input type="checkbox" name="confirmation" value="oui" required/> Je demande la reconnaissance du décès de mon personnage et comprends les conséquences sur son Aura.</label>
            <Btn>Demander la reconnaissance</Btn>
          </Form>
        </>}
      </Panel>
  }
  const economicPilot = await economyTest(db)
  const cycle = economicPilot ? await latestCycle(db) : undefined
  const aura = await auraBalance(db, a, p.id)
  if (personal === 'nexus') {
    const [auraEntries, reserves, radiance, oracle, revelations] = await Promise.all([
      aura ? auraHistory(db, a, p.id) : [],
      aura && aura.reserved > 0 ? ownAuraReservations(db, a, p.id) : [],
      aura ? ownAuraRadiance(db, a, p.id) : null,
      oracleReader(db, a), revelationAccess(db, a),
    ])
    return <>
      {!aura && <Panel title="Mon Aura"><Empty>Le registre de l’Aura est indisponible.</Empty></Panel>}
      {aura && <Panel title="Mon Aura">
        <p><strong>{aura.available} {aura.available === 1 ? 'point d’Aura disponible' : 'points d’Aura disponibles'}</strong> · {aura.reserved} {aura.reserved === 1 ? 'réservé' : 'réservés'} · {aura.total} au total</p>
        <p>Vous engagez votre Aura au fil de vos actes. Votre solde reste confidentiel.</p>
        {process.env.OUTRECIEL_V51_EDITORIAL === '1' &&
          <p><a href="/bibliotheque/monde-10">Lire le Livre du Nexus</a></p>}
        {radiance && <p>Rayonnement publié : <strong>{radiance.tier}</strong> · cycle {radiance.cycle},
          le {new Date(radiance.publishedAt).toLocaleDateString('fr-BE')}.
          {radiance.nextThreshold !== null && <> Prochain palier à {radiance.nextThreshold} points
            ({radiance.pointsToNext} à acquérir au solde actuel).</>}
        </p>}
        <details><summary>Historique privé · 100 dernières écritures</summary>
          {auraEntries.length ? <ul>{auraEntries.map(entry => <li key={entry.id}>
            {new Date(entry.created_at).toLocaleString('fr-BE')} · {entry.label} · {Number(entry.delta)>0?'+':''}{entry.delta} points d’Aura
          </li>)}</ul> : <p>Aucune opération pour le moment.</p>}
        </details>
      </Panel>}
      {aura && <Panel title="Mes engagements en cours">
        {reserves.length ? <ul className="personal-register">{reserves.map(entry => <li key={entry.reference}>
          <strong>{entry.amount} {Number(entry.amount) === 1 ? 'point réservé' : 'points réservés'}</strong> · {new Date(entry.created_at).toLocaleDateString('fr-BE')}
          <small>Référence · {entry.reference}</small>
        </li>)}</ul> : <Empty>Aucune réservation d’Aura en cours.</Empty>}
      </Panel>}
      {aura && <AuraSalesDesk person={{id:p.id,house:p.house,account:a.id}} cycle={cycle} points={aura.available}/>}
      {(oracle || revelations) && <Panel title="L’Oracle">
        <nav className="actions" aria-label="Accès à l’Oracle">
          {oracle && <><a href="/jeu/oracle?origine=personnage">Interroger l’Oracle</a><a href="/jeu/oracle?vue=versets&origine=personnage">Mon recueil</a></>}
          {revelations && <a href="/bibliotheque/revelations?origine=personnage">Livre des Révélations</a>}
        </nav>
      </Panel>}
    </>
  }

  const [my, wallet, points, office, letters] = await Promise.all([
    rows(db, 'SELECT goods FROM grants WHERE beneficiary=$1', [p.id]),
    cycle ? available(db, personalAccount(p.id), 'C') : null,
    cycle && !aura ? activityPoints(db, cycle.number, p.id) : null,
    economicPilot ? distributionOffice(db, a) : null,
    economicPilot ? creditLetterDesk(db, a) : null,
  ])
  const accessToArgentierDesk = Boolean(office || (letters && (letters.isArgentier || letters.letters.length > 0)))
  const canBrowsePossessions = economicPilot && Boolean(
    await individualModule(db, 'possessions') || await one(db, 'SELECT 1 FROM possessions WHERE owner=$1 LIMIT 1', [p.id]),
  )
  const [canBrowseTravel, canBrowseExploration, siteOffice] = economicPilot ? await Promise.all([
    individualModule(db, 'voyages').then(active => active || one(db, 'SELECT 1 FROM civil_journeys WHERE person=$1 LIMIT 1', [p.id])),
    individualModule(db, 'exploration').then(active => active || one(db, `SELECT 1 FROM individual_expeditions WHERE person=$1
      UNION ALL SELECT 1 FROM individual_expedition_shares s JOIN individual_expeditions e ON e.id=s.expedition
      JOIN people source ON source.id=e.person WHERE s.person=$1 AND s.revoked_at IS NULL AND NOT EXISTS (
        SELECT 1 FROM social_blocks b WHERE (b.owner=$2 AND b.contact=source.account) OR (b.contact=$2 AND b.owner=source.account)
      ) LIMIT 1`, [p.id, a.id])),
    explorationSiteOffice(db,a),
  ]) : [null, null, null]
  const landPilot = economicPilot && await warEnabled(db)
  return <>
          <Panel title="Dotation et bourse">
            {wallet !== null && <p className="eco-figure"><strong>{wallet}</strong> <small>{wallet === 1 ? 'crédit personnel disponible' : 'crédits personnels disponibles'}</small></p>}
            {points && <ActivityBalance points={points} />}
            <details className="record" open={wallet === null}>
              <summary>Dotation personnelle à l’activation</summary>
              <div className="facts">
                {my.flatMap((v) =>
                  Object.entries(v.goods).map(([k, n]) => <span key={k}><b>{String(n)}</b> {k}</span>),
                )}
              </div>
            </details>
            {economicPilot && <a href="/jeu/intendance?vue=personnel">Consulter ma bourse</a>}
          </Panel>
      <nav className="player-local" aria-label="Mes outils disponibles">
        {canBrowsePossessions && <a href="/jeu/possessions">Mes possessions</a>}
        {cycle && <a href="/jeu/possessions?vue=echanges">Mes transactions</a>}
        {canBrowseTravel && <a href="/jeu/voyages?origine=personnage">Mes voyages</a>}
        {canBrowseExploration && <a href="/jeu/exploration?origine=personnage">Mon carnet d’exploration</a>}
        {economicPilot && <a href="/personnage?onglet=carriere">Mon bureau de métier</a>}
        {economicPilot && <a href="/jeu/comptoirs">Bourse stratégique</a>}
        {economicPilot&&businessEnabled()&&<><a href={businessPath}>Mes affaires</a><a href={businessPath+'?vue=patrimoine'}>Mon testament et mes legs</a></>}
        {accessToArgentierDesk && <a href={argentierDesk}>Bureau de l’Argentier</a>}
        {siteOffice?.sites.some(s=>s.mayAuthorize) && <a href="/regie/exploration">Autorisations de prospection</a>}
        {landPilot && <a href="/jeu/armees">Mes armées</a>}
        {await individualModule(db,'ateliers') && <a href="/jeu/ateliers?origine=personnage">Mon atelier et mon grimoire</a>}
        {await individualModule(db,'santé') && <a href="/jeu/sante?origine=personnage">Santé de mon personnage</a>}
      </nav>
    </>
}

export async function Recruiting({ a }: { a: Actor }) {
  const db = pool(),
    role = await rows(
      db,
      `SELECT m.role,h.id,h.name FROM ${effectiveMandatesSql} m JOIN houses h ON h.id=m.scope WHERE account=$1 AND role IN ('recruter','hommage','administration-maison') ORDER BY h.name`,
      [a.id],
    )
  const projects = await rows(
    db,
    "SELECT id FROM houses WHERE founder=$1 AND state IN ('projet','correction','soumis')",
    [a.id],
  )
  const recruiters = new Map<string, R>()
  for (const entry of role)
    if (entry.role!=='hommage' && !recruiters.has(entry.id) && await canRecruitHouse(db,a,entry.id)) recruiters.set(entry.id,entry)
  if (!recruiters.size && !role.some(entry=>entry.role==='hommage') && !projects.length) notFound()
  const available=recruiters.size?await rows(db,`SELECT a.id,h.id house,h.name,d.sheet->>'nom' nom,
    d.sheet->>'métier' job,d.sheet->>'présentation' presentation FROM player_drafts d JOIN accounts a ON a.id=d.account
    CROSS JOIN houses h WHERE d.seeking AND ${freePlayer} AND h.id=ANY($1::text[]) AND h.listed AND h.open
      AND h.state IN ('historique','reconnu') AND NOT EXISTS(SELECT FROM applications x WHERE x.house=h.id AND x.account=a.id
        AND (x.state IN ('envoyée','précision') OR x.state='proposée' AND x.expires>now() OR x.created_at>now()-interval '7 days'))
    ORDER BY h.name,nom`,[[...recruiters.keys()]]):[]
  const apps = await rows(
    db,
    `SELECT x.*,ac.alias,h.name,d.sheet->>'nom' candidate_name,d.sheet->>'métier' candidate_job,d.sheet->>'présentation' candidate_bio,t.person IS NOT NULL lord,public_rp_identity(p.sheet)->>'formeAdresse' address FROM applications x JOIN houses h ON h.id=x.house JOIN accounts ac ON ac.id=x.account LEFT JOIN player_drafts d ON d.account=x.account AND d.seeking AND x.house=ANY($2::text[]) LEFT JOIN people p ON p.account=x.account AND p.published AND p.state='actif' AND EXISTS (SELECT 1 FROM houses ph WHERE ph.id=p.house AND ph.listed AND ph.state IN ('historique','reconnu')) LEFT JOIN titles t ON t.person=p.id AND t.ended_at IS NULL WHERE (h.id=ANY($2::text[]) OR (h.founder=$1 AND h.state IN ('projet','correction','soumis'))) AND x.state IN ('envoyée','précision','proposée') ORDER BY x.created_at`,
    [a.id,[...recruiters.keys()]],
  )
  const acts = await rows(
    db,
    `SELECT h.name,t.* FROM homages t JOIN houses h ON h.id=t.house AND h.overlord=t.overlord JOIN ${effectiveMandatesSql} m ON m.scope=t.overlord AND m.role='hommage' AND m.account=$1 WHERE t.decision='proposé' AND h.state IN ('projet','soumis','correction','refusé') AND t.version=(SELECT max(u.version) FROM homages u WHERE u.house=t.house)`,
    [a.id],
  )
  return (
    <Page title="Les mandats de ma Maison">
      {recruiters.size>0&&<Panel title="Personnages à la recherche d’une Maison">
        {!available.length&&<Empty>Aucun nouveau profil disponible pour votre Maison.</Empty>}
        {available.map(x=><details key={x.id+x.house} className="record">
          <summary>{x.nom} · {catalogue.jobs.find(j=>j.id===x.job)?.name}</summary>
          <p>{x.presentation}</p>
          <Form action="proposer-maison" back="/recrutement" values={{compte:x.id,maison:x.house}}>
            <Btn>Proposer de rejoindre {x.name}</Btn>
          </Form>
        </details>)}
      </Panel>}
      {[...recruiters.keys()].map(house=><RecruitmentCasting key={house} a={a} house={house} showHelp/>)}
      <div className="cols">
        <Panel title="Candidatures">
          {!apps.length && <Empty>Aucune candidature en attente.</Empty>}
          {apps.map((x) => (
            <div className="article" key={x.id} id={'demande-'+x.id}>
              <h3>
                {x.alias}
                {x.lord && ' · ' + rankLabel('LORD', x.address)}
              </h3>
              <p>
                {x.name} · {x.state}
              </p>
              {x.recruiter_offer?<p>Proposition envoyée. Seul le joueur peut confirmer sa place.</p>:<p>Votre accord rattache directement le candidat à la Maison. Les mandats sont disponibles dès l’activation de sa fiche.</p>}
              {x.candidate_name&&<p><b>{x.candidate_name} · {catalogue.jobs.find(j=>j.id===x.candidate_job)?.name}</b><br/>{x.candidate_bio}</p>}
              <p>{x.message}</p>
              <Form action="candidature" back="/recrutement" values={{ id: x.id }}>
                {!x.recruiter_offer&&<Area label="Réponse au candidat" name="message" />}
                <div className="actions">
                  {!x.recruiter_offer&&<><Btn choice="accepter">Accepter et intégrer à la Maison</Btn>
                  <Btn quiet choice="précision">
                    Demander une précision
                  </Btn>
                  <Btn quiet choice="refusée">
                    Refuser
                  </Btn>
                  </>}
                  {x.state === 'proposée' && (
                    <Btn quiet choice="retirée">
                      Retirer l’offre
                    </Btn>
                  )}
                </div>
              </Form>
            </div>
          ))}
          {[...recruiters.values()]
            .map((x) => (
              <details className="record" key={x.id}>
                <summary>Inviter chez {x.name}</summary>
                <Form action="inviter" back="/recrutement" values={{ maison: x.id }}>
                  <Input name="email" label="Adresse électronique de l’invité (facultative)" type="email" />
                  <Btn>Créer le lien</Btn>
                </Form>
              </details>
            ))}
        </Panel>
        <Panel title="Hommages à examiner">
          {!acts.length && <Empty>Aucun hommage en attente.</Empty>}
          {acts.map((t) => (
            <div className="article" key={t.house} id={'hommage-'+t.house}>
              <h3>{t.name}</h3>
              <p>Version {t.version}</p>
              <p className="prose">{t.clauses}</p>
              <Form
                action="hommage"
                back="/recrutement"
                values={{ maison: t.house, acte: t.version }}
              >
                <Area name="motif" label="Motif en cas de correction ou de refus" />
                <div className="actions">
                  <Btn choice="accepté">Accepter cette version</Btn>
                  <Btn quiet choice="correction">
                    Demander un amendement
                  </Btn>
                  <Btn quiet choice="refusé">
                    Refuser
                  </Btn>
                </div>
              </Form>
            </div>
          ))}
        </Panel>
      </div>
    </Page>
  )
}
export async function Help({ a, suivi, nexus=false, dataRequest = false }: { nexus?:boolean; a: Actor | null; suivi?: string; dataRequest?: boolean }) {
  const ticket = a
    ? await rows(pool(), 'SELECT * FROM support WHERE account=$1 ORDER BY created_at DESC', [a.id])
    : []
  const receipt = suivi ? await helpReply(suivi) : null
  return (
    <Page title="Aide et contact" kicker="Outreciel">
      <Panel title="Trouver sa place">
        <p>
          <a href="/maisons">Déposez votre candidature</a> puis consultez <a href="/accueil">votre accueil</a>. Après acceptation, ouvrez votre fiche sans reconfirmer. Si une Maison vous invite, acceptez son invitation. Pour <a href="/fondation">fonder une Maison</a>, choisissez un duché et suivez les étapes du dossier avant de rejoindre une autre famille.
        </p>
        <a href="/regles/regles-i">Lire le guide de démarrage</a>
      </Panel>
      <span id="retour"/><Panel title={dataRequest?'Exercer un droit ou demander la fermeture du compte':'Écrire à la régie'}>
        {dataRequest && <p>Indiquez le droit que vous souhaitez exercer. Si une vérification d’identité est nécessaire, l’organisation vous précisera comment la faire. Ce formulaire ouvre une demande privée.</p>}
        {a ? (
          <Form action="aider" values={{source:nexus?'nexus':'aide'}} back={dataRequest?'/aide?vue=donnees':'/aide'}>
            <Select
              name="objet"
              label="Objet"
              required
              items={dataRequest ? ['Copie de mes données','Rectification de mes données','Fermeture de mon compte','Autre droit relatif aux données'] : [
                'Problème technique','Difficulté de compréhension','Suggestion','Incohérence de l’univers ou des règles',
                'Question sur mon parcours',
                'Candidature sans réponse',
                'Signalement',
                'Retrait',
                'Contestation éditoriale',
                'Autre demande',
              ]}
            />
            <Area name="message" label="Votre demande" required />
            <Btn>Envoyer à la régie</Btn>
          </Form>
        ) : (
          <Form action="aide-publique" back={dataRequest?'/aide?vue=donnees':'/aide'}>
            <p>
              Vous pouvez contacter la régie même si votre compte est inaccessible. Vous recevrez le
              lien de suivi par courriel.
            </p>
            <Input name="email" label="Adresse de réponse" type="email" required />
            {dataRequest ? <Select name="objet" label="Objet" required
              items={['Copie de mes données','Rectification de mes données','Fermeture de mon compte','Autre droit relatif aux données']}/> :
              <Input name="objet" label="Objet" required />}
            <Area name="message" label="Votre demande privée" required />
            <Btn>Envoyer ma demande</Btn>
          </Form>
        )}
        {receipt && (
          <div className="article">
            <b>{receipt.subject}</b>
            <p>{receipt.message}</p>
            <p>{receipt.reply || 'En attente de la régie.'}</p>
          </div>
        )}
        {ticket.map((t) => (
          <div className="article" key={t.id}>
            <b>{t.subject}</b>
            <p>{t.message}</p>
            <p>{t.reply || 'En attente d’une réponse.'}</p>
          </div>
        ))}
      </Panel>
    </Page>
  )
}
const contributionPath = '/bibliotheque/contribuer'

type EditionContributor = { account: string; person: string; name: string; accepted?: boolean }
type CollaborationCandidate = { id: string; name: string; skills: string[]; illustrator: boolean }

function editionAnchor(work: string, version: number) {
  return `edition-${work}-${version}`
}

function editionPath(work: string, version: number, edit = false) {
  const query = new URLSearchParams({ ouvrage: work, edition: String(version) })
  if (edit) query.set('modifier', 'oui')
  return `${contributionPath}?${query}#${edit ? 'rédaction' : editionAnchor(work, version)}`
}

function EditorialInvitations({
  authors, illustrators, candidates, skill, values, back,
}: {
  authors: EditionContributor[]
  illustrators: EditionContributor[]
  candidates: CollaborationCandidate[]
  skill: string
  values: { ouvrage: string; version: number; revision: number }
  back: string
}) {
  return <section>
    <h3>Coauteurs</h3>
    {authors.map(author => <Form key={author.person} action="édition" back={back} values={{ ...values, coauteur: author.person }}>
      <p>{author.name} · {author.accepted ? 'Version signée' : 'Signature en attente'}</p>
      <Btn choice="retirer-coauteur" quiet>Retirer {author.name}</Btn>
    </Form>)}
    <InviteContributor
      people={candidates.filter(candidate => candidate.skills.includes(skill) && !authors.some(author => author.person === candidate.id))}
      field="coauteur" label="Coauteur" choice="inviter-coauteur" button="Inviter à cosigner" values={values} back={back}
    />
    <h3>Illustrateurs de la Guilde des Arts</h3>
    {illustrators.map(artist => <Form key={artist.person} action="édition" back={back} values={{ ...values, illustrateur: artist.person }}>
      <p>{artist.name}</p>
      <Btn choice="retirer-illustrateur" quiet>Retirer {artist.name}</Btn>
    </Form>)}
    <InviteContributor
      people={candidates.filter(candidate => candidate.illustrator && !illustrators.some(artist => artist.person === candidate.id))}
      field="illustrateur" label="Illustrateur" choice="inviter-illustrateur" button="Inviter à déposer des fresques" values={values} back={back}
    />
  </section>
}

function InviteContributor({ people, field, label, choice, button, values, back }: {
  people: CollaborationCandidate[]
  field: string
  label: string
  choice: string
  button: string
  values: { ouvrage: string; version: number; revision: number }
  back: string
}) {
  if (!people.length) return null
  return <Form action="édition" back={back} values={values}>
    <Select name={field} label={label} items={people.map(person => [person.id, person.name])} required />
    <Btn choice={choice} quiet>{button}</Btn>
  </Form>
}

export async function Contributions({ a, q }: { a: Actor; q: Search }) {
  const db = pool(),
    perms = await rows(db, "SELECT scope FROM mandates WHERE account=$1 AND role='éditer'", [a.id]),
    scopes = perms.map((s) => s.scope)
  const p = await getPerson(db, a.id)
  if (p?.state !== 'actif' && !scopes.length)
    return (
      <Page title="Contribuer à la bibliothèque">
        <p>Les contributions s’ouvrent à l’activation de votre personnage.</p>
        <a href="/accueil">Mon parcours</a>
      </Page>
    )
  const passage = q.passage ? wikiPassages.find(p => p.id === q.passage) : undefined
  const source = passage && await activePassage(db, passage)
  const workId = q.ouvrage || passage?.id
  const reviewCategories = Object.keys(editorial).filter((category) => scopes.includes(editorial[category]))
  const args = [a.id, reviewCategories]
  const visible = `(NOT w.hidden OR w.category NOT LIKE 'Wiki · %') AND (
    e.author=$1 OR w.category=ANY($2::text[]) OR
    EXISTS(SELECT 1 FROM edition_coauthors c WHERE c.work=e.work AND c.version=e.version AND c.account=$1) OR
    EXISTS(SELECT 1 FROM edition_illustrators i WHERE i.work=e.work AND i.version=e.version AND i.account=$1)
  )`
  const [target, withdrawn, rr, rights, illustrator, notes, complaintePrice] = await Promise.all([
    workId ? one(db, publicWorks + ' AND w.id::text=$1', [workId]) : undefined,
    passage ? one(db, 'SELECT 1 FROM works WHERE id=$1 AND hidden', [passage.id]) : undefined,
    rows(db, `SELECT e.*,w.category,w.public_version,${editionImageList},${wikiCoauthorList},${wikiIllustratorList},
       EXISTS(SELECT 1 FROM edition_images i WHERE i.work=e.work AND i.version=e.version AND i.illustrator=$1) illustrated,
       COALESCE(p.sheet->>'nom','Rédaction de l’Imperium') auteur FROM editions e JOIN works w ON w.id=e.work
       LEFT JOIN people p ON p.account=e.author WHERE ${visible} ORDER BY e.version DESC`, args),
    wikiRights(db, a.id),
    canIllustrateWiki(db, a.id),
    rows(db, `SELECT n.work,n.version,n.body,n.created_at FROM editorial_notes n JOIN editions e
       ON e.work=n.work AND e.version=n.version JOIN works w ON w.id=e.work
       WHERE (NOT w.hidden OR w.category NOT LIKE 'Wiki · %') AND (e.author=$1 OR w.category=ANY($2::text[]))
       ORDER BY n.created_at`, args),
    complainteAuraPrice(db),
  ])
  const picked = q.edition
    ? rr.find((x) => x.work === q.ouvrage && String(x.version) === q.edition)
    : undefined
  const original: R | null | undefined = passage && source && { title: passage.heading, category: passage.section.category,
    body: passage.original, sources: source.title + ' · ' + passage.heading, refs: [] }
  const selected = q.edition ? picked : target || original
  const requested = wikiSections.find(s => s.slug === q.rubrique)
  const gazette=await mayDraftGazette(db,a)
  const requestedGazette=q.collection==='gazette'&&!selected&&!q.rubrique&&!q.passage&&!q.ouvrage
  const canWrite = (category: string) => {
    const section = wikiByCategory.get(category)
    return section ? rights.has(section.id) : category==='Gazette' ? gazette : editorial[category] !== 'rédaction' ? p?.state==='actif'||scopes.includes(editorial[category]) : scopes.includes('rédaction')
  }
  const category = selected?.category || requested?.category || (requestedGazette?'Gazette':undefined)
  const writable = (!q.passage || (!!source && !withdrawn && (!q.ouvrage || q.ouvrage === passage?.id))) && (!q.ouvrage || !!selected)
    && (!q.rubrique || !!requested) && (!category || canWrite(category))
    && (!picked || !wikiByCategory.has(picked.category) || picked.author === a.id || picked.state === 'publié')
  const editing = !q.edition || q.modifier === 'oui'
  const candidates = rr.some(e => e.author === a.id && e.state === 'brouillon' && wikiByCategory.has(e.category))
    ? await rows<CollaborationCandidate>(db, `SELECT p.id,p.sheet->>'nom' name,p.skills,
       EXISTS(SELECT 1 FROM mandates m WHERE m.account=p.account AND m.role=$3 AND m.scope=$4) illustrator
       FROM people p JOIN accounts a ON a.id=p.account
       WHERE p.state='actif' AND a.verified AND NOT a.suspended AND p.account<>$1
         AND (p.published OR p.house=$2) ORDER BY name,p.id`,
      [a.id, p?.house ?? null, illustrationMandate.role, illustrationMandate.scope])
    : []
  return (
    <Page title="Atelier de la bibliothèque" kicker="Contributions et relectures">
      <nav className="reader-crumb"><a href="/bibliotheque/wiki">Encyclopédie des compétences</a>{gazette&&<a href="/bibliotheque/contribuer?collection=gazette">Proposer un article à la Gazette</a>}</nav>
      {editing && writable && <div id="rédaction"><Panel title={selected ? 'Préparer une nouvelle rédaction' : 'Proposer un texte'}>
        <Form
          action="édition"
          back="/bibliotheque/contribuer"
          values={{
            illustrationsDepuis: selected?.version || 0,
            ouvrage: selected?.work || selected?.id || '',
            passage: passage?.id || '',
            base: selected?.public_version || target?.version || 0,
            ...(!selected && requested ? { catégorie: requested.category } : requestedGazette ? { catégorie: 'Gazette' } : {}),
          }}
        >
          {selected ? (
            <div><p>{wikiByCategory.get(selected.category)?.section ?? selected.category}</p>
              {passage && source && <p>Après validation, ce texte paraîtra dans l’ouvrage. <a href={'/bibliotheque/' + passage.book + '#p' + source.index}>Relire le passage en contexte</a></p>}
              {picked && target && picked.base_version !== target.version && picked.version !== target.version &&
                <details><summary>Comparer avec le texte actuellement publié</summary><p className="prose">{target.body}</p></details>}
            </div>
          ) : requested ? <p>{requested.section}</p> : requestedGazette ? <p>Gazette impériale · Votre article sera soumis à la rédaction indépendante.</p> : (
            <Select
              name="catégorie"
              label="Collection"
              items={Object.keys(editorial).filter(entry => !wikiByCategory.has(entry) && canWrite(entry))}
              required
            />
          )}
          <Input name="titre" label="Titre" value={selected?.title} required />
          <Area name="texte" label="Texte" value={selected?.body} required rows={6} />
          <Area
            name="sources"
            label="Sources et nature du récit"
            value={selected?.sources}
            required
          />
          <Input
            name="références"
            label="Identifiants de fiches publiques liées (séparés par une virgule)"
            value={selected?.refs?.join(', ')}
          />
          <div className="actions">
            <Btn choice="brouillon">Garder en brouillon</Btn>
            {!(category && wikiByCategory.has(category)) && !(category==='Complainte' && complaintePrice) &&
              <Btn choice="proposer" quiet>Soumettre à relecture</Btn>}
          </div>
          {category && wikiByCategory.has(category) && <p>Enregistrez un brouillon pour inviter des coauteurs ou des illustrateurs. À chaque révision, vos coauteurs devront signer de nouveau.</p>}
          {complaintePrice && (!category || category==='Complainte') && <p>Enregistrez votre complainte en brouillon avant d’en demander la parution officielle.</p>}
        </Form>
      </Panel></div>}
      {editing && !writable && <p className="panel">Vous ne pouvez pas modifier cette notice.</p>}
      {q.edition && !picked && !editing && <p className="panel">Vous n’avez pas accès à cette version.</p>}
      <Panel title="Versions accessibles">
        {!rr.length && <Empty>Aucune contribution.</Empty>}
        {await Promise.all(rr.map(async (e) => {
          const section = wikiByCategory.get(e.category)
          const authors: EditionContributor[] = e.coauteurs
          const illustrators: EditionContributor[] = e.illustrateurs
          const contributor = authors.find(author => author.account === a.id)
          const isAuthor = e.author === a.id
          const mayReview = reviewCategories.includes(e.category)
          const draft = e.state === 'brouillon' && (!section || e.base_version === e.public_version)
          const accepted = authors.every(author => author.accepted)
          const mayIllustrate = illustrator && (isAuthor ? canWrite(e.category) : illustrators.some(artist => artist.account === a.id))
          const back = editionPath(e.work, e.version)
          const values = { ouvrage: e.work, version: e.version, revision: e.wiki_revision }
          const price=e.category==='Complainte' ? complaintePrice : null
          const terms=price?.terms
          const recognition=mayReview && !isAuthor && e.category==='Complainte' && e.version===e.public_version && e.state==='publié'
            ? await complainteRecognitionOptions(db,a.id,e.refs) : null
          return <details className="record" key={e.work + e.version} id={editionAnchor(e.work, e.version)} open={picked === e}>
            <summary>
              {e.title} · version {e.version} · {e.state}
              {draft && contributor && !contributor.accepted && ' · Signature demandée'}
              {draft && section && mayIllustrate && !isAuthor && ' · Invitation à illustrer'}
            </summary>
            <IllustratedText work={e.work} version={e.version} text={e.body} images={e.illustrations}/>
            <p>Auteur · {e.auteur}</p>
            {authors.some(author => author.accepted) && <p>Coauteurs ayant signé · {authors.filter(author => author.accepted).map(author => author.name).join(', ')}</p>}
            <p>Sources · {e.sources}</p>
            {e.note && <p>{e.note}</p>}
            {canWrite(e.category) && (!section || isAuthor || e.state === 'publié') && <a href={editionPath(e.work, e.version, true)}>
              Reprendre cette rédaction
            </a>}
            {section && draft && isAuthor && canWrite(e.category) && <EditorialInvitations
              authors={authors} illustrators={illustrators} candidates={candidates} skill={section.id} values={values} back={back}
            />}
            {section && draft && contributor && !contributor.accepted && canWrite(e.category) && <Form action="édition" back={back} values={values}>
              <p>Votre signature sera publiée si cette version est validée.</p>
              <Btn choice="signer-coauteur">Signer cette version</Btn>
            </Form>}
            {section && draft && mayIllustrate && <Form action="édition" multipart back={back} values={values}>
              <EditionImageInput uploadChoice="déposer-fresques" />
              {authors.some(author => author.accepted) && <p>Après l’ajout d’une fresque, les coauteurs devront signer à nouveau.</p>}
            </Form>}
            {section && draft && isAuthor && canWrite(e.category) && e.illustrations.map((image: EditionImage) =>
              <Form key={image.position} action="édition" back={back} values={{ ...values, position: image.position }}>
                <Btn choice="retirer-fresque" quiet>Retirer la fresque « {image.caption} »</Btn>
              </Form>)}
            {canWrite(e.category) && isAuthor && draft && accepted && (!price || terms) && (
              <Form
                action="édition"
                back={back}
                values={{...values,...(terms && {aura_version:terms.version,aura_points:terms.points})}}
              >
                {terms && <label><input name="aura_accord" type="checkbox" value="oui" required/> Je réserve {terms.points} points d’Aura pour cette version. Ils seront débités à sa parution.</label>}
                <Btn choice="soumettre">{section ? 'Signer et soumettre cette version' : 'Soumettre cette version'}</Btn>
              </Form>
            )}
            {price && !terms && isAuthor && draft && <p>La parution officielle sera possible dès que le barème d’Aura sera en vigueur.</p>}
            {isAuthor && e.category==='Complainte' && e.state==='soumis' && <Form action="édition" back={back} values={values}>
              <Btn choice="retirer-soumission" quiet>Reprendre le brouillon</Btn>
            </Form>}
            {recognition && <Form action="édition" back={back} values={{...values,cycle:recognition.cycle,
              aura_version:recognition.version,aura_points:recognition.points}}>
              <Select name="sujet" label="Personnage à reconnaître" items={recognition.people.map(p=>[p.id,p.name])} required/>
              <Area name="motif" label="Fait reconnu dans cette complainte" required/>
              <label><input name="aura_accord" value="oui" type="checkbox" required/> Je confirme la reconnaissance de {recognition.points} {recognition.points === 1 ? 'point' : 'points'} d’Aura pour le cycle {recognition.cycle}.</label>
              <Btn choice="reconnaître-sujet">Reconnaître le sujet</Btn>
            </Form>}
            {isAuthor && draft && !accepted && <p>La relecture commencera dès que tous les coauteurs auront signé cette version.</p>}
            {mayReview &&
              !isAuthor && !contributor && !e.illustrated &&
              e.state === 'soumis' && (
                <>
                  <h3>Version actuellement publiée</h3>
                  <p className="prose">
                    {rr.find((v) => v.work === e.work && v.version === e.public_version)?.body ||
                      'Première publication.'}
                  </p>
                  <Form
                    action="édition"
                    back={back}
                    values={values}
                  >
                    <Area name="motif" label="Motif de correction ou de refus" />
                    <div className="actions">
                      <Btn choice="publier">Valider et publier</Btn>
                      <Btn quiet choice="correction">
                        Demander une correction
                      </Btn>
                      <Btn quiet choice="refuser">
                        Refuser
                      </Btn>
                    </div>
                  </Form>
                </>
              )}
            {notes
              .filter((n) => n.work === e.work && n.version === e.version)
              .map((n, i) => (
                <p key={i}>{n.body}</p>
              ))}
            {(isAuthor || mayReview) && <Form
              action="édition"
              back={back}
              values={values}
            >
              <Input name="message" label="Discussion de relecture" required />
              <Btn quiet choice="discuter">
                Ajouter une note
              </Btn>
            </Form>}
          </details>
        }))}
      </Panel>
    </Page>
  )
}
