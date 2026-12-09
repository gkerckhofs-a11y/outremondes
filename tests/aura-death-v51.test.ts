import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import pg from 'pg'
import { renderToStaticMarkup } from 'react-dom/server'
import { Character } from '../ui/onboarding'
import { Terminal } from '../ui/workspace'
import { DeathOffice } from '../ui/aura-death'
import { restore, snapshot } from '../lib/backup'
import { auraHistory, awardAura, offerAuraGift, reserveAura, transferAura } from '../lib/aura'
import { configureApprovedCouncilAuraPoll } from '../lib/aura-votes'
import { decideDeath, requestDeath, withdrawDeath } from '../lib/aura-death'
import { auraOffice } from '../lib/aura-office'
import { available, checkBooks, personalAccount } from '../lib/economy-ledger'
import { one, pool, rows, transaction } from '../lib/db'
import { politicalAction, settlePolitics } from '../lib/politics'
import { migrate } from '../lib/setup'
import { amber, landFixture, opal } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster:Awaited<ReturnType<typeof startCluster>>
let f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
  f=await landFixture()
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  for(const [person,units] of [[f.lord.person,10],[f.member.person,4],[f.other.person,4]] as const)
    await transaction(db=>awardAura(db,person,units,'death-test/'+person,'Dotation de recette'))
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})

test('La demande explicite est privée, retirable et distincte de la décision Régie',async()=>{
  await assert.rejects(transaction(db=>requestDeath(db,f.lord,f.member.person,'','oui')),
    {code:'aura_accès'})
  await assert.rejects(transaction(db=>requestDeath(db,f.member,f.member.person,'','')),
    {code:'aura_consentement'})
  const first=await transaction(db=>requestDeath(db,f.member,f.member.person,'Un départ de jeu.','oui'))
  assert.equal(await transaction(db=>requestDeath(db,f.member,f.member.person,'Un départ de jeu.','oui')),first)
  await assert.rejects(transaction(db=>decideDeath(db,f.lord,first,'recognized','Décès confirmé en jeu.')),
    {code:'mandat_absent'})
  await transaction(db=>withdrawDeath(db,f.member,f.member.person))
  await assert.rejects(transaction(db=>decideDeath(db,f.staff,first,'recognized','Décès confirmé en jeu.')),
    {code:'aura_demande'})
  const second=await transaction(db=>requestDeath(db,f.member,f.member.person,'Nouveau dossier.','oui'))
  assert.notEqual(first,second)
  await transaction(db=>decideDeath(db,f.staff,second,'rejected','La scène reste ouverte.'))
  assert.equal((await one(pool(),'SELECT state FROM people WHERE id=$1',[f.member.person]))?.state,'actif')
  assert.equal((await one(pool(),'SELECT state FROM aura_death_requests WHERE id=$1',[second]))?.state,'rejected')
})

test('Décès reconnu : dons en attente libérés, Aura détruite, bulletin conservé et aucune prime posthume',async()=>{
  const outgoing=randomUUID(),incoming=randomUUID()
  await pool().query('INSERT INTO political_messages(id,author,recipient,title,body) VALUES($1,$2,$3,$4,$5)',
    [outgoing,f.lord.id,f.member.id,'Don en attente','Une promesse.'])
  await pool().query('INSERT INTO political_messages(id,author,recipient,title,body) VALUES($1,$2,$3,$4,$5)',
    [incoming,f.other.id,f.lord.id,'Don en attente','Une promesse.'])
  await transaction(db=>offerAuraGift(db,f.lord,f.lord.person,f.member.person,outgoing,3))
  await transaction(db=>offerAuraGift(db,f.other,f.other.person,f.lord.person,incoming,2))
  await transaction(db=>reserveAura(db,f.lord,f.lord.person,2,'projet',randomUUID()))
  const document=randomUUID(),poll=randomUUID()
  await pool().query(`INSERT INTO political_texts(id,kind,author,title,body,first_house,second_house,state,fingerprint)
    VALUES($1,'alliance',$2,'Proposition de recette','Un texte',$3,$4,'débat',$5)`,
    [document,f.lord.id,amber,opal,'e'.repeat(64)])
  await pool().query(`INSERT INTO political_polls(id,document,constituency,closes_at)
    VALUES($1,$2,$3,now()+interval '1 hour')`,[poll,document,amber])
  await pool().query('INSERT INTO political_voters(poll,seat,account) VALUES($1,$2,$3)',[poll,f.lord.id,f.lord.id])
  await transaction(db=>configureApprovedCouncilAuraPoll(db,f.staff,poll))
  await transaction(db=>politicalAction(db,f.lord,{operation:'voter',document,scrutin:poll,
    choix:'pour',mise:'2',mise_ref:randomUUID()}))
  const credits=await available(pool(),personalAccount(f.lord.person),'C')
  const request=await transaction(db=>requestDeath(db,f.lord,f.lord.person,'Fin du personnage.','oui'))
  await transaction(db=>decideDeath(db,f.staff,request,'recognized','Décès reconnu après vérification de la scène.'))
  await transaction(db=>decideDeath(db,f.staff,request,'recognized','Décès reconnu après vérification de la scène.'))
  assert.equal((await one(pool(),'SELECT burned FROM aura_death_recognitions WHERE person=$1',[f.lord.person]))?.burned,'8')
  assert.equal((await one(pool(),'SELECT state,sheet FROM people WHERE id=$1',[f.lord.person]))?.sheet.vie,'décédé')
  assert.equal((await one(pool(),'SELECT state FROM people WHERE id=$1',[f.lord.person]))?.state,'historique')
  assert.equal((await one(pool(),'SELECT total FROM eco_balances WHERE owner=$1 AND resource=$2',
    [personalAccount(f.lord.person),'I']))?.total,'0')
  assert.equal((await one(pool(),'SELECT state FROM aura_gifts WHERE message=$1',[outgoing]))?.state,'cancelled')
  assert.equal((await one(pool(),'SELECT state FROM aura_gifts WHERE message=$1',[incoming]))?.state,'refused')
  assert.equal((await one(pool(),"SELECT count(*)::int n FROM aura_reservations WHERE state='reserved' AND person=$1",
    [f.lord.person]))?.n,0)
  assert.equal((await one(pool(),'SELECT reserved FROM eco_positions WHERE owner=$1 AND resource=$2',
    [personalAccount(f.other.person),'I']))?.reserved,'0')
  assert.equal(await available(pool(),personalAccount(f.lord.person),'C'),credits)
  await assert.rejects(transaction(db=>awardAura(db,f.lord.person,3,'death-test/posthume','Acquis mais non versé')),
    {code:'aura_personnage'})
  await pool().query("UPDATE political_polls SET closes_at=now()-interval '1 minute' WHERE id=$1",[poll])
  await transaction(settlePolitics)
  assert.equal((await one(pool(),'SELECT result FROM political_polls WHERE id=$1',[poll]))?.result,'adopté')
  assert.equal((await rows(pool(),"SELECT id FROM eco_operations WHERE kind='aura-décès'")).length,1)
  const archive=await auraHistory(pool(),f.lord,f.lord.person)
  assert.ok(archive.some(entry=>entry.kind==='aura-décès'))
  await assert.rejects(auraHistory(pool(),f.other,f.lord.person),{code:'aura_accès'})
  const character = renderToStaticMarkup(await Character({ a: f.lord, q: {} }))
  assert.match(character, /href="\/jeu\/patrimoine">Consulter les archives de mon Nexus/)
  const terminal = renderToStaticMarkup(await Terminal({ a: f.lord, section: 'patrimoine' }))
  assert.match(terminal, /Archives de mon Nexus/)
  assert.match(terminal, /Retour au Souffle/)
  assert.doesNotMatch(terminal, /points d’Aura disponibles|Demander la reconnaissance/)
  await checkBooks(pool(),1)
})

test('La page de la Régie dédiée au Nexus est fermée proprement avant activation', async () => {
  await pool().query('UPDATE aura_settings SET enabled=false WHERE singleton')
  try {
    await assert.rejects(DeathOffice({ a: f.staff }), /NEXT_HTTP_ERROR_FALLBACK;404/)
  } finally {
    await pool().query('UPDATE aura_settings SET enabled=true WHERE singleton')
  }
})

test('La Régie contrôle la circulation et les concentrations ; aucun joueur ne lit les soldes globaux',async()=>{
  const result=await auraOffice(pool(),f.staff)
  assert.equal(result.flows.created,'18')
  assert.equal(result.flows.consumed,'10')
  assert.equal(result.holders.held,'8')
  assert.equal(result.holders.reserved,'0')
  assert.equal(result.holders.people,2)
  assert.equal(result.concentrations.length,2)
  await assert.rejects(auraOffice(pool(),f.member),{code:'mandat_absent'})
})

test('Un transfert concurrent avec la reconnaissance du décès ne crée ni double dépense ni solde orphelin',async()=>{
  const request=await transaction(db=>requestDeath(db,f.member,f.member.person,'Fin du personnage.','oui'))
  const outcomes=await Promise.allSettled([
    transaction(db=>transferAura(db,f.member,f.member.person,f.other.person,3,randomUUID())),
    transaction(db=>decideDeath(db,f.staff,request,'recognized','Décès reconnu par la Régie après vérification.')),
  ])
  assert.equal(outcomes[1].status,'fulfilled')
  if(outcomes[0].status==='rejected')assert.equal(outcomes[0].reason.code,'aura_personnage')
  else assert.equal(outcomes[0].status,'fulfilled')
  assert.equal((await one(pool(),'SELECT total FROM eco_balances WHERE owner=$1 AND resource=$2',
    [personalAccount(f.member.person),'I']))?.total,'0')
  const received=(await one(pool(),'SELECT total FROM eco_balances WHERE owner=$1 AND resource=$2',
    [personalAccount(f.other.person),'I']))?.total
  assert.equal(received,outcomes[0].status==='fulfilled'?'7':'4')
  assert.equal((await one(pool(),'SELECT burned FROM aura_death_recognitions WHERE person=$1',
    [f.member.person]))?.burned,outcomes[0].status==='fulfilled'?'1':'4')
  await checkBooks(pool(),1)
})

test('Une restauration garde les deux décès, la clôture des Nexus et leurs journaux privés',async()=>{
  const copy=await snapshot(pool())
  const restored=await startCluster()
  const destination=new pg.Pool({connectionString:restored.url})
  try {
    await destination.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for(const name of (await readdir('migrations')).filter(n=>n.endsWith('.sql')).sort()) {
      await destination.query(await readFile('migrations/'+name,'utf8'))
      await destination.query('INSERT INTO migrations(name) VALUES($1)',[name])
    }
    await destination.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(destination,copy)
    const roundtrip=await snapshot(destination)
    for(const table of ['aura_death_requests','aura_death_recognitions','aura_wallets','eco_moves'])
      assert.deepEqual(roundtrip.data[table],copy.data[table],table)
    assert.ok((await auraHistory(destination,f.lord,f.lord.person)).some(entry=>entry.kind==='aura-décès'))
    await checkBooks(destination,1)
  } finally {
    await closeTestPool(destination)
    await restored.stop()
  }
})
