import { randomUUID } from 'node:crypto'
import { activate } from './characters'
import { digest, limit, passwordHash, session, TERMS, token } from './auth'
import { checkCampaign, one, requireThat, transaction } from './db'

export const apercu = () =>
  process.env.OUTRECIEL_APERCU === '1' && process.env.CAMPAIGN_KIND === 'test'
export const profils = { terminal: '/jeu', fondation: '/fondation' } as const
export type Profil = keyof typeof profils

export async function visiter(profil: Profil, saved?: string) {
  requireThat(apercu(), 'accès', 'Aperçu indisponible.')
  await checkCampaign()
  if (saved && (await session(saved))) return saved
  await limit('apercu:nouveaux-profils', 120, 10)
  const tag = randomUUID(),
    raw = token()
  const hash = await passwordHash(token())
  await transaction(async (db) => {
    const nom = 'Camille — ' + tag.slice(0, 8)
    const a = await one(
      db,
      `INSERT INTO accounts(email,alias,hash,kind,verified,terms) VALUES($1,$2,$3,'test',true,$4) RETURNING id`,
      [tag + '@apercu.invalid', nom, hash, TERMS],
    )
    if (profil === 'terminal') {
      await db.query("INSERT INTO seats(account,house) VALUES($1,'valdrenn')", [
        a!.id,
      ])
      await db.query(
        `INSERT INTO people(account,house,state,sheet) VALUES($1,'valdrenn','approuvé',$2)`,
        [
          a!.id,
          {
            nom,
            origine: 'Maison Valdrenn',
            métier: 'DIPLOMATE',
            complément: 'HERALDIQUE',
            présentation:
              'Diplomate de démonstration au service de la Maison Valdrenn.',
            ambition: 'Rencontrer les autres Maisons de l’Imperium.',
          },
        ],
      )
      await activate(db, a!.id, 'valdrenn', 'apercu-firebase')
    }
    await db.query(
      "INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,false,now()+interval '8 hours')",
      [digest(raw), a!.id],
    )
  })
  return raw
}
