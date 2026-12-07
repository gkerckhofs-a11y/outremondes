import { pilotPremium } from './premium'
import { memberSql } from './politics'
import { one, rows, type Db } from './db'
export const versionOffre = 'pass-maison-essai-v1',
  conditions = 'conditions-essai-v1',
  cents = 900
export const termsText =
  'Simulation à 9 € par mois, de date à date, pour une Maison. Début à la date annoncée. Chaque renouvellement simulé couvre un mois. Le payeur peut arrêter les renouvellements à tout moment. Une période déjà confirmée couvre les cycles ouverts pendant sa validité, jusqu’à leur clôture même si le mois s’achève entre-temps. Aucun encaissement réel.'
export async function settlePass(db: Db) {
  const due = await rows(
    db,
    `UPDATE pass_decisions d SET result=CASE WHEN
 (SELECT count(ballot)*2>=count(*) AND count(*) FILTER(WHERE ballot='pour')>count(*) FILTER(WHERE ballot='contre')
 FROM pass_ballots WHERE decision=d.id) THEN 'adopté' ELSE 'rejeté' END WHERE result IS NULL AND closes<=now() RETURNING house,mode,result`
  )
  for (const x of due)
    if (x.result === 'adopté' && x.mode === 'Conservation')
      await db.query(
        "UPDATE pass_orders SET state='arrêté',cancelled=now(),stop_reason='Décision du Conseil en faveur de la Conservation' WHERE house=$1 AND state IN ('en attente','actif')",
        [x.house]
      )
  await db.query(
    `UPDATE pass_orders o SET state='arrêté',cancelled=now(),stop_reason='Fin du siège du payeur dans la Maison' WHERE state IN ('en attente','actif') AND NOT EXISTS(SELECT 1 FROM (${memberSql}) m WHERE m.account=o.payer AND m.house=o.house)`
  )
  await db.query(
    "UPDATE pass_orders SET state='expiré',stop_reason='Délai de confirmation dépassé' WHERE state='en attente' AND expires<=now()"
  )
}
export const orientation = (db: Db, house: string) =>
  one(
    db,
    "SELECT * FROM pass_decisions WHERE house=$1 AND result='adopté' ORDER BY closes DESC,id DESC LIMIT 1",
    [house]
  )
export const settings = (db: Db) => one(db, 'SELECT * FROM pass_control WHERE singleton')
export async function projectModes(db: Db, n: number) {
  const simulated = process.env.CAMPAIGN_KIND==='test' && await one(db,"SELECT 1 FROM premium_policies WHERE offer='maison' AND cycle<=$1 LIMIT 1",[n])
  if(process.env.OUTRECIEL_PREMIUM_LAUNCH==='offert' || process.env.CAMPAIGN_KIND==='production' || simulated) {
    await settlePass(db)
    for(const h of await rows(db,"SELECT id,mode FROM houses WHERE state IN ('historique','reconnu') ORDER BY id")) {
      const choice=await orientation(db,h.id)
      const expansion=(choice?.mode ?? h.mode)==='Expansion' && await pilotPremium(db,'maison',h.id,n)
      await db.query('INSERT INTO eco_modes(cycle,house,mode) VALUES($1,$2,$3)',[n,h.id,expansion?'Expansion':'Conservation'])
    }
    return true
  }
  if (!(await settings(db))) return false // Existing, isolated game rehearsals keep their scenario modes until enrollment.
  await settlePass(db)
  await db.query(
    `INSERT INTO pass_modes(cycle,house,mode,decision,entitlement)
 SELECT c.number,h.id,CASE WHEN d.mode='Expansion' AND p.id IS NOT NULL THEN 'Expansion' ELSE 'Conservation' END,d.id,CASE WHEN d.mode='Expansion' THEN p.id END
 FROM eco_cycles c CROSS JOIN houses h LEFT JOIN LATERAL
 (SELECT id,mode FROM pass_decisions WHERE house=h.id AND result='adopté' AND closes<=c.starts ORDER BY closes DESC,id DESC LIMIT 1)d ON true
 LEFT JOIN LATERAL (SELECT id FROM pass_periods WHERE house=h.id AND starts<=c.starts AND c.starts<ends AND recorded<=c.starts AND (revoked IS NULL OR revoked>c.starts) ORDER BY starts DESC,id LIMIT 1)p ON true
 WHERE c.number=$1 AND h.state IN ('historique','reconnu')`,
    [n]
  )
  await db.query('INSERT INTO eco_modes SELECT cycle,house,mode FROM pass_modes WHERE cycle=$1', [n])
  return true
}
// Calendar arithmetic is always performed on the initial Brussels anniversary (including 29–31).
export async function boundary(db: Db, anchor: Date, n: number): Promise<Date> {
  const r = await one(
    db,
    `SELECT (($1::timestamptz AT TIME ZONE 'Europe/Brussels')+make_interval(months=>$2)) AT TIME ZONE 'Europe/Brussels' AS t`,
    [anchor, n]
  )
  return r!.t
}
export async function quotation(db: Db, house: string) {
  const x = await one(
    db,
    `SELECT (SELECT ends>now() FROM eco_cycles ORDER BY number DESC LIMIT 1) future,(SELECT number FROM eco_cycles ORDER BY number DESC LIMIT 1) cycle,(SELECT ends FROM eco_cycles ORDER BY number DESC LIMIT 1) next,
 (SELECT max(ends) FROM pass_periods WHERE house=$1 AND revoked IS NULL) covered`,
    [house]
  )
  if (!x?.next || !x.future) return
  // Following a handover, start on the first announced cycle not already covered.
  const row = await one(
    db,
    `SELECT (($1::timestamptz)+greatest(0,ceil(extract(epoch FROM ($2::timestamptz-$1::timestamptz))/1209600))::int*interval '336 hours') AS t`,
    [x.next, x.covered || x.next]
  )
  const start: Date = row!.t
  return {
    start,
    end: await boundary(db, start, 1),
    cycle: x.cycle + 1 + Math.round((start.getTime() - x.next.getTime()) / 1209600000),
  }
}
export const modeSummary = async (db: Db, house: string) => ({
  current:
    (await one(db, 'SELECT mode FROM eco_modes WHERE house=$1 ORDER BY cycle DESC LIMIT 1', [house]))
      ?.mode || 'Conservation',
  decision: (await orientation(db, house))?.mode || 'Conservation',
  next: (await one(db, 'SELECT ends FROM eco_cycles ORDER BY number DESC LIMIT 1'))?.ends,
})
