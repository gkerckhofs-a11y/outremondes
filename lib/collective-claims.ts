import { audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { economyTest, openForOrders } from './economy-ledger'
import { uuid, type Professional } from './professional'
import { isLord } from './war-command'
import { openFrontierWorlds } from './frontier-defence'

export async function claimsEnabled(db: Db) {
  return process.env.OUTRECIEL_V51_COLLECTIVE==='1' && await economyTest(db)
}

const neutral = `f.holder IS NULL AND f.controller IS NULL AND f.ancestral IS NULL AND f.kind<>'protégé'
  AND f.reserved_for IS NULL AND NOT EXISTS(SELECT 1 FROM world_reservations r
    WHERE r.fief=f.id AND r.status IN ('active','héritée'))
  AND NOT EXISTS(SELECT FROM atlas_frontiers_v51 a WHERE a.fief=f.id)
  AND NOT EXISTS(SELECT FROM atlas_visibility_v51 a WHERE a.fief=f.id)
  AND NOT EXISTS(SELECT FROM welcome_worlds w WHERE w.fief=f.id AND w.published)`

export async function expansionOfferStaff(db: Db, actor: Actor, fields: Fields) {
  await permit(db,actor,'régie')
  requireThat(await claimsEnabled(db),'campagne','Les revendications ne sont pas ouvertes dans cette campagne.')
  const expedition=uuid(fields.id)
  const open=fields.choix==='ouvrir'
  requireThat(open || fields.choix==='fermer','revendication','Choisissez l’ouverture ou la fermeture de la revendication.')
  const source=field(fields,'source',300)
  const eligible=await one(db,`SELECT 1 FROM collective_discoveries_v51 d JOIN fiefs f ON f.id=d.world
    WHERE d.expedition=$1 AND d.recognized_at IS NOT NULL AND (NOT $2::boolean OR (${neutral}))`,[expedition,open])
  requireThat(eligible,'revendication','Le monde doit être reconnu, neutre et en dehors des réserves d’accueil.')
  await db.query('UPDATE collective_discoveries_v51 SET expansion_open=$2,expansion_source=$3 WHERE expedition=$1',[expedition,open,source])
  await audit(db,actor.id,fields.operation,expedition,source)
}

export async function claimRight(db: Db, p: Professional, cycle: number) {
  return await isLord(db,p) && Boolean(await one(db,
    "SELECT 1 FROM eco_modes WHERE cycle=$1 AND house=$2 AND mode='Expansion'",[cycle,p.house]))
}

export async function claimableDiscoveries(db: Db, p: Professional, cycle: number, currentClaim?: string) {
  return rows(db,`SELECT target.* FROM (
    SELECT d.expedition,f.id AS world,f.name,d.public_notice FROM collective_discoveries_v51 d
    JOIN fiefs f ON f.id=d.world WHERE d.recognized_at IS NOT NULL AND d.expansion_open AND (${neutral})
    AND (d.published_at IS NOT NULL OR EXISTS(SELECT 1 FROM collective_crew_v51 c
      WHERE c.expedition=d.expedition AND c.person=$1 AND c.consent='accepté'))
    UNION ALL SELECT NULL::uuid,f.id,f.name,'Zone d’expansion inscrite dans l’Atlas.'
    FROM (${openFrontierWorlds}) f
    ) target
    WHERE NOT EXISTS(SELECT 1 FROM collective_claims_v51 cl WHERE cl.world=target.world AND cl.house=$2
      AND cl.until_cycle>$3 AND cl.withdrawn_at IS NULL AND cl.id IS DISTINCT FROM $4::uuid
      AND NOT EXISTS(SELECT FROM collective_claims_v51 successor WHERE successor.renewed_from=cl.id))
    ORDER BY target.name,target.world`,[p.id,p.house,cycle,currentClaim??null])
}

export async function collectiveClaimAction(db: Db, actor: Actor, p: Professional, fields: Fields) {
  requireThat(await claimsEnabled(db) && fields.accord==='oui','revendication','Confirmez votre déclaration officielle.')
  const cycle=await openForOrders(db,Number(fields.cycle)), id=uuid(fields.id)
  requireThat(await isLord(db,p),'revendication','Le titulaire du titre doit signer pour sa Maison.')
  if (fields.operation==='collectif-retirer-revendication') {
    const changed=await one(db,`UPDATE collective_claims_v51 SET withdrawn_at=now(),withdrawn_by=$3
      WHERE id=$1 AND house=$2 AND until_cycle>$4 AND withdrawn_at IS NULL
      AND NOT EXISTS(SELECT FROM collective_claims_v51 successor WHERE successor.renewed_from=$1) RETURNING id`,[id,p.house,actor.id,cycle])
    requireThat(changed,'revendication','Cette revendication ne peut plus être retirée.')
  } else {
    requireThat(await claimRight(db,p,cycle),'revendication','La Maison doit être en Expansion pour ce cycle.')
    const renewing=fields.operation==='collectif-renouveler-revendication'
    const previous=renewing ? await one(db,`SELECT c.id,c.expedition,c.world FROM collective_claims_v51 c
      WHERE c.id=$1 AND c.house=$2 AND c.until_cycle=$3+1 AND c.withdrawn_at IS NULL
      AND NOT EXISTS(SELECT FROM collective_claims_v51 successor WHERE successor.renewed_from=c.id)`,
      [uuid(fields.précédente),p.house,cycle]) : undefined
    requireThat(!renewing || previous,'revendication','Le renouvellement se signe pendant le dernier cycle de la déclaration active.')
    const expedition=previous ? previous.expedition : fields.découverte ? uuid(fields.découverte) : null
    const worldId=previous ? previous.world : fields.monde
    const target=(await claimableDiscoveries(db,p,cycle,previous?.id)).find(world=>
      expedition ? world.expedition===expedition : world.expedition===null && world.world===worldId)
    requireThat(target,'revendication','Ce dossier est indisponible pour une revendication.')
    await db.query(`INSERT INTO collective_claims_v51(id,expedition,world,house,declared_by,cycle,until_cycle,declaration,renewed_from)
      VALUES($1,$2,$3,$4,$5,$6,$6+2,$7,$8)`,[id,expedition,target.world,p.house,actor.id,cycle,field(fields,'texte',1000),previous?.id??null])
    if (expedition) await db.query('UPDATE collective_discoveries_v51 SET published_at=coalesce(published_at,now()) WHERE expedition=$1',[expedition])

  }
  await audit(db,actor.id,fields.operation,id)
}

export async function activeCollectiveClaims(db: Db, house?: string) {
  if (!await claimsEnabled(db)) return []
  return rows(db,`SELECT c.id,c.expedition,c.world AS world_id,h.name AS house_name,f.name AS world,c.declaration,c.until_cycle
    FROM collective_claims_v51 c LEFT JOIN collective_discoveries_v51 d ON d.expedition=c.expedition
    JOIN houses h ON h.id=c.house JOIN fiefs f ON f.id=c.world
    WHERE c.withdrawn_at IS NULL AND c.until_cycle>(SELECT max(number) FROM eco_cycles)
      AND NOT EXISTS(SELECT FROM collective_claims_v51 successor WHERE successor.renewed_from=c.id)
      AND (d.published_at IS NOT NULL OR c.expedition IS NULL AND atlas_visible_v51(c.world)) AND ($1::text IS NULL OR c.house=$1)
    ORDER BY c.declared_at,c.id`,[house??null])
}
