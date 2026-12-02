import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { startCluster, closeTestPool } from './cluster'
import { migrate } from '../lib/setup'
import { one, pool, rows, transaction, type Actor, type Fields } from '../lib/db'
import { politicalAction, settlePolitics } from '../lib/politics'

let cluster: Awaited<ReturnType<typeof startCluster>>
const actors: Actor[] = []
const homes = ['valdrenn','varkhan','sereim','aelys','kryos','ordan','valdrenn','varkhan','sereim']
const command = (actor: Actor, operation: string, document: string, extra: Fields={}) =>
  transaction(db=>politicalAction(db,actor,{operation,document,...extra}))
const polls = (id: string) => rows(pool(),'SELECT * FROM political_polls WHERE document=$1 ORDER BY constituency',[id])
const state = async (id: string) => (await one(pool(),'SELECT state FROM political_texts WHERE id=$1',[id]))!.state
async function closePolls(id: string) {
  await pool().query("UPDATE political_polls SET closes_at=now()-interval '1 second' WHERE document=$1",[id])
  await transaction(settlePolitics)
}
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'})
  await migrate()
  for (const [i,h] of homes.entries()) {
    const id=randomUUID()
    await pool().query("INSERT INTO accounts(id,email,alias,hash,terms,verified) VALUES($1,$2,$3,'essai','pilote',true)",[id,id+'@example.test','Membre '+i])
    await pool().query("INSERT INTO seats(account,house,state) VALUES($1,$2,'actif')",[id,h])
    await pool().query("INSERT INTO people(account,house,state,sheet) VALUES($1,$2,'actif',$3)",[id,h,{nom:'Membre '+i}])
    actors.push({id,elevated:i===0})
  }
  await pool().query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[actors[0].id])
  for(const [i,s] of ['valdrenn','varkhan','sereim','aelys','kryos','ordan','commerce','sciences','arts'].entries()) {
    await command(actors[0],'siège',randomUUID(),{siege:s,personne:actors[i].id,motif:'Acte de recette'})
  }
  for(const a of actors.slice(0,2))await command(actors[0],'charge',randomUUID(),{siege:'conseiller',personne:a.id,motif:'Conseil de recette'})
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})

test('Deux conseils indépendants : électorat figé, mandataires distincts, même traité signé une fois',async()=>{
  for(const approve of [false,true]) {
    const id=randomUUID()
    await command(actors[0],'proposer',id,{type:'alliance',maison:'varkhan',titre:'Accord des archives',texte:'Les deux Maisons ouvrent une ambassade.'})
    await assert.rejects(command(actors[6],'ouvrir',id,{diplomate:actors[6].id,jours:'12'}))
    for (const side of [0,1]) {
      await command(actors[side],'ouvrir',id,{diplomate:actors[side+6].id,jours:'12'})
      const p=(await polls(id)).find(p=>p.constituency===homes[side])!
      await assert.rejects(command(actors[2],'voter',id,{scrutin:p.id,choix:'pour'}))
      await command(actors[side],'voter',id,{scrutin:p.id,choix:'abstention'})
      await command(actors[side],'voter',id,{scrutin:p.id,choix:side===0||approve?'pour':'contre'})
    }
    await assert.rejects(command(actors[6],'signer',id))
    await closePolls(id)
    if(!approve) {
      assert.equal(await state(id),'rejeté')
      await assert.rejects(command(actors[6],'signer',id))
    } else {
      await assert.rejects(command(actors[0],'signer',id))
      await command(actors[6],'signer',id)
      assert.notEqual(await state(id),'signé')
      await Promise.all([command(actors[7],'signer',id),command(actors[7],'signer',id)])
      assert.equal(await state(id),'signé')
      assert.equal((await polls(id)).filter(p=>p.signed_at).length,2)
    }
  }
})

test('Loi ordinaire : débat, deux majorités sur le même texte et promulgation',async()=>{
  for(const guildYes of [1,2]) {
    const id=randomUUID()
    await command(actors[2],'proposer',id,{type:'loi',titre:'Journée des Archives',texte:'Une audience publique annuelle.'})
    await assert.rejects(command(actors[2],'examiner',id,{choix:'recevoir',motif:'recevable'}))
    await command(actors[0],'examiner',id,{choix:'recevoir',motif:'Texte narratif recevable'})
    await assert.rejects(command(actors[2],'ouvrir',id))
    await pool().query("UPDATE political_texts SET debate_until=now()-interval '1 second' WHERE id=$1",[id])
    await command(actors[2],'ouvrir',id)
    const ballots=await polls(id)
    for (const [i,a] of actors.entries()) {
      const chamber=i<6?'lords':'guildes'
      const p=ballots.find(p=>p.constituency===chamber)!
      await command(a,'voter',id,{scrutin:p.id,choix:(i<4||i>=6&&i<6+guildYes)?'pour':'contre'})
    }
    await closePolls(id)
    assert.equal(await state(id),guildYes===1?'rejeté':'ratifié')
    if(guildYes===2) {
      await assert.rejects(command(actors[2],'promulguer',id))
      await pool().query("UPDATE political_texts SET review_until=now()-interval '1 second' WHERE id=$1",[id])
      await transaction(settlePolitics)
      assert.equal(await state(id),'publié')
    }
  }
})

test('Saison mondaine : invitation nominative, réponse, retrait et annulation',async()=>{
  const { socialAction }=await import('../lib/social')
  const id=randomUUID()
  const run=(a:Actor,operation:string,extra:Fields={})=>transaction(db=>socialAction(db,a,{operation,id,...extra}))
  await run(actors[0],'recevoir',{format:'Banquet diplomatique',debut:'2040-06-02T18:00',titre:'Banquet de la paix',texte:'Venez en tenue de cour.',pratique:'Salon privé'})
  await assert.rejects(run(actors[1],'répondre',{choix:'accepté'}))
  await run(actors[0],'inviter',{destinataire:actors[6].id})
  await run(actors[0],'inviter',{destinataire:actors[6].id})
  await run(actors[6],'répondre',{choix:'accepté'})
  const guest=()=>one(pool(),'SELECT reply FROM social_guests WHERE reception=$1 AND guest=$2',[id,actors[6].id])
  assert.equal((await guest())?.reply,'accepté')
  await run(actors[6],'répondre',{choix:'décliné'})
  assert.equal((await guest())?.reply,'décliné')
  await assert.rejects(run(actors[6],'annuler'))
  await run(actors[0],'annuler')
  await assert.rejects(run(actors[6],'répondre',{choix:'accepté'}))
})

test('Missives : signalement par le destinataire, modération et blocage',async()=>{
  const { socialAction }=await import('../lib/social')
  const id=randomUUID(), sender=actors[0], guest=actors[6]
  const send=(doc:string)=>command(sender,'message',doc,{canal:'lettre',destinataire:guest.id,titre:'Invitation',texte:'Une audience ?'})
  const run=(a:Actor,operation:string,target:string,extra:Fields={})=>transaction(db=>socialAction(db,a,{operation,id:target,...extra}))
  await send(id)
  await assert.rejects(run(actors[2],'signaler',id,{motif:'Sans accès'}))
  await run(guest,'signaler',id,{motif:'Merci de vérifier ce message'})
  await run(guest,'bloquer',sender.id)
  await assert.rejects(send(randomUUID()))
  const report=await one(pool(),'SELECT id FROM social_reports WHERE message=$1',[id])
  await assert.rejects(run(guest,'modérer',report!.id,{choix:'masquer',motif:'Essai'}))
  await run(actors[0],'modérer',report!.id,{choix:'masquer',motif:'Signalement reçu'})
  assert.equal((await one(pool(),'SELECT hidden FROM political_messages WHERE id=$1',[id]))?.hidden,true)
  await run(guest,'débloquer',sender.id)
  await send(randomUUID())
})

test('Une pétition ouvre un seul texte, un amendement invalide les bulletins antérieurs',async()=>{
  const petition=randomUUID(),first=randomUUID(),second=randomUUID()
  const draft={titre:'Accueil des familles',texte:'Ouvrir les audiences mensuelles.'}
  await command(actors[6],'pétition',petition,draft)
  await command(actors[1],'proposer',first,{type:'loi',petition,...draft})
  await assert.rejects(command(actors[1],'proposer',randomUUID(),{type:'loi',petition,...draft}))
  await command(actors[0],'examiner',first,{choix:'recevoir',motif:'recevable'})
  await pool().query("UPDATE political_texts SET debate_until=now() WHERE id=$1",[first])
  await command(actors[1],'ouvrir',first)
  const p=(await polls(first)).find(v=>v.constituency==='lords')!
  await command(actors[1],'voter',first,{scrutin:p.id,choix:'pour'})
  await command(actors[1],'amender',second,{type:'loi',precedent:first,titre:draft.titre,texte:'Ouvrir deux audiences.'})
  assert.equal(await state(first),'remplacé')
  assert.equal(await state(second),'contrôle')
  assert.equal((await polls(second)).length,0)
  assert.ok((await polls(first)).every(v=>v.result==='caduc'))
})
