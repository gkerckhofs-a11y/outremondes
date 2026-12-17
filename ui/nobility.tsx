import { effectiveMandatesSql } from '../lib/house-mandates'
import { rankLabel } from '../lib/identity'
import { recognizedHouseTitle } from '../lib/recognized-ranks'
import { books } from '../lib/catalogue'
import { notFound } from 'next/navigation'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { latestDeclaration } from '../lib/nobility'
import { basisNames, claimStates, kindNames, situationNames } from '../lib/nobility-labels'
import { LineageFields } from './lineage-fields'
import { Area, Btn, Empty, Form, Input, Page, Panel, Select } from './shared'

const desk = '/regie/noblesse'
export async function ClaimEditor({ person, home }: { person: string; home: string }) {
  const db = pool()
  const [claim, house, options, links] = await Promise.all([
    latestDeclaration(db, person),
    one(db, 'SELECT id,name FROM houses WHERE id=$1', [home]),
    rows<{ id: string; name: string }>(
      db,
      `SELECT l.id,l.name FROM noble_lineages l JOIN houses h ON h.id=l.id WHERE h.listed OR l.id=$1 OR EXISTS(SELECT 1 FROM nobility_recognitions n JOIN nobility_acts a ON n.source=a.id WHERE n.person=$2 AND n.kind='LINEAGE' AND n.status='ACTIVE' AND a.house=l.id) ORDER BY l.name`,
      [home, person],
    ),
    rows<{ id: string; name: string; basis: string }>(
      db,
      `SELECT f.id,coalesce(p.sheet->>'nom','Parent') name,CASE f.kind WHEN 'filiation' THEN 'FILIATION' ELSE 'ADOPTION' END basis
      FROM family f JOIN people p ON p.id=f.a WHERE f.b=$1 AND f.kind IN ('filiation','adoption') AND f.state='reconnu' ORDER BY name`,
      [person],
    ),
  ])
  if (!house) return null
  return (
    <LineageFields
      current={
        claim
          ? {
              revision: claim.revision,
              situation: claim.situation,
              lineage: claim.lineage,
              basis: claim.basis,
              family_link: claim.family_link,
              consent: claim.consent,
              provenance: claim.provenance,
              visibility: claim.visibility,
            }
          : null
      }
      home={{ id: house.id, name: house.name }}
      options={options}
      links={links}
    />
  )
}
export function PublicNobility({ eligible, kinds }: { eligible: boolean; kinds: string[] }) {
  return (
    <>
      <p>
        {eligible
          ? 'Droit de port reconnu pour la lame et le bouclier nobiliaire ordinaires.'
          : 'Aucun droit de port nobiliaire reconnu.'}
      </p>
      {kinds.length > 0 && <p>Motifs publics · {kinds.map((k) => kindNames[k]).join(', ')}</p>}
    </>
  )
}
export async function PrivateNobility({
  person,
  home,
  edit = false,
}: {
  person: string
  home: string
  edit?: boolean
}) {
  const db = pool()
  const [d, grounds, title, mandates] = await Promise.all([
    latestDeclaration(db, person),
    rows(
      db,
      `SELECT n.kind,n.status,n.visibility,l.name FROM nobility_recognitions n JOIN nobility_acts a ON a.id=n.source LEFT JOIN noble_lineages l ON l.id=a.house WHERE n.person=$1 ORDER BY n.effective_at`,
      [person],
    ),
    one(
      db,
      `SELECT h.name,t.house,act.kind,act.details->>'rang' rank,p.sheet->>'formeAdresse' address
      FROM titles t JOIN people p ON p.id=t.person JOIN houses h ON h.id=t.house
      JOIN acts act ON act.id=t.act AND act.house=t.house WHERE t.person=$1 AND t.ended_at IS NULL
      ORDER BY (t.house=p.house) DESC,act.created_at DESC,t.house LIMIT 1`,
      [person],
    ),
    rows(
      db,
      `SELECT m.role FROM mandates m JOIN people p ON p.account=m.account WHERE p.id=$1 AND m.role IN ('recruter','hommage','héraut','éditer') ORDER BY m.role`,
      [person],
    ),
  ])
  const active = grounds.filter((g) => g.status === 'ACTIVE')
  return (
    <Panel title="Noblesse et droits reconnus">
      <p>
        Titre féodal ·{' '}
        {title ? recognizedHouseTitle(title.house,title.kind,title.rank,title.address) + ' de la Maison ' + title.name : 'Aucun titre'}
      </p>
      <p>Mandats · {[...new Set(mandates.map((m) => m.role))].join(', ') || 'Aucun mandat'}</p>
      <PublicNobility
        eligible={active.length > 0}
        kinds={[
          ...new Set<string>(active.filter((g) => g.visibility === 'PUBLIC').map((g) => g.kind)),
        ]}
      />
      {d && (
        <p>
          Déclaration ·{' '}
          {situationNames[d.situation as keyof typeof situationNames] || 'Prétention antérieure'} ·{' '}
          {claimStates[d.status]}
          {d.decision_note && ' · ' + d.decision_note}
        </p>
      )}
      {grounds.length > 0 && (
        <details>
          <summary>Mes reconnaissances</summary>
          <ul>
            {grounds.map((g, i) => (
              <li key={i}>
                {kindNames[g.kind]}
                {g.kind === 'LINEAGE' && g.name ? ' · ' + g.name : ''} ·{' '}
                {g.status === 'ACTIVE' ? 'En vigueur' : 'Révoquée'} ·{' '}
                {g.visibility === 'PUBLIC' ? 'Motif public' : 'Motif confidentiel'}
              </li>
            ))}
          </ul>
        </details>
      )}
      {edit && (
        <details>
          <summary>Déclarer ou actualiser ma situation</summary>
          <Form action="déclaration-lignage" back="/personnage">
            <ClaimEditor person={person} home={home} />
            <Btn>Enregistrer ma déclaration</Btn>
          </Form>
        </details>
      )}
    </Panel>
  )
}
export async function NobilityDesk({ a }: { a: Actor }) {
  const db = pool(),
    staff = await allowed(db, a, 'régie')
  const scopes = (
    await rows(db, `SELECT scope FROM ${effectiveMandatesSql} rights WHERE account=$1 AND role='héraut'`, [a.id])
  ).map((x) => x.scope)
  if (!staff && !scopes.length) notFound()
  const queue = await rows(
    db,
    `SELECT d.*,p.sheet->>'nom' nom, h.name maison FROM (SELECT DISTINCT ON(person) * FROM lineage_declarations ORDER BY person,revision DESC) d
    JOIN people p ON p.id=d.person LEFT JOIN houses h ON h.id=d.lineage WHERE d.status IN ('PENDING','LEGACY_REVIEW') AND ($1 OR (d.lineage=ANY($2::text[]) AND d.status='PENDING')) ORDER BY d.created_at`,
    [staff, scopes],
  )
  const grounds = await rows(
    db,
    `SELECT n.person,n.kind,n.source,n.visibility,CASE WHEN $1 THEN p.sheet->>'formeAdresse' ELSE public_rp_identity(p.sheet)->>'formeAdresse' END address,p.sheet->>'nom' nom,h.name FROM nobility_recognitions n JOIN nobility_acts a ON a.id=n.source JOIN people p ON p.id=n.person LEFT JOIN houses h ON h.id=a.house WHERE n.status='ACTIVE' AND ($1 OR (n.kind='LINEAGE' AND a.house=ANY($2::text[]))) ORDER BY nom,n.kind`,
    [staff, scopes],
  )
  const old = staff
    ? await rows(
        db,
        "SELECT h.id,h.name FROM houses h WHERE h.state='reconnu' AND NOT EXISTS(SELECT 1 FROM noble_lineages l WHERE l.id=h.id) ORDER BY name",
      )
    : []
  const historical = staff
    ? await rows(db, "SELECT id,sheet->>'nom' nom FROM people WHERE historical ORDER BY nom")
    : []
  const lineages = staff ? await rows(db, 'SELECT id,name FROM noble_lineages ORDER BY name') : []
  return (
    <Page title="Registre de la noblesse" kicker="Régie et hérauts">
      <Panel title="Déclarations à examiner">
        {!queue.length && <Empty>Aucune demande en attente.</Empty>}
        {queue.map((d) => (
          <details key={d.person} className="record">
            <summary>
              {d.nom || 'Personnage'} · {d.maison || 'Relecture d’archive'}
            </summary>
            <p>
              {basisNames[d.basis] || 'Prétention à préciser'} · Révision {d.revision}
            </p>
            <p>{d.provenance}</p>
            {d.family_link && <p>Lien familial attesté · {d.family_link}</p>}
            {d.archive_reference && (
              <a
                href={
                  '/bibliotheque/' +
                  d.archive_reference.split('@')[0] +
                  '#' +
                  d.archive_reference.split('#')[1]
                }
              >
                Ouvrir le passage de référence
              </a>
            )}
            <p>
              {d.archive_reference
                ? 'Source publique à examiner · ' + d.archive_reference
                : d.consent
                  ? 'Consentement personnel enregistré.'
                  : 'Une nouvelle déclaration consentie est nécessaire.'}
            </p>
            {d.status === 'PENDING' && (
              <Form
                action="examiner-lignage"
                back={desk}
                values={{
                  personne: d.person,
                  déclarationRevision: d.revision,
                  choix: 'reconnaître',
                }}
              >
                <Area
                  label="Attestation motivée de l’autorité du lignage"
                  name="attestation"
                  required
                />
                <Btn>Reconnaître cette admission</Btn>
              </Form>
            )}
            <Form
              action="examiner-lignage"
              back={desk}
              values={{ personne: d.person, déclarationRevision: d.revision, choix: 'refuser' }}
            >
              <Input name="motif" label="Motif communicable" required />
              <Btn quiet>Refuser cette demande</Btn>
            </Form>
          </details>
        ))}
      </Panel>
      {historical.length > 0 && (
        <details className="record">
          <summary>Présenter une source pour un personnage historique</summary>
          <Form action="sourcer-archive" back={desk}>
            <Select
              name="personne"
              label="Personnage historique"
              items={historical.map((x) => [x.id, x.nom])}
              required
            />
            <Select
              name="lignage"
              label="Lignage explicitement attesté"
              items={lineages.map((x) => [x.id, x.name])}
              required
            />
            <Select
              name="livre"
              label="Ouvrage public de référence"
              items={(await books())
                .filter((b) => b.category === 'monde')
                .map((b) => [b.slug, b.title])}
              required
            />
            <Area
              name="citation"
              label="Passage exact attestant l’appartenance au lignage"
              required
            />
            <label className="check">
              <input type="checkbox" name="visibilité" value="PUBLIC" />
              Rendre le motif publiable après la seconde relecture.
            </label>
            <Btn>Soumettre la source à une autre personne habilitée</Btn>
          </Form>
        </details>
      )}
      {old.length > 0 && (
        <Panel title="Lignages des Maisons anciennes">
          <Form action="attester-lignage" back={desk}>
            <Select
              name="maison"
              label="Maison ancienne reconnue"
              items={old.map((h) => [h.id, h.name])}
              required
            />
            <Input name="nomLignage" label="Nom du lignage attesté" required />
            <Area
              name="attestation"
              label="Acte ou référence canonique vérifiée par la régie"
              required
            />
            <Btn>Attester le lignage</Btn>
          </Form>
        </Panel>
      )}
      <Panel title="Motifs en vigueur">
        {grounds.map((g) => (
          <details className="record" key={g.person + g.kind + g.source}>
            <summary>
              {g.nom} · {kindNames[g.kind]} ·{' '}
              {g.kind === 'TITLE' && rankLabel('LORD', g.address) + ' · '}
              {g.name}
            </summary>
            <p>
              Acte {g.source} · {g.visibility === 'PUBLIC' ? 'Public' : 'Confidentiel'}
            </p>
            <Form
              action="révoquer-noblesse"
              back={desk}
              values={{ personne: g.person, nature: g.kind, acte: g.source }}
            >
              <Area label="Motif de la révocation" name="motif" required />
              <Btn quiet>Révoquer ce seul motif</Btn>
            </Form>
          </details>
        ))}
      </Panel>
    </Page>
  )
}
