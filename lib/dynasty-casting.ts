import { editCanonical } from './canonical-editor'
import { attestDuchess612, dynasticCorrectionAction } from './dynasty-rectifications'
import { assignCanonicalPlayer } from './dynasty-assignment'
import { launchEnabled } from './feudal-v54'
import {
  audit,
  field,
  one,
  permit,
  player,
  rows,
  requireThat,
  type Actor,
  type Db,
  type Fields,
} from './db'
import {
  ducalRefs,
  inventory,
  reconcile,
  version,
  type PublicDossier,
} from './dynasty-import'

const need = (condition: unknown, message: string) =>
  requireThat(condition, 'casting', message)
export async function reviewRoles(db: Db) {
  type RoleRow = {
    candidate: string
    ref: string
    house: string
    person: string | null
    mapped: string | null
    consent: string | null
    status: string
    draft: PublicDossier['personnes'][number]
  }
  const [roster, existing] = await Promise.all([
    rows<RoleRow>(db, 'SELECT * FROM dynasty_roles ORDER BY house,ref'),
    inventory(db),
  ])
  return roster.map((r) => {
    const check = reconcile(
      { id: r.candidate, ref: r.ref, nom: r.draft.nom, maison: r.house },
      existing,
      r.mapped,
    )
    if (check.account && check.account !== r.consent)
      check.reasons.push('Consentement du titulaire en attente')
    return { ...r, check }
  })
}
async function approve(db: Db, a: Actor, f: Fields) {
  const b = await one(
    db,
    'SELECT * FROM dynasty_batches WHERE version=$1 FOR UPDATE',
    [version],
  )
  need(
    b && b.digest === f.revision && f.confirmer === 'oui',
    'Confirmez précisément la version relue.',
  )
  if (b!.approved_at) return
  const proposed = await reviewRoles(db)
  need(
    proposed.length === 43 && proposed.every((r) => !r.check.reasons.length),
    'Résolvez les rapprochements et accords en attente.',
  )
  const map = new Map(proposed.map((r) => [r.candidate, r.check.target]))
  need(
    new Set(map.values()).size === map.size,
    'Deux propositions correspondent à la même fiche.',
  )
  for (const r of proposed) {
    const p = r.draft
    need(
      !r.check.account || (p.vie === 'vivant' && r.consent === r.check.account),
      'Une fiche jouée exige un personnage vivant et le consentement de son titulaire.',
    )
    if (!r.check.existing) {
      await db.query(
        'INSERT INTO people(id,house,historical,state,published,sheet) VALUES($1,$2,$3,$4,true,$5)',
        [
          r.candidate,
          r.house,
          p.vie === 'décédé',
          p.vie === 'décédé' ? 'historique' : 'distribution',
          {
            nom: p.nom,
            présentation: p.presentation,
            source: p.provenance_dates_liens,
            naissance: p.naissance,
            décès: p.deces,
            vie: p.vie,
          },
        ],
      )
    } else {
      const current = await one(db, 'SELECT sheet FROM people WHERE id=$1', [
        r.check.target,
      ])
      for (const [key, value] of [
        ['naissance', p.naissance],
        ['décès', p.deces],
        ['vie', p.vie],
      ] as const) {
        const prior = current?.sheet[key]
        need(
          prior == null || prior === '' || String(prior) === String(value),
          'Chronologie déjà renseignée et incompatible pour ' + r.ref + '.',
        )
      }
    }
    await db.query(
      "UPDATE dynasty_roles SET person=$2,status=CASE WHEN $3 THEN 'réservé' ELSE status END WHERE candidate=$1",
      [r.candidate, r.check.target, !!r.check.account],
    )
  }
  for (const e of b!.family_proposals as PublicDossier['liens_familiaux']) {
    const pa = map.get(e.a),
      pb = map.get(e.b)
    const matches = await rows(
      db,
      `SELECT f.id,f.a,f.b,f.kind,f.state,c.secret FROM family f LEFT JOIN family_cases c ON c.link=f.id
      WHERE f.id=$1 OR (f.kind=$2 AND ((f.a=$3 AND f.b=$4) OR ($2='union' AND f.a=$4 AND f.b=$3)))`,
      [e.id, e.kind, pa, pb],
    )
    if (matches.length) {
      const old = matches[0]
      need(
        matches.length === 1 &&
          old.kind === e.kind &&
          old.state === 'reconnu' &&
          !old.secret &&
          ((old.a === pa && old.b === pb) ||
            (e.kind === 'union' && old.a === pb && old.b === pa)),
        'Lien existant à arbitrer avant publication.',
      )
      continue
    }
    if (e.kind === 'filiation') {
      const cycle = await one(
        db,
        `WITH RECURSIVE descendants(id) AS (SELECT $1::uuid UNION SELECT f.b FROM descendants d JOIN family f ON f.a=d.id WHERE f.kind IN ('adoption','filiation') AND f.state='reconnu') SELECT 1 FROM descendants WHERE id=$2`,
        [pb, pa],
      )
      need(!cycle, 'Une filiation produit un cycle avec le registre existant.')
    }
    await db.query(
      "INSERT INTO family(id,a,b,kind,source,state) VALUES($1,$2,$3,$4,$5,'reconnu')",
      [
        e.id,
        pa,
        pb,
        e.kind,
        e.source + (e.annee != null ? ' · an ' + e.annee : ''),
      ],
    )
    await db.query(
      "INSERT INTO family_cases(link,house_a,house_b,branch) SELECT $1,a.house,b.house,'Dynasties de l’an 612' FROM people a,people b WHERE a.id=$2 AND b.id=$3",
      [e.id, pa, pb],
    )
  }
  for (const c of b!.court_proposals as PublicDossier['relations_de_cour']) {
    need(
      !(await one(
        db,
        "SELECT 1 FROM family WHERE kind='union' AND state='reconnu' AND $1 IN(a,b) AND $2 IN(a,b)",
        [map.get(c.a), map.get(c.b)],
      )),
      'Le registre matrimonial contient une relation à arbitrer.',
    )
    await db.query(
      'INSERT INTO dynasty_court_relations VALUES($1,$2,$3,$4,$5)',
      [map.get(c.a), map.get(c.b), c.type, c.libelle, c.source],
    )
  }
  await db.query(
    'UPDATE dynasty_batches SET approved_at=now(),approved_by=$2 WHERE version=$1',
    [version, a.id],
  )
  await audit(db, a.id, 'dynasties.publication', version)
}
async function eligible(db: Db, account: string, r: Record<string, any>) {
  const person = await one(db, 'SELECT id FROM people WHERE account=$1', [
    account,
  ])
  const profile = await one(
    db,
    'SELECT account,published FROM people WHERE id=$1',
    [r.person],
  )
  return (
    !!profile &&
    (profile.published || profile.account === account) &&
    (!profile.account || profile.account === account) &&
    (!person || person.id === r.person) &&
    !(await one(
      db,
      "SELECT 1 FROM casting_requests WHERE state='attribué' AND (candidate=$1 OR applicant=$2)",
      [r.candidate, account],
    )) &&
    (!ducalRefs.has(r.ref) ||
      !(await one(
        db,
        'SELECT 1 FROM titles WHERE house=$1 AND ended_at IS NULL AND person<>$2',
        [r.house, r.person],
      )))
  )
}
export async function castingAction(db: Db, a: Actor, f: Fields) {
  const op = f.operation
  await player(db, a)
  if (op==='canon-public' || op==='canon-prive') return editCanonical(db,a,f)
  if (op==='attribuer-direct') return assignCanonicalPlayer(db,a,f)
  if (op==='attester-duchesse') return attestDuchess612(db,a,f)
  if (op==='appliquer-rectification' || op==='consentir-rectification') return dynasticCorrectionAction(db,a,f)
  if (op === 'publier') {
    await permit(db, a, 'régie')
    await approve(db, a, f)
    return
  }
  const role = await one(
    db,
    `SELECT d.*,p.account owner,p.published,h.listed FROM dynasty_roles d JOIN houses h ON h.id=d.house LEFT JOIN people p ON p.id=d.person WHERE d.candidate::text=$1 FOR UPDATE OF d`,
    [f.role],
  )
  requireThat(role, 'casting', 'Rôle indisponible.')
  if (op === 'candidater') {
    need(
      role.person &&
        role.listed &&
        role.status === 'ouvert' &&
        (await eligible(db, a.id, role)),
      'Ce rôle demande une identité disponible et une notice ouverte.',
    )
    need(
      !(await one(
        db,
        "SELECT 1 FROM casting_requests WHERE candidate=$1 AND applicant=$2 AND state IN ('soumis','attribué')",
        [role.candidate, a.id],
      )),
      'Candidature déjà enregistrée.',
    )
    await db.query(
      "INSERT INTO casting_requests(candidate,applicant,motivation,availability,play_style,state) VALUES($1,$2,$3,$4,$5,'soumis')",
      [
        role.candidate,
        a.id,
        field(f, 'motivation', 1200),
        field(f, 'disponibilites', 400),
        field(f, 'jeu', 600),
      ],
    )
  } else if (op === 'consentir') {
    need(
      !role.person &&
        role.mapped &&
        role.review_token === f.relecture &&
        role.mapped === f.personne &&
        !!(await one(db, 'SELECT 1 FROM people WHERE id=$1 AND account=$2', [
          role.mapped,
          a.id,
        ])),
      'Cette fiche ne vous appartient pas.',
    )
    await db.query('UPDATE dynasty_roles SET consent=$2 WHERE candidate=$1', [
      role.candidate,
      a.id,
    ])
  } else if (op === 'rapprocher') {
    await permit(db, a, 'régie')
    const match = await one(
      db,
      'SELECT id FROM people WHERE id::text=$1 AND house=$2',
      [f.personne, role.house],
    )
    need(
      !role.person &&
        match &&
        !(await one(db, 'SELECT 1 FROM people WHERE id=$1 AND id<>$2', [
          role.candidate,
          match.id,
        ])),
      'Une identité canonique existante doit garder son identifiant.',
    )
    await db.query(
      'UPDATE dynasty_roles SET mapped=$2,consent=null,review_token=gen_random_uuid() WHERE candidate=$1',
      [role.candidate, match!.id],
    )
  } else if (op === 'statut') {
    await permit(db, a, 'régie')
    need(
      role.person &&
        role.draft.vie === 'vivant' &&
        ['ouvert', 'réservé'].includes(f.statut),
      'Statut indisponible.',
    )
    need(
      !(await one(
        db,
        "SELECT 1 FROM casting_requests WHERE candidate=$1 AND state='attribué'",
        [role.candidate],
      )),
      'Terminez la passation du rôle en cours.',
    )
    await db.query('UPDATE dynasty_roles SET status=$2 WHERE candidate=$1', [
      role.candidate,
      f.statut,
    ])
  } else {
    const req = await one(
      db,
      'SELECT * FROM casting_requests WHERE id::text=$1 AND candidate=$2 FOR UPDATE',
      [f.demande, role.candidate],
    )
    requireThat(req, 'casting', 'Candidature indisponible.')
    if (op === 'retirer') {
      need(
        req.applicant === a.id && req.state === 'soumis',
        'Candidature indisponible.',
      )
      await db.query(
        "UPDATE casting_requests SET state='retiré',ended_at=now() WHERE id=$1",
        [req.id],
      )
    } else {
      await permit(db, a, 'régie')
      const reason = field(f, 'motif', 600, false)
      if (op === 'attribuer') {
        if(await launchEnabled(db)) {
          need(req.state==='soumis','Candidature indisponible.')
          return assignCanonicalPlayer(db,a,{...f,compte:req.applicant})
        }
        const user = await one(
          db,
          "SELECT verified AND NOT suspended AND kind<>'npc' AS active FROM accounts WHERE id=$1",
          [req.applicant],
        )
        need(
          req.state === 'soumis' &&
            f.confirmer === 'oui' &&
            user?.active &&
            role.listed &&
            role.status === 'ouvert' &&
            (await eligible(db, req.applicant, role)),
          'Attribution en conflit ou non confirmée.',
        )
        await db.query(
          "UPDATE casting_requests SET state='attribué',decided_by=$2,decided_at=now(),reason=$3 WHERE id=$1",
          [req.id, a.id, reason],
        )
        await db.query(
          "UPDATE casting_requests SET state='refusé',decided_by=$3,decided_at=now(),reason='Distribution close' WHERE state='soumis' AND (candidate=$1 OR applicant=$2)",
          [role.candidate, req.applicant, a.id],
        )
      } else if (op === 'refuser') {
        need(req.state === 'soumis', 'Cette demande a déjà été traitée.')
        await db.query(
          "UPDATE casting_requests SET state='refusé',decided_by=$2,decided_at=now(),reason=$3 WHERE id=$1",
          [req.id, a.id, reason],
        )
      } else if (op === 'passation') {
        need(!role.owner || role.owner!==req.applicant,'Ce personnage est lié au compte joueur. Une passation explicite doit préserver son historique et ses droits.')
        need(
          req.state === 'attribué' && f.confirmer === 'oui',
          'Confirmez la fin de cette attribution.',
        )
        await db.query(
          "UPDATE casting_requests SET state='terminé',ended_at=now() WHERE id=$1",
          [req.id],
        )
        await db.query(
          "UPDATE dynasty_roles SET status='réservé' WHERE candidate=$1",
          [role.candidate],
        )
      } else need(false, 'Opération inconnue.')
      await audit(db, a.id, 'casting.' + op, req.id, reason)
      return
    }
  }
  await audit(db, a.id, 'casting.' + op, role.candidate)
}
export async function performerBrief(db: Db, account: string) {
  return one(
    db,
    `SELECT d.person,p.sheet->>'nom' name,b.temperament,b.objective FROM casting_requests r JOIN dynasty_roles d ON d.candidate=r.candidate
    JOIN people p ON p.id=d.person JOIN dynasty_briefings b ON b.candidate=d.candidate JOIN accounts a ON a.id=r.applicant
    WHERE r.applicant=$1 AND r.state='attribué' AND a.verified AND NOT a.suspended`,
    [account],
  )
}
