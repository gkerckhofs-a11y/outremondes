import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { auraBalance, awardAura } from '../lib/aura'
import { one, pool, transaction, type Fields } from '../lib/db'
import { checkBooks } from '../lib/economy-ledger'
import { configureIndividualModule } from '../lib/individual-modules'
import { activityPoints } from '../lib/individual-pa'
import { possessionAction } from '../lib/possessions'
import { workshopAction } from '../lib/workshops'
import { reserveSlot } from '../lib/professional'
import { landFixture, publishStep } from './campagne-terrestre'
import { migrate } from '../lib/setup'
import { closeTestPool, startCluster } from './cluster'

let cluster:Awaited<ReturnType<typeof startCluster>>
let f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
  f=await landFixture()
  await transaction(async db=>{
    for(const module of ['possessions','ateliers'] as const)
      await configureIndividualModule(db,f.staff,{module,actif:'oui'})
  })
  await publishStep(f.staff,1,'ouvrir')
  await pool().query("UPDATE people SET profession='INGENIEUR_ARTISAN' WHERE id=$1",[f.lord.person])
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  await transaction(db=>awardAura(db,f.lord.person,5,'atelier/'+f.lord.person,'Ouverture de recette'))
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})

async function model(name:string,category:string) {
  const modele=randomUUID()
  await transaction(async db=>{
    await possessionAction(db,f.staff,{operation:'créer-modèle',modele,nom:name,categorie:category,
      description:'Objet de la campagne fictive',rarete:'Commune',empilable:'oui',legalite:'licite',cessible:'oui'})
    await possessionAction(db,f.staff,{operation:'publier-modèle',modele,version:'1',revision:'1'})
  })
  return modele
}

test('La fabrication ordinaire sous Aura conserve métier, composants et une action par cycle sans débiter I ou PA',async()=>{
  const component=await model('Cristal de recette','composant-mineral')
  const result=await model('Chevalière de recette','prestige')
  const lot=randomUUID(),recipe=randomUUID()
  await transaction(db=>possessionAction(db,f.staff,{operation:'attribuer',objet:lot,modele:component,
    version:'1',personnage:f.lord.person,quantite:'5',provenance:'Réserve de recette',condition:'Intact',identifie:'oui'}))
  await transaction(db=>workshopAction(db,f.staff,{operation:'publier',id:recipe,edition:'1',discipline:'artisanat',
    portee:'privée',nom:'Gravure de recette',resultat:result+'/1',matiere1:component+'/1',quantite1:'2'}))
  await transaction(db=>workshopAction(db,f.staff,{operation:'enseigner',personne:f.lord.person,
    recette:recipe,edition:'1',source:'Transmission du maître'}))
  const act=(operation:string,id:string)=>transaction(db=>workshopAction(db,f.lord,
    {operation,id,recette:recipe,edition:'1',cycle:'1'} as Fields))
  const cancelled=randomUUID()
  await act('préparer',cancelled)
  assert.equal((await one(pool(),'SELECT pa_cost,state FROM pro_slots WHERE ref=$1',[cancelled]))?.pa_cost,null)
  await act('annuler',cancelled)
  const completed=randomUUID()
  await act('préparer',completed)
  await act('achever',completed)
  assert.equal((await one(pool(),'SELECT quantity FROM possessions WHERE id=$1',[lot]))?.quantity,3)
  assert.equal((await one(pool(),'SELECT creator FROM possessions WHERE id=$1',[completed]))?.creator,f.lord.person)
  await assert.rejects(act('préparer',randomUUID()),{code:'créneau'})
  assert.equal(await activityPoints(pool(),1,f.lord.person),null)
  assert.equal(await one(pool(),'SELECT 1 FROM individual_pa_events LIMIT 1'),undefined)
  assert.equal((await auraBalance(pool(),f.lord,f.lord.person))?.total,5)
  await checkBooks(pool(),1)
})

test('Un acte professionnel mécanique non classifié ne bénéficie pas du créneau gratuit de l’atelier',async()=>{
  await assert.rejects(transaction(db=>reserveSlot(db,1,[f.lord.person],'recherche',randomUUID())),
    {code:'aura_politique'})
  assert.equal(await one(pool(),"SELECT 1 FROM pro_slots WHERE person=$1 AND kind='recherche' LIMIT 1",[f.lord.person]),undefined)
})
