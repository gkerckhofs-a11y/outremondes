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
