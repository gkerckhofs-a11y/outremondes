import { LaunchPanel } from './house-admin-v54'
import { launchEnabled } from '../lib/feudal-v54'
import { oracleEnabled } from '../lib/oracle-recipe'
import { oracleBudgetPath } from '../lib/oracle-budget'
import { economyTest } from '../lib/economy-ledger'
import { auraEnabled } from '../lib/aura'
import { invitationOnly } from '../lib/auth'
import { legalRecipe } from '../lib/legal-access'
import { ReceptionDesk } from './reception'
import { rankLabel } from '../lib/identity'
import { notFound } from 'next/navigation'
import { allowed, audit, one, pool, rows, type Actor } from '../lib/db'
import { illustrationMandate } from '../lib/wiki'
import { Form, Input, Area, Select, Btn, Page, Panel, Empty, LinkBtn, type Search } from './shared'
const back = '/regie'
export async function Staff({ a,q={} }: { a: Actor;q?:Search }) {
  const view=['joueurs','maisons','campagne','technique','archives','support'].includes(q.vue)?q.vue:''
  const show=(section:string)=>!view||view===section
  const db = pool(),
    reg = await allowed(db, a, 'régie'),
    support = await allowed(db, a, 'support'),
    mod = await allowed(db, a, 'modération'),
    accounts = await allowed(db, a, 'comptes')
  const edit = await one(db, "SELECT 1 FROM mandates WHERE account=$1 AND role='éditer'", [a.id])
  if (!reg && !support && !mod && !accounts && !edit) notFound()
  if (reg || support || mod || accounts) await audit(db, a.id, 'régie.consulter', 'tableau')
  const sheets = reg
    ? await rows(
        db,
        `SELECT p.id,p.revision,p.sheet,h.name maison FROM people p JOIN houses h ON h.id=p.house WHERE p.state='soumis' ORDER BY p.id`,
      )
    : []
  const houses = reg
    ? await rows(
        db,
        `SELECT h.*,p.sheet->>'formeAdresse' AS address FROM houses h LEFT JOIN people p ON p.account=h.founder ORDER BY h.name`,
      )
    : []
  const draws = reg
    ? await rows(
        db,
        "SELECT d.house,d.fief,f.name FROM world_reservations d JOIN fiefs f ON f.id=d.fief WHERE d.status='active' AND coalesce(review_until,expires_at)>now()",
      )
    : []
  const designs = reg
    ? await rows(
        db,
        'SELECT d.*,h.name FROM founding_designs d JOIN houses h ON h.id=d.house WHERE pending_image IS NOT NULL',
      )
    : []
  const fiefs = reg ? await rows(db, 'SELECT * FROM fiefs ORDER BY system_name,name') : []

  const recruits =
    reg || accounts || mod
      ? await rows(
          db,
          `SELECT a.id,a.alias,a.verified,a.suspended,a.kind,s.house,p.state,
             EXISTS(SELECT 1 FROM mandates m WHERE m.account=a.id AND m.role='régie' AND m.scope='') AS admin,
             EXISTS(SELECT 1 FROM mandates m WHERE m.account=a.id AND m.role=$1 AND m.scope=$2) AS illustrator
           FROM accounts a LEFT JOIN seats s ON s.account=a.id
           LEFT JOIN people p ON p.account=a.id ORDER BY a.alias`,
          [illustrationMandate.role, illustrationMandate.scope],
        )
      : []
  const illustrationCandidates = recruits.filter(
    (r) => r.illustrator || (r.state === 'actif' && r.verified && !r.suspended),
  )
  const administrators = recruits.filter(r => r.id !== a.id && (r.admin || (r.verified && !r.suspended && r.kind !== 'npc')))
  const registrationApprovals = reg && invitationOnly()
    ? await rows(db, 'SELECT email FROM approved_registrations ORDER BY email')
    : []
  const indicator =
    reg || accounts
      ? await one(
          db,
          `WITH eligible AS (
    SELECT a.id,a.verified,p.state,s.house FROM accounts a LEFT JOIN seats s ON s.account=a.id LEFT JOIN people p ON p.account=a.id WHERE NOT a.suspended AND (a.kind='player' OR (a.kind='test' AND (SELECT kind FROM campaign)='test')))
    SELECT count(*) comptes,count(*) FILTER(WHERE verified) vérifiés,
    count(*) FILTER(WHERE EXISTS(SELECT 1 FROM applications x WHERE x.account=e.id AND x.state IN ('envoyée','précision','proposée'))) candidatures,
    count(*) FILTER(WHERE house IS NOT NULL) places,count(*) FILTER(WHERE state IN ('approuvé','actif')) approuvés,
    count(*) FILTER(WHERE state='actif') actifs FROM eligible e`,
        )
      : null
  const links = reg
    ? await rows(
        db,
        `SELECT f.*,coalesce(c.version,1) version,pa.sheet->>'nom' nom_a,pb.sheet->>'nom' nom_b FROM family f LEFT JOIN family_cases c ON c.link=f.id JOIN people pa ON pa.id=f.a JOIN people pb ON pb.id=f.b WHERE f.state IN ('proposé','consenti')`,
      )
    : []
  const tickets = support
    ? await rows(
        db,
        'SELECT s.*,a.alias FROM support s JOIN accounts a ON a.id=s.account ORDER BY s.created_at DESC',
      )
    : []
  const publicTickets = support
    ? await rows(db, 'SELECT id,subject,message,reply FROM public_support ORDER BY created_at DESC')
    : []
  const events = reg
    ? await rows(
        db,
        'SELECT seq,action,target,reason,created_at FROM events ORDER BY seq DESC LIMIT 100',
      )
    : []
  const acts = reg
    ? await rows(
        db,
        `SELECT x.id,x.kind,x.created_at,x.details,x.rules,h.name,a.alias,tp.id AS title_person,tp.sheet->>'nom' AS title_name,tp.sheet->>'formeAdresse' AS title_address,t.ended_at FROM acts x JOIN houses h ON h.id=x.house JOIN accounts a ON a.id=x.actor LEFT JOIN titles t ON t.act=x.id LEFT JOIN people tp ON tp.id=t.person ORDER BY x.created_at DESC`,
      )
    : []
  const claims = reg
    ? await rows(
        db,
        `SELECT d.person,d.revision,d.basis,d.visibility,d.provenance,p.sheet->>'nom' nom FROM lineage_declarations d JOIN people p ON p.id=d.person JOIN houses h ON h.id=p.house WHERE h.state='soumis' AND d.lineage=h.id AND d.status='PENDING'`,
      )
    : []
  const allocations = reg ? await rows(db, 'SELECT source,kind,goods FROM grants') : []
  const selections = houses.filter((h) => ['historique', 'reconnu'].includes(h.state))
  const publicWorks = mod
    ? await rows(
        db,
        `SELECT w.id,e.title,w.hidden FROM works w JOIN editions e ON e.work=w.id AND e.version=w.public_version`,
      )
    : []
  return (
    <Page title="Régie de l’Imperium" kicker="Administration">
      <section className="regie-dashboard" aria-label="Tableau de bord de la Régie">
        {reg && <div className="regie-priority">
          <div><h2>Actions prioritaires</h2><p>Accès immédiat au casting et aux commandes de la campagne.</p></div>
          <div className="actions">
            <LinkBtn href="/regie/casting">Personnages canoniques</LinkBtn>
            <LinkBtn href="/jeu/cabinet">Cabinet des Destinées</LinkBtn>
            <LinkBtn href="/regie/empereur">Administration de l’Empereur</LinkBtn>
            <LinkBtn href="/regie/inscrits" quiet>Gestion des inscrits</LinkBtn>
            <LinkBtn href="/regie?vue=joueurs#fiches" quiet>Fiches à examiner ({sheets.length})</LinkBtn>
            <LinkBtn href="/regie?vue=maisons#fondations" quiet>Fondations ({houses.filter(h=>h.state==='soumis').length})</LinkBtn>
          </div>
        </div>}
        <nav className="regie-dashboard-grid" aria-label="Domaines de gestion">
          {(reg||accounts||mod)&&<section className="regie-domain"><h3>Joueurs et personnages</h3>
            {(reg||accounts)&&<a href="/regie/inscrits">Gestion des inscrits</a>}
            {reg&&<><a href="/regie?vue=joueurs#fiches">Fiches à examiner ({sheets.length})</a><a href="/regie/casting">Personnages canoniques · fiches et invitations</a>{await auraEnabled(db)&&<a href="/regie/nexus">Décès, Nexus et Aura</a>}</>}
            {(accounts||mod)&&<a href="/regie?vue=joueurs#comptes">Comptes et modération</a>}
          </section>}
          {reg&&<><section className="regie-domain"><h3>Maisons et lignages</h3>
            <a href="/regie?vue=maisons#fondations">Fondations et reconnaissance</a><a href="/regie?vue=maisons#fiefs">Fiefs et blasons</a>
            <a href="/regie/noblesse">Registre de la noblesse</a><a href="/regie/lignages">Recherche généalogique</a>
            <a href="/regie/six-sceaux">Livre des Six Sceaux · archives privées</a>
            <a href="/regie?vue=maisons#familles">Liens familiaux</a><a href="/regie/inscrits">Administrateurs et mandats de Maison</a>
          </section><section className="regie-domain"><h3>Imperium et institutions</h3>
            <a href="/regie/empereur">Administration de l’Empereur</a><a href="/regie/casting?vue=couronne">Casting des ducs et personnages impériaux</a><a href="/regie/politique">Chambres et contrôle des lois</a>
            <a href="/regie?vue=campagne#campagne-v54">Phase de lancement et six duchés</a><a href="/regie?vue=archives#actes">Registre des actes</a>
          </section>
          {await economyTest(db)&&<section className="regie-domain"><h3>Stratégie et économie</h3>
            <a href="/regie/pilote">Suivi des cycles</a><a href="/regie/economie">Économie des Maisons</a><a href="/regie/economie-individuelle">Économie individuelle</a>
            <a href="/regie/guerres#manoeuvres-fondatrices">Manœuvres des six duchés</a><a href="/regie/guerres">Guerres et commandements</a><a href="/regie/table-de-guerre">Carte stratégique</a><a href="/regie/fiscalite">Fiscalité</a><a href="/regie/exploration">Exploration</a><a href="/regie/confins">Forces des confins</a>
          </section>}
          {await economyTest(db)&&<section className="regie-domain"><h3>Animation et métiers</h3>
            <a href="/regie/rencontres">Rencontres et missions</a><a href="/regie/comptoirs-imperium">Comptoirs · Catalogue et observatoire V6.0</a><a href="/regie/nexus-v1">Nexus · Santé, stases et boucliers</a><a href="/regie/professions">Greffe des professions</a><a href="/regie/possessions">Possessions</a><a href="/regie/ateliers">Ateliers</a>
          </section>}</>}
          {(edit||mod||reg||await allowed(db,a,'canon')||await allowed(db,a,'éditer','arts'))&&<section className="regie-domain"><h3>Univers et publications</h3>
            {(await allowed(db,a,'canon')||await allowed(db,a,'éditer','arts'))&&<a href="/regie/actualite">Actualité et Complaintes</a>}
            {await allowed(db,a,'canon')&&<a href="/regie/editions">Ouvrages publics</a>}
            {mod&&<a href="/regie/rumeurs">Modération des rumeurs</a>}
            {edit&&<a href="/bibliotheque/contribuer">Relecture éditoriale</a>}
            {reg&&await oracleEnabled(db)&&<><a href={oracleBudgetPath}>Oracle : budget et diagnostic</a><a href="/regie/revelations">Livre des Révélations</a></>}
          </section>}
          {(reg||support)&&<section className="regie-domain"><h3>Organisation et technique</h3>
            {reg&&<><a href="/regie?vue=technique#mandats">Accès techniques et mandats</a><a href="/regie?vue=archives#journal">Journal de la campagne</a></>}
            {support&&<a href="/regie?vue=support#aide">Aide ({tickets.filter(t=>!t.reply).length+publicTickets.filter(t=>!t.reply).length})</a>}
          </section>}
        </nav>
        {view&&<p><a href="/regie">Afficher tous les dossiers de la Régie</a></p>}
      </section>
      {reg && (
        <>
          {show('campagne')&&<section id="campagne-v54"><LaunchPanel a={a}/></section>}
          {show('joueurs')&&<section id="fiches">
            <Panel title="Fiches à examiner">
              {await economyTest(db) && await auraEnabled(db) &&
                <p><a href="/regie/nexus?vue=attribution#attribution">Fiches administratives actives et attributions d’Aura</a></p>}
              {!sheets.length && <Empty>Aucune fiche soumise.</Empty>}
              {sheets.map((p) => (
                <details className="record" key={p.id}>
                  <summary>
                    {p.sheet.nom} · {p.maison} · version {p.revision}
                  </summary>
                  <dl>
                    {Object.entries(p.sheet).map(([k, v]) => (
                      <div key={k}>
                        <dt>
                          <b>{k}</b>
                        </dt>
                        <dd>{String(v)}</dd>
                      </div>
                    ))}
                  </dl>
                  <Form action="examiner" back={back} values={{ id: p.id, revision: p.revision }}>
                    <Area name="motif" label="Motif de correction ou de refus" />
                    <div className="actions">
                      <Btn choice="approuvé">Approuver la fiche</Btn>
                      <Btn quiet choice="correction">
                        Demander une correction
                      </Btn>
                      <Btn quiet choice="refusé">
                        Refuser
                      </Btn>
                    </div>
                  </Form>
                </details>
              ))}
            </Panel>
          </section>}
          {show('maisons')&&<><section id="fondations">
            <Panel title="Fondations à reconnaître">
              {houses.filter((h) => h.state === 'soumis').length === 0 && (
                <Empty>Aucun dossier soumis.</Empty>
              )}
              {houses
                .filter((h) => h.state === 'soumis')
                .map((h) => (
                  <details className="record" key={h.id}>
                    <summary>
                      {h.name} · {h.selected.length} fiches · version {h.revision}
                    </summary>
                    <p>
                      {h.description} · {h.arms} · {h.motto}
                    </p>
                    {h.snapshot.image && (
                      <img width="100" alt="Blason soumis" src={'/media/' + h.snapshot.image} />
                    )}
                    {h.snapshot.charter?.origins && (
                      <p>
                        {h.snapshot.charter.branch} · {h.snapshot.charter.origins}
                      </p>
                    )}
                    <p>
                      Hommage version {h.snapshot.homage} accepté. Personnages inclus ·{' '}
                      {h.selected
                        .map((id: string) => recruits.find((x) => x.id === id)?.alias)
                        .join(', ')}
                      .
                    </p>
                    <p>
                      Lignage proposé · {h.snapshot.lineageName || 'Dossier antérieur à reprendre'}
                    </p>
                    {h.snapshot.nobles?.length ? (
                      <ul>
                        {h.snapshot.nobles.map((n: { person: string; revision: number }) => {
                          const d = claims.find(
                            (c) => c.person === n.person && c.revision === n.revision,
                          )
                          return (
                            <li key={n.person}>
                              {d?.nom} · {d?.basis} · Révision {n.revision} · {d?.provenance}
                            </li>
                          )
                        })}
                      </ul>
                    ) : (
                      <p>Aucun membre noble proposé au titre du lignage.</p>
                    )}
                    <p>
                      La reconnaissance attribue le titre de {rankLabel('LORD', h.address)} à la
                      personne qui fonde la Maison, active les personnages inclus et place la Maison
                      en Conservation. Elle inscrit 6 crédits. L’investiture inscrit également 4
                      vivres, 2 alliages, 1 Nacre et une légion.
                    </p>
                    <Form
                      action="reconnaître"
                      back={back}
                      values={{ maison: h.id, revision: h.revision }}
                    >
                      <p>
                        {h.snapshot?.world
                          ? 'Monde choisi · ' +
                            (draws.find((d) => d.house === h.id)?.name || 'Réservation à revoir')
                          : h.snapshot?.protectedIntake
                            ? 'Accueil protégé consenti'
                            : 'Le fondateur doit présenter son choix.'}
                      </p>
                      <Area name="motif" label="Motif de la décision" />
                      <div className="actions">
                        <Btn choice="reconnu">Reconnaître la Maison</Btn>
                        <Btn quiet choice="correction">
                          Demander une correction
                        </Btn>
                        <Btn quiet choice="refusé">
                          Refuser
                        </Btn>
                      </div>
                    </Form>
                  </details>
                ))}
              <details className="record">
                <summary>Projets en préparation</summary>
                {houses
                  .filter((h) => ['projet', 'correction', 'refusé'].includes(h.state))
                  .map((h) => (
                    <p key={h.id}>
                      <a href={'/fondation/' + h.id}>{h.name}</a> · {h.state}
                    </p>
                  ))}
              </details>
            </Panel>
          </section>
          <section id="fiefs">
            <ReceptionDesk houses={houses} fiefs={fiefs} />
            {designs.map((d) => (
              <Panel key={d.house} title={'Blason à examiner · ' + d.name}>
                <img width="150" src={'/media/' + d.pending_image} alt="Blason proposé" />
                <Form
                  action="examiner-blason"
                  back="/regie"
                  values={{ maison: d.house, image: d.pending_image }}
                >
                  <Area
                    name="motif"
                    label="Contrôle des droits, de la lisibilité et des armes historiques"
                    required
                  />
                  <Btn choice="approuver">Approuver le blason</Btn>
                  <Btn choice="refuser" quiet>
                    Refuser le blason
                  </Btn>
                </Form>
              </Panel>
            ))}
            <Panel title="Registre des fiefs">
              <details>
                <summary>Consulter les titres et le contrôle</summary>
                {fiefs.map((f) => (
                  <p key={f.id}>
                    <b>{f.name}</b> · {f.kind} · Titre{' '}
                    {houses.find((h) => h.id === f.holder)?.name || '—'} · Contrôle{' '}
                    {houses.find((h) => h.id === f.controller)?.name || '—'} · Ancestral{' '}
                    {houses.find((h) => h.id === f.ancestral)?.name || '—'} · Réservation{' '}
                    {houses.find((h) => h.id === draws.find((d) => d.fief === f.id)?.house)?.name ||
                      '—'}
                  </p>
                ))}
              </details>
            </Panel>
          </section>
          <Panel id="familles" title="Liens familiaux et personnages historiques">
            <a href="/jeu/registre">Accords des Maisons, archives et recours</a>
            {links.map((l) => (
              <Form
                key={l.id}
                action="famille"
                back={back}
                values={{ id: l.id, version: l.version }}
              >
                <p>
                  {l.nom_a} · {l.kind} · {l.nom_b} · {l.state}
                </p>
                <Btn choice="reconnaître" quiet>
                  Reconnaître le lien consenti
                </Btn>
              </Form>
            ))}
            <details>
              <summary>Ajouter un personnage historique</summary>
              <Form action="famille" back={back}>
                <Input name="nom" label="Nom du personnage" required />
                <Select
                  name="maison"
                  label="Maison"
                  items={selections.map((h) => [h.id, h.name])}
                  required
                />
                <Area name="présentation" label="Notice historique" required />
                <Btn choice="historique">Inscrire au lignage</Btn>
              </Form>
            </details>
          </Panel></>}
          {show('technique')&&<section id="mandats">
            <Panel title="Accueil et mandats">
              <details className="record">
                <summary>Droits d’administration</summary>
                <p>Un compte vérifié peut recevoir le mandat Régie. La personne devra se reconnecter après le changement.</p>
                {administrators.length ? <Form action="régie" back={back + '#mandats'}>
                  <Select name="compte" label="Compte" items={administrators.map(r =>
                    [r.id, r.alias + (r.admin ? ' · administration accordée' : '')])} required />
                  <Input name="motif" label="Motif" required />
                  <Btn choice="accorder-administration">Accorder le mandat Régie</Btn>
                  <Btn choice="retirer-administration" quiet>Retirer le mandat Régie</Btn>
                </Form> : <Empty>Aucun autre compte éligible.</Empty>}
              </details>
              {invitationOnly() && !await launchEnabled(db) && <details className="record">
                <summary>Autorisations d’inscription</summary>
                <p>Autorisez une adresse. Son titulaire pourra créer un compte après l’autorisation et devra confirmer son e-mail.</p>
                <Form action="régie" back={back + '#mandats'} values={{ choix: 'autoriser-inscription' }}>
                  <Input name="email" label="Adresse à autoriser" type="email" required />
                  <Input name="motif" label="Motif" required />
                  <Btn>Autoriser l’inscription</Btn>
                </Form>
                {registrationApprovals.length > 0 && <Form action="régie" back={back + '#mandats'} values={{ choix: 'retirer-inscription' }}>
                  <Select name="email" label="Adresse autorisée" items={registrationApprovals.map(r => r.email)} required />
                  <Input name="motif" label="Motif" required />
                  <Btn quiet>Retirer l’autorisation</Btn>
                </Form>}
              </details>}
              <details className="record">
                <summary>Ouvrir ou fermer le recrutement</summary>
                <Form action="régie" back={back} values={{ choix: 'accueil' }}>
                  <Select
                    name="maison"
                    label="Maison"
                    items={selections.map((h) => [
                      h.id,
                      h.name + ' · ' + (h.open ? 'ouverte' : 'fermée'),
                    ])}
                    required
                  />
                  <Select
                    name="ouvert"
                    label="Accueil"
                    items={[
                      ['oui', 'Ouvrir'],
                      ['non', 'Fermer'],
                    ]}
                    required
                  />
                  <Input name="motif" label="Motif" required />
                  <Btn>Appliquer</Btn>
                </Form>
              </details>
              <details className="record">
                <summary>Accorder ou révoquer un mandat</summary>
                <Form action="régie" back={back} values={{ choix: 'mandat' }}>
                  <Select
                    name="compte"
                    label="Titulaire"
                    items={recruits.map((x) => [x.id, x.alias])}
                    required
                  />
                  <Select
                    name="rôle"
                    label="Mandat"
                    items={['recruter', 'hommage', 'héraut', 'éditer']}
                    required
                  />
                  <Select
                    name="portée"
                    label="Maison ou service éditorial"
                    items={[
                      ...selections.map((h) => [h.id, h.name] as [string, string]),
                      'arts',
                      'sciences',
                      'archives',
                      'rédaction',
                    ]}
                    required
                  />
                  <Select
                    name="opération"
                    label="Opération"
                    items={['accorder', 'retirer']}
                    required
                  />
                  <Input name="motif" label="Motif" required />
                  <Btn>Appliquer au mandat</Btn>
                </Form>
              </details>
              <details className="record">
                <summary>Illustrateurs de la Guilde des Arts</summary>
                {illustrationCandidates.length ? (
                  <Form
                    action="régie"
                    back={back}
                    values={{
                      choix: 'mandat',
                      rôle: illustrationMandate.role,
                      portée: illustrationMandate.scope,
                    }}
                  >
                    <Select
                      name="compte"
                      label="Titulaire"
                      items={illustrationCandidates.map((person) => [
                        person.id,
                        person.alias + (person.illustrator ? ' · mandat accordé' : ''),
                      ])}
                      required
                    />
                    <Select
                      name="opération"
                      label="Reconnaissance par la Guilde des Arts"
                      items={['accorder', 'retirer']}
                      required
                    />
                    <Input name="motif" label="Motif" required />
                    <Btn>Mettre à jour le mandat d’illustration</Btn>
                  </Form>
                ) : (
                  <Empty>Aucun personnage disponible.</Empty>
                )}
              </details>
            </Panel>
          </section>}
        </>
      )}
      {(accounts || mod) && show('joueurs') && (
        <Panel id="comptes" title="Comptes et parcours">
          {indicator && (
            <dl className="facts">
              {Object.entries({
                comptes: 'Comptes',
                vérifiés: 'Adresses vérifiées',
                candidatures: 'Personnes en candidature',
                places: 'Places confirmées',
                approuvés: 'Fiches approuvées',
                actifs: 'Personnages actifs',
              }).map(([key, label]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{indicator[key]}</dd>
                </div>
              ))}
            </dl>
          )}
          <details>
            <summary>Consulter les parcours ({recruits.length})</summary>
            {recruits.map((c) => (
              <p key={c.id}>
                {c.alias} · {c.verified ? 'Vérifié' : 'À vérifier'} ·{' '}
                {c.suspended ? 'Suspendu' : c.state || 'Accueil'}
              </p>
            ))}
          </details>
          {accounts && legalRecipe() && <details>
            <summary>Examen de la majorité d’un compte</summary>
            <Form action="régie-majorité" back={back}>
              <Select name="compte" label="Compte à examiner" items={recruits.map(c=>[c.id,c.alias])} required/>
              <Select name="operation" label="Décision" items={[
                ['restreindre','Restreindre le jeu en ligne'],
                ['lever','Lever la restriction'],
              ]} required/>
              <Area name="motif" label="Motif administratif privé" max={1000} required/>
              <Btn>Enregistrer la décision</Btn>
            </Form>
          </details>}
          {mod && (
            <details>
              <summary>Modération</summary>
              <Form action="régie" back={back} values={{ choix: 'suspension' }}>
                <Select
                  name="compte"
                  label="Compte"
                  items={recruits.map((c) => [c.id, c.alias])}
                  required
                />
                <Select
                  name="suspendu"
                  label="Décision"
                  items={[
                    ['oui', 'Suspendre'],
                    ['non', 'Réactiver'],
                  ]}
                  required
                />
                <Input name="motif" label="Motif" required />
                <Btn>Appliquer</Btn>
              </Form>
              {publicWorks.length > 0 && (
                <Form action="régie" back={back} values={{ choix: 'masquer' }}>
                  <Select
                    name="ouvrage"
                    label="Publication"
                    items={publicWorks.map((w) => [w.id, w.title])}
                    required
                  />
                  <Select
                    name="masqué"
                    label="Visibilité"
                    items={[
                      ['oui', 'Masquer'],
                      ['non', 'Rétablir'],
                    ]}
                    required
                  />
                  <Input name="motif" label="Motif" required />
                  <Btn>Modifier la diffusion</Btn>
                </Form>
              )}
            </details>
          )}
        </Panel>
      )}
      {support && show('support') && (
        <section id="aide">
          <Panel title="Accompagnement et signalements">
            {!tickets.length && !publicTickets.length && <Empty>Aucune demande.</Empty>}
            {publicTickets.map((t) => (
              <details key={t.id} className="record">
                <summary>{t.subject} · Formulaire public</summary>
                <p>{t.message}</p>
                <Form action="régie" back={back} values={{ choix: 'répondre-public', id: t.id }}>
                  <Area
                    name="motif"
                    label="Réponse privée sur le lien de suivi"
                    value={t.reply}
                    required
                  />
                  <Btn>Enregistrer la réponse</Btn>
                </Form>
              </details>
            ))}
            {tickets.map((t) => (
              <details key={t.id} className="record">
                <summary>
                  {t.subject} · {t.alias} · {t.reply ? 'Traitée' : 'Ouverte'}
                </summary>
                <p>{t.message}</p>
                <Form action="régie" back={back} values={{ choix: 'répondre', id: t.id }}>
                  <Area name="motif" label="Réponse au joueur" value={t.reply} required />
                  <Btn>Envoyer la réponse</Btn>
                </Form>
              </details>
            ))}
          </Panel>
        </section>
      )}
      {reg && show('archives') && (
        <section id="actes">
          <Panel title="Registre des actes">
            {!acts.length && <Empty>Aucun acte enregistré.</Empty>}
            {acts.map((x) => (
              <details key={x.id} className="record">
                <summary>
                  {x.name} · {x.kind} · {new Date(x.created_at).toLocaleDateString('fr-BE')}
                </summary>
                <p>
                  Acte {x.id} · Règles {x.rules} · Validé par {x.alias}
                </p>
                {x.title_person && (
                  <p>
                    Titre enregistré · {rankLabel('LORD', x.title_address)} · {x.title_name}
                    {x.ended_at && ' · Titre terminé'}
                  </p>
                )}
                {x.details.suzerain && (
                  <p>
                    Suzerain · {houses.find((h) => h.id === x.details.suzerain)?.name} · Hommage
                    version {x.details.homage}
                  </p>
                )}
                {x.details.members?.map((m: { id: string; revision: number }) => (
                  <p key={m.id}>
                    {recruits.find((r) => r.id === m.id)?.alias} · Fiche version {m.revision}
                  </p>
                ))}
                {x.details.planète && (
                  <p>Fief ancestral · {fiefs.find((f) => f.id === x.details.planète)?.name}</p>
                )}
                <ul>
                  {allocations
                    .filter((g) => g.source === x.id)
                    .map((g, i) => (
                      <li key={i}>
                        {g.kind} ·{' '}
                        {Object.entries(g.goods)
                          .map(([k, v]) => String(v) + ' ' + k)
                          .join(', ')}
                      </li>
                    ))}
                </ul>
              </details>
            ))}
          </Panel>
        </section>
      )}
      {reg && show('archives') && (
        <section id="journal">
          <Panel title="Journal de la campagne">
            <details>
              <summary>Consulter les cent opérations les plus récentes</summary>
              {events.map((e) => (
                <p key={e.seq}>
                  <b>{e.action}</b> · {e.target} · {e.reason} ·{' '}
                  {new Date(e.created_at).toLocaleString('fr-BE')}
                </p>
              ))}
            </details>
          </Panel>
        </section>
      )}
    </Page>
  )
}
