import {CrestLink} from './institution-arms'
import { InstitutionLife } from './institution-life'
import { institutionArt } from '../lib/institution-art'
import { canonicalRecord } from '../lib/canonical-editor'
import { duchesses612, dynasticCorrections, inspectDuchess612, inspectDynasticCorrection } from '../lib/dynasty-rectifications'
import { notFound } from 'next/navigation'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { performerBrief, reviewRoles } from '../lib/dynasty-casting'
import { CharacterSeals } from './six-seals'
import { canonicalAssignmentDesk } from '../lib/dynasty-assignment'
import { castingOfficeKind } from '../lib/casting-reservations'
import { CastingReservations, crownCastingPath } from './casting-reservations'
import { launchEnabled } from '../lib/feudal-v54'
import { version, foldName } from '../lib/dynasty-import'
import { catalogue } from '../lib/catalogue'
import {
  Area,
  Btn,
  Empty,
  Form,
  Input,
  Page,
  Panel,
  Select,
  type R,
  type Search,
} from './shared'
import type { ReactNode } from 'react'

const office = '/regie/casting',
  desk = '/jeu/casting'
function Command({
  op,
  back,
  role = '',
  extra = {},
  children,
}: {
  op: string
  back: string
  role?: string
  extra?: Record<string, string>
  children: ReactNode
}) {
  return (
    <Form
      action="casting"
      back={back}
      values={{ operation: op, role, ...extra }}
    >
      {children}
    </Form>
  )
}
const confirm = (label: string) => (
  <label>
    <input type="checkbox" name="confirmer" value="oui" required />
    {label}
  </label>
)
export async function Crown({a=null}:{a?:Actor|null}={}) {
  const db = pool(),
    people = await rows(
      db,
      `SELECT d.ref,d.role,d.house,d.person,p.sheet->>'nom' name FROM approved_dynasties d JOIN people p ON p.id=d.person WHERE d.ref IN ('AE1','VA2','KR2','SE2') ORDER BY d.ref`,
    )
  const court = await rows(
    db,
    `SELECT a.person emperor,b.person companion,p.sheet->>'nom' name,c.label FROM dynasty_court_relations c JOIN approved_dynasties a ON a.person=c.subject JOIN approved_dynasties b ON b.person=c.companion JOIN people p ON p.id=b.person`,
  )
  const family = await rows(
    db,
    `SELECT d.person,p.sheet->>'nom' name,d.house,f.kind FROM approved_dynasties emperor JOIN family f ON (f.a=emperor.person OR f.b=emperor.person)
    JOIN approved_dynasties d ON d.person=CASE WHEN f.a=emperor.person THEN f.b ELSE f.a END JOIN people p ON p.id=d.person
    LEFT JOIN family_cases c ON c.link=f.id WHERE emperor.ref='AE1' AND f.state='reconnu' AND NOT coalesce(c.secret,false)
    AND (f.kind='union' OR (f.kind='filiation' AND f.a=emperor.person)) ORDER BY f.kind,name`,
  )
  return (
    <Page badge={<CrestLink id="couronne"/>} title="La Couronne" kicker="Vie impériale" room={{art:institutionArt('couronne')}}>
      <InstitutionLife id="couronne" a={a}/>
      <Panel title="La dignité impériale">
        <p>
          En 598, les Comtes électeurs ont confié la couronne à Élian III Aelys.
          Selon la Grande Charte des Sceaux, il leur reviendra de choisir son successeur parmi leurs pairs.
        </p>
        <a href="/bibliotheque/lignages/aelys">Lignage d’Aelys</a>
      </Panel>
      {!!people.length && (
        <Panel title="Figures de la cour en 612">
          {people.map((p) => (
            <p key={p.person}>
              <a href={'/personnages/' + p.person}>{p.name}</a> · {p.role}
            </p>
          ))}
          {court.map((c) => (
            <p key={c.companion}>
              Relation de cour ·{' '}
              <a href={'/personnages/' + c.companion}>{c.name}</a> · {c.label}
            </p>
          ))}
          {!!family.length && (
            <>
              <h3>Famille du souverain</h3>
              <ul>
                {family.map((f) => (
                  <li key={f.kind + f.person}>
                    {f.kind === 'union' ? 'Union' : 'Enfant'} ·{' '}
                    <a href={'/personnages/' + f.person}>{f.name}</a>
                  </li>
                ))}
              </ul>
            </>
          )}
          <a href="/bibliotheque/lignages/ordan">Lignage d’Ordan</a> ·{' '}
          <a href="/bibliotheque/lignages/varkhan">Lignage de Varkhan</a>
        </Panel>
      )}
    </Page>
  )
}
function Filters({ q, staff }: { q: Search; staff?: boolean }) {
  return (
    <form method="get" className="form">
      <Input name="q" label="Nom ou fonction" value={q.q} max={100} />
      <Select
        name="maison"
        label="Maison"
        empty="Toutes"
        value={q.maison}
        items={catalogue.houses.map((h) => [h.id, h.name])}
      />
      <Select
        name="genre"
        label="Genre du personnage"
        empty="Tous"
        value={q.genre}
        items={[
          ['H', 'Homme'],
          ['F', 'Femme'],
        ]}
      />
      <Select
        name="generation"
        label="Génération"
        empty="Toutes"
        value={q.generation}
        items={['0', '1', '2']}
      />
      <Input name="age" type="number" label="Âge en l’an 612" value={q.age} />
      {staff && (
        <Select
          name="statut"
          label="État du rôle"
          empty="Tous"
          value={q.statut}
          items={['ouvert', 'réservé', 'archive', 'attribué']}
        />
      )}
      <Btn>Filtrer</Btn>
    </form>
  )
}
const matches = (q: Search, p: R) =>
  (!q.maison || q.maison === p.house) &&
  (!q.genre || q.genre === p.gender) &&
  (!q.generation || q.generation === String(p.generation)) &&
  (!q.age || q.age === String(p.age)) &&
  (!q.statut || q.statut === p.status) &&
  (!q.q ||
    foldName(p.name + ' ' + p.role).includes(foldName(q.q.slice(0, 100))))
export async function Casting({ a, q }: { a: Actor | null; q: Search }) {
  const db = pool()
  const available = await rows(
    db,
    `SELECT r.candidate,d.person,d.house,p.sheet->>'nom' name,d.role,d.gender,d.biography,
    r.draft->>'generation' generation,612-(d.birth)::int age,'ouvert' status
    FROM approved_dynasties d JOIN dynasty_roles r ON r.person=d.person JOIN people p ON p.id=d.person
    WHERE r.status='ouvert' AND d.life='vivant' AND (p.account IS NULL OR p.account=$1) AND NOT EXISTS(SELECT FROM casting_requests x WHERE x.candidate=r.candidate AND x.state='attribué') ORDER BY d.house,name`,
    [a?.id ?? null],
  )
  if (a) {
    const personal = await rows(
      db,
      `SELECT r.candidate,r.person,r.house,p.sheet->>'nom' name,coalesce(ducal.details->>'label',r.draft->>'role_public_propose') role,r.draft->>'sexe_rp' gender,
      r.draft->>'presentation' biography,r.draft->>'generation' generation,612-(r.draft->>'naissance')::int age,r.status,true personal
      FROM dynasty_roles r JOIN dynasty_batches b ON b.version=r.version JOIN people p ON p.id=r.person JOIN houses h ON h.id=p.house
      LEFT JOIN acts ducal ON ducal.house=r.house AND ducal.kind='attestation-duchesse-612' AND ducal.details->>'person'=r.person::text AND ducal.details->>'ref'=r.ref
      WHERE b.approved_at IS NOT NULL AND p.account=$1 AND NOT p.published AND h.listed AND r.status='ouvert' AND r.draft->>'vie'='vivant'
      AND NOT EXISTS(SELECT FROM casting_requests x WHERE x.candidate=r.candidate AND x.state='attribué')`,
      [a.id],
    )
    available.push(...personal)
  }
  const brief = a ? await performerBrief(db, a.id) : null
  const requests = a
    ? await rows(
        db,
        `SELECT r.id,r.candidate,r.state,coalesce(p.sheet->>'nom',d.draft->>'nom') name FROM casting_requests r JOIN dynasty_roles d ON d.candidate=r.candidate LEFT JOIN people p ON p.id=d.person WHERE applicant=$1 ORDER BY r.created_at DESC`,
        [a.id],
      )
    : []
  const agreements = a
    ? await rows(
        db,
        `SELECT r.candidate,r.mapped,r.draft,r.consent,r.review_token FROM dynasty_roles r JOIN people p ON p.id=r.mapped WHERE r.person IS NULL AND p.account=$1`,
        [a.id],
      )
    : []
  const corrections=a ? (await Promise.all(dynasticCorrections.map(c=>inspectDynasticCorrection(db,c.ref))))
    .filter(c=>c.required.includes(a.id)) : []
  const own = a
    ? await one(db, 'SELECT id FROM people WHERE account=$1', [a.id])
    : null
  return (
    <Page title="Les dynasties" kicker="An 612">
      {brief && (
        <Panel title={'Mon rôle · ' + brief.name}>
          <a href="/personnage">Mon personnage</a>
          <h3>Tempérament</h3>
          <p>{brief.temperament}</p>
          <h3>Mes ambitions</h3>
          <p>{brief.objective}</p>
          {a&&<CharacterSeals a={a} person={brief.person} quiet/>}
        </Panel>
      )}
      {corrections.length>0 && <Panel title="Accords de lignage en attente">
        {corrections.map(c=><article key={c.change.ref}>
          <p>{c.change.previous} → {c.change.name}</p>
          {c.change.transmission && <p>Convention de transmission · {c.change.transmission} · an {c.change.year}</p>}
          {c.signed.includes(a!.id)?<p>Votre accord est consigné.</p>:
            <Command op="consentir-rectification" back={desk} extra={{ref:c.change.ref,relecture:c.fingerprint!}}>
              {confirm('J’accepte cette version de la rectification et la convention indiquée.')}
              <Btn>Enregistrer mon accord</Btn>
            </Command>}
        </article>)}
      </Panel>}
      {agreements.map((r) => (
        <Panel title="Rattachement à la dynastie" key={r.candidate}>
          <p>
            {r.draft.nom} · {r.draft.role_public_propose}
          </p>
          <p>{r.draft.presentation}</p>
          <p>
            La régie propose de rattacher cette notice et ses liens à votre personnage.
            La visibilité de votre fiche reste inchangée. Un lien ne peut apparaître
            au registre public que si les deux fiches concernées y figurent.
          </p>
          <ReviewEdges candidate={r.candidate} />
          {r.consent === a!.id ? (
            <p>Votre accord a été consigné.</p>
          ) : (
            <Command
              op="consentir"
              role={r.candidate}
              back={desk}
              extra={{ personne: r.mapped, relecture: r.review_token }}
            >
              <Btn>Accepter le rattachement de ma fiche</Btn>
            </Command>
          )}
        </Panel>
      ))}
      {!!requests.length && (
        <Panel title="Mes candidatures">
          {requests.map((r) => (
            <div key={r.id}>
              <p>
                {r.name} · {r.state}
              </p>
              {r.state === 'soumis' && (
                <Command
                  op="retirer"
                  role={r.candidate}
                  back={desk}
                  extra={{ demande: r.id }}
                >
                  <Btn quiet>Retirer ma candidature</Btn>
                </Command>
              )}
            </div>
          ))}
        </Panel>
      )}
      <Panel title="Rôles ouverts">
        {!!available.length && <Filters q={q} />}
        {available
          .filter((p) => matches(q, p))
          .map((p) => (
            <details className="record" key={p.person}>
              <summary>
                {p.name} · {p.age} ans
              </summary>
              <p>{p.role}</p>
              <p>{p.biography}</p>
              {p.personal ? (
                <a href="/personnage">Consulter ma fiche privée</a>
              ) : (
                <a href={'/personnages/' + p.person}>
                  Consulter la fiche publique
                </a>
              )}
              {a &&
              !brief &&
              (!own || own.id === p.person) &&
              !requests.some(
                (r) => r.candidate === p.candidate && r.state === 'soumis',
              ) ? (
                <Command op="candidater" role={p.candidate} back={desk}>
                  <Area name="motivation" label="Motivation" required />
                  <Input
                    name="disponibilites"
                    label="Disponibilités"
                    max={400}
                    required
                  />
                  <Area name="jeu" label="Quels aspects de ce rôle souhaitez-vous explorer ?" required />
                  <Btn>Déposer ma candidature</Btn>
                </Command>
              ) : (
                !a && (
                  <p>
                    <a href="/jeu/casting">
                      Accéder à mon espace de candidature
                    </a>
                  </p>
                )
              )}
            </details>
          ))}
        {!available.some((p) => matches(q, p)) && (
          <Empty>Aucun rôle ouvert pour cette sélection.</Empty>
        )}
        {own && !brief && (
          <p>
            Vous avez déjà un personnage. La régie peut étudier son rattachement
            à l’une des dynasties.
          </p>
        )}
      </Panel>
    </Page>
  )
}
export async function CastingOffice({ a, q }: { a: Actor; q: Search }) {
  const db = pool()
  if (!(await allowed(db, a, 'régie'))) notFound()
  const batch = await one(
    db,
    'SELECT version,digest,approved_at FROM dynasty_batches WHERE version=$1',
    [version],
  )
  if (!batch)
    return (
      <Page title="Les dynasties" kicker="Régie">
        <Empty>Aucun dossier de dynastie importé.</Empty>
      </Page>
    )
  if(q.canon && batch.approved_at) {
    const r=await canonicalRecord(db,a,q.canon)
    if(!r) notFound()
    const back=office+'?canon='+r.candidate
    const extra={personne:r.person,revision:String(r.revision)}
    return <Page title={r.name} kicker={'Canon · '+r.house+' · '+r.ref}>
      <a href={office}>Retour aux personnages canoniques</a>
      <p>Enregistrez une rubrique à la fois. Chaque enregistrement recharge la fiche.</p>
      <Panel title="Informations publiques">
        <p>Ces textes apparaissent sur la fiche lorsqu’elle est publiée. La fonction est descriptive et ne confère aucun titre.</p>
        {r.introduction && r.introduction!==r.biography && <p>La présentation personnelle distincte du joueur sera conservée.</p>}
        <Command op="canon-public" role={r.candidate} back={back} extra={extra}>
          {r.attestation?<p>Fonction fixée par acte ducal · {r.attestation}</p>:<Area label="Fonction publique" name="fonction" value={r.label} max={250} required/>}
          <Area label="Biographie canonique" name="biographie" value={r.biography} rows={10} max={6000} required/>
          {confirm('Je confirme que ces informations peuvent être publiques.')}
          <Btn>Enregistrer les informations publiques</Btn>
        </Command>
      </Panel>
      {r.temperament!=null && <Panel title="Consignes confidentielles">
        <p>Le tempérament et l’objectif sont accessibles à l’interprète du rôle. La note reste réservée à la Régie.</p>
        <Command op="canon-prive" role={r.candidate} back={back} extra={extra}>
          <Area label="Tempérament" name="temperament" value={r.temperament} rows={5} max={6000} required/>
          <Area label="Objectif de jeu" name="objectif" value={r.objective} rows={5} max={6000} required/>
          <Area label="Note interne de la Régie" name="note" value={r.staff_note??''} rows={4} max={6000}/>
          {confirm('Je confirme la modification des consignes confidentielles.')}
          <Btn>Enregistrer les consignes</Btn>
        </Command>
      </Panel>}
    </Page>
  }
  const roles = await reviewRoles(db)
  const direct=batch.approved_at && await launchEnabled(db) ? await canonicalAssignmentDesk(db):null
  const crown=q.vue==='couronne'
  const currentDesk=crown?crownCastingPath:office
  const directRoles=direct?.roles.filter(r=>(castingOfficeKind(r.ref,r.title_person===r.person&&!r.title_ended_at)!=='maison')===crown)??[]
  const assignmentQuery=new URLSearchParams({maison:q.maison||'',compte:q.compte||''})
  if(crown)assignmentQuery.set('vue','couronne')
  const selectedAccount=q.compte?'compte='+encodeURIComponent(q.compte):''
  const requests = await rows(
    db,
    `SELECT x.*,a.alias FROM casting_requests x JOIN accounts a ON a.id=x.applicant ORDER BY x.created_at DESC`,
  )
  const members = await rows(
    db,
    "SELECT id,house,sheet->>'nom' name,published FROM people ORDER BY name",
  )
  const duchesses=await Promise.all(duchesses612.map(c=>inspectDuchess612(db,c.ref)))
  const corrections=await Promise.all(dynasticCorrections.map(c=>inspectDynasticCorrection(db,c.ref)))
  const conflicts = roles.filter((r) => r.check.reasons.length)
  return (
    <Page title="Personnages canoniques" kicker="Régie de l’Imperium">
      <div className="actions"><a href="/regie">Retour à la Régie</a><a href="/regie/inscrits">Désigner un administrateur de Maison</a></div>
      <p>Choisissez un personnage, partagez sa fiche publique et créez le lien d’invitation destiné à son joueur.</p>
      <p>Le mandat « Administration de la Maison » peut être confié à un membre actif sans titre ducal. Après l’attribution de son personnage, accordez ce mandat dans la gestion des inscrits.</p>
      <nav className="section-tabs" aria-label="Casting de la Régie">
        <a href={office+(selectedAccount?'?'+selectedAccount:'')} aria-current={crown?undefined:'page'}>Personnages des Maisons</a>
        <a href={crownCastingPath+(selectedAccount?'&'+selectedAccount:'')} aria-current={crown?'page':undefined}>Ducs et personnages impériaux</a>
      </nav>
      {batch.approved_at && <details className="record"><summary>Modifier les informations canoniques</summary>
        <form className="form" method="get" action={office}>
          <Select name="canon" label="Tous les personnages, y compris les figures historiques" required
            items={roles.filter(r=>r.person).map(r=>[r.candidate,(members.find(m=>m.id===r.person)?.name||r.draft.nom)+' · '+r.ref])}/>
          <Btn>Ouvrir la fiche canonique</Btn>
        </form>
      </details>}
      {direct&&<CastingReservations roles={direct.roles} back={currentDesk} crown={crown} selectedRole={q.role} selectedAccount={q.compte}/>}
      <p><a href="/regie/six-sceaux">Le Livre des Six Sceaux · confidences et chroniques privées</a></p>
      {direct && <Panel title="Attribuer un personnage canonique" id="attribution-directe">
        <p>Choisissez une fiche vivante et un compte joueur admis. L’attribution active le personnage, sa Maison et ses correspondances. Le métier reste au choix du joueur. Si une invitation existe, sélectionnez le compte invité après son accord. La réservation sera utilisée automatiquement.</p>
        {crown&&<p>Ce volet réunit les rôles ducaux et impériaux. Les fiches historiques non jouables, dont celle du souverain tant que son statut est historique, relèvent de leur procédure propre.</p>}
        <p><strong>{directRoles.filter(r=>!r.invited&&!r.account&&!r.assigned&&r.state==='distribution').length}</strong> personnages disponibles · <strong>{directRoles.filter(r=>r.account&&r.state==='actif').length}</strong> personnages actifs.</p>
        <form method="get" action={office} className="form"><Select name="maison" label="Filtrer par Maison" value={q.maison} items={catalogue.houses.map(h=>[h.id,h.name])} empty="Toutes les Maisons"/>{crown&&<input type="hidden" name="vue" value="couronne"/>}{q.compte&&<input type="hidden" name="compte" value={q.compte}/>}<Btn quiet>Filtrer les personnages</Btn></form>
        <Command op="attribuer-direct" back={office+'?'+assignmentQuery+'#attribution-directe'}>
          <Select name="role" label="Personnage canonique" required items={directRoles.filter(r=>!q.maison||r.house===q.maison).map(r=>[r.candidate,r.name+' · '+r.house_name+(r.alias?' · '+r.alias+' ('+r.state+')':r.assigned?' · Attribution en cours':r.invited?' · Invitation en cours':' · Disponible')])}/>
          <Select name="compte" label="Compte joueur" required value={direct.accounts.some(a=>a?.id===q.compte)?q.compte:''}
            items={direct.accounts.filter(a=>a!==null).map(a=>[a!.id,a!.alias+' · '+a!.email+(a!.character_name?' · '+a!.character_name:' · Sans personnage')])}/>
          <label className="check"><input type="checkbox" name="duc" value="oui"/> Désigner aussi ce personnage duc ou duchesse de sa Maison fondatrice (titre vacant ou déjà porté par cette fiche uniquement).</label>
          <Area name="motif" label="Motif de la décision (facultatif)" max={1000}/>
          {confirm('J’ai vérifié le compte et l’identité canonique ; je confirme leur rattachement et l’activation du personnage.')}
          <Btn>Attribuer et activer le personnage</Btn>
        </Command>
        <p>Un compte déjà lié à une autre fiche, une identité décédée ou occupée, ou un titre ducal porté par une autre personne ne peut être écrasé par ce formulaire.</p>
        <details className="record"><summary>Consulter les personnages vivants et leur interprète</summary>
          {directRoles.map(r=><p key={r.candidate}><strong>{r.name}</strong> · {r.house_name} · {r.alias?r.alias+' · '+r.state:r.assigned?'Casting attribué':'Disponible'}{r.title_person===r.person&&!r.title_ended_at?' · Titulaire ducal':''}</p>)}
        </details>
      </Panel>}
      <Panel title="Revue des notices et des liens">
        <p>
          {roles.length} notices ·{' '}
          {batch.approved_at
            ? 'Édition approuvée'
            : conflicts.length + (conflicts.length === 1 ? ' rapprochement en attente' : ' rapprochements en attente')}
        </p>
        {!batch.approved_at && (
          <>
            <details>
              <summary>
                Relire les filiations, les unions et la relation de cour
              </summary>
              <ReviewEdges />
            </details>
            <Command
              op="publier"
              back={office}
              extra={{ revision: batch.digest }}
            >
              {confirm(
                'J’approuve les notices, les dates, les rapprochements et les relations de cette édition.',
              )}
              {!conflicts.length && (
                <Btn>Publier cette édition des dynasties</Btn>
              )}
            </Command>
          </>
        )}
      </Panel>
      <Panel title="Duchesses de l’an 612">
        {duchesses.map(d=><article key={d.subject.ref}>
          <h3>{d.subject.name}</h3>
          {d.attested && <p>{d.subject.label} · Attestation inscrite.</p>}
          {d.conflict && <p>Un titre ou un acte existe pour une autre fiche. Examiner le registre de la Maison.</p>}
          {!d.attested && d.ready && <Command op="attester-duchesse" back={office}
            extra={{ref:d.subject.ref,personne:d.record!.person}}>
            {confirm('J’inscris cette attestation dynastique dans le registre.')}
            <Btn>Inscrire l’attestation</Btn>
          </Command>}
          {!d.conflict && !d.ready && <p>La fiche doit correspondre au dossier approuvé.</p>}
        </article>)}
      </Panel>
      <Panel title="Rectifications dynastiques de l’an 612">
        {corrections.map(c=><article className="record" key={c.change.ref}>
          <h3>{c.change.previous} → {c.change.name}</h3>
          {c.change.reason && <p>{c.change.reason} · Union de l’an {c.change.year}</p>}
          {c.applied?<p>Rectification consignée.</p>:c.block?<p>{c.block}</p>:<>
            <p>{c.signed.length} / {c.required.length} accords reçus.</p>
            {c.required.every(id=>c.signed.includes(id)) && <Command op="appliquer-rectification" back={office}
              extra={{ref:c.change.ref,relecture:c.fingerprint!}}>
              {confirm('J’ai vérifié le registre et j’applique cette rectification à la fiche rapprochée.')}
              <Btn>Inscrire la rectification</Btn>
            </Command>}
          </>}
        </article>)}
      </Panel>
      <Panel title="Distribution">
        <Filters q={q} staff />
        {roles.map((r) => {
          const d = r.draft,
            related = requests.filter((x) => x.candidate === r.candidate)
          const role=duchesses.find(item=>item.attested && item.subject.ref===r.ref)?.subject.label || d.role_public_propose
          const correction = corrections.find(item => item.applied && item.change.ref === r.ref)
          const name = correction && r.person ? members.find(member => member.id === r.person)?.name || d.nom : d.nom
          const status = related.some((x) => x.state === 'attribué')
            ? 'attribué'
            : r.status
          if (
            !matches(q, {
              house: r.house,
              role,
              name,
              gender: d.sexe_rp,
              generation: d.generation,
              age: (d.deces ?? 612) - d.naissance,
              status,
            })
          )
            return null
          return (
            <details key={r.candidate} className="record">
              <summary>
                {name} · {status}
              </summary>
              <p>
                {role} · {d.naissance}
                {d.deces ? '–' + d.deces : ''} · {r.ref}
              </p>
              <p>{d.presentation}</p>
              {!batch.approved_at && (
                <>
                  <p>
                    {r.check.reasons.join(' · ') ||
                      (r.check.existing
                        ? 'Fiche existante conservée'
                        : 'Création proposée')}
                  </p>
                  <Command op="rapprocher" back={office} role={r.candidate}>
                    <Select
                      name="personne"
                      label="Fiche existante à conserver"
                      value={r.mapped || ''}
                      items={members
                        .filter((m) => m.house === r.house)
                        .map((m) => [
                          m.id,
                          (m.name || m.id) +
                            (m.published ? '' : ' · fiche privée'),
                        ])}
                      required
                    />
                    <Btn>Proposer ce rapprochement</Btn>
                  </Command>
                </>
              )}
              {batch.approved_at &&
                d.vie === 'vivant' &&
                status !== 'attribué' && (
                  <Command op="statut" role={r.candidate} back={office}>
                    <Select
                      name="statut"
                      label="Disponibilité"
                      items={['ouvert', 'réservé']}
                      value={r.status}
                      required
                    />
                    <Btn>Enregistrer la disponibilité</Btn>
                  </Command>
                )}
              {related.map((x) => (
                <section key={x.id}>
                  <h3>
                    {x.alias} · {x.state}
                  </h3>
                  <p>{x.motivation}</p>
                  <p>Disponibilités · {x.availability}</p>
                  <p>Jeu souhaité · {x.play_style}</p>
                  {(x.state === 'soumis'
                    ? ['attribuer', 'refuser']
                    : x.state === 'attribué'
                      ? ['passation']
                      : []
                  ).map((op) => (
                    <Command
                      key={op}
                      op={op}
                      role={r.candidate}
                      back={office}
                      extra={{ demande: x.id }}
                    >
                      <Area
                        name="motif"
                        label="Motif de la décision (facultatif)"
                        max={600}
                      />
                      {op !== 'refuser' &&
                        confirm(
                          op === 'attribuer'
                            ? 'J’ai vérifié le compte et l’identité à attribuer.'
                            : 'Je confirme le retrait du contrôle de ce rôle.',
                        )}
                      <Btn>
                        {op === 'attribuer'
                          ? 'Attribuer le rôle'
                          : op === 'refuser'
                            ? 'Refuser la candidature'
                            : 'Clore la passation'}
                      </Btn>
                    </Command>
                  ))}
                </section>
              ))}
            </details>
          )
        })}
      </Panel>
    </Page>
  )
}
async function ReviewEdges({ candidate }: { candidate?: string } = {}) {
  const db = pool(),
    edges = await rows(
      db,
      `SELECT x.value->>'kind' kind,a.draft->>'nom' first,b.draft->>'nom' second_name,x.value->>'annee' link_year FROM dynasty_batches d CROSS JOIN LATERAL jsonb_array_elements(d.family_proposals||d.court_proposals) x
  JOIN dynasty_roles a ON a.candidate=(x.value->>'a')::uuid JOIN dynasty_roles b ON b.candidate=(x.value->>'b')::uuid WHERE d.version=$1 AND ($2::uuid IS NULL OR $2 IN(a.candidate,b.candidate))`,
      [version, candidate ?? null],
    )
  return (
    <ul>
      {edges.map((e, i) => (
        <li key={i}>
          {e.first} {e.kind === 'filiation' ? '→' : '—'} {e.second_name} ·{' '}
          {e.kind || 'Relation de cour'} {e.link_year}
        </li>
      ))}
    </ul>
  )
}
