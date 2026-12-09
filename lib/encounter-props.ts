import { randomBytes, randomUUID } from 'node:crypto'
import { field, one, rows, requireThat, type Db, type Fields } from './db'
import { profile, uuid, mayContact, writing } from './professional'
import { salon, salonCard } from './professional-salons'
import { eventAccess, version, type GuestActor, type EventView } from './encounter-access'
import { sceneRole } from './encounter-roles'
import { accepted } from './encounter-events'
import { eventUrl, fieldDesk } from './encounter-formats'
export async function workshop(db: Db, a: GuestActor, v: EventView, f: Fields) {
  const { e, power } = v,
    id = e.event,
    op = f.operation
  if (op === 'proposer-rôle' || op === 'répondre-rôle') return sceneRole(db, a, v, f)
  if (op === 'transmettre-note') return shareNote(db, a, v, f)
  if (op === 'approfondir' || op === 'retirer-lecture') {
    const reading = await readProp(db, a, f.code),
      p = await profile(db, a.person)
    requireThat(reading && reading.event.event === id && p, 'support', 'Ce support est indisponible.')
    await salon(db, p, {
      operation: op === 'approfondir' ? 'analyse-support' : 'retirer-analyse',
      id: op === 'approfondir' ? randomUUID() : uuid(f.analyse),
      support: reading.card.id,
      cycle: f.cycle,
      aura_accord: f.aura_accord,
      aura_points: f.aura_points,
      aura_version: f.aura_version,
    })
    return fieldDesk + '?code=' + reading.prop.code
  }
  requireThat(
    power('atelier') && e.current && ['brouillon', 'publié'].includes(e.state),
    'atelier',
    'Cet atelier est fermé.'
  )
  if (op === 'scénario') {
    const old = await one(db, 'SELECT * FROM gn_scenarios WHERE event=$1', [id])
    version(f.version, old?.revision || 0)
    await db.query(
      `INSERT INTO gn_scenarios(event,intro,question,alternative,ending) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(event) DO UPDATE SET intro=EXCLUDED.intro,question=EXCLUDED.question,alternative=EXCLUDED.alternative,ending=EXCLUDED.ending,revision=gn_scenarios.revision+1,revealed=false`,
      [
        id,
        field(f, 'intro', 1500),
        field(f, 'question', 600),
        field(f, 'alternative', 1000),
        field(f, 'fin_scenario', 1500),
      ]
    )
  } else if (op === 'révéler') {
    requireThat(v.live && e.begun, 'scénario', 'La rencontre doit être en cours.')
    requireThat(
      await one(
        db,
        'UPDATE gn_scenarios SET revealed=true WHERE event=$1 AND revision=$2 RETURNING event',
        [id, Number(f.version)]
      ),
      'version',
      'Le scénario a changé.'
    )
  } else if (op === 'support' || op === 'retirer-support') {
    const old = f.support
      ? await one(db, 'SELECT * FROM gn_props WHERE id=$1 AND event=$2', [uuid(f.support), id])
      : undefined
    requireThat(!f.support || old?.active, 'support', 'Ce support est indisponible.')
    if (old) version(f.version, old.version)
    if (op === 'retirer-support') {
      requireThat(old, 'support', 'Ce support est indisponible.')
      await db.query('UPDATE gn_props SET active=false WHERE id=$1', [old.id])
    } else {
      const level = old?.level || f.niveau
      requireThat(['A', 'B'].includes(level), 'support', 'Les objets enregistrés passent par le greffe.')
      const p = await profile(db, a.person)
      requireThat(p, 'auteur', 'Auteur indisponible.')
      const card = randomUUID(),
        prop = old?.id || randomUUID(),
        n = (old?.version || 0) + 1
      await salon(db, p, { ...f, id: card, operation: level === 'A' ? 'créer-salon' : 'ouvrir-modèle' })
      const reason = field(f, 'motif', 400, !!old)
      if (old)
        await db.query('UPDATE gn_props SET version=$2,early=$3,shareable=$4 WHERE id=$1', [
          prop,
          n,
          f.anticipation === 'oui',
          level === 'A' && f.partage === 'oui',
        ])
      else
        await db.query(
          'INSERT INTO gn_props(id,event,code,level,early,shareable) VALUES($1,$2,$3,$4,$5,$6)',
          [
            prop,
            id,
            randomBytes(8).toString('hex').slice(0, 10).toUpperCase(),
            level,
            f.anticipation === 'oui',
            level === 'A' && f.partage === 'oui',
          ]
        )
      await db.query('INSERT INTO gn_editions(prop,version,card,reason) VALUES($1,$2,$3,$4)', [
        prop,
        n,
        card,
        reason,
      ])
    }
  } else return
  return eventUrl(id, 'atelier')
}
export async function readProp(db: Db, a: GuestActor, raw: string) {
  const code = (raw || '').trim().toUpperCase()
  if (!/^[A-F0-9]{10}$/.test(code)) return
  const p = await one(
    db,
    `SELECT p.*,d.card FROM gn_props p JOIN gn_editions d ON d.prop=p.id AND d.version=p.version WHERE code=$1 AND p.active`,
    [code]
  )
  if (!p) return
  const v = await eventAccess(db, a, p.event)
  if (
    !v ||
    !v.e.current ||
    !(
      (v.power('atelier') && ['brouillon', 'publié'].includes(v.e.state)) ||
      (v.live && v.admitted && (v.e.begun || p.early))
    )
  )
    return
  const c = await salonCard(db, a.person, p.card)
  if (c) return { card: c, prop: p, event: v.e }
}
async function shareNote(db: Db, a: GuestActor, v: EventView, f: Fields) {
  const read = await readProp(db, a, f.code),
    sender = await profile(db, a.person),
    who = await profile(db, uuid(f.personne))
  requireThat(
    read &&
      v.live &&
      v.admitted &&
      read.event.event === v.e.event &&
      read.prop.shareable &&
      read.prop.version === Number(f.version) &&
      sender &&
      who &&
      who.id !== a.person &&
      (who.account === v.e.host ||
        (await one(db, 'SELECT FROM gn_guest_options WHERE event=$1 AND account=$2 AND in_directory', [
          v.e.event,
          who.account,
        ]))) &&
      (await accepted(db, v.e.event, who.account)) &&
      (await mayContact(db, a.person, who.id)) &&
      (await readProp(
        db,
        { ...a, id: who.account, person: who.id, house: who.house, name: who.name },
        f.code
      )),
    'partage',
    'Cette transmission est indisponible.'
  )
  requireThat(
    sender.skills.includes(f.competence) && read.card.notes.some((x) => x.skill === f.competence),
    'lecture',
    'Seule une lecture personnelle autorisée peut être transmise.'
  )
  const added = await one(
    db,
    'INSERT INTO gn_shares VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING card',
    [read.card.id, who.id, f.competence, a.person]
  )
  if (added)
    await writing(
      db,
      sender,
      who.id,
      'Une lecture de rencontre vous a été confiée',
      'Un extrait vous est confié dans votre carnet de rencontre. Code du support · ' + read.prop.code
    )
  return eventUrl(v.e.event, 'atelier')
}
export const participantProps = (db: Db, id: string, designer: boolean) =>
  rows(
    db,
    `SELECT p.id,p.code,p.level,p.version,p.early,p.shareable,c.title,c.brief,c.source FROM gn_props p JOIN gn_editions d ON d.prop=p.id AND d.version=p.version JOIN pro_cards c ON c.id=d.card
  WHERE p.event=$1 AND p.active AND ($2 OR p.early OR EXISTS(SELECT FROM social_receptions WHERE id=$1 AND starts_at<=now())) ORDER BY c.title`,
    [id, designer]
  )
