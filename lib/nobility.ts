import { allowed, audit, field, one, requireThat, type Actor, type Db, type Fields } from './db'
import { books } from './catalogue'
import { recalc } from './recruit'

import { basisNames, situationNames } from './nobility-labels'
export const latestDeclaration = (db: Db, person: string) =>
  one(db, 'SELECT * FROM lineage_declarations WHERE person=$1 ORDER BY revision DESC LIMIT 1', [
    person,
  ])
const established = (db: Db, id: string) =>
  one(db, 'SELECT 1 FROM noble_lineages WHERE id=$1', [id])
const authorized = async (db: Db, a: Actor, id: string) =>
  (await allowed(db, a, 'régie')) || (await allowed(db, a, 'héraut', id))

export function rejectDirectGrant(f: Fields) {
  for (const key of [
    'kind',
    'source',
    'sourceActId',
    'eligible',
    'isNoble',
    'noble',
    'motifNoblesse',
    'rightToBear',
    'droitPort',
    'status',
    'MERIT',
  ])
    requireThat(
      !(key in f),
      'déclaration',
      'Une déclaration personnelle ne peut pas octroyer un droit.',
    )
}

export async function declareStatus(db: Db, a: Actor, person: string, f: Fields) {
  rejectDirectGrant(f)
  const p = await one(db, `SELECT p.id,p.account,coalesce(p.house,(SELECT s.house FROM seats s JOIN houses h ON h.id=s.house WHERE s.account=p.account AND s.state='préparatoire' AND h.state IN ('projet','correction','refusé','soumis') AND EXISTS(SELECT FROM independent_players i WHERE i.id=p.id))) house FROM people p WHERE p.id=$1`, [person])
  requireThat(p?.account === a.id && p.house, 'accès', 'Cette déclaration est personnelle.')
  const previous = await latestDeclaration(db, person)
  requireThat(
    Number(f.déclarationRevision || '0') === (previous?.revision || 0),
    'revision_obsolète',
    'Rechargez votre déclaration de lignage.',
  )
  const situation = field(f, 'situation', 24)
  requireThat(
    Object.hasOwn(situationNames, situation),
    'déclaration',
    'Choisissez une situation reconnue par les règles.',
  )
  let lineage: string | null = null,
    basis: string | null = null,
    link: string | null = null,
    note = '',
    consent = false,
    visibility = 'PRIVATE'
  if (situation !== 'RETINUE') {
    lineage = situation === 'LINEAGE' ? p.house : field(f, 'lignage', 120)
    requireThat(
      situation === 'LINEAGE'
        ? !f.lignage || f.lignage === p.house
        : lineage !== p.house && (await established(db, lineage!)),
      'lignage',
      'Choisissez le lignage concerné. Un lignage extérieur doit déjà être attesté.',
    )
    basis = field(f, 'fondement', 24)
    requireThat(Object.hasOwn(basisNames, basis), 'source', 'Fondement de lignage inconnu.')
    note = field(f, 'provenance', 1500)
    consent = f.consentement === 'oui'
    requireThat(
      consent,
      'consentement',
      'Votre consentement est nécessaire pour demander une admission.',
    )
    visibility = f.visibilité === 'PUBLIC' ? 'PUBLIC' : 'PRIVATE'
    if (basis !== 'ADMISSION') {
      link = field(f, 'parenté', 40)
      requireThat(
        await one(db, 'SELECT 1 FROM family WHERE id::text=$1 AND b=$2 AND kind=$3 AND state=$4', [
          link,
          p.id,
          basis === 'ADOPTION' ? 'adoption' : 'filiation',
          'reconnu',
        ]),
        'parenté',
        'Choisissez une filiation ou adoption reconnue vous concernant.',
      )
    }
  }
  if (
    previous &&
    previous.situation === situation &&
    previous.lineage === lineage &&
    previous.basis === basis &&
    previous.family_link === link &&
    previous.provenance === note &&
    previous.visibility === visibility &&
    previous.consent === consent &&
    ['NONE', 'PENDING', 'ACCEPTED'].includes(previous.status)
  )
    return previous.revision
  await db.query(
    "UPDATE lineage_declarations SET status='SUPERSEDED' WHERE person=$1 AND status IN ('PENDING','LEGACY_REVIEW')",
    [p.id],
  )
  const revision = (previous?.revision || 0) + 1
  await db.query(
    `INSERT INTO lineage_declarations(person,revision,situation,lineage,basis,family_link,provenance,consent,visibility,status)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      p.id,
      revision,
      situation,
      lineage,
      basis,
      link,
      note,
      consent,
      visibility,
      situation === 'RETINUE' ? 'NONE' : 'PENDING',
    ],
  )
  await recalc(db, p.house)
  await audit(db, a.id, 'noblesse.déclarer', p.id)
  return revision
}

async function evidenced(db: Db, d: Record<string, any>, roster: string[] = []) {
  const archive =
    d.archive_citer &&
    (await one(db, 'SELECT 1 FROM people WHERE id=$1 AND historical AND account IS NULL', [
      d.person,
    ]))
  requireThat(
    (d.consent || archive) && d.provenance && d.lineage && d.status === 'PENDING',
    'consentement',
    'La déclaration consentie doit être en attente.',
  )
  if (d.basis === 'ADMISSION') return
  const parent = await one(
    db,
    `SELECT f.a,pa.historical,pa.house FROM family f JOIN people pa ON pa.id=f.a
    JOIN people pb ON pb.id=f.b WHERE f.id=$1 AND f.b=$2 AND f.kind=$3 AND f.state='reconnu'
    AND (pa.historical OR f.consent_a) AND (pb.historical OR f.consent_b)`,
    [d.family_link, d.person, d.basis === 'ADOPTION' ? 'adoption' : 'filiation'],
  )
  requireThat(
    parent &&
      (roster.includes(parent.a) ||
        (await one(
          db,
          `SELECT 1 FROM nobility_recognitions n JOIN nobility_acts a ON a.id=n.source
    WHERE n.person=$1 AND n.kind='LINEAGE' AND n.status='ACTIVE' AND a.house=$2`,
          [parent.a, d.lineage],
        ))),
    'preuve',
    'Le parent doit avoir été reconnu dans ce lignage. Une admission explicite reste possible.',
  )
}

export async function foundingRoster(db: Db, house: string, members: string[], ids: string[]) {
  const people = [...new Set(ids)].sort()
  requireThat(
    people.every((id) => members.includes(id)),
    'liste_noble',
    'Chaque personne du lignage doit être incluse dans la fondation.',
  )
  const roster = []
  for (const person of people) {
    const d = await latestDeclaration(db, person)
    requireThat(
      d?.situation === 'LINEAGE' && d.lineage === house,
      'liste_noble',
      'Une déclaration personnelle du lignage fondateur est nécessaire.',
    )
    await evidenced(db, d, people)
    roster.push({ person, revision: d.revision, visibility: d.visibility })
  }
  return roster
}
type NobleEntry = { person: string; revision: number; visibility: string }
export async function registerFoundation(
  db: Db,
  a: Actor,
  act: string,
  h: string,
  name: string,
  lord: string,
  nobles: NobleEntry[],
) {
  await db.query(
    "INSERT INTO nobility_acts(id,act_type,house,lineage_name,foundation_act,signer,attest) VALUES($1,'FOUNDATION',$2,$3,$1,$4,'Dossier de fondation versionné.')",
    [act, h, name, a.id],
  )
  await db.query(
    "INSERT INTO nobility_recognitions(person,kind,source,visibility) VALUES($1,'TITLE',$2,'PUBLIC')",
    [lord, act],
  )
  for (const entry of nobles) {
    await db.query(
      "INSERT INTO nobility_recognitions(person,kind,source,declaration_revision,visibility) VALUES($1,'LINEAGE',$2,$3,$4)",
      [entry.person, act, entry.revision, entry.visibility],
    )
    await db.query(
      "UPDATE lineage_declarations SET status='ACCEPTED',decided_by=$3 WHERE person=$1 AND revision=$2",
      [entry.person, entry.revision, a.id],
    )
  }
}

export async function reviewDeclaration(db: Db, a: Actor, f: Fields) {
  rejectDirectGrant(f)
  const d = await latestDeclaration(db, field(f, 'personne', 50))
  requireThat(
    d && d.revision === Number(f.déclarationRevision),
    'revision_obsolète',
    'Cette déclaration a changé.',
  )
  const p = (await one(db, 'SELECT account,house FROM people WHERE id=$1', [d.person]))!
  const scope = d.lineage || p.house
  requireThat(
    (d.status === 'LEGACY_REVIEW'
      ? await allowed(db, a, 'régie')
      : await authorized(db, a, scope)) &&
      p.account !== a.id &&
      d.archive_citer !== a.id,
    'mandat_absent',
    'Une autre personne habilitée pour ce lignage doit statuer.',
  )
  if (f.choix === 'refuser') {
    requireThat(
      ['PENDING', 'LEGACY_REVIEW'].includes(d.status),
      'état',
      'Cette déclaration a déjà été traitée.',
    )
    await db.query(
      "UPDATE lineage_declarations SET status='DECLINED',decided_by=$3,decision_note=$4 WHERE person=$1 AND revision=$2",
      [d.person, d.revision, a.id, field(f, 'motif', 1000)],
    )
  } else {
    requireThat(
      f.choix === 'reconnaître' && d.lineage && (await established(db, d.lineage)),
      'source',
      'Un lignage déjà attesté et une demande explicite sont nécessaires.',
    )
    if (d.status === 'ACCEPTED') return
    await evidenced(db, d)
    requireThat(
      d.situation === 'EXTERNAL_NOBLE' ? p.house !== d.lineage : p.house === d.lineage,
      'preuve',
      'L’affiliation a changé. La personne doit confirmer sa demande.',
    )
    const act = await one(
      db,
      `INSERT INTO nobility_acts(act_type,house,person,declaration_revision,signer,attest)
      VALUES('ADMISSION',$1,$2,$3,$4,$5) RETURNING id`,
      [d.lineage, d.person, d.revision, a.id, field(f, 'attestation', 1500)],
    )
    await db.query(
      "INSERT INTO nobility_recognitions(person,kind,source,declaration_revision,visibility) VALUES($1,'LINEAGE',$2,$3,$4)",
      [d.person, act!.id, d.revision, d.visibility],
    )
    await db.query(
      "UPDATE lineage_declarations SET status='ACCEPTED',decided_by=$3 WHERE person=$1 AND revision=$2",
      [d.person, d.revision, a.id],
    )
  }
  if (p.house) await recalc(db, p.house)
  await audit(db, a.id, 'noblesse.examiner', d.person)
}

export async function proposeHistorical(db: Db, a: Actor, f: Fields) {
  requireThat(
    await allowed(db, a, 'régie'),
    'mandat_absent',
    'La régie peut présenter une source historique.',
  )
  const p = await one(
    db,
    "SELECT id,house,sheet->>'nom' nom FROM people WHERE id=$1 AND historical AND account IS NULL",
    [f.personne],
  )
  requireThat(
    p && (await established(db, f.lignage)),
    'source',
    'Choisissez un personnage historique et un lignage attesté.',
  )
  const old = await latestDeclaration(db, p.id)
  requireThat(
    !old || !['PENDING', 'ACCEPTED'].includes(old.status),
    'source',
    'Cette demande a déjà été présentée.',
  )
  const book = (await books()).find((b) => b.category === 'monde' && b.slug === f.livre)
  requireThat(book, 'source', 'Choisissez un Livre du Monde public.')
  const edition = await one(
    db,
    "SELECT version,body FROM canon_editions WHERE slug=$1 AND state='publié'",
    [book.slug],
  )
  const text = (edition?.body || book.body) as [string, string][]
  const quote = field(f, 'citation', 1500)
  const paragraph = text.findIndex(([, s]) => s.includes(quote) && s.includes(p.nom))
  requireThat(
    quote.length >= 12 && paragraph >= 0,
    'source',
    'La citation doit figurer dans le passage publié qui nomme ce personnage.',
  )
  const reference = book.slug + '@' + (edition?.version || 0) + '#p' + paragraph
  await db.query(
    `INSERT INTO lineage_declarations(person,revision,situation,lineage,basis,provenance,visibility,status,archive_citer,archive_reference)
    VALUES($1,$2,$3,$4,'ADMISSION',$5,$6,'PENDING',$7,$8)`,
    [
      p.id,
      (old?.revision || 0) + 1,
      p.house === f.lignage ? 'LINEAGE' : 'EXTERNAL_NOBLE',
      f.lignage,
      quote,
      f.visibilité === 'PUBLIC' ? 'PUBLIC' : 'PRIVATE',
      a.id,
      reference,
    ],
  )
  await audit(db, a.id, 'noblesse.sourcer_archive', p.id)
}

export async function attestLegacyLineage(db: Db, a: Actor, f: Fields) {
  requireThat(
    await allowed(db, a, 'régie'),
    'mandat_absent',
    'La régie habilitée doit attester le lignage.',
  )
  const h = await one(db, "SELECT * FROM houses WHERE id=$1 AND state='reconnu'", [f.maison])
  requireThat(
    h && h.founder !== a.id && !(await established(db, h.id)),
    'lignage',
    'Choisissez une ancienne Maison reconnue dont le lignage reste à examiner.',
  )
  await db.query(
    "INSERT INTO nobility_acts(act_type,house,lineage_name,signer,attest) VALUES('CHARTER',$1,$2,$3,$4)",
    [h.id, field(f, 'nomLignage', 100), a.id, field(f, 'attestation', 1500)],
  )
  await audit(db, a.id, 'noblesse.attester_lignage', h.id)
}
export async function revokeRecognition(db: Db, a: Actor, f: Fields) {
  const n = await one(
    db,
    `SELECT n.*,act.house,p.account FROM nobility_recognitions n JOIN nobility_acts act ON act.id=n.source JOIN people p ON p.id=n.person
    WHERE n.person=$1 AND n.kind=$2 AND n.source=$3`,
    [f.personne, f.nature, f.acte],
  )
  requireThat(
    n &&
      n.account !== a.id &&
      (n.kind === 'LINEAGE' ? await authorized(db, a, n.house) : await allowed(db, a, 'régie')),
    'mandat_absent',
    'Cette décision requiert une autre personne habilitée.',
  )
  if (n.status === 'REVOKED') return
  const reason = field(f, 'motif', 1000)
  await db.query(
    "UPDATE nobility_recognitions SET status='REVOKED',revoked_at=now(),revoked_by=$4,revoke_reason=$5 WHERE person=$1 AND kind=$2 AND source=$3",
    [n.person, n.kind, n.source, a.id, reason],
  )
  if (n.kind === 'TITLE')
    await db.query(
      'UPDATE titles SET ended_at=now() WHERE person=$1 AND act=$2 AND ended_at IS NULL',
      [n.person, n.source],
    )
  await audit(db, a.id, 'noblesse.révoquer', n.person)
}
