import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { NextRequest } from 'next/server'
import { GET as plate } from '../app/planche/[type]/[id]/route'
import welcome from '../data/mondes-accueil.json'
import { chartedWorlds, publicWorlds } from '../lib/atlas'
import { activeCollectiveClaims, claimableDiscoveries } from '../lib/collective-claims'
import { pool } from '../lib/db'
import { profile } from '../lib/professional'
import { migrate } from '../lib/setup'
import { atlasOpeningPlan } from '../scripts/audit-atlas-v51'
import { greffe, play, professionFixture, a0 } from './campagne-professions'
import { closeTestPool, startCluster } from './cluster'

test('Une revendication dévoile la notice, reste non exclusive et ne donne aucun titre',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',OUTRECIEL_V51_COLLECTIVE:'1'})
  try {
    await migrate()
    const {staff,lord,other,member,lead}=await professionFixture()
    const expedition=randomUUID()
    await pool().query("INSERT INTO fiefs(id,name,system_name) VALUES('recette-claim','Étoile des Sources','Secteur inconnu')")
    await pool().query(`INSERT INTO collective_expeditions_v51(id,leader,cycle,title,scenario,state,phase)
      VALUES($1,$2,1,'Mission achevée',$3,'retour',3)`,[expedition,lord.person,lead])
    await pool().query("INSERT INTO collective_crew_v51(expedition,person,role,consent) VALUES($1,$2,'Cartographe','accepté')",[expedition,lord.person])
    await pool().query(`INSERT INTO collective_missions_v51(expedition,world,stages,registrar,source)
      VALUES($1,$2,'["un","deux","trois"]',$3,'Dossier de recette')`,[expedition,a0,staff.id])
    await pool().query(`INSERT INTO collective_discoveries_v51(expedition,world,system_name,kind,dossier,public_notice,recognized_at,recognized_by)
      VALUES($1,'recette-claim','Secteur inconnu','monde','Relevés confidentiels','Notice autorisée pour l’Atlas',now(),$2)`,[expedition,staff.id])
    const declare={id:randomUUID(),découverte:expedition,operation:'collectif-revendiquer',cycle:'1',accord:'oui',texte:'Déclaration publique de la Maison'}
    await assert.rejects(play(lord,declare),{code:'revendication'})
    await greffe(staff,{id:expedition,operation:'collectif-ouverture-expansion',choix:'ouvrir',source:'Ouverture de recette'})
    const opal=(await profile(pool(),other.person))!
    await pool().query("UPDATE eco_modes SET mode='Expansion' WHERE cycle=1 AND house=$1",[opal.house])
    await assert.rejects(play(other,declare),{code:'revendication'})
    await assert.rejects(play(member,declare),{code:'revendication'})
    assert.deepEqual(await claimableDiscoveries(pool(),opal,1),[])
    assert.deepEqual(await publicWorlds(pool(),'recette-claim'),[])
    const before=(await pool().query('SELECT count(*)::int AS n FROM eco_moves')).rows[0].n
    await play(lord,declare)
    const world=(await publicWorlds(pool(),'recette-claim'))[0]
    assert.equal(world.record.geography,'Notice autorisée pour l’Atlas')
    assert.doesNotMatch(JSON.stringify(world),/Relevés confidentiels/)
    assert.equal(world.holder,null)
    assert.equal(world.controller,null)
    await assert.rejects(play(lord,{...declare,id:randomUUID()}),{code:'revendication'})
    const rival=randomUUID()
    await play(other,{...declare,id:rival})
    assert.equal((await activeCollectiveClaims(pool())).length,2)
    assert.equal((await pool().query('SELECT count(*)::int AS n FROM eco_moves')).rows[0].n,before)
    const withdraw={id:rival,operation:'collectif-retirer-revendication',cycle:'1',accord:'oui'}
    await assert.rejects(play(lord,withdraw),{code:'revendication'})
    await play(other,withdraw)
    assert.equal((await activeCollectiveClaims(pool())).length,1)
    await pool().query("UPDATE eco_cycles SET state='publié' WHERE number=1")
    await pool().query("INSERT INTO eco_cycles(number,state) VALUES(3,'ouvert')")
    assert.deepEqual(await activeCollectiveClaims(pool()),[])
    assert.equal((await publicWorlds(pool(),'recette-claim')).length,1)
    const {frontiers,selected}=atlasOpeningPlan()
    const expansion=frontiers.find(world=>world.purpose==='expansion')!
    const accueil=frontiers.find(world=>world.purpose==='accueil')!
    for (const target of [expansion,accueil]) {
      await pool().query('INSERT INTO atlas_frontiers_v51(fief,purpose) VALUES($1,$2)',[target.id,target.purpose])
      await pool().query('INSERT INTO atlas_visibility_v51(fief) VALUES($1)',[target.id])
    }
    await pool().query('UPDATE atlas_visibility_settings_v51 SET enabled=true')
    const house=(await profile(pool(),lord.person))!.house
    await pool().query("INSERT INTO eco_modes (cycle,house,mode) VALUES(3,$1,'Expansion')",[house])
    const frontierClaim={...declare,id:randomUUID(),découverte:'',cycle:'3',monde:expansion.id}
    await assert.rejects(play(lord,{...frontierClaim,monde:accueil.id}),{code:'revendication'})
    await play(lord,frontierClaim)
    assert.equal((await activeCollectiveClaims(pool()))[0].world_id,expansion.id)
    assert.equal((await pool().query('SELECT holder,controller FROM fiefs WHERE id=$1',[expansion.id])).rows[0].holder,null)

    const hidden=welcome.find(world=>!selected.has(world.id))!
    const requestPlate=(type:string)=>plate(new NextRequest('http://127.0.0.1/planche/'+type+'/'+hidden.id),{
      params:Promise.resolve({type,id:hidden.id}),
    })
    assert.deepEqual(await chartedWorlds(pool(),hidden.id),[])
    for (const type of ['p','paysage']) {
      const response=await requestPlate(type)
      assert.equal(response.status,404)
      assert.equal(response.headers.get('Cache-Control'),'private, no-store')
    }

    // Publishing the discovery notice alone does not publish the separate catalogue assets.
    await pool().query("UPDATE atlas_reviews SET approved=true WHERE asset='p/'||$1",[hidden.id])
    const secondExpedition=randomUUID()
    await pool().query(`INSERT INTO collective_expeditions_v51(id,leader,cycle,title,scenario,state,phase)
      VALUES($1,$2,3,'Autre mission achevée',$3,'retour',3)`,[secondExpedition,lord.person,lead])
    await pool().query(`INSERT INTO collective_missions_v51(expedition,world,stages,registrar,source)
      VALUES($1,$2,'["un","deux","trois"]',$3,'Seconde mission de recette')`,[secondExpedition,a0,staff.id])
    await pool().query(`INSERT INTO collective_discoveries_v51
      (expedition,world,system_name,kind,dossier,public_notice,recognized_at,recognized_by,published_at)
      VALUES($1,$2,$3,'monde','Relevé de la seconde mission','Notice de la seconde mission',now(),$4,now())`,
      [secondExpedition,hidden.id,hidden.system,staff.id])
    const [revealed]=await chartedWorlds(pool(),hidden.id)
    assert.deepEqual(revealed.record,{geography:'Notice de la seconde mission'})
    assert.equal(revealed.sheet.alt,'Paysage de '+revealed.name)
    assert.equal(revealed.sheet.production,'Rendement non consigné')
    assert.equal(revealed.art,false)
    const publishedPlate=await requestPlate('paysage')
    assert.equal(publishedPlate.status,307)
    assert.equal(publishedPlate.headers.get('Location'),'/art/fresques/terrasses-du-fief.webp')
    assert.equal((await requestPlate('p')).status,404)

    const renew={...frontierClaim,id:randomUUID(),operation:'collectif-renouveler-revendication',
      précédente:frontierClaim.id,texte:'Renouvellement public'}
    await assert.rejects(play(lord,renew),{code:'revendication'})
    await pool().query("UPDATE eco_cycles SET state='publié' WHERE number=3")
    await pool().query("INSERT INTO eco_cycles(number,state) VALUES(4,'ouvert')")
    await pool().query("INSERT INTO eco_modes (cycle,house,mode) VALUES(4,$1,'Expansion'),(4,$2,'Expansion')",[house,opal.house])
    await assert.rejects(play(other,{...renew,cycle:'4'}),{code:'revendication'})
    const competing={...frontierClaim,id:randomUUID(),cycle:'4'}
    await play(other,competing)
    const results=await Promise.allSettled([play(lord,{...renew,cycle:'4'}),play(lord,{...renew,id:randomUUID(),cycle:'4'})])
    assert.equal(results.filter(result=>result.status==='fulfilled').length,1)
    const [active]=(await activeCollectiveClaims(pool(),house))
    assert.equal(active.declaration,'Renouvellement public')
    assert.equal(active.until_cycle,6)
    const chain=await pool().query('SELECT id,renewed_from,until_cycle,withdrawn_at FROM collective_claims_v51 WHERE house=$1 AND world=$2 ORDER BY cycle',
      [house,expansion.id])
    assert.deepEqual(chain.rows,[
      {id:frontierClaim.id,renewed_from:null,until_cycle:5,withdrawn_at:null},
      {id:active.id,renewed_from:frontierClaim.id,until_cycle:6,withdrawn_at:null},
    ])
    await assert.rejects(play(lord,{id:frontierClaim.id,operation:'collectif-retirer-revendication',cycle:'4',accord:'oui'}),{code:'revendication'})
    assert.deepEqual(new Set((await activeCollectiveClaims(pool())).map(c=>c.id)),new Set([active.id,competing.id]))
    assert.equal((await pool().query('SELECT count(*)::int AS n FROM eco_moves')).rows[0].n,before)
    assert.deepEqual((await pool().query('SELECT holder,controller FROM fiefs WHERE id=$1',[expansion.id])).rows,[{holder:null,controller:null}])
  } finally {
    await closeTestPool(pool())
    await cluster.stop()
  }
})
