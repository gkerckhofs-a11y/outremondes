import { audit, one, permit, requireThat, type Actor, type Db, type Fields } from './db'
export type Offer = 'maison' | 'individuel'
export function premiumRights(house: boolean, individual: boolean) {
  return { expansion: house, competences: individual, defense: true, diplomatie: true, contribution: true }
}
// Une politique d’essai n’entre jamais dans le calcul des droits de la campagne publique.
export async function pilotPremium(db: Db, type: Offer, holder: string, cycle: number) {
  if (process.env.OUTRECIEL_PREMIUM_LAUNCH === 'offert') return true
  const policy = await one(
    db,
    `SELECT offered FROM premium_policies WHERE offer=$1 AND cycle<=$2 ORDER BY cycle DESC,seq DESC LIMIT 1`,
    [type, cycle],
  )
  if (!policy || policy.offered || process.env.CAMPAIGN_KIND !== 'test') return true
  return Boolean(
    await one(
      db,
      `SELECT 1 FROM premium_grants WHERE offer=$1 AND holder=$2 AND starts<=$3 AND (ends IS NULL OR ends>=$3)`,
      [type, holder, cycle],
    ),
  )
}
export async function configurePremium(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'finance')
  if (f.operation === 'coût') {
    const units = Number(f.centimes),
      source = (f.source || '').trim(),
      month = f.periode || ''
    requireThat(
      /^\d{4}-(0[1-9]|1[0-2])$/.test(month) &&
        /^\d{1,12}$/.test(f.centimes || '') &&
        Number.isSafeInteger(units) &&
        /^[A-Z]{3}$/.test(f.devise || '') &&
        source.length >= 3 &&
        source.length <= 300,
      'coût',
      'Indiquez le mois, la devise, le coût en unités mineures et sa source.',
    )
    await db.query(
      'INSERT INTO operating_costs(id,period,currency,minor_units,source,recorded_by) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING',
      [f.id, month + '-01', f.devise, units, source, a.id],
    )
    return
  }
  requireThat(
    process.env.CAMPAIGN_KIND === 'test' &&
      process.env.OUTRECIEL_PREMIUM_LAUNCH !== 'offert' &&
      (await one(db, "SELECT 1 FROM campaign WHERE kind='test'")),
    'essai',
    'Les simulations sont réservées à une campagne de test.',
  )
  const type = f.offre
  requireThat(type === 'maison' || type === 'individuel', 'offre', 'Offre inconnue.')
  const current = Number((await one(db, 'SELECT coalesce(max(number),0) n FROM eco_cycles'))?.n)
  const cycle = Number(f.cycle),
    reason = (f.motif || '').trim()
  requireThat(
    Number.isSafeInteger(cycle) &&
      cycle > current &&
      cycle <= current + 26 &&
      reason.length >= 3 &&
      reason.length <= 300 &&
      f.confirmer === 'oui',
    'échéance',
    'Confirmez un cycle futur et indiquez le motif.',
  )
  if (f.operation === 'politique') {
    requireThat(['offert', 'restreint'].includes(f.regime), 'régime', 'Régime inconnu.')
    await db.query('INSERT INTO premium_policies(offer,cycle,offered,actor,reason) VALUES($1,$2,$3,$4,$5)', [
      type,
      cycle,
      f.regime === 'offert',
      a.id,
      reason,
    ])
  } else {
    requireThat(f.operation === 'invitation', 'opération', 'Opération inconnue.')
    const end = f.fin ? Number(f.fin) : null
    requireThat(
      end === null || (Number.isSafeInteger(end) && end >= cycle),
      'échéance',
      'Fin de gratuité invalide.',
    )
    const holder = await one(
      db,
      type === 'maison' ? 'SELECT id FROM houses WHERE id=$1' : 'SELECT id FROM accounts WHERE id::text=$1',
      [f.titulaire],
    )
    requireThat(holder, 'titulaire', 'Titulaire inconnu.')
    await db.query(
      'INSERT INTO premium_grants(offer,holder,starts,ends,actor,reason) VALUES($1,$2,$3,$4,$5,$6)',
      [type, f.titulaire, cycle, end, a.id, reason],
    )
  }
  await audit(db, a.id, 'simulation Premium ' + type, String(cycle), reason)
}
