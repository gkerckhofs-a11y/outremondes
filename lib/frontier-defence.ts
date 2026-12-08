import { audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { economyTest, latestCycle } from './economy-ledger'
import { battleVerdict, resolveLand, type Site } from './war-resolver'

// These worlds are public expansion candidates and remain unassigned.
export const openFrontierWorlds = `SELECT f.id,f.name,f.system_name AS system
  FROM atlas_frontiers_v51 z JOIN fiefs f ON f.id=z.fief JOIN welcome_worlds w ON w.fief=f.id
  WHERE z.purpose='expansion' AND NOT atlas_accueil_v51(f.id) AND atlas_visible_v51(f.id)
    AND w.opening='ouvert' AND f.holder IS NULL AND f.controller IS NULL AND f.ancestral IS NULL
    AND f.kind NOT IN ('fermé','protégé') AND f.reserved_for IS NULL
    AND NOT EXISTS(SELECT 1 FROM world_reservations r WHERE r.fief=f.id AND r.status IN ('active','héritée'))`

type FrontierDefence = {id:string;name:string;system:string;revision:number;strength:1|2|3;source:string|null;charter:string|null}
export async function frontierDefences(db:Db) {
  return rows<FrontierDefence>(db,`SELECT w.*,coalesce(d.revision,0) revision,coalesce(d.strength,1) strength,d.source,c.source AS charter
    FROM (${openFrontierWorlds}) w LEFT JOIN LATERAL
      (SELECT revision,strength,source FROM frontier_defences_v51 WHERE world=w.id ORDER BY revision DESC LIMIT 1) d ON true
    LEFT JOIN frontier_charters_v51 c ON c.world=w.id AND c.enabled
    ORDER BY w.system,w.name,w.id`)
}

export async function frontierDefenceAction(db:Db,actor:Actor,fields:Fields) {
  await permit(db,actor,'régie')
  requireThat(await economyTest(db),'campagne','Cette régie est réservée à la recette.')
  const cycle=await latestCycle(db)
  requireThat(!cycle || cycle.state==='publié','cycle','La résistance se règle entre deux cycles.')
  const id=field(fields,'monde',160)
  const world=await one(db,`SELECT id FROM (${openFrontierWorlds}) w WHERE id=$1`,[id])
  requireThat(world,'frontière','Choisissez un monde neutre ouvert à l’expansion.')
  requireThat(['1','2','3'].includes(fields.force),'résistance','La résistance doit valoir 1, 2 ou 3.')
  const order=await one(db,'SELECT revision FROM frontier_defences_v51 WHERE world=$1 ORDER BY revision DESC LIMIT 1',[id])
  const revision=order?.revision??0
  requireThat(fields.version===String(revision),'version','La résistance a changé. Rechargez la fiche.')
  await db.query('INSERT INTO frontier_defences_v51(world,revision,strength,source,registrar) VALUES($1,$2,$3,$4,$5)',
    [id,revision+1,Number(fields.force),field(fields,'source',300),actor.id])
  await audit(db,actor.id,'frontière.résistance',id,'Version '+(revision+1))
}

export function simulateFrontierDefence(world:FrontierDefence) {
  const target:Site={id:world.id,system:world.system,holder:'',controller:'',ancestral:null,fort:false,neutralResistance:world.strength}
  const origin:Site={...target,id:'départ',holder:'maison-essai',controller:'maison-essai',neutralResistance:undefined}
  return [1,2,3].map(cohorts=>{
    const units=Array.from({length:cohorts},(_,i)=>({id:String(i+1),paid:true}))
    const result=resolveLand([origin,target],[{id:'essai',house:origin.holder,origin:origin.id,units}],
      {essai:{action:'attaquer',target:target.id}})
    return {cohorts,verdict:battleVerdict(result.battles[0],'essai'),losses:result.positions[0].lost.length,
      control:result.captures[target.id]===origin.holder}
  })
}
