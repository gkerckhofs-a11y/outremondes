import { allowed, audit, field, one, permit, requireThat, type Actor, type Db, type Fields } from './db'
import { member, uuid } from './politics'
import { activeGuest, eventAccess } from './encounter-access'
import { catalogue } from './catalogue'
import { secretPerson } from './secrets'
import { secretCommercialIllustrations } from './secrets-art'
import { secretHref } from './secrets-navigation'

export const cabinet = '/jeu/cabinet'
export const modules = new Map([
  ['Secrets', '/regie/secrets'],
  ['Corsaires', '/regie/corsaires'],
  ['Oracle', '/regie/revelations'],
  ['Rencontres', '/regie/rencontres'],
  ['Santé', '/regie/ateliers'],
  ['Honneurs', '/regie/empereur#chancellerie'],
])
export const conditions: [string, string][] = [
  ...catalogue.jobs.map((x): [string, string] => ['job:' + x.id, 'Métier · ' + x.name]),
  ...catalogue.skills.map((x): [string, string] => ['skill:' + x.id, 'Compétence · ' + x.name]),
]
export const availableObjects = `SELECT o.model,v.name FROM secrets_objects o JOIN possession_model_versions v
 ON (v.model,v.version)=(o.model,o.version)`
export const caseAccess = `SELECT s.* FROM story_cases s WHERE ($1::boolean OR EXISTS
 (SELECT FROM story_team t WHERE t.dossier=s.id AND t.account=$2))`
export const scanPath = (ticket: string) => '/jeu/indice?code=' + ticket

async function discover(db: Db, a: Actor, code: string) {
  const denied = 'Cet indice est indisponible pour votre personnage.'
  requireThat(uuid(code), 'indice', denied)
  const c = await one(
    db,
    `SELECT c.* FROM story_clues c JOIN story_cases s ON s.id=c.dossier
    WHERE s.active AND c.ticket=$1 FOR UPDATE OF c`,
    [code],
  )
  requireThat(c, 'indice', denied)
  const who = await secretPerson(db, a)
  const p = await activeGuest(db, a)
  const v = await eventAccess(db, p, c.event)
  requireThat(v?.live && v.admitted && v.e.current && v.e.begun && !v.e.paused, 'indice', denied)
  if (await one(db, 'SELECT FROM story_finds WHERE clue=$1 AND person=$2', [c.id, p.person])) return
  if (c.requirement) {
    const [kind, key] = c.requirement.split(':')
    const valid =
      kind === 'job'
        ? who.profession === key
        : kind === 'skill'
          ? who.skills.includes(key)
          : kind === 'item' &&
            (await one(
              db,
              `SELECT FROM possessions p WHERE p.owner=$1 AND p.model=$2 AND p.status='active'
        AND p.identified AND NOT EXISTS(SELECT FROM comptoir_company_assets x WHERE x.item=p.id AND x.state IN ('held','listed'))`,
              [p.person, key],
            ))
    requireThat(valid, 'indice', denied)
  }
  const note = await one(
    db,
    'INSERT INTO secrets_notes(id,owner,title,body) VALUES(gen_random_uuid(),$1,$2,$3) RETURNING id',
    [p.person, c.title, c.body],
  )
  const saved = await one(
    db,
    `INSERT INTO story_finds(clue,single_use,person,note) VALUES($1,$2,$3,$4)
    ON CONFLICT DO NOTHING RETURNING note`,
    [c.id, c.single_use, p.person, note!.id],
  )
  requireThat(saved, 'indice', denied)
  await audit(db, a.id, 'destinees.decouverte', c.id)
}

// The action router holds the campaign transaction. Only a POST can consume a ticket.
export async function storyAction(db: Db, a: Actor, f: Fields) {
  const op = field(f, 'operation', 24)
  if (op === 'lire') {
    await discover(db, a, field(f, 'code', 36))
    return secretHref('carnet')
  }
  if (op === 'creer') {
    await permit(db, a, 'régie')
    const s = await one(db, 'INSERT INTO story_cases(title,synopsis) VALUES($1,$2) RETURNING id', [
      field(f, 'titre', 140),
      field(f, 'synopsis', 5000),
    ])
    await audit(db, a.id, 'destinees.creer', s!.id)
    return cabinet + '?dossier=' + s!.id
  }
  const id = field(f, 'dossier', 36)
  const admin = await allowed(db, a, 'régie')
  requireThat(
    uuid(id) && (await one(db, caseAccess + ' AND s.id=$3', [admin, a.id, id])),
    'dossier',
    'Dossier inaccessible.',
  )
  if (op !== 'preparer') await permit(db, a, 'régie')
  const target = ['ouvrir', 'suspendre', 'modifier'].includes(op) ? id : field(f, 'cible', 36)
  requireThat(uuid(target), 'cible', 'Sélection invalide.')
  switch (op) {
    case 'modifier':
      await db.query('UPDATE story_cases SET title=$2,synopsis=$3 WHERE id=$1', [
        id,
        field(f, 'titre', 140),
        field(f, 'synopsis', 5000),
      ])
      break
    case 'ouvrir':
    case 'suspendre':
      await db.query('UPDATE story_cases SET active=$2 WHERE id=$1', [id, op === 'ouvrir'])
      break
    case 'inviter':
      requireThat(await member(db, target), 'equipe', 'Personnage indisponible.')
      await db.query('INSERT INTO story_team VALUES($1,$2) ON CONFLICT DO NOTHING', [id, target])
      break
    case 'retirer':
      await db.query('DELETE FROM story_team WHERE dossier=$1 AND account=$2', [id, target])
      break
    case 'lier':
      requireThat(
        await one(db, `SELECT FROM gn_events WHERE event=$1 AND state='publié' AND ends_at>now()`, [target]),
        'rencontre',
        'Rencontre indisponible.',
      )
      await db.query('INSERT INTO story_events VALUES($1,$2) ON CONFLICT DO NOTHING', [id, target])
      break
    case 'preparer': {
      requireThat(
        await one(db, 'SELECT FROM story_events WHERE dossier=$1 AND event=$2', [id, target]),
        'rencontre',
        'Rencontre non liée.',
      )
      const art = field(f, 'art', 150, false),
        rule = field(f, 'condition', 150, false),
        mod = field(f, 'module', 30)
      requireThat(
        modules.has(mod) && (!art || Object.hasOwn(secretCommercialIllustrations.objects, art)),
        'indice',
        'Module ou illustration invalide.',
      )
      requireThat(
        !rule ||
          conditions.some(([k]) => k === rule) ||
          (admin &&
            rule.startsWith('item:') &&
            uuid(rule.slice(5)) &&
            (await one(db, availableObjects + " WHERE o.model=$1 AND o.state='validated'", [rule.slice(5)]))),
        'indice',
        'Condition inconnue.',
      )
      requireThat(['unique', 'collectif'].includes(f.mode), 'indice', 'Choisissez un mode.')
      await db.query(
        `INSERT INTO story_clues(dossier,event,title,body,art,instruction,next_step,module,single_use,requirement,author)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          id,
          target,
          field(f, 'titre', 140),
          field(f, 'texte', 5000),
          art,
          field(f, 'consigne', 1000),
          field(f, 'suite_orga', 1000, false),
          mod,
          f.mode === 'unique',
          rule,
          a.id,
        ],
      )
      break
    }
    case 'confier':
    case 'revoquer':
      requireThat(
        await one(
          db,
          `UPDATE story_clues SET ticket=CASE WHEN $3 THEN gen_random_uuid() ELSE NULL END
        WHERE dossier=$1 AND id=$2 AND (ticket IS NULL)=$3 RETURNING id`,
          [id, target, op === 'confier'],
        ),
        'indice',
        'Actualisez le dossier.',
      )
      break
    default:
      requireThat(false, 'operation', 'Action inconnue.')
  }
  await audit(db, a.id, 'destinees.' + op, id, target)
  return cabinet + '?dossier=' + id
}
