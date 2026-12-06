import { audit, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { economyTest } from './economy-ledger'

export const personalModules = {
  distribution: 'Distributions de Maison',
  pa: 'Points d’activité',
  lettres: 'Lettres de crédit',
  possessions: 'Possessions et échanges',
  voyages: 'Voyages civils',
  exploration: 'Exploration planétaire',
  fiscalité: 'Fiscalité féodale · forfait pilote',
  cohortes: 'Légions V2 · entretien et recrutement',
  renseignement: 'Renseignement militaire exact',
  gloire: 'Prestige militaire expérimental',
  assistance: 'Traités d’assistance entre Maisons',
  orbite: 'Flottilles, passages et blocus',
  ateliers: 'Ateliers, recettes et grimoire',
  corsaires: 'Intrigues de voyage avec les compagnies PNJ',
  santé: 'États et soins fictionnels',
} as const
export type IndividualModule = keyof typeof personalModules
export const defaultActivityCosts = {
  commande: 1,
  étude: 2,
  analyse: 2,
  œuvre: 3,
  recherche: 7,
  exploration: 2,
} as const
export const defaultCivilTerms = { tarifLocal: 1, tarifPorte: 1, minutesLocal: 10, minutesPorte: 15 } as const
export type PersonalModuleSnapshot = { cycle: number; parameters: Record<string, unknown> }

export async function individualModule(
  db: Db, module: IndividualModule, cycle?: number,
): Promise<PersonalModuleSnapshot | null> {
  if (!await economyTest(db)) return null
  const found = await one<PersonalModuleSnapshot>(db, `
    SELECT m.cycle,m.parameters
    FROM individual_cycle_modules m JOIN eco_cycles c ON c.number=m.cycle
    WHERE m.module=$1 AND c.state='ouvert' AND statement_timestamp()>=c.starts
      AND statement_timestamp()<c.ends AND ($2::integer IS NULL OR c.number=$2)
  `, [module, cycle ?? null])
  return found ?? null
}

export async function requireIndividualModule(db: Db, module: IndividualModule, cycle?: number) {
  const current = await individualModule(db, module, cycle)
  requireThat(current, 'module-individuel', 'Ce module n’est pas ouvert dans le cycle d’essai courant.')
  return current
}

export async function snapshotIndividualModules(db: Db, cycle: number) {
  if (!await economyTest(db)) return []
  await db.query(`
    INSERT INTO individual_cycle_modules(cycle,module,parameters)
    SELECT $1,module,parameters FROM individual_module_settings WHERE enabled
    ON CONFLICT DO NOTHING
  `, [cycle])
  return rows<{ module: IndividualModule; parameters: Record<string, unknown> }>(
    db, 'SELECT module,parameters FROM individual_cycle_modules WHERE cycle=$1 ORDER BY module', [cycle],
  )
}

function whole(raw: string, minimum: number, maximum: number) {
  const n = Number(raw)
  requireThat(/^\d{1,2}$/.test(raw) && Number.isInteger(n) && n >= minimum && n <= maximum,
    'barème', `Choisissez une valeur entière comprise entre ${minimum} et ${maximum}.`)
  return n
}

export async function configureIndividualModule(db: Db, actor: Actor, f: Fields) {
  await permit(db, actor, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Ces réglages concernent uniquement la campagne d’essai.')
  requireThat(Object.hasOwn(personalModules, f.module) && ['oui','non'].includes(f.actif),
    'module-individuel', 'Choisissez un module et son état pour le prochain cycle.')
  const module = f.module as IndividualModule
  const parameters = module === 'pa'
    ? {
      dotation: whole(f.dotation, 1, 42),
      couts: Object.fromEntries(Object.keys(defaultActivityCosts).map(k => [
        k, whole(f['cout_' + k] ?? (k === 'exploration' ? String(defaultActivityCosts.exploration) : ''), 0, 42),
      ])),
    }
    : module === 'cohortes' || module === 'orbite'
      ? { renforts: whole(f.renforts ?? '2', 1, 3) }
    : module === 'voyages'
      ? Object.fromEntries(Object.entries(defaultCivilTerms).map(([key, fallback]) => [
        key, whole(f[key] ?? String(fallback), 1, key.startsWith('minutes') ? 99 : 20),
      ]))
      : {}
  await db.query(`
    INSERT INTO individual_module_settings(module,enabled,parameters,updated_by)
    VALUES($1,$2,$3,$4)
    ON CONFLICT(module) DO UPDATE SET enabled=EXCLUDED.enabled,parameters=EXCLUDED.parameters,
      updated_by=EXCLUDED.updated_by,updated_at=now()
  `, [module, f.actif === 'oui', parameters, actor.id])
  await audit(db, actor.id, 'économie-individuelle.réglage', module, f.actif === 'oui' ? 'Prochain cycle' : 'Fermeture au prochain cycle')
}
