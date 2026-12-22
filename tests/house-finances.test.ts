import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderToReadableStream} from 'react-dom/server'
import {startCluster,closeTestPool} from './cluster'
import {landFixture,amber,publishStep} from './campagne-terrestre'
import {pool,transaction,type Actor} from '../lib/db'
import {migrate} from '../lib/setup'
import {authority} from '../lib/economy-ledger'
import {fiscalAction,fiscalScope} from '../lib/feudal-tax'
import {distributionAction,distributionOffice} from '../lib/individual-distribution'
import {configureIndividualModule} from '../lib/individual-modules'
import {HouseAdministration} from '../ui/house-admin-v54'
import {government} from '../lib/house-government'

test('Intendance, forfaits et versements restent indépendants, y compris pour un administrateur',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  const db=pool()
  try{
    await migrate()
    const {staff,lord,member,officer,other}=await landFixture()
    await db.query("UPDATE people SET profession='BANQUIER_COURTIER' WHERE id=$1",[member.person])
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'intendance',$2)",[officer.id,amber])
    await transaction(c=>configureIndividualModule(c,staff,{module:'distribution',actif:'oui'}))
    await publishStep(staff,1,'ouvrir')
    const page=async(a:Actor)=>new Response(await renderToReadableStream(await HouseAdministration({a,h:{id:amber}}))).text()
    const fiscal=(a:Actor,mode='accorder')=>transaction(c=>fiscalAction(c,a,{operation:'mandat',person:member.person,mode}))
    const cap=(a:Actor)=>transaction(c=>distributionAction(c,a,{operation:'déléguer',cycle:'1',personne:member.person,plafond:'37',motif:'Soutien'}))
    assert.equal((await authority(db,officer,amber)).manage,true)
    assert.equal((await fiscalScope(db,officer))?.write,false)
    assert.equal(await distributionOffice(db,officer),null)
    assert.equal(await fiscalScope(db,member),undefined)
    await assert.rejects(fiscal(other))
    await assert.rejects(cap(officer))
    await fiscal(lord)
    assert.equal((await fiscalScope(db,member))?.write,true)
    assert.equal((await authority(db,member,amber)).read,false)
    assert.equal(await distributionOffice(db,member),null)
    await cap(lord)
    await fiscal(lord,'retirer')
    assert.equal(await fiscalScope(db,member),undefined)
    assert.equal((await distributionOffice(db,member))?.mandateRemaining,37)
    assert.match(await page(lord),/37 C restants sur 37 C/)
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'administration-maison',$2)",[member.id,amber])
    assert.equal((await fiscalScope(db,member))?.write,true)
    await assert.rejects(fiscal(lord),{code:'mandat'})
    assert.match(await page(lord),/Par administration/)
    assert.doesNotMatch(await page(member),/37 C restants|Accorder le mandat fiscal|Enregistrer le plafond/)
    assert.equal((await government(db,member,amber)).delegates,null)
    await assert.rejects(cap(member))
    await db.query("UPDATE people SET profession='INTENDANT' WHERE id=$1",[member.person])
    assert.equal((await fiscalScope(db,member))?.write,false)
    assert.equal(await distributionOffice(db,member),null)
    assert.match(await page(lord),/Délégations à vérifier/)
  }finally{await closeTestPool(db);await cluster.stop()}
})
