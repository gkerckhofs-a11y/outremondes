import {formulas,bag} from '../lib/officine'
import {comptoirAction} from '../lib/comptoirs'
import {council} from '../lib/college-actions'
import {post,personalAccount,available} from '../lib/economy-ledger'
import {surveyList,bulletin,suggestion} from '../lib/college-surveys'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { one, pool, transaction, type Fields } from '../lib/db'
import { configureIndividualModule, defaultActivityCosts } from '../lib/individual-modules'
import { activityPoints } from '../lib/individual-pa'
import { possessionAction } from '../lib/possessions'
import { workshopAction, workshopDesk } from '../lib/workshops'
import { healthAction, healthDesk } from '../lib/fictional-health'
import { landFixture, publishStep } from './campagne-terrestre'
import { migrate } from '../lib/setup'
import { closeTestPool,startCluster } from './cluster'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{
  cluster=await startCluster();Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url});await migrate();f=await landFixture()
  await transaction(async db=>{
    for(const module of ['pa','possessions','ateliers','santé'])await configureIndividualModule(db,f.staff,{module,actif:'oui',dotation:'14',...Object.fromEntries(Object.entries(defaultActivityCosts).map(([k,v])=>['cout_'+k,String(v)]))})
  })
  await publishStep(f.staff,1,'ouvrir')
  await pool().query("UPDATE people SET profession='INGENIEUR_ARTISAN' WHERE id=$1",[f.lord.person])
  await pool().query("UPDATE people SET profession='MEDECIN' WHERE id=$1",[f.officer.person])
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
async function model(nom:string,categorie:string){
  const modele=randomUUID()
  await transaction(async db=>{
    await possessionAction(db,f.staff,{operation:'créer-modèle',modele,nom,categorie,description:'Objet de la campagne fictive',rarete:'Commune',empilable:'oui',legalite:'licite',cessible:'oui'})
    await possessionAction(db,f.staff,{operation:'publier-modèle',modele,version:'1',revision:'1'})
  })
  return modele
}
test('Un plan confidentiel réserve les composants et les PA. Annulation, changement de métier et double achèvement sont atomiques.',async()=>{
  const mineral=await model('Cristal de Veyr','composant-mineral'),ring=await model('Chevalière héraldique','prestige'),item=randomUUID()
  const recipe=randomUUID(),job=randomUUID(),fields:Fields={cycle:'1',id:job,recette:recipe,edition:'1'}
  await transaction(db=>possessionAction(db,f.staff,{operation:'attribuer',objet:item,modele:mineral,version:'1',personnage:f.lord.person,quantite:'5',provenance:'Échantillon de démonstration',condition:'Intact',identifie:'oui'}))
  await transaction(db=>workshopAction(db,f.staff,{operation:'publier',id:recipe,edition:'1',discipline:'artisanat',portee:'privée',nom:'Gravure de Veyr',resultat:ring+'/1',matiere1:mineral+'/1',quantite1:'2'}))
  assert.equal((await workshopDesk(pool(),f.other,false)).recipes.length,0)
  await transaction(db=>workshopAction(db,f.staff,{operation:'enseigner',personne:f.lord.person,recette:recipe,edition:'1',source:'Transmission du maître'}))
  const act=(op:string,extra:Fields={})=>transaction(db=>workshopAction(db,f.lord,{...fields,operation:op,...extra}))
  await act('préparer');assert.equal((await activityPoints(pool(),1,f.lord.person))?.reserved,1)
  await act('annuler');assert.equal((await activityPoints(pool(),1,f.lord.person))?.reserved,0)
  const id=randomUUID();await act('préparer',{id})
  await pool().query("UPDATE people SET profession='MEDECIN' WHERE id=$1",[f.lord.person])
  await assert.rejects(act('achever',{id}),{code:'métier'})
  await pool().query("UPDATE people SET profession='INGENIEUR_ARTISAN' WHERE id=$1",[f.lord.person])
  await Promise.all([act('achever',{id}),act('achever',{id})])
  assert.equal((await one(pool(),'SELECT quantity FROM possessions WHERE id=$1',[item]))?.quantity,3)
  assert.equal((await one(pool(),'SELECT creator FROM possessions WHERE id=$1',[id]))?.creator,f.lord.person)
  assert.equal((await activityPoints(pool(),1,f.lord.person))?.spent,1)
})
test('Le patient choisit le médecin, autorise la lecture puis accepte le soin ou quitte la scène',async()=>{
  const id=randomUUID()
  await transaction(db=>healthAction(db,f.staff,{operation:'proposer',id,patient:f.member.person,symptome:'Échos de la Nacre',cause:'Le sceau de la lune',heures:'12'}))
  assert.ok(!JSON.stringify(await healthDesk(pool(),f.member)).includes('Le sceau de la lune'))
  assert.deepEqual((await healthDesk(pool(),f.officer))?.cases,[])
  const act=(who:typeof f.member,op:string,v:number,extra:Fields={})=>transaction(db=>healthAction(db,who,{id,operation:op,version:String(v),...extra}))
  await act(f.member,'accepter',1);await act(f.member,'autoriser',2,{medecin:f.officer.person})
  await act(f.officer,'examiner',3)
  assert.equal((await healthDesk(pool(),f.officer))?.cases[0].finding,'Le sceau de la lune')
  await act(f.officer,'proposer-soin',4,{note:'Écho identifié',soin:'Séance au salon astral'})
  await assert.rejects(act(f.other,'consentir-soin',5),{code:'dossier'})
  await act(f.member,'consentir-soin',5)
  assert.deepEqual((await healthDesk(pool(),f.officer))?.cases,[])
  assert.equal((await healthDesk(pool(),f.member))?.cases[0].state,'clos')
})

test('Une édition de santé annonce les informations par rôle et reste fidèle après programmation ou retrait',async()=>{
  const id=randomUUID(),scene=randomUUID(),offer={id:scene,operation:'proposer',patient:f.member.person,modele:id+'/1'}
  const draft={id,edition:'1',operation:'brouillon',nom:'Reflet du Sillage',symptome:'Les sceaux paraissent argentés',gravite:'légère',heures:'10',
    jeu:'Demander au bibliothécaire de décrire le sceau.',adaptation:'Le greffe peut fournir un dessin.',cause:'Poussière du miroir astral',issue:'Faire tinter le sceau du musée.'}
  const submit=(who:typeof f.member,form:Fields)=>transaction(db=>healthAction(db,who,form))
  await assert.rejects(submit(f.member,draft))
  await submit(f.staff,draft)
  await assert.rejects(submit(f.staff,offer),{code:'scène'})
  await submit(f.staff,{id,edition:'1',operation:'publier-modèle'})
  await submit(f.staff,offer)
  await submit(f.staff,{...draft,edition:'2',symptome:'Édition future'})
  await submit(f.staff,{id,edition:'2',operation:'publier-modèle',date:'2099-12-10T18:00+01:00'})
  await assert.rejects(submit(f.staff,{...offer,id:randomUUID(),modele:id+'/2'}),{code:'scène'})
  await submit(f.staff,{id,edition:'1',operation:'retirer-modèle'})
  await assert.rejects(submit(f.staff,{...offer,id:randomUUID()}),{code:'scène'})
  const visible=(await healthDesk(pool(),f.member))?.cases.find(s=>s.id===scene)
  assert.equal(visible?.severity,'légère');assert.equal(visible?.adjustment,draft.adaptation)
  assert.ok(!JSON.stringify(visible).includes(draft.cause));assert.ok(!JSON.stringify(visible).includes(draft.issue))
  await submit(f.member,{id:scene,operation:'accepter',version:'1'})
  await submit(f.member,{id:scene,operation:'autoriser',version:'2',medecin:f.officer.person})
  await submit(f.officer,{id:scene,operation:'examiner',version:'3'})
  const exam=(await healthDesk(pool(),f.officer))?.cases.find(s=>s.id===scene)
  assert.equal(exam?.finding,draft.cause);assert.equal(exam?.remedy,draft.issue);assert.equal(exam?.edition,1)
})

test('Honoraires · devis explicite, retrait gratuit, aucune double perception',async()=>{
 const patient=f.member,doctor=f.officer
 const from=personalAccount(patient.person),to=personalAccount(doctor.person)
 await transaction(db=>post(db,{id:'recette/soin',cycle:1,kind:'dotation',label:'Bourse de recette',detail:{}},[{asset:'C',units:5,from:'source:recette',to:from}]))
 const balance=()=>Promise.all([available(pool(),from,'C'),available(pool(),to,'C')])
 const [before,earned]=await balance()
 for(const cancel of [true,false]){
  const id=randomUUID()
  const act=(who:typeof f.member,operation:string,v:number,extra:Fields={})=>transaction(db=>healthAction(db,who,{operation,id,version:String(v),...extra}))
  await act(f.staff,'proposer',0,{patient:patient.person,symptome:'Échos de la Nacre',cause:'Le sceau de la lune',heures:'12'})
  await act(patient,'accepter',1)
  await act(patient,'autoriser',2,{medecin:doctor.person})
  await act(doctor,'examiner',3)
  const offer={note:'Écho identifié',soin:'Séance au salon astral'}
  await assert.rejects(act(doctor,'proposer-soin',4,{...offer,honoraires:'-3'}),{code:'honoraires'})
  await act(doctor,'proposer-soin',4,{...offer,honoraires:'3'})
  await assert.rejects(act(patient,'consentir-soin',5,{montant:'2'}),{code:'devis'})
  if(cancel){
   await act(patient,'retirer',5)
   assert.deepEqual(await balance(),[before,earned])
   continue
  }
  const pay=()=>act(patient,'consentir-soin',5,{montant:'3'})
  await pay()
  await assert.rejects(pay(),{code:'version'})
  assert.deepEqual(await balance(),[before-3,earned+3])
  assert.ok((await healthDesk(pool(),patient))?.cases.find(c=>c.id===id)?.treated_at)
 }
})
test('Bulletins · publication uniquement par la Régie sur des mondes publics',async()=>{
 assert.equal(suggestion('désert de dunes'),'Désert')
 assert.equal(suggestion('forêt et marais'),'')
 const [world]=await surveyList(pool())
 assert.ok(world)
 const report={operation:'expertise',monde:world.id,milieu:'Glaces',indice:'3',version:'0'}
 const publish=(a:typeof f.staff,extra:Fields={})=>transaction(db=>healthAction(db,a,{...report,...extra}))
 await assert.rejects(publish(f.member))
 await assert.rejects(publish(f.staff,{monde:'absent'}),{code:'monde'})
 await assert.rejects(publish(f.staff,{indice:'7'}),{code:'profil'})
 await publish(f.staff)
 await assert.rejects(publish(f.staff),{code:'version'})
 assert.equal((await bulletin(pool(),world.id))?.percent,5)
 await publish(f.staff,{version:'1',indice:'2'})
 assert.equal((await bulletin(pool(),world.id))?.percent,2)
})

test('Grand Grimoire · achat personnel, prescription réservée, consentement et consommation unique',async()=>{
 process.env.OUTRECIEL_COMPTOIRS_V60='1'
 const h=(actor:typeof f.member,operation:string,extra:Fields)=>transaction(db=>healthAction(db,actor,{operation,...extra}))
 const c=formulas[0],remede=c.cure,reference=randomUUID()
 assert.equal(formulas.length,30)
 const offer={remede,prix:'2',stock:'1',version:'0'}
 await assert.rejects(h(f.member,'stock-remede',offer))
 await h(f.staff,'stock-remede',offer)
 const buyer=f.member.person
 await transaction(db=>post(db,{id:'recette/remede',cycle:1,kind:'dotation',label:'Bourse de recette',detail:{}},[{asset:'C',units:5,from:'source:recette',to:personalAccount(buyer)}]))
 const before=await available(pool(),personalAccount(buyer),'C')
 const buy=(prix:string)=>transaction(db=>comptoirAction(db,f.member,{operation:'acheter-remede',reference,remede,prix,version:'1',confirmation:'oui'}))
 await assert.rejects(buy('1'),{code:'version'})
 await buy('2');await buy('2')
 assert.equal(await available(pool(),personalAccount(buyer),'C'),before-2)
 assert.equal((await bag(pool(),buyer)).length,1)
 const model=randomUUID(),id=randomUUID()
 await h(f.staff,'brouillon',{id:model,edition:'1',nom:c.label,symptome:c.symptom,gravite:c.severity,heures:'12',jeu:c.constraint_text,adaptation:c.adjustment,cause:c.finding,issue:c.remedy})
 await h(f.staff,'publier-modèle',{id:model,edition:'1'})
 await h(f.staff,'proposer',{id,patient:buyer,modele:model+'/1'})
 await h(f.member,'accepter',{id,version:'1'})
 await h(f.member,'autoriser',{id,version:'2',medecin:f.officer.person})
 await h(f.officer,'examiner',{id,version:'3'})
 const rx={id,version:'4',note:'Consultation du Collège',soin:remede,reserve:'patient'}
 await assert.rejects(h(f.member,'proposer-soin',rx))
 await h(f.officer,'proposer-soin',rx)
 assert.equal((await bag(pool(),buyer))[0].held,true)
 await assert.rejects(h(f.member,'consentir-soin',{id,version:'5'}),{code:'remède'})
 await h(f.member,'consentir-soin',{id,version:'5',dose:reference})
 assert.equal((await bag(pool(),buyer)).length,0)
 assert.equal(await available(pool(),personalAccount(buyer),'C'),before-2)
})
test('Collège · médecin assermenté, mandat confirmé et mission locale',async()=>{
 const act=(a:typeof f.member,op:string,fields:Fields={})=>transaction(db=>healthAction(db,a,{operation:'college-'+op,cycle:'1',...fields}))
 const candidat=f.officer.person
 await assert.rejects(act(f.member,'serment'),{code:'médecin'})
 await act(f.officer,'serment')
 await act(f.officer,'voter',{candidat})
 await assert.rejects(act(f.member,'confirmer',{candidat}))
 await act(f.staff,'confirmer',{candidat})
 assert.equal((await council(pool(),1)).leader?.id,candidat)
 await assert.rejects(act(f.officer,'voter',{candidat}))
 const world=(await surveyList(pool())).find(w=>!w.current)!
 const id=randomUUID(),request={id,monde:world.id,milieu:'Glaces',indice:'2',observations:'Relevé de la banquise orbitale.'}
 await assert.rejects(act(f.officer,'rapport',request),{code:'mission'})
 await pool().query('INSERT INTO civil_locations(person,initial_world,world) VALUES($1,$2,$2)',[candidat,world.id])
 await act(f.officer,'rapport',request)
 await assert.rejects(act(f.officer,'approuver',{id}))
 await act(f.staff,'approuver',{id})
 await assert.rejects(act(f.staff,'approuver',{id}))
 assert.equal((await bulletin(pool(),world.id))?.grade,2)
})

test('Officine · seul un médecin prépare et une référence ne consomme qu’une unité',async()=>{
 process.env.OUTRECIEL_COMPTOIRS_V60='1'
 await transaction(db=>comptoirAction(db,f.staff,{operation:'importer',confirmation:'oui'}))
 const formula=formulas[0],objet=randomUUID(),id=randomUUID(),personnage=f.officer.person
 await transaction(db=>possessionAction(db,f.staff,{operation:'attribuer',objet,modele:formula.model,version:'1',personnage,quantite:'2',provenance:'Lot du Collège',condition:'Intact',identifie:'oui'}))
 const make=(a:typeof f.member,remede:string)=>transaction(db=>healthAction(db,a,{operation:'college-preparer',id,objet,remede}))
 await assert.rejects(make(f.member,formula.cure),{code:'médecin'})
 await assert.rejects(make(f.officer,formulas[1].cure),{code:'composant'})
 await make(f.officer,formula.cure)
 await assert.rejects(make(f.officer,formula.cure),{code:'version'})
 assert.equal((await one(pool(),'SELECT quantity FROM possessions WHERE id=$1',[objet]))?.quantity,1)
 assert.equal((await bag(pool(),personnage)).filter(d=>d.source_item===objet).length,1)
})

test('Veille · contrôle des autorisations, fret, passe, levée et unicité des visites',async()=>{
 const {worldCheck,closedFreight,exposure}=await import('../lib/college-watch')
 const [w]=await surveyList(pool())
 const id=randomUUID(), base={cycle:'1',id,portee:'totale',cible:w.id,heures:'4',motif:'Exercice de la Régie'}
 const act=(op:string,more:Fields={})=>transaction(db=>healthAction(db,f.staff,{...base,operation:'veille-'+op,...more}))
 await assert.rejects(transaction(db=>healthAction(db,f.member,{...base,operation:'veille-ordonner'})))
 await assert.rejects(act('ordonner',{heures:'49'}),{code:'durée'})
 await act('ordonner')
 await assert.rejects(worldCheck(pool(),1,f.member.person,[w.id]),{code:'quarantaine'})
 assert.ok(await closedFreight(pool(),1,w.id,w.id))
 await act('passe',{personne:f.member.person})
 await worldCheck(pool(),1,f.member.person,[w.id])
 await act('lever')
 assert.equal(await closedFreight(pool(),1,w.id,w.id),false)
 await act('profils')
 await act('mode',{actif:'oui'})
 await transaction(async db=>{
  await db.query("UPDATE people SET active_at=now()-interval '10 days' WHERE id=$1",[f.member.person])
  await exposure(db,f.member.person,w.id)
  await exposure(db,f.member.person,w.id)
 })
 assert.equal((await one(pool(),'SELECT count(*)::int n FROM college_visits WHERE person=$1',[f.member.person]))?.n,1)
})

test('Secours · mandat, capacité, retrait, présence et transfert unique au médecin',async()=>{
 const {reliefList}=await import('../lib/relief')
 const [w,other]=await surveyList(pool())
 const owner=f.member.person,doctor=f.officer.person,remede=formulas[0].cure,id=randomUUID(),dose=randomUUID(),extra=randomUUID()
 const act=(a:typeof f.member,op:string,fields:Fields={})=>transaction(db=>healthAction(db,a,{operation:'secours-'+op,id,dose,cycle:'1',monde:w.id,remede,quantite:'1',medecin:doctor,accord:'oui',...fields}))
 await pool().query('INSERT INTO college_doses(id,owner,cure,paid) VALUES($1,$2,$3,2),($4,$2,$3,2)',[dose,owner,remede,extra])
 await assert.rejects(act(f.member,'ouvrir'))
 await act(f.officer,'ouvrir')
 await assert.rejects(act(f.staff,'ouvrir',{id:randomUUID()}),{code:'appel'})
 await act(f.member,'sceller')
 assert.ok((await bag(pool(),owner)).find(x=>x.id===dose)?.held)
 await assert.rejects(act(f.member,'sceller',{dose:extra}),{code:'besoin'})
 await act(f.member,'retirer')
 await act(f.member,'sceller')
 for(const [person,world] of [[owner,other.id],[doctor,w.id]])await pool().query('INSERT INTO civil_locations(person,initial_world,world) VALUES($1,$2,$2) ON CONFLICT(person) DO UPDATE SET world=excluded.world',[person,world])
 await assert.rejects(act(f.member,'livrer'),{code:'présence'})
 await pool().query('UPDATE civil_locations SET world=$2 WHERE person=$1',[owner,w.id])
 await assert.rejects(act(f.member,'livrer',{accord:'non'}),{code:'accord'})
 await act(f.member,'livrer')
 await assert.rejects(act(f.member,'livrer'),{code:'appel'})
 assert.ok((await bag(pool(),doctor)).find(x=>x.id===dose)?.donated)
 assert.equal((await reliefList(pool(),1)).length,0)
 const second=randomUUID()
 await act(f.staff,'ouvrir',{id:second})
 await act(f.member,'sceller',{id:second,dose:extra})
 await act(f.staff,'clore',{id:second})
 assert.equal((await bag(pool(),owner)).find(x=>x.id===extra)?.held,false)
})

test('Convoi de Maison · soutien, volontariat, escorte, reçu et médaille uniques',async()=>{
 const {amber}=await import('./campagne-terrestre')
 const {houseAccount}=await import('../lib/economy-ledger')
 const {reliefPatrols}=await import('../lib/relief-support')
 const [w]=await surveyList(pool())
 const owner=f.member.person,doctor=f.officer.person,remede=formulas[0].cure,id=randomUUID(),dose=randomUUID()
 const act=(a:typeof f.member,op:string,fields:Fields={})=>transaction(db=>healthAction(db,a,{operation:'secours-'+op,id,dose,cycle:'1',monde:w.id,remede,quantite:'1',medecin:doctor,personne:owner,accord:'oui',prix:'2',...fields}))
 await pool().query('INSERT INTO college_doses(id,owner,cure,paid) VALUES($1,$2,$3,2)',[dose,owner,remede])
 await act(f.staff,'ouvrir')
 await assert.rejects(act(f.member,'maison-soutenir'),{code:'mandat'})
 await assert.rejects(act(f.lord,'maison-soutenir',{personne:f.other.person}),{code:'responsable'})
 await act(f.lord,'maison-soutenir')
 await act(f.other,'maison-soutenir',{personne:f.other.person})
 await act(f.other,'maison-escorter')
 await assert.rejects(act(f.member,'maison-volontaire'),{code:'médecin'})
 await act(f.officer,'maison-volontaire')
 await act(f.member,'sceller')
 await transaction(async db=>{
  await db.query(`CREATE TEMP TABLE war_groups ON COMMIT DROP AS SELECT 'escorte' AS id,'essai-opale' AS house,true AS orbital,'meros' AS orbit;
   CREATE TEMP TABLE war_units ON COMMIT DROP AS SELECT 'escorte' AS army,NULL::int AS retired;
   CREATE TEMP TABLE individual_cycle_modules ON COMMIT DROP AS SELECT 1 AS cycle,'orbite' AS module;
   CREATE TEMP TABLE college_orders(cycle int,fleet text,released timestamptz,expires timestamptz) ON COMMIT DROP`)
  const covered=await reliefPatrols(db,owner,1)
  assert.ok(covered(w.id,['meros']))
  assert.equal(covered(w.id,['ailleurs']),false)
  assert.equal(covered('autre',['meros']),false)
  assert.equal((await reliefPatrols(db,doctor,1))(w.id,['meros']),false)
  await db.query("INSERT INTO college_orders VALUES(1,'escorte',NULL,now()+interval '1 hour')")
  assert.equal((await reliefPatrols(db,owner,1))(w.id,['meros']),false)
 })
 await act(f.member,'livrer')
 await assert.rejects(act(f.other,'maison-rembourser'),{code:'reçu'})
 await assert.rejects(act(f.lord,'maison-rembourser',{prix:'3'}),{code:'reçu'})
 await transaction(db=>post(db,{id:'secours/test',cycle:1,kind:'dotation',label:'Essai',detail:{}},[{asset:'C',units:3,from:'source:recette',to:houseAccount(amber)}]))
 const before=await available(pool(),houseAccount(amber),'C')
 await act(f.lord,'maison-rembourser')
 await assert.rejects(act(f.lord,'maison-rembourser'),{code:'reçu'})
 assert.equal(await available(pool(),houseAccount(amber),'C'),before-2)
 await assert.rejects(act(f.lord,'maison-decorer'))
 await act(f.staff,'maison-decorer')
 await assert.rejects(act(f.staff,'maison-decorer'),{code:'distinction'})
})
