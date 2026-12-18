import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { one,pool,transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { configureIndividualModule } from '../lib/individual-modules'
import { available,houseAccount,post } from '../lib/economy-ledger'
import { assistanceAction,settleAssistance } from '../lib/house-assistance'
import { closeTestPool,startCluster } from './cluster'
import { a0,b0,amber,opal,freeze,landFixture,publishStep } from './campagne-terrestre'

test('Le convoi allié attend le visa, restitue une réservation inutilisée et paie chaque traversée effectuée une fois',async()=>{
  const cluster=await startCluster(),guild='guilde:passeurs'
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  try{
    await migrate()
    const f=await landFixture(),db=pool()
    await db.query("UPDATE houses SET listed=true WHERE id=ANY($1)",[[amber,opal]])
    await db.query("UPDATE fiefs SET system_name=CASE WHEN holder=$1 THEN 'Meros' ELSE 'Solance' END WHERE holder=ANY($2)",[amber,[amber,opal]])
    await transaction(async c=>{
      await configureIndividualModule(c,f.staff,{actif:'oui',module:'assistance'})
      await post(c,{id:'dotation/convois',cycle:null,kind:'essai',label:'Réserves du scénario',detail:{}},[a0,b0].flatMap((fief,i)=>[
        {asset:'N' as const,units:2,from:'source:essai',to:guild,fief},
        {asset:'C' as const,units:9,from:'source:essai',to:houseAccount(i?opal:amber)}]))
    })
    await publishStep(f.staff,1,'ouvrir')
    const file=async()=>{
      const id=randomUUID()
      await transaction(c=>assistanceAction(c,f.lord,{cycle:'1',id,operation:'proposer',type:'prêt-matières',maison:opal,
        clauses:'Visas et retour selon le tarif affiché',quantite:'1',ressource:'A',origine:a0,destination:b0,echeance:'3'}))
      await transaction(c=>assistanceAction(c,f.other,{cycle:'1',id,operation:'signer'}))
      return id
    }
    await transaction(async c=>{
      await c.query('SAVEPOINT escorte')
      await c.query('INSERT INTO ransom_settings(enabled) VALUES(true) ON CONFLICT(singleton) DO UPDATE SET enabled=true')
      await c.query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES(1,'corsaires','{}') ON CONFLICT DO NOTHING")
      const id=randomUUID(),owner=houseAccount(amber)
      const before=await available(c,owner,'C')
      await assistanceAction(c,f.lord,{cycle:'1',id,operation:'proposer',type:'don-matières',maison:opal,
        clauses:'Passage escorté',quantite:'1',ressource:'A',origine:a0,destination:b0,protection:'3'})
      await assistanceAction(c,f.other,{cycle:'1',id,operation:'signer'})
      assert.equal(await available(c,owner,'C'),before-6)
      await assistanceAction(c,f.lord,{cycle:'1',id,operation:'rappeler'})
      assert.equal(await available(c,owner,'C'),before)
      await c.query('ROLLBACK TO escorte')
    })
    const a=await file(),recall=await file()
    const booking={operation:'visa',cycle:'1',id:recall,depot:a0,etape:'aller'}
    await assert.rejects(transaction(c=>assistanceAction(c,f.lord,booking)),{code:'mandat'})
    await transaction(c=>assistanceAction(c,f.staff,booking));await transaction(c=>assistanceAction(c,f.staff,booking))
    assert.equal(await available(db,guild,'N',a0),1)
    await transaction(c=>assistanceAction(c,f.lord,{cycle:'1',operation:'rappeler',id:recall}))
    assert.equal(await available(db,guild,'N',a0),2)
    for(const n of [1,2,3]){
      if(n>1){
        await publishStep(f.staff,n,'ouvrir')
        await transaction(c=>assistanceAction(c,f.staff,{...booking,id:a,cycle:String(n),etape:n===2?'aller':'retour',depot:n===2?a0:b0}))
      }
      if(n===2)await transaction(async c=>{
        await c.query('SAVEPOINT attaque')
        await c.query('INSERT INTO ransom_settings(enabled) VALUES(true) ON CONFLICT(singleton) DO UPDATE SET enabled=true')
        await c.query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES(2,'corsaires','{}') ON CONFLICT DO NOTHING")
        await c.query("UPDATE house_assistance SET protection=1,raid_seed='00000000-0000-4000-8000-000000000007' WHERE id=$1",[a])
        await settleAssistance(c,n,'après-combats')
        const lost=await one(c,'SELECT state,remainder,raid_report FROM house_assistance WHERE id=$1',[a])
        assert.match(lost!.raid_report,/Attaque pirate/)
        assert.equal(lost!.remainder,0)
        assert.equal(lost!.state,'exécuté')
        assert.equal(await available(c,guild,'C'),3)
        await c.query('ROLLBACK TO attaque')
      })
      await freeze(f.staff,n);await publishStep(f.staff,n,'publier');await publishStep(f.staff,n,'publier')
      assert.equal(await available(db,guild,'C'),3*(n-1))
      assert.equal((await one(db,'SELECT state FROM house_assistance WHERE id=$1',[a]))?.state,['signé','livré','exécuté'][n-1])
    }
    assert.equal(await available(db,guild,'N',a0),1);assert.equal(await available(db,guild,'N',b0),1)
    assert.equal((await one(db,"SELECT count(*)::int n FROM assistance_passages WHERE pact=$1 AND state='effectué'",[a]))?.n,2)
  }finally{await closeTestPool(pool());await cluster.stop()}
})
