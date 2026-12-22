import { catalogue } from './catalogue'
import { allowed, one, type Actor, type Db } from './db'

/** Le métier d'origine et toutes les compétences restent acquis. Aucun droit
 * institutionnel n'est ajouté par cette vérification de reconversion. */
export function missingInitialSkills(jobId:string, acquired:readonly string[]):string[]|null {
  const job=catalogue.jobs.find(j=>j.id===jobId)
  return job?job.initial.filter(skill=>!acquired.includes(skill)):null
}
export function eligibleProfessions(acquired:readonly string[], current:string|null) {
  return catalogue.jobs.filter(j=>j.id===current||j.id!=='GARDE'&&missingInitialSkills(j.id,acquired)?.length===0)
}

/** L'accès à la rédaction n'est pas le droit de publier. Les rédacteurs
 * mandatés conservent leurs droits ; un Chroniqueur actif peut soumettre. */
export async function mayDraftGazette(db:Db,a:Actor) {
  if(await allowed(db,a,'éditer','rédaction'))return true
  return Boolean(await one(db,`SELECT 1 FROM people p JOIN accounts u ON u.id=p.account
    WHERE p.account=$1 AND p.state='actif' AND p.profession='CHRONIQUEUR'
    AND u.verified AND NOT u.suspended`,[a.id]))
}
