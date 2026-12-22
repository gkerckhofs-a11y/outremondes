import {officeDestination,remainingServices} from '../lib/office-navigation'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { catalogue } from '../lib/catalogue'
import { wikiSections } from '../lib/wiki'
import jobExamples from '../data/jeu-metiers.json'
import { careerActions, careerServices, careerCurrent, houseCareerActions, type CareerFacts } from '../lib/career-actions'
import { careerFacts } from '../lib/career-context'
import { professionOffice, professionOffices } from '../lib/profession-office'
import { eligibleProfessions, missingInitialSkills } from '../lib/profession-rights'
import { pool } from '../lib/db'
import { migrate } from '../lib/setup'
import { makeFixtureActor } from './campagne-terrestre'
import { closeTestPool,startCluster } from './cluster'

function facts(overrides:Partial<CareerFacts>={}):CareerFacts {
  return {profession:'DIPLOMATE',skills:['CONTRATS','PROTOCOLE','RENSEIGNEMENTS'],pilot:true,cycleOpen:true,
    workshop:true,workshopHistory:false,apothecary:false,exploration:true,explorationHistory:false,voyages:true,voyageHistory:false,
    health:true,healthHistory:false,lineage:true,lineageHistory:false,souffle:true,religiousOffice:false,knight:false,chapterHistory:false,
    personalPlis:false,researchLab:false,scienceHistory:false,studyHistory:false,artHistory:false,teaching:false,guildTreasurer:false,
    war:true,intelligence:true,lord:false,council:false,treasuryRead:false,treasuryManage:false,recruit:false,oath:false,command:false,argentier:false,...overrides}
}
const ids=(f:CareerFacts)=>careerActions(f).map(a=>a.id)
const houseIds=(f:CareerFacts)=>houseCareerActions(f).map(a=>a.id)
test('V5.2.1 : chaque métier et compétence possède sa fiche de jeu et son référentiel',()=>{
  assert.deepEqual(new Set(Object.keys(jobExamples)),new Set(catalogue.jobs.map(j=>j.id)))
  assert.deepEqual(new Set(wikiSections.map(s=>s.id)),new Set(catalogue.skills.map(s=>s.id)))
  for(const job of catalogue.jobs) {
    for(const complement of job.options) {
      const f=facts({profession:job.id,skills:[...job.initial,complement]})
      const cards=careerActions(f)
      assert.equal(new Set(cards.map(a=>a.id)).size,cards.length)
      assert.ok(cards.every(a=>a.href.startsWith('/')&&a.reason&&a.detail))
      assert.ok(houseCareerActions(f).some(a=>a.id==='conseil'))
    }
  }
})
test('V5.2.1 : acquisition de compétences, métier, conditions et dossiers historiques distincts',()=>{
  const base=facts()
  assert.ok(!ids(base).includes('etudes'))
  assert.ok(ids({...base,skills:[...base.skills,'CARTOGRAPHIE']}).includes('etudes'))
  assert.ok(!ids(base).includes('explorer'))
  assert.ok(ids({...base,profession:'EXPLORATEUR'}).includes('explorer'))
  assert.ok(ids({...base,skills:['RECHERCHE']}).includes('sciences'))
  assert.match(careerActions({...base,skills:['RECHERCHE']}).find(a=>a.id==='sciences')!.detail,/laboratoire actif/)
  assert.ok(!ids({...base,skills:['ATELIER']}).includes('atelier'))
  assert.ok(!ids({...base,profession:'MEDECIN',skills:['MEDECINE']}).includes('atelier'))
  assert.ok(ids({...base,profession:'MEDECIN',apothecary:true}).includes('atelier'))
  assert.ok(ids({...base,workshopHistory:true,workshop:false}).includes('atelier'))
  assert.ok(ids({...base,scienceHistory:true}).includes('sciences'))
  assert.ok(!ids({...base,skills:['ARTS'],pilot:false}).includes('arts'))
  assert.ok(ids({...base,profession:'COURTISAN',pilot:false}).includes('rumeurs'))
})
test('V5.2.1 : aucun mandat n’est déduit d’une compétence et la Salle de guerre reste dans Ma Maison',()=>{
  const base=facts({profession:'INTENDANT',skills:['GESTION','COMPTES','NEGOCE','COMMANDEMENT']})
  assert.ok(!houseIds(base).includes('intendance'))
  assert.ok(!houseIds(base).includes('commerce'))
  assert.equal(houseCareerActions(base).find(a=>a.id==='guerre')?.mode,'consultation')
  const manage={...base,treasuryRead:true,treasuryManage:true,command:true}
  assert.ok(houseIds(manage).includes('commerce'))
  assert.equal(houseCareerActions(manage).find(a=>a.id==='guerre')?.href,'/jeu/ma-maison?onglet=guerre')
  assert.notEqual(houseCareerActions(manage).find(a=>a.id==='guerre')?.mode,'consultation')
  assert.equal(houseCareerActions({...base,treasuryRead:true}).find(a=>a.id==='intendance')?.mode,'consultation')
  assert.deepEqual(careerServices.map(s=>s.id),['bureau','commandes','parcours','annuaire','guildes'])
  assert.equal(careerCurrent('/jeu/professions','arts'),'bureau')
  assert.equal(careerCurrent('/jeu/professions','parcours'),'parcours')
  assert.equal(careerCurrent('/jeu/professions'),'annuaire')
})
test('V5.2.1 : projection réelle de la base, acquisition et retrait d’un mandat sans fuite vers un autre personnage',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  const db=pool()
  try {
    await migrate()
    const first=await makeFixtureActor('varkhan','Diplomate fictif',['CONTRATS','PROTOCOLE','RENSEIGNEMENTS'])
    const second=await makeFixtureActor('varkhan','Artiste fictif',['ARTS','CHRONIQUE','MECENAT'])
    await db.query("UPDATE people SET profession='DIPLOMATE' WHERE id=$1",[first.person])
    await db.query("UPDATE people SET profession='MENESTREL_ARTISTE' WHERE id=$1",[second.person])
    const before=(await careerFacts(db,first))!
    const artist=(await careerFacts(db,second))!
    assert.ok(before.pilot)
    assert.ok(!ids(before).includes('arts'))
    assert.ok(ids(artist).includes('arts'))
    assert.ok(!houseIds(before).includes('intendance'))
    await db.query("UPDATE people SET skills=array_append(skills,'CARTOGRAPHIE') WHERE id=$1",[first.person])
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'intendance','varkhan')",[first.id])
    const after=(await careerFacts(db,first))!
    assert.ok(ids(after).includes('etudes'))
    assert.ok(houseIds(after).includes('intendance'))
    assert.ok(!houseIds((await careerFacts(db,second))!).includes('intendance'))
    await db.query("DELETE FROM mandates WHERE account=$1 AND role='intendance' AND scope='varkhan'",[first.id])
    assert.ok(!houseIds((await careerFacts(db,first))!).includes('intendance'))
  } finally {await closeTestPool(db);await cluster.stop()}
})

test('V6.4 : les 22 bureaux sont individualisés et ne fabriquent aucun mandat',()=>{
 assert.deepEqual(new Set(Object.keys(professionOffices)),new Set(catalogue.jobs.map(j=>j.id)))
 for(const job of catalogue.jobs){
  const f=facts({profession:job.id,skills:job.initial})
  const o=professionOffice(f)!
  assert.ok(o.title&&o.mission&&o.limit)
  assert.deepEqual(o.required,job.initial)
  assert.ok(o.primary.some(a=>a.id==='service-metier'),job.id)
  assert.ok(o.primary.some(a=>a.id==='preuves-metier'),job.id)
  assert.equal(new Set(o.primary.map(a=>a.id)).size,o.primary.length)
  assert.ok(o.primary.every(a=>a.href.startsWith('/')))
  assert.ok(!o.primary.some(a=>a.id==='intendance'||a.id==='convois'||a.id==='commerce'),job.id)
  assert.deepEqual(missingInitialSkills(job.id,job.initial),[])
  assert.equal(missingInitialSkills(job.id,[] )?.length,3)
  assert.ok(eligibleProfessions(job.initial,null).some(j=>j.id===job.id))
  assert.ok(!eligibleProfessions(job.initial.slice(1),null).some(j=>j.id===job.id))
  assert.ok(eligibleProfessions([],job.id).some(j=>j.id===job.id))
 }
 assert.equal(missingInitialSkills('inconnu',[]),null)
 const office=professionOffice(facts({profession:'INTENDANT',skills:['GESTION','COMPTES','CONTRATS'],treasuryRead:true,treasuryManage:true}))!
 assert.ok(office.primary.some(a=>a.id==='intendance'))
 assert.ok(office.primary.some(a=>a.id==='convois'))
 assert.ok(!office.primary.some(a=>a.id==='commerce'))
})

test('V6.4 consolidée : les bureaux présentent les nouveaux dossiers sans ouvrir les mandats',()=>{
 const plans=[
  ['INTENDANT',['GESTION','COMPTES','CONTRATS'],'actes-intendance'],
  ['DIPLOMATE',['CONTRATS','PROTOCOLE','RENSEIGNEMENTS'],'actes-diplomatie'],
  ['DIPLOMATE',['CONTRATS','PROTOCOLE','RENSEIGNEMENTS'],'lettres-creance'],
  ['NAVIGATEUR_PASSEUR',['NAVIGATION','CARTOGRAPHIE','LOGISTIQUE'],'bureau-passeurs'],
  ['GARDIEN_CEREMONIALS',['PROTOCOLE','CEREMONIAL','HERALDIQUE'],'ceremonials']
 ] as const
 for(const [profession,competences,id] of plans){
  const f=facts({profession,skills:[...competences]})
  const o=professionOffice(f)!
  assert.ok(o.primary.some(a=>a.id===id),profession+' : '+id)
  assert.ok(!houseIds(f).includes('intendance'))
  assert.ok(!houseIds(f).includes('convois'))
 }
})

test('Bureaux · trois ou quatre accès distincts parmi les dossiers autorisés',()=>{
 for(const job of catalogue.jobs){
  for(const extended of [true,false]){
   const office=professionOffice(facts({profession:job.id,skills:job.initial,
    workshop:extended,health:extended,voyages:extended,intelligence:extended,exploration:extended,
    lineage:extended,souffle:extended,personalPlis:extended,council:extended,
    treasuryRead:extended,treasuryManage:extended,argentier:extended||job.id==='BANQUIER_COURTIER'}))!
   const {shortcuts,primary,specialist}=office
   assert.ok(shortcuts.length>=3&&shortcuts.length<=4,job.id)
   assert.equal(new Set(shortcuts.map(a=>a.href)).size,shortcuts.length)
   assert.ok(shortcuts.every(a=>primary.includes(a)))
   if(specialist)assert.equal(shortcuts[0],specialist)
   if(!extended)assert.ok(!shortcuts.some(a=>['commerce','convois','intendance','plis'].includes(a.id)))
  }
 }
})
test('Bureaux · Bourse, traversées, missions et panne de module',()=>{
 const quick=(profession:string,options:Partial<CareerFacts>={})=>professionOffice(facts({
   profession,skills:catalogue.jobs.find(j=>j.id===profession)!.initial,...options
 }))!.shortcuts.map(x=>x.id)
 assert.deepEqual(quick('NEGOCIANT').slice(0,2),['encheres','bourse'])
 assert.deepEqual(quick('NEGOCIANT',{treasuryManage:true}).slice(0,2),['encheres','commerce'])
 assert.deepEqual(quick('NAVIGATEUR_PASSEUR').slice(0,2),['bureau-passeurs','voyage-metier'])
 assert.equal(quick('GARDE',{personalPlis:true})[0],'plis')
 assert.ok(quick('GARDE').includes('commandes-metier'))
 assert.ok(quick('LEGIONNAIRE').includes('guerre'))
 assert.equal(quick('MEDECIN',{health:false})[0],'service-metier')
 assert.ok(!quick('MEDECIN',{pilot:false}).includes('service-metier'))
})

test('Navigation des bureaux : conserver les cibles précises et retirer les services déjà affichés',()=>{
  assert.equal(officeDestination('/jeu/voyages?origine=personnage'),'/jeu/voyages')
  assert.notEqual(officeDestination('/jeu/voyages?vue=passeurs'),'/jeu/voyages')
  assert.notEqual(officeDestination('/jeu/professions?vue=parcours#ballet-des-lames'),'/jeu/professions?vue=parcours')
  assert.deepEqual(remainingServices(facts({pilot:false}),[]),[])
  for(const job of catalogue.jobs)for(const complement of job.options){
    const f=facts({profession:job.id,skills:[...job.initial,complement]})
    const shown=[...professionOffice(f)!.primary,...careerActions(f),...houseCareerActions(f)]
    const seen=new Set([...shown,...careerServices].map(a=>officeDestination(a.href)))
    for(const s of remainingServices(f,shown)){
      const key=officeDestination(s.href)
      assert.ok(!seen.has(key),job.id+' '+key)
      seen.add(key)
    }
    for(const s of remainingServices(f,[]))assert.ok(seen.has(officeDestination(s.href)),job.id)
  }
})
