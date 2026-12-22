import {admission} from '../lib/house-membership'
import {member,politicalAction} from '../lib/politics'
import {board,boardAction} from '../lib/house-board'
import {Companions,HousePalace} from '../ui/house-palace'
import {Politics} from '../ui/politics'
import {leave} from '../lib/recruit'
import {randomUUID} from 'node:crypto'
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
  const {lord,other,member:ordinary}=await landFixture()
  await db.query("UPDATE houses SET open=true WHERE id=$1",[amber])
  await db.query("UPDATE launch_v54 SET mode='public'")
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'recruter',$2)",[lord.id,amber])
  const account=await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES('inv@example.test','Alice','-','test',true) RETURNING id,email,resume")
  const a={id:account!.id,elevated:false}
  const app=await one(db,"INSERT INTO applications(account,house) VALUES($1,$2) RETURNING id",[a.id,amber])
  await transaction(t=>application(t,lord,{id:app!.id,choix:'accepter'}))
  assert.equal((await admission(db,a.id))?.house,amber)
  assert.equal(await member(db,a.id),undefined)
  assert.equal((await board(db,a,amber)).members.find(m=>m.account===a.id)?.active,false)
  assert.equal((await board(db,lord,amber)).members.find(m=>m.account===a.id)?.active,false)
  await assert.rejects(boardAction(db,a,{maison:amber,acte:'chronique',texte:'interdit'}))
  assert.match(await html(await HousePalace({a,q:{}})),/Personnage à compléter/)
  await transaction(t=>boardAction(t,a,{maison:amber,acte:'proposition',domaine:'general',texte:'Une idée de recrue'}))
  const idea=(await board(db,a,amber)).entries.find(e=>e.kind==='proposition')!
  await transaction(t=>boardAction(t,a,{maison:amber,acte:'contribution',id:idea.id,texte:'Je participe'}))
  await assert.rejects(boardAction(db,a,{maison:amber,acte:'coordination',id:idea.id,membre:idea.author}),{code:'mandat_absent'})
  assert.match(await html(await HousePalace({a,q:{}})),/Une idée de recrue/)
  assert.match(await html(await Companions({a:lord,h:{id:amber,listed:true}})),/Personnage à compléter/)
  await assert.rejects(politicalAction(db,a,{operation:'pétition',document:randomUUID(),titre:'interdit',texte:'interdit'}))
  await transaction(t=>politicalAction(t,a,{operation:'message',canal:'conseil',document:randomUUID(),titre:'Bonjour',texte:'Salut Maison'}))
  const firstCouncil=await html(await Politics({a,q:{vue:'conseil'}}))
  assert.match(firstCouncil,/Salut Maison/)
  assert.match(firstCouncil,/Comprendre le rôle du Conseil/)
  assert.match(firstCouncil,/conseil-des-compagnons.webp/)
  assert.match(firstCouncil,/Votre Maison|votre Maison/)
  assert.match(firstCouncil,/registre-maison/)
  assert.match(firstCouncil,/Les dossiers, scrutins et actions spécialisées/)
  assert.doesNotMatch(firstCouncil,/href="[^"]*salon=scrutins/)
  const activeCouncil=await html(await Politics({a:ordinary,q:{vue:'conseil',salon:'salle'}}))
  assert.match(activeCouncil,/Bienvenue au Conseil de votre Maison/)
  assert.match(activeCouncil,/salon=scrutins/)
  assert.match(activeCouncil,/registre-maison/)
  assert.doesNotMatch(activeCouncil,/<details[^>]*id="comprendre-conseil"[^>]*open/)
  assert.doesNotMatch(await html(await Politics({a:ordinary,q:{vue:'conseil',salon:'scrutins'}})),/Comprendre le rôle du Conseil/)
  await transaction(t=>politicalAction(t,a,{operation:'message',canal:'hrp',document:randomUUID(),titre:'Bonjour HRP',texte:'Salut membres'}))
  const hrp=await html(await Politics({a,q:{vue:'hrp'}}))
  assert.match(hrp,/Salut membres/)
  assert.doesNotMatch(hrp,/Comprendre le rôle du Conseil/)
  const leaver=await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES('parti@example.test','Parti','-','test',true) RETURNING id")
  const oldApp=await one(db,"INSERT INTO applications(account,house) VALUES($1,$2) RETURNING id",[leaver!.id,amber])
  await transaction(t=>application(t,lord,{id:oldApp!.id,choix:'accepter'}))
  await transaction(t=>leave(t,{id:leaver!.id,elevated:false}))
  assert.equal(await admission(db,leaver!.id),undefined)
  assert.ok(!(await board(db,lord,amber)).members.some(m=>m.account===leaver!.id))
  const excluded=await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES('exclu@example.test','Exclu','-','test',true) RETURNING id")
  const excludedApp=await one(db,"INSERT INTO applications(account,house) VALUES($1,$2) RETURNING id",[excluded!.id,amber])
  await transaction(t=>application(t,lord,{id:excludedApp!.id,choix:'accepter'}))
  assert.ok(await admission(db,excluded!.id))
  await transaction(t=>houseAdminAction(t,lord,{operation:'exclure',maison:amber,compte:excluded!.id,confirmer:'oui',motif:'Test exclusion'}))
  assert.equal(await admission(db,excluded!.id),undefined)
  assert.ok(!(await board(db,lord,amber)).members.some(m=>m.account===excluded!.id))
  await assert.rejects(board(db,other,amber),{code:'maison'})
  await assert.rejects(board(db,{id:excluded!.id,elevated:false},amber),{code:'maison'})
  await db.query('UPDATE accounts SET suspended=true WHERE id=$1',[a.id])
  assert.equal(await admission(db,a.id),undefined)
  await db.query('UPDATE accounts SET suspended=false WHERE id=$1',[a.id])
  assert.equal((await board(db,lord,amber)).members.filter(m=>m.account===a.id).length,1)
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
  assert.equal((await admission(db,a.id))?.active,true)
  assert.match(await confirmation(db,a.id),/personnage est actif/)
  await assert.rejects(remind(lord))
  assert.doesNotMatch(await admin(),/Envoyer un rappel/)
  assert.equal(sheetStatus({state:'approuvé',sheet:{}},true).remind,false)
  assert.equal(sheetStatus({state:'soumis',sheet:{}},false).remind,false)
 }finally{await closeTestPool(db);await pg.stop()}
})
