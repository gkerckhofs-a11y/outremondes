import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderToReadableStream} from 'react-dom/server'
import {closeTestPool,startCluster} from './cluster'
import {amber,landFixture} from './campagne-terrestre'
import {migrate} from '../lib/setup'
import {one,pool,transaction} from '../lib/db'
import {application} from '../lib/recruit'
import {openSession} from '../lib/auth'
import {getPerson,saveSheet} from '../lib/characters'
import {houseAdminAction} from '../lib/house-admin-v54'
import {remindPending,sheetStatus,missingFields,confirmation} from '../lib/activation'
import {catalogue} from '../lib/catalogue'
import {Character,Dashboard} from '../ui/onboarding'
import {Today} from '../ui/player-home'
import {Terminal} from '../ui/workspace'
import {HouseAdministration} from '../ui/house-admin-v54'
const html=async(element:React.ReactNode)=>{
  const stream=await renderToReadableStream(element)
  await stream.allReady
  return new Response(stream).text()
}
test('Maison · adhésion, connexion unique, Précepteur, rappel, brouillon et activation',async()=>{
 const pg=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url})
 const db=pool()
 try{
  await migrate()
  const {lord,other}=await landFixture()
  await db.query("UPDATE houses SET open=true WHERE id=$1",[amber])
  await db.query("UPDATE launch_v54 SET mode='public'")
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'recruter',$2)",[lord.id,amber])
  const account=await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES('inv@example.test','Alice','-','test',true) RETURNING id,email,resume")
  const a={id:account!.id,elevated:false}
  const app=await one(db,"INSERT INTO applications(account,house) VALUES($1,$2) RETURNING id",[a.id,amber])
  await transaction(t=>application(t,lord,{id:app!.id,choix:'accepter'}))
  const connect=()=>transaction(t=>openSession(t,{...a,email:account!.email,resume:'/accueil'},false,'/atlas'))
  assert.equal((await connect()).dest,'/personnage?etape=1')
  assert.equal((await connect()).dest,'/atlas')
  assert.match(await html(await Dashboard({a})),/Terminer la création de mon personnage/)
  assert.match(await html(await Terminal({a,section:'notifications'})),/Finaliser mon personnage/)
  assert.match(await html(await Today({a,q:{vue:'guide'}})),/Votre priorité/)
  const admin=async()=>html(await HouseAdministration({a:lord,h:{id:amber}}))
  assert.match(await admin(),/Fiche incomplète/)
  const remind=(actor:typeof a)=>transaction(t=>houseAdminAction(t,actor,{operation:'rappel-activation',maison:amber,compte:a.id}))
  await assert.rejects(remind(other))
  await remind(lord)
  await assert.rejects(remind(lord),/72 dernières heures/)
  assert.ok(await one(db,"SELECT 1 FROM notifications WHERE account=$1 AND body LIKE 'Votre Maison attend%'",[a.id]))
  const save=async(fields:Record<string,string>)=>{
    const p=await getPerson(db,a.id)
    return transaction(t=>saveSheet(t,a,{revision:String(p!.revision),...fields}))
  }
  await save({choix:'enregistrer',nom:'Sélène'})
  assert.match(await html(await Character({a,q:{etape:'4'}})),/Compléter les champs manquants/)
  await assert.rejects(save({choix:'soumettre'}))
  const sweep=()=>transaction(t=>remindPending(t,true))
  await db.query("UPDATE seats SET confirmed_at=now()-interval '5 days' WHERE account=$1",[a.id])
  assert.equal(await sweep(),0)
  assert.match(await admin(),/Rappel déjà envoyé/)
  await db.query("UPDATE events SET created_at=now()-interval '4 days' WHERE action IN ('fiche.brouillon','v54.rappel-activation')")
  assert.equal(await sweep(),1)
  assert.equal(await sweep(),0)
  await assert.rejects(remind(lord),/72 dernières heures/)
  const before=await getPerson(db,a.id)
  await save({choix:'autosave',origine:'Astréa'})
  await assert.rejects(transaction(t=>saveSheet(t,a,{revision:String(before!.revision),choix:'autosave',nom:'Ancienne version'})),{code:'revision_obsolète'})
  assert.equal((await getPerson(db,a.id))!.sheet.nom,'Sélène')
  const job=catalogue.jobs[0]
  await save({choix:'enregistrer',origine:'Astréa',présentation:'Sélène',histoire:'privée',ambition:'Voyager',métier:job.id,complément:job.options[0],rumeur1:'A',rumeur2:'B',rumeur3:'C',cercle1:'Régie',cercle2:'Maison',cercle3:'Régie'})
  assert.equal(missingFields((await getPerson(db,a.id))!.sheet).length,0)
  assert.match(await admin(),/En attente de validation/)
  assert.match(await html(await Character({a,q:{etape:'4'}})),/Valider définitivement mon personnage/)
  await save({choix:'soumettre'})
  assert.equal((await getPerson(db,a.id))?.state,'actif')
  assert.match(await confirmation(db,a.id),/personnage est actif/)
  await assert.rejects(remind(lord))
  assert.doesNotMatch(await admin(),/Envoyer un rappel/)
  assert.equal(sheetStatus({state:'approuvé',sheet:{}},true).remind,false)
  assert.equal(sheetStatus({state:'soumis',sheet:{}},false).remind,false)
 }finally{await closeTestPool(db);await pg.stop()}
})
