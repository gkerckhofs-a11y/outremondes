import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { after, before, test } from 'node:test'
import pg from 'pg'
import { auraBalance, awardAura } from '../lib/aura'
import { snapshot, restore } from '../lib/backup'
import { publicLineageTrail } from '../lib/community'
import { one, pool, transaction, type Fields } from '../lib/db'
import { available, checkBooks, personalAccount } from '../lib/economy-ledger'
import { ancestorAction } from '../lib/genealogy'
import { activityPoints } from '../lib/individual-pa'
import { availableLineageTrails, lineageCases, lineageProgress, lineageResearch, registerLineageTrail } from '../lib/lineage-research'
import { visibleLineagePeople } from '../lib/lineage-workshop'
import { professionalAction } from '../lib/professional-actions'
import { migrate, setStaff } from '../lib/setup'
import { amber, freeze, landFixture, makeFixtureActor, opal, publishStep, type FixtureActor } from './campagne-terrestre'
import { publishListing } from './campagne-professions'
import { closeTestPool, startCluster } from './cluster'

let cluster:Awaited<ReturnType<typeof startCluster>>
let fixture:Awaited<ReturnType<typeof landFixture>>
let genealogist:FixtureActor, colleague:FixtureActor, reviewer:FixtureActor, listing:string
const color='Fragment privé SILICE'
const proof='En conclusion, la charte présente deux sceaux de dates différentes.'
const funding=(actor:FixtureActor)=>available(pool(),personalAccount(actor.person),'C')

before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url,OUTRECIEL_LIGNAGES_RECETTE:'1'})
  delete process.env.OUTRECIEL_PREMIUM_LAUNCH
  await migrate()
  fixture=await landFixture()
  genealogist=await makeFixtureActor(opal,'Héraut de la recette',['ARCHIVES','HERALDIQUE'])
  colleague=await makeFixtureActor(amber,'Chroniqueuse de la recette',['CHRONIQUE'])
  reviewer=await makeFixtureActor(amber,'Seconde lectrice de la Régie')
  reviewer.elevated=true
  await transaction(db=>setStaff(db,reviewer.id))
  const db=pool()
  await db.query("UPDATE houses SET listed=true WHERE id=ANY($1::text[])",[[amber,opal]])
  await db.query("UPDATE people SET profession='HERAUT' WHERE id=$1",[genealogist.person])
  await db.query(`UPDATE people SET published=true,sheet=sheet||'{"aliasPublics":["Noms des Verrières"]}'::jsonb WHERE id=$1`,[fixture.lord.person])
  await db.query("INSERT INTO grants(kind,beneficiary,goods,source) VALUES('personnage',$1,'{\"crédits\":12}','Recette de l’Atelier')",[fixture.lord.person])
  await db.query("INSERT INTO individual_module_settings(module,enabled,parameters,updated_by) VALUES('pa',true,'{\"dotation\":14}',$1) ON CONFLICT(module) DO UPDATE SET enabled=true,parameters=EXCLUDED.parameters",[fixture.staff.id])
  await publishStep(fixture.staff,1,'ouvrir')
  listing=await publishListing(genealogist,'ARCHIVES','service','Dater des chartes et comparer les sceaux.')
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})

async function template(currency='PA',outcome='documenté',cost='2',collaboration=true,third=false){
  const id=randomUUID()
  const draft:Fields={id,version:'0',operation:'préparer',titre:'La charte témoin',présentation:'Étudier un acte de recette.',
    personne:genealogist.person,devise:currency,points:cost,heures:'0',question:'Comparer les sceaux avant conclusion.',issue:outcome,
    source:'Archive privée de recette',résultat:proof,étape1:'Relever le sceau.',compétence1:'ARCHIVES',indice1:color,
    ...(collaboration?{étape2:'Comparer les deux époques.',compétence2:'CHRONIQUE',indice2:'Fragment privé SILEX'}:{}),
    ...(third?{étape3:'Comparer la notice de famille.',compétence3:'HERALDIQUE',indice3:'Pièce privée RUBIS'}:{})}
  await transaction(c=>registerLineageTrail(c,fixture.staff,draft))
  assert.equal((await availableLineageTrails(pool(),genealogist.person)).some(p=>p.id===id),false)
  await transaction(c=>registerLineageTrail(c,fixture.staff,{id,version:'1',operation:'relire'}))
  await assert.rejects(transaction(c=>registerLineageTrail(c,fixture.staff,{id,version:'1',operation:'ouvrir'})),{code:'relecture'})
  await transaction(c=>registerLineageTrail(c,reviewer,{id,version:'1',operation:'ouvrir'}))
  assert.equal(JSON.stringify(await availableLineageTrails(pool(),genealogist.person)).includes(color),false)
  assert.equal((await availableLineageTrails(pool(),fixture.member.person)).length,0)
  return id+'/1'
}
const research=(actor:FixtureActor,id:string,operation:string,version:number,fields:Fields={},staff=false)=>
  transaction(c=>lineageResearch(c,actor,{id,operation,version:String(version),...fields},staff))
async function order(piste:string,price='5',cycle='1'){
  const id=randomUUID(),fields={annonce:listing,cycle,compte:'personnel',question:'La charte est-elle cohérente ?'}
  await research(fixture.lord,id,'demander',0,fields)
  await research(fixture.lord,id,'demander',0,fields)
  await research(genealogist,id,'devis',1,{piste,prix:price,livrable:'Rapport de comparaison, résultat négatif compris',
    diffusion:'Remise privée',conditions:'Réception du travail avant clôture.'})
  await assert.rejects(research(fixture.member,id,'accepter-devis',2,{accord:'oui'}),{code:'dossier'})
  await research(fixture.lord,id,'accepter-devis',2,{accord:'oui'})
  await assert.rejects(transaction(c=>professionalAction(c,genealogist,{id,cycle,version:'1',operation:'signer-commande'})),{code:'commande'})
  await research(genealogist,id,'signer',3,{accord:'oui'})
  return id
}

test('Recherche et rapprochement d’ancêtre conservent les fiches et les sources',async()=>{
  const db=pool()
  const known=(await visibleLineagePeople(db)).find(p=>p.id===fixture.lord.person)
  assert.deepEqual(known?.aliases,['Noms des Verrières'])
  const old=await one(db,`INSERT INTO people(historical,state,published,house,sheet)
    VALUES(true,'historique',true,$1,'{"nom":"Élia de l’Archive","aliasPublics":["Élia des Sceaux"]}') RETURNING id`,[amber])
  await transaction(c=>ancestorAction(c,fixture.lord,{choix:'proposer-ancêtre',maison:amber,nom:'Elia des Sceaux',
    présentation:'Une source à examiner.',naissance:'540',naissanceEstimee:'oui',source:'Registre des témoins'}))
  const proposal=await one(db,'SELECT * FROM ancestor_proposals WHERE author=$1',[fixture.lord.id])
  assert.equal(proposal?.dossier.source,'Registre des témoins')
  assert.equal(proposal?.dossier.estimatedBirth,true)
  await assert.rejects(transaction(c=>ancestorAction(c,fixture.staff,{choix:'approuver-ancêtre',id:proposal?.id,motif:'Doublon'})),{code:'ancêtre'})
  await transaction(c=>ancestorAction(c,fixture.staff,{choix:'rapprocher-ancêtre',id:proposal?.id,personne:old?.id,motif:'Alias attesté'}))
  assert.equal((await one(db,'SELECT person FROM ancestor_proposals WHERE id=$1',[proposal?.id]))?.person,old?.id)
  assert.deepEqual(await publicLineageTrail(db,old?.id,'descendance',5),[])
  let parent=old?.id
  for(let i=1;i<=5;i++){
    const child=await one(db,`INSERT INTO people(historical,state,published,house,sheet)
      VALUES(true,'historique',true,$1,jsonb_build_object('nom',$2::text)) RETURNING id`,[amber,'Notice témoin '+i])
    await db.query(`INSERT INTO family(a,b,kind,state,source) VALUES($1,$2,'filiation','reconnu','Archive de recette')`,[parent,child?.id])
    parent=child?.id
  }
  assert.equal((await publicLineageTrail(db,old?.id,'descendance',1)).length,1)
  assert.equal((await publicLineageTrail(db,old?.id,'descendance',3)).length,3)
  assert.equal((await publicLineageTrail(db,old?.id,'descendance',100)).length,5)
})

test('Devis, séquestre, PA consentis, coopération, confidentialité et paiement unique',async()=>{
  const piste=await template()
  const baseline=await funding(fixture.lord),providerBaseline=await funding(genealogist)
  const id=await order(piste)
  assert.equal(await funding(fixture.lord),baseline-5)
  assert.equal(await funding(genealogist),providerBaseline)
  const db=pool()
  assert.deepEqual(await lineageProgress(db,id,fixture.lord.person),[])
  assert.equal(JSON.stringify(await lineageProgress(db,id,genealogist.person)).includes(color),false)
  await research(genealogist,id,'inviter',4,{personne:colleague.person})
  const invitation=(await lineageCases(db,colleague.person))[0]
  assert.equal(invitation.plan,null)
  assert.equal(invitation.delivery,null)
  assert.deepEqual(await lineageProgress(db,id,colleague.person),[])
  await research(colleague,id,'répondre',5,{accord:'oui'})
  await assert.rejects(research(colleague,id,'étudier',6,{étape:'0',devise:'PA',points:'2',accord:'oui',note:'Hors compétence'}),{code:'étape'})
  await db.query("INSERT INTO premium_policies(offer,cycle,offered,actor,reason) VALUES ('individuel',1,false,$1,'Recette de révocation')",[fixture.staff.id])
  await assert.rejects(research(genealogist,id,'étudier',6,{étape:'0',devise:'PA',points:'2',accord:'oui',note:'Test de droits'}),{code:'droits'})
  await db.query("INSERT INTO premium_grants(offer,holder,starts,actor,reason) VALUES ('individuel',$1,1,$3,'Recette'),('individuel',$2,1,$3,'Recette')",
    [genealogist.id,colleague.id,fixture.staff.id])
  const stage=(actor:FixtureActor,version:number,index:string)=>research(actor,id,'étudier',version,
    {étape:index,devise:'PA',points:'2',accord:'oui',note:'Analyse argumentée.'})
  const both=await Promise.allSettled([stage(genealogist,6,'0'),stage(genealogist,6,'0')])
  assert.equal(both.filter(item=>item.status==='fulfilled').length,1)
  assert.equal((await activityPoints(db,1,genealogist.person))?.spent,2)
  assert.equal((await lineageProgress(db,id,genealogist.person))[0].finding,color)
  assert.equal((await lineageProgress(db,id,colleague.person))[0].finding,null)
  assert.equal(JSON.stringify(await lineageCases(db,fixture.lord.person)).includes(proof),false)
  await stage(colleague,7,'1')
  assert.equal((await activityPoints(db,1,colleague.person))?.spent,2)
  await research(genealogist,id,'livrer',8)
  assert.match((await lineageCases(db,fixture.lord.person))[0].delivery,/deux sceaux/)
  assert.equal((await lineageCases(db,colleague.person))[0].delivery,null)
  await research(fixture.lord,id,'recevoir',9)
  await assert.rejects(research(fixture.lord,id,'recevoir',9),{code:'version'})
  assert.equal(await funding(genealogist),providerBaseline+5)
  assert.equal(await funding(fixture.lord),baseline-5)
  await checkBooks(db,1)
})

test('Un rapport non concluant peut être contesté et remboursé, avec son action d’Aura traçable',async()=>{
  const db=pool()
  await freeze(fixture.staff,1)
  await publishStep(fixture.staff,1,'publier')
  await db.query("UPDATE individual_module_settings SET enabled=false WHERE module='pa'")
  await db.query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true) ON CONFLICT(singleton) DO UPDATE SET enabled=true')
  await publishStep(fixture.staff,2,'ouvrir')
  const baseline=await funding(fixture.lord)
  const initialAura=(await auraBalance(db,genealogist,genealogist.person))!.total
  await transaction(c=>awardAura(c,genealogist.person,8,'lignage/recette','Dotation fictive'))
  const id=await order(await template('I','non concluant','3',false),'2','2')
  await research(genealogist,id,'étudier',4,{étape:'0',devise:'I',points:'1',accord:'oui',note:'Aucune preuve suffisante.'})
  assert.equal((await auraBalance(db,genealogist,genealogist.person))?.total,initialAura+7)
  await research(genealogist,id,'livrer',5)
  assert.match((await lineageCases(db,fixture.lord.person))[0].delivery,/^non concluant/)
  await research(fixture.lord,id,'contester',6,{motif:'Le rapport ne répond pas à la question signée.'})
  await assert.rejects(research(genealogist,id,'annuler',7,{motif:'Contourner la contestation'}),{code:'annulation'})
  await research(reviewer,id,'juger',7,{choix:'rembourser',motif:'La remise ne correspond pas au mandat signé.'},true)
  assert.equal(await funding(fixture.lord),baseline)
  assert.equal((await lineageCases(db,fixture.lord.person))[0].contract_state,'annulée')
  await checkBooks(db,1)
})

test('Le barème homologué impose un point par étape et une fenêtre de remise compatible avec le cycle',async()=>{
  const db=pool()
  const two=await template('I','documenté','4'),three=await template('I','documenté','0',true,true)
  const rates=await availableLineageTrails(db,genealogist.person)
  for(const [key,hours,steps] of [[two,24,2],[three,48,3]] as const) {
    const rate=rates.find(r=>r.id===key.split('/')[0])
    assert.equal(rate?.points,1)
    assert.equal(rate?.hours,hours)
    assert.equal(rate?.step_count,steps)
  }
  const end=(await one(db,'SELECT ends FROM eco_cycles WHERE number=2'))!.ends
  await db.query("UPDATE eco_cycles SET ends=statement_timestamp()+interval '22 hours' WHERE number=2")
  const id=randomUUID()
  try{
    await research(fixture.lord,id,'demander',0,{annonce:listing,cycle:'2',compte:'personnel',question:'Vérifier deux sources.'})
    await assert.rejects(research(genealogist,id,'devis',1,{piste:two,prix:'0',livrable:'Rapport',diffusion:'Privée',conditions:'Selon le devis.'}),
      {code:'échéance'})
  } finally {await db.query('UPDATE eco_cycles SET ends=$1 WHERE number=2',[end])}
})

test('La restauration conserve les versions, les accords, les dépenses et les pièces de recherche',async()=>{
  const db=pool(),before=await snapshot(db)
  const scratch='restauration_lignages'
  await db.query('CREATE DATABASE '+scratch)
  const url=new URL(cluster.url)
  url.pathname='/'+scratch
  const destination=new pg.Pool({connectionString:url.href})
  try{
    await promisify(execFile)(process.execPath,['--import','tsx','scripts/database.ts','migrate'],
      {env:{...process.env,DATABASE_URL:url.href}})
    await restore(destination,before)
    const after=await snapshot(destination)
    for(const table of ['lineage_trails','lineage_orders','lineage_invitations','lineage_contributions','ancestor_proposals','eco_moves','individual_pa_events'])
      assert.deepEqual(after.data[table],before.data[table])
  } finally{
    await closeTestPool(destination)
  }
})

test('Navigation et confidentialité de l’Atelier sur mobile et ordinateur',{skip:!process.env.DYNASTIES_BROWSER},async()=>{
  const { chromium }=await import('@playwright/test')
  const { spawn }=await import('node:child_process')
  const { setTimeout:delay }=await import('node:timers/promises')
  const { digest, token }=await import('../lib/auth')
  const { freePort }=await import('./cluster')
  const port=await freePort(),origin='http://127.0.0.1:'+port
  const app=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p',String(port),'-H','127.0.0.1'],
    {env:{...process.env,APP_URL:origin},stdio:'ignore'})
  const stop=new Promise(resolve=>app.once('exit',resolve))
  try{
    let response:Response|undefined
    for(let i=0;i<60;i++){
      try { response=await fetch(origin+'/jeu/lignages',{redirect:'manual'}) } catch {}
      if(response)break
      await delay(250)
    }
    assert.equal(response?.status,307)
    const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox']})
    try{
      async function session(actor:FixtureActor){
        const raw=token(),context=await browser.newContext()
        await pool().query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,$3,now()+interval '10 minutes')",
          [digest(raw),actor.id,actor.elevated])
        await context.addCookies([{url:origin,name:'om_session',value:raw}])
        return context
      }
      const ordinary=await session(fixture.member),page=await ordinary.newPage()
      for(const width of [390,1440]){
        await page.setViewportSize({width,height:900})
        await page.goto(origin+'/jeu/lignages')
        await page.getByLabel('Nom, alias public ou Maison').fill('Elia des Sceaux')
        await page.getByRole('button',{name:'Rechercher'}).click()
        await page.getByRole('link',{name:/Élia de l’Archive/}).click()
        await page.locator('select[name=sens]').selectOption('descendance')
        await page.locator('select[name=profondeur]').selectOption('5')
        await page.getByRole('button',{name:'Afficher la branche'}).click()
        await page.getByRole('heading',{name:'Génération 5'}).waitFor()
        await page.getByRole('link',{name:/Notice témoin 5/}).waitFor()
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2))
        await page.getByRole('link',{name:'Commandes et recherches'}).click()
        await page.getByRole('heading',{name:'Demander un devis'}).waitFor()
        const html=await page.content()
        assert.ok(!html.includes(color) && !html.includes(proof))
        const denied=await page.goto(origin+'/regie/lignages')
        assert.equal(denied?.status(),404)
        assert.ok(!(await page.content()).includes(color))
      }
      const staff=await session(reviewer),desk=await staff.newPage()
      await desk.goto(origin+'/regie/lignages')
      await desk.getByRole('heading',{name:'Régie des archives généalogiques'}).waitFor()
      assert.ok((await desk.content()).includes(color))
    } finally {await browser.close()}
  } finally{
    if(app.exitCode===null && app.signalCode===null)app.kill()
    await stop
  }
})

test('Une rectification vérifie la fiche réelle et recueille le consentement avant de modifier le nom et la convention',async()=>{
  const { attestDuchess612, dynasticCorrections, inspectDynasticCorrection, dynasticCorrectionAction }=await import('../lib/dynasty-rectifications')
  const db=pool(), change=dynasticCorrections[0]
  assert.ok((await inspectDynasticCorrection(db,change.ref)).block)
  const mother=await makeFixtureActor('sereim','Lyréa Sereïm')
  const person=await makeFixtureActor('kryos',change.previous)
  const issue=async(house:string,name:string)=>{
    const row=await one(db,`INSERT INTO people(house,state,historical,published,sheet) VALUES($1,'distribution',false,true,
      jsonb_build_object('nom',$2::text)) RETURNING id`,[house,name])
    return row!.id
  }
  const father=await issue('kryos','Théomar Kryos')
  const children=await Promise.all(change.children.map(name=>issue('sereim',name)))
  await db.query("INSERT INTO dynasty_batches(version,digest,family_proposals,court_proposals,approved_at) VALUES('corrections-recette','recette','[]','[]',now())")
  const add= (ref:string,house:string,id:string,candidate=randomUUID())=>db.query(
    `INSERT INTO dynasty_roles(candidate,ref,version,house,draft,person,status)
      VALUES($1,$2,'corrections-recette',$3,'{}',$4,'réservé')`,[candidate,ref,house,id])
  await add(change.parents[0],'sereim',mother.person)
  await add(change.parents[1],'kryos',father)
  await add(change.ref,'kryos',person.person,change.candidate as ReturnType<typeof randomUUID>)
  for(const [index,child] of children.entries())await add('FIXTURE-'+index,'sereim',child)
  const marriage=await one(db,`INSERT INTO family(a,b,kind,state,source) VALUES($1,$2,'union','reconnu','Acte de recette') RETURNING id`,
    [mother.person,father])
  await db.query("INSERT INTO family_cases(link,house_a,house_b,union_year) VALUES($1,'sereim','kryos',580)",[marriage!.id])
  for(const child of [person.person,...children])
    for(const parent of [mother.person,father])
      await db.query("INSERT INTO family(a,b,kind,state,source) VALUES($1,$2,'filiation','reconnu','Acte de recette')",[parent,child])
  assert.match((await inspectDynasticCorrection(db,change.ref)).block||'',/titre ducal/)
  const deed=await one(db,"INSERT INTO acts(house,kind,actor,details) VALUES('sereim','reconnaissance',$1,'{}') RETURNING id",[fixture.staff.id])
  await db.query("UPDATE titles SET ended_at=now() WHERE house='sereim' AND ended_at IS NULL")
  await db.query("INSERT INTO titles(house,person,act) VALUES('sereim',$1,$2)",[fixture.member.person,deed!.id])
  const validation={ref:'SE1',personne:mother.person,confirmer:'oui'}
  await assert.rejects(transaction(c=>attestDuchess612(c,fixture.staff,validation)),{code:'duchesse'})
  await db.query("UPDATE titles SET ended_at=now() WHERE house='sereim' AND ended_at IS NULL")
  await assert.rejects(transaction(c=>attestDuchess612(c,fixture.member,validation)),{code:'mandat_absent'})
  await transaction(c=>attestDuchess612(c,fixture.staff,validation))
  await transaction(c=>attestDuchess612(c,fixture.staff,validation))
  assert.equal((await one(db,"SELECT count(*)::int n FROM acts WHERE kind='attestation-duchesse-612' AND house='sereim'"))?.n,1)
  await db.query('UPDATE people SET published=true WHERE id=$1',[mother.person])
  assert.match((await one(db,'SELECT role FROM approved_dynasties WHERE person=$1',[mother.person]))?.role,/^Duchesse de Sereïm/)
  assert.equal(await one(db,"SELECT 1 FROM titles WHERE house='sereim' AND ended_at IS NULL"),undefined)
  const plan=await inspectDynasticCorrection(db,change.ref)
  assert.equal(plan.block,null)
  const action=(actor:FixtureActor,operation:string,relecture=plan.fingerprint!)=>transaction(c=>dynasticCorrectionAction(c,actor,
    {ref:change.ref,operation,relecture,confirmer:'oui'}))
  await assert.rejects(action(fixture.staff,'appliquer-rectification'),{code:'consentement'})
  await assert.rejects(action(fixture.member,'consentir-rectification'),{code:'rectification'})
  await action(mother,'consentir-rectification')
  await action(person,'consentir-rectification')
  await assert.rejects(action(fixture.staff,'appliquer-rectification','version-périmée'),{code:'rectification'})
  await action(fixture.staff,'appliquer-rectification')
  await action(fixture.staff,'appliquer-rectification')
  const rectified=await one(db,'SELECT account,house,published,sheet,revision FROM people WHERE id=$1',[person.person])
  assert.equal(rectified?.sheet.nom,change.name)
  assert.deepEqual(rectified?.sheet.aliasPublics,[change.previous])
  assert.equal(rectified?.house,'kryos')
  assert.equal(rectified?.published,false)
  assert.equal(rectified?.account,person.id)
  assert.equal(rectified?.revision,2)
  assert.equal((await one(db,'SELECT transmitted_name FROM family_cases WHERE link=$1',[marriage!.id]))?.transmitted_name,'Sereïm')
  assert.equal((await one(db,'SELECT count(*)::int n FROM family_history WHERE link=$1',[marriage!.id]))?.n,2)
  const ysoria=await issue('aelys','Ysoria Aelys')
  await add('AE2','aelys',ysoria)
  await transaction(c=>attestDuchess612(c,fixture.staff,{ref:'AE2',personne:ysoria,confirmer:'oui'}))
  assert.match((await one(db,'SELECT role FROM approved_dynasties WHERE person=$1',[ysoria]))?.role,/^Duchesse d’Aelys/)
})
