import { auraEnabled, reserveAura } from './aura'
import { one, requireThat, type Db, type Fields } from './db'
import { economyTest } from './economy-ledger'
import { pilotPremium } from './premium'
import type { Professional } from './professional'

export async function professionalAuraPrice(db: Db, code: string) {
  if (!await auraEnabled(db)) return null
  return { terms: await economyTest(db) ? await one<{points: number; version: string}>(db,
    'SELECT points,version FROM aura_action_policies WHERE enabled AND code=$1', [code]) : undefined }
}

export async function prepareProfessionalAura(db: Db, person: Professional, cycle: number, f: Fields, code: string, reservation: string) {
  const price = await professionalAuraPrice(db, code)
  if (!price) return null
  const terms = price.terms
  requireThat(terms, 'aura-barème', 'Cette action attend l’ouverture de son barème d’Aura.')
  requireThat(f.aura_accord === 'oui' && f.aura_version === terms.version && f.aura_points === String(terms.points),
    'aura_consentement', 'Relisez le coût et confirmez la réservation pour cette action.')
  requireThat(await pilotPremium(db, 'individuel', person.account, cycle), 'premium_individuel', 'Cette activité requiert le droit individuel pour ce cycle.')
  await reserveAura(db, { id: person.account, elevated: false }, person.id, terms.points, code, reservation)
  return terms
}

export async function releaseProfessionalAura(db: Db, reservation: string) {
  await db.query("UPDATE aura_reservations SET state='released',resolved_at=now() WHERE reference=$1 AND state='reserved'", [reservation])
}
