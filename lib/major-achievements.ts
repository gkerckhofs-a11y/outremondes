import { auraEnabled, awardAura } from './aura'
import { audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { economyTest } from './economy-ledger'

const codes = { majeure: 'realisation-majeure', exceptionnelle: 'realisation-exceptionnelle' } as const
type Category = keyof typeof codes
type Kind = 'œuvre' | 'recherche'
type Rate = { points: number; version: string }
type Rates = Partial<Record<Category, Rate>>

export async function majorAchievementRates(db: Db): Promise<Rates | null> {
  if (!await economyTest(db) || !await auraEnabled(db)) return null
  const active = await rows<Rate & { code: string }>(db, `SELECT code,points,version FROM aura_action_policies
    WHERE enabled AND code=ANY($1)`, [Object.values(codes)])
  const majeure = active.find(rate => rate.code === codes.majeure)
  const exceptionnelle = active.find(rate => rate.code === codes.exceptionnelle)
  return majeure || exceptionnelle ? { majeure, exceptionnelle } : null
}

export async function recordMajorAchievement(db: Db, rates: Rates, kind: Kind, realization: string, result: string, person: string, cycle: number) {
  await db.query(`INSERT INTO major_achievement_facts_v51(kind,realization,result,person,cycle,rates)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, [kind, realization, result, person, cycle, rates])
}

type Fact = {
  kind: Kind; realization: string; result: string; cycle: number; person: string; rates: Rates
  name: string | null; title: string; eligible: boolean; deceased: boolean
  category: Category | null; points: number | null
}

function facts(db: Db, kind?: string, realization?: string) {
  return rows<Fact>(db, `SELECT f.*,p.sheet->>'nom' AS name,coalesce(e.title,m.title) AS title,
    p.state='actif' AND a.verified AND NOT a.suspended AND w.closed_at IS NULL AS eligible,
    EXISTS(SELECT FROM aura_death_recognitions d WHERE d.person=p.id) AS deceased, q.category,q.points
    FROM major_achievement_facts_v51 f JOIN eco_cycles c ON c.number=f.cycle AND c.state='publié'
    JOIN people p ON p.id=f.person LEFT JOIN accounts a ON a.id=p.account LEFT JOIN aura_wallets w ON w.person=p.id
    LEFT JOIN pro_art art ON f.kind='œuvre' AND art.id=f.result AND art.work=f.realization AND art.author=f.person AND art.state='retenue'
    LEFT JOIN editions e ON e.work=art.work AND e.version=art.edition
    LEFT JOIN pro_research r ON f.kind='recherche' AND r.id=f.result AND r.id=f.realization AND r.researcher=f.person AND r.state='achevée' AND r.stage=2 AND btrim(r.result)<>''
    LEFT JOIN pro_science_models m ON m.id=r.model
    LEFT JOIN major_achievement_awards_v51 q ON q.kind=f.kind AND q.realization=f.realization
    WHERE (e.work IS NOT NULL OR m.id IS NOT NULL) AND ($1::text IS NULL OR f.kind=$1 AND f.realization::text=$2)
    ORDER BY f.cycle DESC,f.kind,f.realization`, [kind ?? null, realization ?? null])
}

export async function majorAchievementsOffice(db: Db, actor: Actor) {
  await permit(db, actor, 'régie')
  return await economyTest(db) && await auraEnabled(db) ? facts(db) : []
}

export async function qualifyMajorAchievement(db: Db, actor: Actor, f: Fields) {
  await permit(db, actor, 'régie')
  requireThat(await economyTest(db) && await auraEnabled(db), 'campagne', 'Les primes de réalisation sont réservées à la recette Aura.')
  const [fact] = await facts(db, field(f, 'type', 20), field(f, 'realisation', 36))
  requireThat(f.categorie === 'majeure' || f.categorie === 'exceptionnelle', 'réalisation', 'Choisissez une qualification reconnue.')
  const category = f.categorie, rate = fact?.rates[category]
  requireThat(fact && !fact.category && rate, 'réalisation', 'Ce résultat publié est indisponible ou a déjà reçu une prime.')
  requireThat(fact.eligible && !fact.deceased, 'aura-bénéficiaire', 'Le bénéficiaire doit avoir un Nexus actif au versement.')
  const reason = field(f, 'motif', 1000), proof = field(f, 'preuve', 400, category === 'exceptionnelle')
  const reference = proof.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ')
  requireThat(!(await one(db,`SELECT 1 FROM rp_aura_grants_v51
    WHERE person=$1 AND confirmed_at IS NOT NULL AND reference_key<>''
      AND reference_key IN ($2,$3,$4)`,[fact.person,fact.realization,fact.result,reference])),
    'réalisation', 'Une attribution de la Régie a déjà récompensé cette réalisation.')
  const event = 'realisation/' + (fact.kind === 'œuvre' ? 'oeuvre' : 'recherche') + '/' + fact.realization
  await awardAura(db, fact.person, rate.points, event, category === 'exceptionnelle' ? 'Réalisation exceptionnelle' : 'Réalisation majeure', fact.cycle)
  await db.query(`INSERT INTO major_achievement_awards_v51(kind,realization,category,points,policy,reason,evidence,registrar)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
    [fact.kind, fact.realization, category, rate.points, rate.version, reason, proof, actor.id])
  await audit(db, actor.id, 'prime-réalisation.qualifiée', fact.realization, reason)
}
