// Read-only preflight for the proposed 73/72 Atlas opening. Never changes visibility.
import welcome from '../data/mondes-accueil.json'
import { catalogue } from '../lib/catalogue'
import { checkCampaign, pool, requireThat, rows, transaction, type Db } from '../lib/db'

const proposed: Record<string, string[]> = {
  valdrenn: ['Aulnève', 'Feran', 'Delnar', 'Lorean', 'Belis', 'Lustrac', 'Nival', 'Coris'],
  varkhan: ['Sadar', 'Odran', 'Skarn', 'Ansérac', 'Hadrak', 'Brann', 'Noxis', 'Boros'],
  sereim: ['Almar', 'Cédris', 'Cérune', 'Édane', 'Ossa', 'Sidra', 'Jalek', 'Tazir'],
  aelys: ['Saïa', 'Atria', 'Azura', 'Maelis', 'Nyrel', 'Elune', 'Eosel', 'Tavir'],
  kryos: ['Fidran', 'Térik', 'Rul', 'Damar', 'Haum', 'Kedra', 'Torgal', 'Alrik'],
  ordan: ['Farène', 'Cova', 'Pérak', 'Elsar', 'Medros', 'Nabal', 'Avel', 'Kaïro'],
}

export function atlasOpeningPlan() {
  const issues: string[] = [], selected = new Set<string>()
  const frontiers: {id:string; banner:string; profile:string; purpose:'accueil'|'expansion'}[] = []
  const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr')
  for (const [banner, names] of Object.entries(proposed)) {
    for (const name of names) {
      const matches = welcome.filter(w => w.banner === banner && norm(w.name) === norm(name))
      if (matches.length !== 1) issues.push(`${banner}: ${name} correspond à ${matches.length} mondes du catalogue`)
      else if (selected.has(matches[0].id)) issues.push(`Doublon : ${matches[0].id}`)
      else {
        const world=matches[0]
        const purpose=frontiers.some(entry=>entry.banner===banner && entry.profile===world.profile)
          ? 'expansion' : 'accueil'
        selected.add(world.id)
        frontiers.push({id:world.id,banner,profile:world.profile,purpose})
      }
    }
  }
  for (const banner of Object.keys(proposed)) {
    const worlds=frontiers.filter(world=>world.banner===banner)
    const homes=worlds.filter(world=>world.purpose==='accueil')
    const expansion=worlds.filter(world=>world.purpose==='expansion')
    if (homes.length!==4 || expansion.length!==4 ||
      new Set(homes.map(world=>world.profile)).size!==4 || new Set(expansion.map(world=>world.profile)).size!==4)
      issues.push(`${banner}: la répartition doit compter quatre profils distincts pour chacun des deux usages`)
  }
  const historic = new Set(catalogue.planets.map(w => w.id))
  if (historic.size !== 25 || welcome.length + historic.size !== 145 || selected.size !== 48)
    issues.push(`Catalogue : ${historic.size} historiques, ${welcome.length} nouveaux, ${selected.size} retenus`)
  for (const id of selected) if (historic.has(id)) issues.push(`Collision historique : ${id}`)
  return { selected, historic, frontiers, issues }
}

export async function auditAtlas(db: Db = pool()) {
  await checkCampaign(db)
  const plan = atlasOpeningPlan()
  const worlds = await rows<{
    id: string; holder: string | null; controller: string | null; published: boolean | null;
    opening: string | null; edition: boolean; approved: boolean; reserved: boolean; military: boolean
  }>(db, `SELECT f.id,f.holder,f.controller,w.published,w.opening,
    EXISTS(SELECT 1 FROM world_editions e WHERE e.fief=f.id AND e.status='publié') AS edition,
    EXISTS(SELECT 1 FROM atlas_reviews ar WHERE ar.asset='p/'||f.id AND ar.approved) AS approved,
    EXISTS(SELECT 1 FROM world_reservations r WHERE r.fief=f.id AND r.status IN ('active','héritée')) AS reserved,
    EXISTS(SELECT 1 FROM war_sites s WHERE s.fief=f.id) AS military
    FROM fiefs f LEFT JOIN welcome_worlds w ON w.fief=f.id ORDER BY f.id`)
  const actual = new Set(worlds.map(w => w.id))
  const issues = [...plan.issues]
  for (const id of [...plan.historic, ...plan.selected]) if (!actual.has(id)) issues.push(`Absent de la campagne : ${id}`)
  const protectedWorlds = worlds.filter(w => w.holder || w.controller || w.published || w.edition || w.reserved || w.military)
  const expansion = new Set(plan.frontiers.filter(world=>world.purpose==='expansion').map(world=>world.id))
  const conflicts = protectedWorlds.filter(world=>expansion.has(world.id) &&
    (world.holder || world.controller || world.reserved || world.military))
  if (conflicts.length) issues.push('Droits acquis sur des cibles d’expansion : '+conflicts.map(world=>world.id).join(', '))
  const extra = protectedWorlds.filter(w => !plan.historic.has(w.id) && !plan.selected.has(w.id))
  if (extra.length) issues.push(`${extra.length} monde(s) supplémentaires avec droit ou publication acquis : répartition à revoir`)
  const hidden = worlds.filter(w => !plan.historic.has(w.id) && !plan.selected.has(w.id) && !protectedWorlds.includes(w))
  return {
    campaign: process.env.CAMPAIGN_KIND, catalogue: { historic: plan.historic.size, proposed: plan.selected.size, total: actual.size },
    protectedOutsidePlan: extra.map(w => ({ id: w.id, assigned: Boolean(w.holder || w.controller),
      published: Boolean(w.published || w.edition), reserved: w.reserved, military: w.military })),
    proposedHidden: hidden.length,
    repartition: Object.keys(proposed).map(banner=>({banner,
      accueil:plan.frontiers.filter(world=>world.banner===banner && world.purpose==='accueil').map(world=>world.id),
      expansion:plan.frontiers.filter(world=>world.banner===banner && world.purpose==='expansion').map(world=>world.id),
    })), issues, readyForManualReview: issues.length === 0 && hidden.length === 72,
  }
}

// Enables the proposed whitelist only on an isolated test campaign after the
// read-only audit. The transaction rejects any acquired right outside it.
export async function prepareAtlasVisibility() {
  requireThat(process.env.CAMPAIGN_KIND === 'test', 'campagne', 'Recette Atlas réservée à une campagne de test.')
  return transaction(async db => {
    const report = await auditAtlas(db)
    requireThat(report.readyForManualReview, 'atlas_conflit', 'La répartition initiale doit être revue avant la recette.')
    const plan = atlasOpeningPlan()
    await db.query('DELETE FROM atlas_frontiers_v51')
    await db.query(`INSERT INTO atlas_frontiers_v51(fief,purpose)
      SELECT id,purpose FROM jsonb_to_recordset($1::jsonb) AS f(id text,purpose text)`,[JSON.stringify(plan.frontiers)])
    await db.query('DELETE FROM atlas_visibility_v51')
    await db.query('INSERT INTO atlas_visibility_v51(fief) SELECT unnest($1::text[])', [[...plan.historic, ...plan.selected]])
    await db.query("UPDATE atlas_visibility_settings_v51 SET enabled=true,rules='V5.1-recette' WHERE singleton")
    return report
  })
}

if (process.argv[1]?.endsWith('audit-atlas-v51.ts')) {
  auditAtlas().then(report => { console.log(JSON.stringify(report, null, 2)); if (!report.readyForManualReview) process.exitCode = 1 })
    .catch(error => { console.error(error instanceof Error ? error.message : 'Audit impossible'); process.exitCode = 1 })
    .finally(() => pool().end())
}
