import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'
import pg from 'pg'
import { restore, snapshot } from '../lib/backup'
import { one, pool, rows, transaction, type Fields } from '../lib/db'
import { available, checkBooks, houseAccount, post } from '../lib/economy-ledger'
import { imperialCommissionAction } from '../lib/imperial-commissions'
import { commissionGuard, fiscalReceipts, imperialDelegationAction, imperialTreasury } from '../lib/imperial-delegations'
import { migrate } from '../lib/setup'
import { commandRight } from '../lib/war-command'
import { a0, amber, b0, landFixture, opal, type FixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Délégation fiscale et escorte : périmètre, grand livre, financement impérial et rappel', async () => {
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url,OUTRECIEL_GOUVERNEMENT_RECETTE:'1'})
  const db=pool()
  try {
    await migrate()
    const f=await landFixture()
    for(const [a,office] of [[f.officer,'argentier'],[f.deputy,'chancelier'],[f.member,'marechal']] as const) {
      const id=randomUUID()
      await db.query("INSERT INTO political_texts(id,kind,author,title,body,fingerprint,state) VALUES($1,'nomination',$2,$3,'Acte de recette',$4,'publié')",
        [id,a.id,office,'a'.repeat(64)])
      await db.query(`INSERT INTO imperial_appointments(document,office,nominee,nominee_account,sovereign,state,accepted_at,started_at)
        VALUES($1,$2,$3,$4,$3,'en fonction',now(),now())`,[id,office,a.person,a.id])
    }
    const id=randomUUID()
    const commission=(a:FixtureActor,operation:string,extra:Fields={})=>transaction(c=>imperialCommissionAction(c,a,{operation,dossier:id,...extra}))
    const action=(a:FixtureActor,operation:string,extra:Fields={})=>transaction(c=>imperialDelegationAction(c,a,{operation,dossier:id,...extra}))
    await commission(f.officer,'proposer',{maison:amber,titulaire:f.other.id,reference:'argentier',mission:'Présenter les décisions impériales.'})
    await commission(f.other,'accepter')
    await commission(f.officer,'signer')
    await commission(f.deputy,'signer')
    await commission(f.deputy,'publier')

    const fiscalLaw=randomUUID(), guardLaw=randomUUID()
    const clause='La Garde de Solance sous le commandement de Lady Aurore reçoit 3 crédits d’escorte.'
    for(const [law,title,body] of [[fiscalLaw,'Contribution impériale','Une contribution de 20 % est due.'],[guardLaw,'Crédits de la Garde',clause]])
      await db.query("INSERT INTO political_texts(id,kind,author,title,body,fingerprint,state) VALUES($1,'loi',$2,$3,$4,$5,'publié')",
        [law,f.staff.id,title,body,'b'.repeat(64)])
    await db.query("INSERT INTO fiscal_imperial_terms VALUES($1,1,NULL,20,'20 %',$2)",[fiscalLaw,f.staff.id])
    await db.query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert')")
    await transaction(async c=>{
      for(const [house,world] of [[amber,a0],[opal,b0]] as const) {
        const owner=houseAccount(house)
        await post(c,{id:'dotation-garde/'+house,cycle:1,kind:'dotation',label:'Recette',detail:{}},
          [{asset:'C',units:10,from:'source:recette',to:owner}])
        await post(c,{id:'contribution-impériale/1/'+world,cycle:1,kind:'contribution-impériale',label:'Recette fiscale',
          detail:{house,fief:world,document:fiscalLaw,rate:20,gross:10,amount:2}},
          [{asset:'C',units:house===amber?2:1,from:owner,to:imperialTreasury}])
      }
      await post(c,{id:'vivres-garde-recette',cycle:1,kind:'dotation',label:'Vivres impériaux de recette',detail:{}},
        [{asset:'V',units:2,fief:a0,from:'source:recette',to:imperialTreasury}])
    })
    await assert.rejects(action(f.deputy,'déléguer-fiscalité',{loi:fiscalLaw,motif:'Contrôle de la Maison.'}),{code:'délégation-impériale'})
    await action(f.officer,'déléguer-fiscalité',{loi:fiscalLaw,motif:'Contrôle de la Maison.'})
    const d=await one(db,'SELECT id FROM imperial_fiscal_delegations WHERE commission=$1',[id])
    const receipts=await fiscalReceipts(db,{house:amber,law:fiscalLaw})
    assert.equal(receipts.length,1)
    assert.equal(receipts[0].due,'2')
    assert.equal(receipts[0].paid,2)
    const control={delegation:d!.id,écriture:receipts[0].operation,note:'Contribution rapprochée du grand livre.',référence:randomUUID()}
    await assert.rejects(action(f.other,'consigner-contrôle',{...control,écriture:'contribution-impériale/1/'+b0}),{code:'délégation-impériale'})
    await assert.rejects(action(f.lord,'consigner-contrôle',control),{code:'délégation-impériale'})
    await action(f.other,'consigner-contrôle',control)
    await action(f.other,'consigner-contrôle',control)
    assert.equal((await rows(db,'SELECT id FROM imperial_fiscal_findings')).length,1)
    assert.equal(await available(db,imperialTreasury,'C'),3)
    await action(f.officer,'retirer-fiscalité',{delegation:d!.id})
    await assert.rejects(action(f.other,'consigner-contrôle',{...control,référence:randomUUID()}),{code:'délégation-impériale'})

    await db.query("INSERT INTO war_groups(id,house,place,depot,display_name) VALUES('maison-recette',$1,$2,$2,'Garde de la Maison')",[amber,a0])
    await assert.rejects(db.query("INSERT INTO war_groups(id,house,place,depot) VALUES('fausse-garde',NULL,$1,$1)",[b0]),{code:'23514'})
    await db.query("INSERT INTO war_groups(id,house,depot,display_name) VALUES('garde-solance',NULL,$1,'Garde de Solance')",[a0])
    await db.query("INSERT INTO war_units(id,army,born,source) VALUES('garde-cohorte-a','garde-solance',1,'acte-recette-a'),('garde-cohorte-b','garde-solance',1,'acte-recette-b'),('maison-cohorte','maison-recette',1,'maison-recette')")
    const authorization={legion:'garde-solance',loi:guardLaw,commandant:f.lord.id,plafond:'3',clause}
    await assert.rejects(action(f.staff,'autoriser-garde',authorization),{code:'délégation-impériale'})
    await db.query("INSERT INTO political_polls(document,constituency,closes_at,result) VALUES($1,'lords',now(),'adopté'),($1,'guildes',now(),'adopté')",[guardLaw])
    await assert.rejects(action(f.staff,'autoriser-garde',{...authorization,legion:'maison-recette'}),{code:'délégation-impériale'})
    await assert.rejects(action(f.staff,'autoriser-garde',{...authorization,commandant:f.other.id}),{code:'délégation-impériale'})
    await action(f.staff,'autoriser-garde',authorization)
    const posting={legion:'garde-solance',motif:'Escorte d’une audience officielle.'}
    await assert.rejects(action(f.other,'affecter-garde',posting),{code:'délégation-impériale'})
    await action(f.member,'affecter-garde',posting)
    await assert.rejects(action(f.member,'affecter-garde',posting),{code:'délégation-impériale'})
    assert.equal((await commissionGuard(db,id))[0].available,true)
    assert.equal(await available(db,imperialTreasury,'C'),1)
    assert.equal(await available(db,imperialTreasury,'V',a0),0)
    assert.equal(await available(db,houseAccount(amber),'C'),8)
    assert.equal(await commandRight(db,f.lord.id,'garde-solance',1),undefined)
    assert.equal((await one(db,"SELECT count(*)::int AS n FROM war_units WHERE army='garde-solance' AND paid_at=1"))?.n,2)
    await action(f.member,'rappeler-garde',posting)
    assert.equal((await commissionGuard(db,id))[0].available,false)
    await checkBooks(db,1)
    const copy=await snapshot(db)
    assert.equal(copy.data.imperial_guard_postings.length,1)
    assert.equal(copy.data.imperial_fiscal_findings.length,1)
    const restored=await startCluster(), destination=new pg.Pool({connectionString:restored.url})
    try {
      await destination.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
      for(const name of (await readdir('migrations')).filter(n=>n.endsWith('.sql')).sort()) {
        await destination.query(await readFile('migrations/'+name,'utf8'))
        await destination.query('INSERT INTO migrations(name) VALUES($1)',[name])
      }
      await destination.query("INSERT INTO campaign(kind) VALUES('test')")
      await restore(destination,copy)
      const roundtrip=await snapshot(destination)
      for(const table of ['imperial_fiscal_delegations','imperial_fiscal_findings','imperial_guard_authorizations',
        'imperial_guard_postings','war_groups','war_units','eco_moves'])
        assert.deepEqual(roundtrip.data[table],copy.data[table],table)
      await checkBooks(destination,1)
    } finally { await closeTestPool(destination); await restored.stop() }
  } finally {
    await closeTestPool(db)
    await cluster.stop()
  }
})
