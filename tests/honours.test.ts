import { renderToReadableStream } from 'react-dom/server'
import { Chancery, Honours } from '../ui/honours'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { houseAdminAction } from '../lib/house-admin-v54'
import { honoursAction } from '../lib/honours'
import { orders, promotion } from '../lib/honours-rules'
import { isReservedDignity } from '../lib/imperial-regie'
import { auraBalance } from '../lib/aura'
import { one, pool, transaction, type Actor, type Fields } from '../lib/db'
import { migrate } from '../lib/setup'
import { landFixture } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Les quinze insignes sont réservés et chaque progression est plafonnée',()=>{
  assert.equal(orders.length,15)
  for(const [i,[name]] of orders.entries()){
    assert.ok(isReservedDignity(name.toUpperCase()))
    const gains=[0,1,2,3].map(n=>promotion(i,n)?.gain)
    assert.deepEqual(gains,[0,1,2,13].includes(i)?[0,undefined,undefined,undefined]:[3,2,3,undefined])
  }
})

test('Décrets impériaux, transaction Aura et port sur la fiche',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  const db=pool()
  try{
    await migrate()
    const {staff,member,lord,other}=await landFixture()
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'souverain')",[lord.id])
    const act=(a:Actor,choix:string,f:Fields)=>transaction(c=>honoursAction(c,a,{choix,...f}))
    const proposal=(decoration:number,n:number)=>({person:member.person,decoration:String(decoration),citation:'A secouru les voyageurs de la ligne '+n,reference:'Convoi '+n})
    await assert.rejects(act(member,'proposer',proposal(7,1)))
    await assert.rejects(transaction(c=>houseAdminAction(c,lord,{operation:'honneur',maison:'essai-ambre',compte:member.id,choix:'accorder',label:'Etoile du Secours imperial · Bronze'})),{code:'titre'})
    let latest=''
    for(const [n,k] of [7,7,7,0,1,2].entries()){
      const f=proposal(k,n)
      await act(other,'proposer',f)
      await assert.rejects(act(other,'proposer',{...f,decoration:'5'}))
      const id=(await one(db,"SELECT id FROM imperial_honours WHERE status='pending'"))!.id
      const signed={id,confirmer:'oui'}
      await assert.rejects(act(lord,'signer',signed))
      await assert.rejects(act(other,'instruire',{id}))
      await act(staff,'instruire',{id})
      await assert.rejects(act(staff,'signer',signed))
      if(n===0){
        await assert.rejects(act(lord,'signer',signed),{code:'aura_inactive'})
        await db.query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
      }
      await act(lord,'signer',signed)
      await assert.rejects(act(lord,'signer',signed))
      await assert.rejects(act(other,'porter',{id}))
      if(n===0||n===3||n===4)await act(member,'porter',{id})
      if(n===1||n===2){
        assert.equal((await one(db,'SELECT slot FROM imperial_honours WHERE id=$1',[id]))?.slot,1)
        await assert.rejects(act(member,'porter',{id:latest}))
      }
      if(n===5)await assert.rejects(act(member,'porter',{id}))
      latest=id
    }
    await assert.rejects(act(other,'proposer',proposal(7,8)))
    await db.query("UPDATE people SET sheet=sheet||jsonb_build_object('nom','Nouveau nom') WHERE id=$1",[member.person])
    assert.equal((await one(db,'SELECT recipient_name FROM imperial_honours WHERE id=$1',[latest]))?.recipient_name,'Esmée')
    await act(member,'retirer',{id:(await one(db,'SELECT id FROM imperial_honours WHERE slot=1'))!.id})
    await act(member,'porter',{id:latest})
    const staffView=await renderToReadableStream(await Chancery({a:staff,staff:true}))
    await staffView.allReady
    const register=await new Response(staffView).text()
    assert.match(register,/Dernières investitures/)
    assert.match(register,/Ouvrir la cérémonie/)
    assert.match(register,/Esmée/)
    assert.doesNotMatch(register,/Convoi 0|Nouveau nom/)
    assert.equal(await Chancery({a:other,staff:true}),null)
    const viewer=async()=>{
      const page=await renderToReadableStream(await Honours({a:other,person:other.person,name:'Lord Nadir'}))
      await page.allReady
      return new Response(page).text()
    }
    await db.query('UPDATE people SET published=false WHERE id=$1',[member.person])
    assert.doesNotMatch(await viewer(),/A secouru les voyageurs/)
    await db.query("UPDATE houses SET listed=true WHERE id='essai-ambre'")
    await db.query('UPDATE people SET published=true WHERE id=$1',[member.person])
    const visible=await viewer()
    assert.match(visible,/A secouru les voyageurs/)
    assert.doesNotMatch(visible,/Convoi 0/)
    assert.equal((await auraBalance(db,member,member.person))?.total,8)
  }finally{await closeTestPool(db);await cluster.stop()}
})
