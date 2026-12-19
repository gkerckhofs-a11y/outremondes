import { allowed, audit, field, one, rows, permit, requireThat, type Actor, type Db, type Fields } from './db'
import { member, uuid } from './politics'
import { activeGuest, eventAccess } from './encounter-access'
import { catalogue } from './catalogue'
import { secretPerson } from './secrets'
import { secretCommercialIllustrations } from './secrets-art'
import { secretHref } from './secrets-navigation'

export const cabinet = '/regie/destinees'
export const modules = new Map([
  ['Secrets', '/regie/secrets'],
  ['Corsaires', '/regie/corsaires'],
  ['Oracle', '/regie/oracle'],
  ['Rencontres', '/regie/rencontres'],
  ['Santé', '/regie/ateliers#sante'],
  ['Honneurs', '/regie/empereur#chancellerie'],
])
export const conditions: [string, string][] = [
  ...catalogue.jobs.map((x): [string, string] => ['job:' + x.id, 'Métier · ' + x.name]),
  ...catalogue.skills.map((x): [string, string] => ['skill:' + x.id, 'Compétence · ' + x.name]),
]
export const availableObjects = `SELECT o.model,v.name FROM secrets_objects o JOIN possession_model_versions v
 ON (v.model,v.version)=(o.model,o.version)`
export const domains = [
  'Santé et secours',
  'Piraterie',
  'Cour impériale',
  'Exploration',
  'Intrigues et diplomatie',
  'Rencontres',
]
export const stages: Record<string, string> = {
  draft: 'En préparation',
  review: 'À valider',
  live: 'En jeu',
  paused: 'En pause',
  closed: 'Terminé',
}
export async function storyRights(db: Db, a: Actor) {
  const admin = await allowed(db, a, 'régie')
  const grants = admin
    ? []
    : await rows(db, 'SELECT domain,access FROM story_domains WHERE account=$1', [a.id])
  return {
    admin,
    visible: admin ? domains : grants.map((g) => String(g.domain)),
    write: admin ? domains : grants.filter((g) => g.access === 'animation').map((g) => String(g.domain)),
  }
}
// Ownership alone never grants access after a delegation is revoked.
const visible = `s.domain=ANY($1::text[]) OR EXISTS
 (SELECT FROM story_team t WHERE t.dossier=s.id AND t.account=$2)`
export const pending = `c.next_step<>'' AND c.handled_at IS NULL AND EXISTS
 (SELECT FROM story_finds f WHERE f.clue=c.id)`
export async function storyList(db: Db, a: Actor, rights: Awaited<ReturnType<typeof storyRights>>) {
  return rows(
    db,
    `SELECT s.id,s.title,s.domain,s.stage,s.owner,s.revision,a.alias,
    (SELECT count(*)::int FROM story_clues c WHERE c.dossier=s.id AND ${pending}) AS pending,
    (SELECT count(*)::int FROM story_clues c WHERE c.dossier=s.id) AS steps
    FROM story_cases s JOIN accounts a ON a.id=s.owner WHERE ${visible}
    ORDER BY pending DESC,(stage='review') DESC,updated_at DESC`,
    [rights.visible, a.id],
  )
}
export const storyMembership = `SELECT 1 FROM story_team WHERE account=$1
 UNION ALL SELECT 1 FROM story_domains WHERE account=$1 LIMIT 1`
export const scanPath = (ticket: string) => '/jeu/indice?code=' + ticket

async function discover(db: Db, a: Actor, code: string) {
  const denied = 'Cet indice est indisponible pour votre personnage.'
  requireThat(uuid(code), 'indice', denied)
  const c = await one(
    db,
    `SELECT c.* FROM story_clues c JOIN story_cases s ON s.id=c.dossier
    WHERE s.stage='live' AND c.ticket=$1 FOR UPDATE OF c`,
    [code],
  )
  requireThat(c, 'indice', denied)
  const who = await secretPerson(db, a)
  const p = await activeGuest(db, a)
  const v = await eventAccess(db, p, c.event)
  requireThat(v?.live && v.admitted && v.e.current && v.e.begun && !v.e.paused, 'indice', denied)
  if (await one(db, 'SELECT FROM story_finds WHERE clue=$1 AND person=$2', [c.id, p.person])) return
  if (c.previous_required) {
    requireThat(
      await one(
        db,
        `SELECT FROM story_clues prior JOIN story_finds f ON f.clue=prior.id
      WHERE prior.dossier=$1 AND prior.position=$2::int-1 AND f.person=$3`,
        [c.dossier, c.position, p.person],
      ),
      'indice',
      'Il vous manque l’indice précédent.',
    )
  }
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
export async function storyAction(db: Db, a: Actor, f: Fields, image?: string) {
  const op = field(f, 'operation', 24)
  if (op === 'lire') {
    await discover(db, a, field(f, 'code', 36))
    return secretHref('carnet')
  }
  const { admin, visible: domainsRead, write } = await storyRights(db, a)
  const domain = f.domain || 'Rencontres'
  if (op === 'acces') {
    await permit(db, a, 'régie')
    const user = field(f, 'compte', 36)
    requireThat(
      domains.includes(f.domain) &&
        ['lecture', 'animation', 'retirer'].includes(f.access) &&
        uuid(user) &&
        user !== a.id &&
        (await one(
          db,
          `SELECT FROM accounts WHERE id=$1
      AND ($2='retirer' OR (verified AND NOT suspended AND kind<>'npc'))`,
          [user, f.access],
        )),
      'acces',
      'Choisissez un compte et un domaine valides.',
    )
    if (f.access === 'retirer')
      await db.query('DELETE FROM story_domains WHERE account=$1 AND domain=$2', [user, domain])
    else
      await db.query(
        `INSERT INTO story_domains VALUES($1,$2,$3) ON CONFLICT(account,domain)
      DO UPDATE SET access=excluded.access`,
        [user, domain, f.access],
      )
    if (f.access !== 'animation')
      await db.query(
        `UPDATE story_cases SET owner=$1,revision=revision+1
      WHERE owner=$2 AND domain=$3 AND stage<>'closed'`,
        [a.id, user, domain],
      )
    await audit(db, a.id, 'destinees.acces', user, domain + ' · ' + f.access)
    return cabinet + '?equipe=1'
  }
  if (op === 'creer') {
    requireThat(write.includes(domain), 'domaine', 'Domaine non autorisé.')
    const s = await one(
      db,
      'INSERT INTO story_cases(title,synopsis,domain,owner) VALUES($1,$2,$3,$4) RETURNING id',
      [field(f, 'titre', 140), field(f, 'synopsis', 5000), domain, a.id],
    )
    await audit(db, a.id, 'destinees.creer', s!.id)
    return cabinet + '?dossier=' + s!.id
  }
  const id = field(f, 'dossier', 36)
  const s =
    uuid(id) &&
    (await one(
      db,
      `SELECT s.*,EXISTS(SELECT FROM story_team WHERE dossier=s.id AND account=$2) invited
    FROM story_cases s WHERE (${visible}) AND s.id=$3 FOR UPDATE`,
      [domainsRead, a.id, id],
    ))
  requireThat(s, 'dossier', 'Dossier inaccessible.')
  requireThat(
    f.revision === String(s.revision),
    'revision',
    'Le dossier a changé. Rechargez-le avant de continuer.',
  )
  const manage = admin || (write.includes(s.domain) && s.owner === a.id)
  const prepare = manage || s.invited
  const draft = s.stage === 'draft'
  const personal =
    (['modifier', 'soumettre'].includes(op) && manage) || (['preparer', 'corriger'].includes(op) && prepare)
  if (!personal) await permit(db, a, 'régie')
  requireThat(s.stage !== 'closed' || op === 'retirer', 'clos', 'Scénario déjà clôturé.')
  const target = [
    'inviter',
    'retirer',
    'lier',
    'preparer',
    'corriger',
    'confier',
    'revoquer',
    'effectuer',
  ].includes(op)
    ? field(f, 'cible', 36)
    : id
  requireThat(uuid(target), 'cible', 'Sélection invalide.')
  if (['modifier', 'preparer', 'corriger', 'lier', 'soumettre'].includes(op))
    requireThat(draft, 'etat', 'Ce dossier n’est plus en préparation.')
  switch (op) {
    case 'modifier': {
      const owner = admin && f.owner ? f.owner : s.owner
      requireThat(
        owner === s.owner ||
          owner === a.id ||
          (uuid(owner) &&
            (await one(
              db,
              "SELECT FROM story_domains WHERE account=$1 AND domain=$2 AND access='animation'",
              [owner, s.domain],
            ))),
        'responsable',
        'Responsable non habilité.',
      )
      await db.query('UPDATE story_cases SET title=$2,synopsis=$3,owner=$4 WHERE id=$1', [
        id,
        field(f, 'titre', 140),
        field(f, 'synopsis', 5000),
        owner,
      ])
      break
    }
    case 'soumettre':
    case 'renvoyer':
    case 'ouvrir':
    case 'suspendre':
    case 'cloturer': {
      const next =
        op === 'soumettre' && draft
          ? 'review'
          : op === 'renvoyer' && s.stage === 'review'
            ? 'draft'
            : op === 'ouvrir' && ['review', 'paused'].includes(s.stage)
              ? 'live'
              : op === 'suspendre' && s.stage === 'live'
                ? 'paused'
                : op === 'cloturer' && ['live', 'paused'].includes(s.stage)
                  ? 'closed'
                  : ''
      requireThat(next, 'etat', 'Transition interdite.')
      if (next === 'closed') {
        requireThat(
          !(await one(db, `SELECT FROM story_clues c WHERE c.dossier=$1 AND ${pending}`, [id])),
          'suites',
          'Traitez les suites en attente avant de clôturer.',
        )
      }
      if (next === 'closed' || next === 'draft')
        await db.query('UPDATE story_clues SET ticket=NULL WHERE dossier=$1', [id])
      await db.query('UPDATE story_cases SET stage=$2 WHERE id=$1', [id, next])
      break
    }
    case 'effectuer':
      requireThat(
        ['live', 'paused'].includes(s.stage) &&
          (await one(
            db,
            `UPDATE story_clues c SET handled_by=$3,handled_at=now()
        WHERE dossier=$1 AND id=$2 AND ${pending} RETURNING id`,
            [id, target, a.id],
          )),
        'suite',
        'Aucune suite en attente.',
      )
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
        await one(
          db,
          `SELECT FROM gn_events g JOIN social_receptions r ON r.id=g.event WHERE g.event=$1 AND g.state='publié' AND NOT r.cancelled AND g.ends_at>now()`,
          [target],
        ),
        'rencontre',
        'Rencontre indisponible.',
      )
      await db.query('INSERT INTO story_events VALUES($1,$2) ON CONFLICT DO NOTHING', [id, target])
      break
    case 'preparer':
    case 'corriger': {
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
      const prior =
        op === 'corriger' && uuid(f.indice)
          ? await one(
              db,
              `SELECT * FROM story_clues
        WHERE dossier=$1 AND id=$2 AND ticket IS NULL`,
              [id, f.indice],
            )
          : null
      requireThat(
        op !== 'corriger' ||
          (prior && (manage || prior.author === a.id) && (admin || !prior.requirement.startsWith('item:'))),
        'indice',
        'Cet indice ne peut plus être modifié.',
      )
      const position =
        prior?.position ??
        (await one(db, 'SELECT count(*)::int+1 n FROM story_clues WHERE dossier=$1', [id]))!.n
      requireThat(position > 1 || f.precedent !== 'oui', 'suite', 'Aucune étape précédente.')
      const picture = image ?? (f.effacer === 'oui' || art ? null : (prior?.image ?? null))
      const args = [
        id,
        target,
        field(f, 'titre', 140),
        field(f, 'texte', 5000),
        picture ? '' : art,
        field(f, 'consigne', 1000),
        field(f, 'suite_orga', 1000, false),
        mod,
        f.mode === 'unique',
        rule,
        field(f, 'scene', 140, false) || field(f, 'titre', 140),
        f.precedent === 'oui',
        picture,
      ]
      if (prior)
        await db.query(
          `UPDATE story_clues SET event=$2,title=$3,body=$4,art=$5,instruction=$6,
        next_step=$7,module=$8,single_use=$9,requirement=$10,scene=$11,previous_required=$12,image=$13
        WHERE dossier=$1 AND id=$14`,
          [...args, prior.id],
        )
      else
        await db.query(
          `INSERT INTO story_clues(dossier,event,title,body,art,instruction,next_step,module,
        single_use,requirement,scene,previous_required,image,author,position)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
          [...args, a.id, position],
        )
      break
    }
    case 'confier':
    case 'revoquer':
      requireThat(!draft, 'etat', 'Soumettez d’abord le scénario.')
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
  await db.query('UPDATE story_cases SET revision=revision+1,updated_at=now() WHERE id=$1', [id])
  await audit(db, a.id, 'destinees.' + op, id, target)
  return cabinet + '?dossier=' + id
}
