import { test } from 'node:test'
import assert from 'node:assert/strict'
import { one,pool,rows,transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { configureIndividualModule } from '../lib/individual-modules'
import { available,houseAccount,post } from '../lib/economy-ledger'
import { launchSquadron,navalAction,porters } from '../lib/war-orbit'
import { closeTestPool,startCluster } from './cluster'
import { a0,a1,amber,freeze,landFixture,publishStep,warrant } from './campagne-terrestre'

test('Une escadre se détache puis rejoint sa flottille avec deux ordres concordants et deux passages facturés',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  try{
    await migrate()
    const f=await landFixture(),db=pool()
    await db.query("UPDATE fiefs SET system_name=CASE WHEN id=$1 THEN 'Meros' ELSE 'Solance' END WHERE id=ANY($2)",[a0,[a0,a1]])
    await transaction(async c=>{
      for(const module of ['orbite','cohortes'])await configureIndividualModule(c,f.staff,{actif:'oui',module})
      await post(c,{id:'dotation/escadres',cycle:null,kind:'essai',label:'Approvisionnement du scénario',detail:{}},[
        {asset:'C',units:25,from:'source:essai',to:houseAccount(amber)},
        ...[a0,a1].map(fief=>({asset:'V' as const,units:8,from:'source:essai',to:houseAccount(amber),fief})),
        ...[a0,a1].map(fief=>({asset:'N' as const,units:2,from:'source:essai',to:porters,fief})),
      ])
    })
    await publishStep(f.staff,1,'ouvrir')
    await transaction(async c=>{
      await launchSquadron(c,1,amber,a0,'première')
      await launchSquadron(c,1,amber,a0,'seconde')
      await c.query('INSERT INTO war_orbit_control VALUES($1,$2)',['solance',amber])
    })
    const original='flottille-première',detached='détachement-orbital-1-'+original,unit='escadre/seconde'
    const groups=()=>rows(db,'SELECT army,id FROM war_units WHERE source LIKE $1 AND retired IS NULL ORDER BY id',['escadre/%'])
    for(const n of [1,2,3]){
      if(n>1)await publishStep(f.staff,n,'ouvrir')
      await warrant(f.staff,amber,n,12)
      const giver=n===1?original:detached,to=n===1?'solance':'meros',cycle=String(n)
      await transaction(c=>navalAction(c,f.staff,{operation:'passage',cycle,groupe:giver,destination:to,depot:n===1?a0:a1,actif:'oui'}))
      await transaction(c=>navalAction(c,f.lord,{operation:'ordre',ordre:'réorganiser',cycle,version:'0',groupe:giver,cible:to,['escadre_'+unit]:'oui'}))
      if(n===3)await transaction(c=>navalAction(c,f.lord,{operation:'ordre',ordre:'réorganiser',cycle,version:'0',groupe:original,cible:'solance'}))
      await freeze(f.staff,n);await publishStep(f.staff,n,'publier');await publishStep(f.staff,n,'publier')
      assert.equal((await groups()).find(s=>s.id===unit)?.army,n===3?original:detached)
      assert.equal(await available(db,porters,'C'),n===3?6:3)
    }
    await publishStep(f.staff,4,'ouvrir');await warrant(f.staff,amber,4,12)
    await transaction(c=>navalAction(c,f.staff,{operation:'passage',cycle:'4',groupe:original,destination:'solance',depot:a0,actif:'oui'}))
    const sail={operation:'ordre',ordre:'naviguer',cycle:'4',groupe:original,cible:'solance',version:'0',depot:a0}
    await assert.rejects(transaction(c=>navalAction(c,f.lord,{...sail,depot:a1})),{code:'dépôt'})
    await transaction(c=>navalAction(c,f.lord,sail));await freeze(f.staff,4);await publishStep(f.staff,4,'publier')
    assert.deepEqual(await one(db,'SELECT orbit,depot FROM war_groups WHERE id=$1',[original]),{orbit:'solance',depot:a1})
    await publishStep(f.staff,5,'ouvrir');await freeze(f.staff,5);await publishStep(f.staff,5,'publier')
    assert.equal((await groups()).length,2)
    assert.equal((await one(db,'SELECT orbit FROM war_groups WHERE id=$1',[detached]))?.orbit,null)
  }finally{await closeTestPool(pool());await cluster.stop()}
})
