import { field, one, requireThat, rows, version, type Actor, type Db, type Fields } from './db'
import { imperialOffices, imperialRecipe } from './imperial-appointments'
import { member, politicalAction, uuid } from './politics'

export type CharacterAct = {
  key: string
  category: string
  label: string
  recorded: Date | null
  cycle: number | null
  state: string
}

export const chronologyPageSize = 12

export function chronologyPage(value?: string) {
  return /^[1-9][0-9]{0,3}$/.test(value || '') ? Number(value) : 1
}

export async function characterActs(db: Db, actor: Actor, person: string, page = 1, actsOnly?: string | string[]) {
  const appointments = await imperialRecipe(db)
  const entries = await rows<CharacterAct>(db, `
    WITH owner AS (SELECT id, account, active_at FROM people WHERE id=$1 AND account=$2),
    milestones AS (
      SELECT 'activation:'||id AS key, 'Entrée dans l’Imperium' AS category, 'Activation du personnage' AS label,
             active_at AS recorded, NULL::int AS cycle, 'reconnu' AS state
      FROM owner WHERE active_at IS NOT NULL
      UNION ALL
      SELECT 'titre:'||t.act, 'Investiture', h.name, act.created_at, NULL::int,
             CASE WHEN t.ended_at IS NULL THEN 'en vigueur' ELSE 'terminée' END
      FROM owner p JOIN titles t ON t.person=p.id JOIN acts act ON act.id=t.act AND act.house=t.house
      JOIN houses h ON h.id=t.house
      UNION ALL
      SELECT 'nomination:'||i.document, 'Nomination', i.office, i.started_at, NULL::int, i.state
      FROM owner p JOIN imperial_appointments i ON i.nominee=p.id AND i.nominee_account=p.account
      WHERE $3 AND i.started_at IS NOT NULL
      UNION ALL
      SELECT 'realisation:'||f.kind||':'||f.realization, 'Accomplissement', f.kind,
             NULL::timestamptz, f.cycle, 'homologué'
      FROM owner p JOIN major_achievement_facts_v51 f ON f.person=p.id
      JOIN major_achievement_awards_v51 a ON a.kind=f.kind AND a.realization=f.realization
      UNION ALL
      SELECT 'rencontre:'||c.event, 'Rencontre', 'Présence attestée', min(c.claimed_at), min(c.cycle), 'attestée'
      FROM owner p JOIN aura_meeting_claims c ON c.person=p.id
      JOIN gn_events e ON e.event=c.event AND e.state IN ('publié','clos')
      WHERE c.state IN ('rewarded','capped') GROUP BY c.event
      UNION ALL
      SELECT 'lien:'||f.id, 'Lien familial', CASE WHEN f.kind='union' THEN 'Mariage' ELSE f.kind END,
             latest.created_at, NULL::int, f.state
      FROM owner p JOIN family f ON f.a=p.id OR f.b=p.id
      JOIN LATERAL (
        SELECT h.created_at FROM family_history h WHERE h.link=f.id AND h.decision='reconnaître'
        ORDER BY h.version DESC,h.created_at DESC LIMIT 1
      ) latest ON true
      WHERE f.state IN ('reconnu','contesté')
    )
    SELECT * FROM milestones WHERE $4::text[] IS NULL OR key=ANY($4)
    ORDER BY recorded DESC NULLS LAST, cycle DESC NULLS LAST, key
    LIMIT $5 OFFSET $6
  `, [person, actor.id, appointments, typeof actsOnly === 'string' ? [actsOnly] : actsOnly ?? null, chronologyPageSize + 1, (page - 1) * chronologyPageSize])
  return entries.map(entry => {
    if (entry.category === 'Nomination' && Object.hasOwn(imperialOffices, entry.label)) {
      return { ...entry, label: imperialOffices[entry.label as keyof typeof imperialOffices].title }
    }
    return entry
  })
}

type JournalEntry = {
  id: string
  title: string
  body: string
  rp_date: string | null
  act_key: string | null
  revision: number
  created_at: Date
  updated_at: Date
}

export function journalEntries(db: Db, a: Actor, person: string, page: number) {
  return rows<JournalEntry>(db, `SELECT j.* FROM character_journal j
    JOIN people p ON p.id=j.person AND p.account=$1
    WHERE j.person=$2 ORDER BY j.created_at DESC, j.id DESC LIMIT $3 OFFSET $4`,
  [a.id, person, chronologyPageSize + 1, (page - 1) * chronologyPageSize])
}

export async function journalAction(db: Db, a: Actor, f: Fields) {
  const p = await member(db, a.id)
  requireThat(p, 'accès', 'Le journal est accessible au titulaire du personnage actif.')
  const lock = await one(db, "SELECT id FROM people WHERE id=$1 AND account=$2 AND state='actif' FOR UPDATE", [p.person, a.id])
  requireThat(lock, 'accès', 'Le journal est en lecture seule après la clôture du Nexus.')
  const id = field(f, 'souvenir', 36)
  requireThat(uuid(id), 'journal', 'Référence de souvenir invalide.')
  const operation = f.operation
  const previous = await one<JournalEntry>(db, 'SELECT * FROM character_journal WHERE id=$1 AND person=$2 FOR UPDATE', [id, p.person])

  if (operation === 'supprimer') {
    requireThat(f.confirmation === 'oui', 'journal', 'Confirmez la suppression.')
    if (!previous) return
    requireThat(previous.revision === version(f), 'revision_obsolète', 'Ce souvenir a été modifié. Rechargez-le.')
    await db.query('DELETE FROM character_journal WHERE id=$1 AND person=$2', [id, p.person])
    return
  }
  if (operation === 'partager') {
    requireThat(f.confirmation === 'oui', 'journal', 'Confirmez l’envoi de cette copie privée.')
    requireThat(previous && previous.revision === version(f), 'revision_obsolète', 'Relisez la dernière version de ce souvenir avant de le partager.')
    requireThat(f.destinataire !== a.id, 'journal', 'Choisissez un autre destinataire.')
    // The existing missive action verifies eligibility, blocks and message replay.
    return politicalAction(db, a, {
      operation: 'message', canal: 'lettre', document: f.document,
      destinataire: f.destinataire, titre: 'Souvenir · ' + previous.title,
      texte: [previous.rp_date && 'Date du souvenir · ' + previous.rp_date, previous.body].filter(Boolean).join('\n\n'),
    })
  }
  requireThat(operation === 'créer' || operation === 'modifier', 'journal', 'Action de journal inconnue.')
  if (operation === 'modifier') {
    requireThat(previous && previous.revision === version(f), 'revision_obsolète', 'Ce souvenir a été modifié. Rechargez-le.')
  }
  const title = field(f, 'titre', 120)
  const body = field(f, 'texte', 3500)
  const date = field(f, 'dateRp', 60, false) || null
  const act = field(f, 'acte', 88, false) || null
  if (act && previous?.act_key !== act) {
    requireThat((await characterActs(db, a, p.person, 1, act)).length, 'journal', 'Cet acte n’est pas accessible à votre personnage.')
  }
  if (operation === 'créer') {
    const saved = await one(db, `INSERT INTO character_journal(id,person,title,body,rp_date,act_key)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING RETURNING id`, [id,p.person,title,body,date,act])
    requireThat(saved || previous && previous.title===title && previous.body===body && previous.rp_date===date && previous.act_key===act,
      'journal', 'Ce formulaire a déjà été utilisé.')
    return
  }
  await db.query(`UPDATE character_journal SET title=$3,body=$4,rp_date=$5,act_key=$6,
    revision=revision+1,updated_at=now() WHERE id=$1 AND person=$2`, [id,p.person,title,body,date,act])
}
