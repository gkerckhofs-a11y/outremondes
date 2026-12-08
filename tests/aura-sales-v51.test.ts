import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { auraBalance, awardAura } from '../lib/aura'
import { decideDeath, requestDeath } from '../lib/aura-death'
import { auraSaleAction, ownAuraSales } from '../lib/aura-sales'
import { pool, transaction, type Fields } from '../lib/db'
import { staffEconomy } from '../lib/economy-cycle'
import { available, checkBooks, personalAccount, post } from '../lib/economy-ledger'
import { migrate } from '../lib/setup'
import { professionFixture } from './campagne-professions'
import { closeTestPool, startCluster } from './cluster'

test('Vente privée d’Aura. Débit atomique, consentement, confidentialité et fin des réserves',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'})
  try {
    await migrate()
    const {staff,peer:seller,scholar:buyer,examiner:outsider}=await professionFixture()
    await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
    await transaction(db=>awardAura(db,seller.person,12,'vente-recette','Dotation de recette'))
    const buyerAccount=personalAccount(buyer.person), sellerAccount=personalAccount(seller.person)
    const funds=await available(pool(),buyerAccount,'C')
    const proceeds=await available(pool(),sellerAccount,'C')
    const act=(actor:typeof seller,fields:Fields)=>transaction(db=>auraSaleAction(db,actor,{accord:'oui',...fields}))
    const offer={id:randomUUID(),operation:'proposer',destinataire:buyer.person,points:'4',prix:String(funds+2),cycle:'1'}
    await act(seller,offer)
    await act(seller,offer)
    assert.equal((await auraBalance(pool(),seller,seller.person))?.reserved,4)
    assert.deepEqual(await ownAuraSales(pool(),outsider.person),[])
    const accept={id:offer.id,operation:'accepter'}
    await assert.rejects(act(outsider,accept),{code:'aura_vente'})
    await assert.rejects(act(buyer,accept),{code:'aura_vente_crédits'})
    assert.equal((await auraBalance(pool(),seller,seller.person))?.total,12)
    await transaction(db=>post(db,{id:'vente-recette/crédits',cycle:1,kind:'recette',label:'Dotation d’essai',detail:{}},[
      {asset:'C',units:2,from:'source:recette',to:buyerAccount},
    ]))
    await Promise.all([act(buyer,accept),act(buyer,accept)])
    assert.equal(await available(pool(),buyerAccount,'C'),0)
    assert.equal(await available(pool(),sellerAccount,'C'),proceeds+funds+2)
    assert.equal((await auraBalance(pool(),seller,seller.person))?.total,8)
    assert.equal((await auraBalance(pool(),buyer,buyer.person))?.total,4)

    const deathOffer={...offer,id:randomUUID(),points:'2',prix:'1'}
    await act(seller,deathOffer)
    const request=await transaction(db=>requestDeath(db,buyer,buyer.person,'Départ de recette','oui'))
    await transaction(db=>decideDeath(db,staff,request,'recognized','Décès reconnu dans la campagne de recette.'))
    assert.equal((await auraBalance(pool(),seller,seller.person))?.reserved,0)
    const finished=await ownAuraSales(pool(),seller.person)
    assert.equal(finished.find(sale=>sale.id===deathOffer.id)?.state,'cancelled')

    const expiry={...offer,id:randomUUID(),destinataire:outsider.person,points:'2',prix:'1'}
    await act(seller,expiry)
    await transaction(db=>staffEconomy(db,staff,{operation:'geler',cycle:'1'}))
    assert.equal((await auraBalance(pool(),seller,seller.person))?.reserved,0)
    assert.equal((await ownAuraSales(pool(),seller.person)).find(sale=>sale.id===expiry.id)?.state,'expired')
    await checkBooks(pool(),1)
  } finally {
    await closeTestPool(pool())
    await cluster.stop()
  }
})
