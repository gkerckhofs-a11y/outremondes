import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { readFile, readdir } from 'node:fs/promises'
import pg from 'pg'
import { restore, snapshot } from '../lib/backup'
import { awardAura } from '../lib/aura'
import { staffEconomy } from '../lib/economy-cycle'
import { pool, transaction, type Actor } from '../lib/db'
import { available, checkBooks, personalAccount, post } from '../lib/economy-ledger'
import { migrate } from '../lib/setup'
import { souffleAccount } from '../lib/souffle-treasuries'
import { a0, a1, publishStep } from './campagne-terrestre'
import { greffe, play, professionFixture } from './campagne-professions'
import { closeTestPool, startCluster } from './cluster'

async function greffeCycle(staff: Actor, cycle: number) {
  await transaction(db=>staffEconomy(db,staff,{operation:'geler',cycle:String(cycle)}))
  await publishStep(staff,cycle,'publier')
}

test('Dons volontaires et mandat synodal unique, au dépôt voté',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',OUTRECIEL_V51_SOUFFLE:'1'})
  try {
    await migrate()
    const {staff,peer: bishop,examiner: other,artist: donor,scholar: recipient}=await professionFixture()
    await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
    const appoint=async(actor:typeof bishop,siège:string)=>{
      const id=randomUUID()
      await pool().query("UPDATE people SET profession='DESSERVANT' WHERE id=$1",[actor.person])
      await greffe(staff,{id,operation:'souffle-proposer-charge',tradition:'naera',charge:'évêque',
        siège,personne:actor.person,acte:'Mandat diocésain de recette'})
      await play(actor,{id,operation:'souffle-répondre',accord:'oui',choix:'accepter'})
      return id
    }
    const diocèse=await appoint(bishop,'Astréa')
    await appoint(other,'Teras')
    const fund=randomUUID()
    await assert.rejects(play(other,{id:fund,operation:'souffle-ouvrir-trésor',diocèse}),{code:'souffle_trésor'})
    await play(bishop,{id:fund,operation:'souffle-ouvrir-trésor',diocèse})
    const donorAccount=personalAccount(donor.person), treasury=souffleAccount(fund)
    await transaction(async db=>{
      await awardAura(db,bishop.person,4,'recette-synode-budget','Dotation de recette')
      await post(db,{id:'recette/dons',cycle:1,kind:'recette',label:'Biens de recette',detail:{}},[
        {asset:'C',units:3,from:'source:recette',to:donorAccount},
        {asset:'A',units:2,from:'source:recette',to:donorAccount,fief:a0},
        {asset:'A',units:2,from:'source:recette',to:donorAccount,fief:a1},
      ])
    })
    await assert.rejects(transaction(db=>post(db,{id:'recette/don-aura',cycle:1,kind:'recette',label:'Transfert interdit',detail:{}},[
      {asset:'I',units:1,from:personalAccount(bishop.person),to:treasury},
    ])),/eco_moves_aura_endpoint_check/)
    const donate={id:randomUUID(),operation:'souffle-don-diocèse',trésor:fund,ressource:'A',quantite:'2',depot:a0,
      cycle:'1',accord:'oui'}
    await assert.rejects(play(donor,{...donate,accord:''}),{code:'souffle_trésor'})
    await assert.rejects(play(donor,{...donate,ressource:'I',depot:''}),{code:'souffle_trésor'})
    await play(donor,donate)
    await play(donor,donate)
    await play(donor,{...donate,id:randomUUID(),ressource:'C',depot:'',quantite:'1'})
    assert.equal(await available(pool(),treasury,'A',a0),2)
    assert.equal(await available(pool(),treasury,'C'),1)

    const id=randomUUID()
    await play(bishop,{id,operation:'souffle-préparer-synode',diocèse,titre:'Entretien du sanctuaire',
      texte:'Allocation votée pour la rénovation du sanctuaire',trésor:fund,bénéficiaire:recipient.person,ressource:'A',quantite:'2',depot:a1})
    await play(bishop,{id,operation:'souffle-ouvrir-synode',heures:'24'})
    await play(bishop,{id,operation:'souffle-voter',choix:'pour',quantite:'2',mise:randomUUID()})
    await pool().query("UPDATE souffle_polls_v51 SET closes_at=now()-interval '1 second' WHERE id=$1",[id])
    await play(bishop,{id,operation:'souffle-clore-synode'})
    const pay={id,operation:'souffle-payer-synode',cycle:'1',accord:'oui'}
    await assert.rejects(play(bishop,pay),{code:'souffle_trésor'})
    await play(bishop,{id,operation:'souffle-promulguer-acte',acte:'Décision diocésaine'})
    await assert.rejects(play(other,pay),{code:'souffle_trésor'})
    await assert.rejects(play(bishop,pay),{code:'souffle_solde'})
    await play(donor,{...donate,id:randomUUID(),depot:a1})
    const target=personalAccount(recipient.person)
    const before=await available(pool(),target,'A',a1)
    await play(bishop,{...pay,quantite:'99',bénéficiaire:donor.person,depot:a0})
    await play(bishop,pay)
    assert.equal(await available(pool(),target,'A',a1),before+2)
    assert.equal(await available(pool(),treasury,'A',a1),0)
    assert.equal(await available(pool(),treasury,'A',a0),2)
    assert.equal(await available(pool(),treasury,'C'),1)
    const pact=(id:string,ressource:string,depot:string)=>({id,operation:'souffle-proposer-pacte',trésor:fund,
      ressource,depot,quantite:'1',début:'2',fin:'4',accord:'oui'})
    const credits=randomUUID(), goods=randomUUID(), unsigned=randomUUID()
    await play(donor,pact(credits,'C',''))
    await play(donor,pact(goods,'A',a0))
    await play(donor,pact(unsigned,'C',''))
    const sign=(id:string)=>({id,operation:'souffle-signer-pacte',accord:'oui'})
    await assert.rejects(play(other,sign(credits)),{code:'souffle_pacte'})
    await play(bishop,sign(credits))
    await play(bishop,sign(goods))
    await greffeCycle(staff,1)
    await publishStep(staff,2,'ouvrir')
    assert.equal(await available(pool(),treasury,'C'),2)
    assert.equal(await available(pool(),treasury,'A',a0),2)
    assert.deepEqual((await pool().query('SELECT paid FROM souffle_pledge_installments_v51 WHERE pledge=$1',[goods])).rows,[{paid:false}])
    assert.equal((await pool().query('SELECT count(*)::int AS n FROM souffle_pledge_installments_v51 WHERE pledge=$1',[unsigned])).rows[0].n,0)
    await assert.rejects(play(bishop,sign(unsigned)),{code:'souffle_pacte'})
    await play(donor,{id:credits,operation:'souffle-retirer-pacte',accord:'oui'})
    await transaction(db=>post(db,{id:'recette/depot-suivant',cycle:2,kind:'recette',label:'Bien au dépôt',detail:{}},[
      {asset:'A',units:1,from:'source:recette',to:donorAccount,fief:a0},
    ]))
    await greffeCycle(staff,2)
    await publishStep(staff,3,'ouvrir')
    assert.equal(await available(pool(),treasury,'C'),2)
    assert.equal(await available(pool(),treasury,'A',a0),3)
    assert.deepEqual((await pool().query('SELECT cycle,paid FROM souffle_pledge_installments_v51 WHERE pledge=$1 ORDER BY cycle',[goods])).rows,
      [{cycle:2,paid:false},{cycle:3,paid:true}])
    await checkBooks(pool(),3)
    const copy=await snapshot(pool())
    const restored=await startCluster()
    const destination=new pg.Pool({connectionString:restored.url})
    try {
      await destination.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
      for (const name of (await readdir('migrations')).filter(n=>n.endsWith('.sql')).sort()) {
        await destination.query(await readFile('migrations/'+name,'utf8'))
        await destination.query('INSERT INTO migrations(name) VALUES($1)',[name])
      }
      await destination.query("INSERT INTO campaign(kind) VALUES('test')")
      await restore(destination,copy)
      const roundtrip=await snapshot(destination)
      for (const table of ['souffle_treasuries_v51','souffle_budget_orders_v51','souffle_donation_pledges_v51','souffle_pledge_installments_v51','eco_operations','eco_moves'])
        assert.deepEqual(roundtrip.data[table],copy.data[table],table)
      await checkBooks(destination,3)
    } finally {
      await closeTestPool(destination)
      await restored.stop()
    }
  } finally {
    await closeTestPool(pool())
    await cluster.stop()
  }
})
