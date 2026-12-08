import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { before, after, test } from 'node:test'
import pg from 'pg'
import { restore, snapshot } from '../lib/backup'
import { awardAura, auraBalance } from '../lib/aura'
import { auraPollOutcome, configureAuraPoll, configureApprovedCouncilAuraPoll,
  APPROVED_COUNCIL_AURA_RULES, ownAuraBallot, ownAuraMises } from '../lib/aura-votes'
import { checkBooks } from '../lib/economy-ledger'
import { one, pool, rows, transaction } from '../lib/db'
import { politicalAction, settlePolitics } from '../lib/politics'
import { migrate } from '../lib/setup'
import { amber, landFixture, opal } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let f: Awaited<ReturnType<typeof landFixture>>
before(async () => {
  cluster=await startCluster()
  Object.assign(process.env,{ CAMPAIGN_KIND:'test', DATABASE_URL:cluster.url })
  await migrate()
  f=await landFixture()
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  for (const p of [f.lord,f.member,f.deputy,f.officer])
    await transaction(db => awardAura(db,p.person,25,'vote-test/'+p.person,'Dotation de recette'))
})
after(async () => { if(cluster) { await closeTestPool(pool()); await cluster.stop() } })

const rules = {quorumNumerator:1,quorumDenominator:2,majorityNumerator:1,majorityDenominator:2,
  strictMajority:true,showTotals:false,ruleVersion:'V5.1-recette-vote'}
async function poll(accounts=[f.lord,f.member,f.deputy,f.officer]) {
  const document=randomUUID(), id=randomUUID()
  await pool().query(`INSERT INTO political_texts(id,kind,author,title,body,first_house,second_house,state,fingerprint)
    VALUES($1,'alliance',$2,'Proposition de recette','Un texte', $3,$4,'débat',$5)`,
    [document,f.lord.id,amber,opal,'a'.repeat(64)])
  await pool().query(`INSERT INTO political_polls(id,document,constituency,closes_at)
    VALUES($1,$2,$3,now()+interval '1 hour')`,[id,document,amber])
  for(const a of accounts)
    await pool().query('INSERT INTO political_voters(poll,seat,account) VALUES($1,$2,$3)',
      [id,a.id,a.id])
  return {id,document}
}
const cast = (a: typeof f.member, p:{id:string;document:string}, choice:'pour'|'contre'|'abstention', units=0, ref=randomUUID()) =>
  transaction(db => politicalAction(db,a,{operation:'voter',document:p.document,scrutin:p.id,
    choix:choice,mise:units ? String(units) : '',mise_ref:ref}))

test('Une politique explicite est nécessaire et les bulletins antérieurs restent statutaires', async () => {
  const p=await poll()
  assert.equal(await one(pool(),'SELECT 1 FROM aura_poll_policies WHERE poll=$1',[p.id]),undefined)
  await assert.rejects(transaction(db => configureAuraPoll(db,f.member,p.id,rules)),{code:'mandat_absent'})
  await pool().query("UPDATE political_voters SET ballot='pour' WHERE poll=$1 AND account=$2",[p.id,f.lord.id])
  await assert.rejects(transaction(db => configureAuraPoll(db,f.staff,p.id,rules)),{code:'aura_scrutin'})
  assert.equal((await one(pool(),'SELECT ballot FROM political_voters WHERE poll=$1 AND account=$2',[p.id,f.lord.id]))?.ballot,'pour')
})

test('Mises secrètes successives, option verrouillée, abstention gratuite et minorité pondérée', async () => {
  const p=await poll()
  await transaction(db => configureApprovedCouncilAuraPoll(db,f.staff,p.id))
  await transaction(db => configureApprovedCouncilAuraPoll(db,f.staff,p.id))
  assert.equal((await one(pool(),'SELECT rule_version FROM aura_poll_policies WHERE poll=$1',[p.id]))?.rule_version,
    APPROVED_COUNCIL_AURA_RULES.ruleVersion)
  await assert.rejects(pool().query('UPDATE aura_poll_policies SET show_totals=true WHERE poll=$1',[p.id]),/immuable/)
  const ref=randomUUID()
  await cast(f.lord,p,'pour',10,ref)
  await assert.rejects(pool().query('UPDATE aura_ballot_mises SET amount=1 WHERE reference=$1',[ref]),/immuable/)
  await cast(f.lord,p,'pour',10,ref)
  await assert.rejects(cast(f.lord,p,'contre',1),{code:'aura_option'})
  await cast(f.lord,p,'pour',10)
  await cast(f.member,p,'contre',5)
  await cast(f.officer,p,'contre',5)
  await cast(f.deputy,p,'abstention',0)
  assert.equal((await ownAuraBallot(pool(),f.lord,p.id))?.units,'20')
  assert.equal((await ownAuraMises(pool(),f.lord,p.id)).length,2)
  assert.deepEqual(await ownAuraMises(pool(),f.other,p.id),[])
  assert.equal((await rows(pool(),'SELECT ballot FROM political_voters WHERE poll=$1',[p.id])).every(x=>x.ballot===null),true)
  assert.equal((await auraBalance(pool(),f.lord,f.lord.person))?.total,5)
  const outcome=await auraPollOutcome(pool(),p.id)
  assert.deepEqual({registered:outcome.registered,turnout:outcome.turnout,yes:outcome.yes,no:outcome.no,
    accepted:outcome.accepted},{registered:4,turnout:4,yes:20,no:10,accepted:true})
  await pool().query("UPDATE political_polls SET closes_at=now()-interval '1 minute' WHERE id=$1",[p.id])
  await transaction(settlePolitics)
  assert.equal((await one(pool(),'SELECT result FROM political_polls WHERE id=$1',[p.id]))?.result,'adopté')
  await assert.rejects(cast(f.member,p,'contre',1),{code:'aura_électeur'})
  await checkBooks(pool(),1)
})

test('Quorum en personnes et seuil qualifié de deux tiers distinguent la masse engagée', async () => {
  const p=await poll([f.lord,f.member,f.deputy])
  await transaction(db => configureAuraPoll(db,f.staff,p.id,{...rules,majorityNumerator:2,majorityDenominator:3,
    strictMajority:false}))
  await cast(f.deputy,p,'pour',6)
  await cast(f.member,p,'contre',5)
  const below=await auraPollOutcome(pool(),p.id)
  assert.equal(below.quorum,true)
  assert.equal(below.accepted,false)
  await pool().query("UPDATE political_polls SET closes_at=now()-interval '1 minute' WHERE id=$1",[p.id])
  await transaction(settlePolitics)
  assert.equal((await one(pool(),'SELECT result FROM political_polls WHERE id=$1',[p.id]))?.result,'rejeté')
})

test('Deux mises concurrentes ne peuvent pas dépenser deux fois le même solde', async () => {
  const p=await poll([f.officer,f.member])
  await transaction(db => configureAuraPoll(db,f.staff,p.id,rules))
  const attempts=await Promise.allSettled([cast(f.officer,p,'pour',15),cast(f.officer,p,'pour',15)])
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1)
  assert.equal(attempts.filter(x=>x.status==='rejected'&&x.reason.code==='aura_insuffisante').length,1)
  assert.equal((await ownAuraBallot(pool(),f.officer,p.id))?.units,'15')
  assert.equal((await auraBalance(pool(),f.officer,f.officer.person))?.available,5)
  assert.equal((await ownAuraMises(pool(),f.officer,p.id)).length,1)
})

test('Une loi attend deux ratifications pondérées distinctes', async () => {
  const document=randomUUID(), lords=randomUUID(), guildes=randomUUID()
  await pool().query("INSERT INTO political_seats(seat,chamber,holder) VALUES($1,'lords',$2)",[amber,f.lord.id])
  await pool().query("UPDATE political_seats SET holder=$1 WHERE seat='arts'",[f.other.id])
  await transaction(db => awardAura(db,f.other.person,5,'vote-test/'+f.other.person,'Dotation de recette'))
  await pool().query(`INSERT INTO political_texts(id,kind,author,title,body,state,fingerprint)
    VALUES($1,'loi',$2,'Une loi de recette','Un texte','vote',$3)`,[document,f.lord.id,'b'.repeat(64)])
  for(const [id,chamber,seat,actor] of [[lords,'lords',amber,f.lord.id],[guildes,'guildes','arts',f.other.id]]) {
    await pool().query(`INSERT INTO political_polls(id,document,constituency,closes_at)
      VALUES($1,$2,$3,now()+interval '1 hour')`,[id,document,chamber])
    await pool().query('INSERT INTO political_voters(poll,seat,account) VALUES($1,$2,$3)',[id,seat,actor])
    await transaction(db => configureApprovedCouncilAuraPoll(db,f.staff,id))
  }
  await cast(f.lord,{id:lords,document},'pour',1)
  await pool().query("UPDATE political_polls SET closes_at=now()-interval '1 minute' WHERE id=$1",[lords])
  await transaction(settlePolitics)
  assert.equal((await one(pool(),'SELECT state FROM political_texts WHERE id=$1',[document]))?.state,'vote')
  await cast(f.other,{id:guildes,document},'pour',1)
  await pool().query("UPDATE political_polls SET closes_at=now()-interval '1 minute' WHERE id=$1",[guildes])
  await transaction(settlePolitics)
  assert.equal((await one(pool(),'SELECT state FROM political_texts WHERE id=$1',[document]))?.state,'ratifié')
})

test('Sauvegarde et restauration préservent les politiques, bulletins privés et mises', async () => {
  const copy=await snapshot(pool())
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
    for(const table of ['aura_poll_policies','aura_ballots','aura_ballot_mises','eco_moves'])
      assert.deepEqual(roundtrip.data[table],copy.data[table],table)
  } finally { await closeTestPool(destination); await restored.stop() }
})
