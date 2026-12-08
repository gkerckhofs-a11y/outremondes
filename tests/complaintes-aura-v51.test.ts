import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { auraBalance, awardAura } from '../lib/aura'
import { decideDeath, requestDeath } from '../lib/aura-death'
import { editWork, publicWorks } from '../lib/community'
import { one, pool, transaction, type Fields } from '../lib/db'
import { migrate } from '../lib/setup'
import { landFixture } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster:Awaited<ReturnType<typeof startCluster>>, f:Awaited<ReturnType<typeof landFixture>>
const terms={aura_version:'V5.1-essai-1',aura_points:'2',aura_accord:'oui'}
const form={choix:'brouillon',catégorie:'Complainte',titre:'La Complainte de recette',texte:'Un texte de recette.',sources:'Création de recette.'}
const edit=(actor:typeof f.lord,fields:Fields)=>transaction(db=>editWork(db,actor,fields))
const balance=(actor:typeof f.lord)=>auraBalance(pool(),actor,actor.person)
const edition=(title:string)=>one(pool(),'SELECT work,version FROM editions WHERE title=$1',[title])
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
  f=await landFixture()
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  await pool().query("INSERT INTO mandates(account,role,scope) VALUES($1,'éditer','arts')",[f.staff.id])
  for (const actor of [f.lord,f.member]) await transaction(db=>awardAura(db,actor.person,6,'recette-complainte/'+actor.person,'Dotation de recette'))
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})

test('La rédaction reste gratuite, la soumission payante exige l’accord et la parution consomme le coût signé une fois',async()=>{
  await assert.rejects(edit(f.lord,{...form,choix:'proposer'}),{code:'aura_consentement'})
  await edit(f.lord,form)
  const initial=(await edition(form.titre))!
  const fields={ouvrage:initial.work,version:String(initial.version)}
  assert.equal((await balance(f.lord))?.total,6)
  assert.equal((await balance(f.lord))?.reserved,0)
  await assert.rejects(edit(f.lord,{...fields,choix:'soumettre',...terms}),{code:'aura-barème'})
  await pool().query("UPDATE aura_action_policies SET enabled=true WHERE code='parution-complainte'")
  await assert.rejects(edit(f.lord,{...fields,choix:'soumettre'}),{code:'aura_consentement'})
  await assert.rejects(edit(f.lord,{...fields,choix:'soumettre',...terms,aura_points:'1'}),{code:'aura_consentement'})
  await edit(f.lord,{...fields,choix:'soumettre',...terms})
  assert.equal((await balance(f.lord))?.reserved,2)
  assert.equal((await balance(f.lord))?.total,6)
  await edit(f.lord,{...fields,choix:'retirer-soumission'})
  assert.equal((await balance(f.lord))?.reserved,0)
  await edit(f.lord,{...fields,choix:'soumettre',...terms})
  await assert.rejects(edit(f.lord,{...fields,choix:'publier'}))
  await pool().query("UPDATE aura_action_policies SET points=3,version='prix suivant' WHERE code='parution-complainte'")
  const attempts=await Promise.allSettled([edit(f.staff,{...fields,choix:'publier'}),edit(f.staff,{...fields,choix:'publier'})])
  assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1)
  assert.equal((await balance(f.lord))?.total,4)
  assert.equal((await balance(f.lord))?.reserved,0)
  assert.equal((await one(pool(),publicWorks+' AND w.id=$1',[initial.work]))?.title,form.titre)
})

test('Une correction ou un décès reconnu libère la réservation en attente',async()=>{
  const title='Relecture en cours'
  await edit(f.member,{...form,titre:title})
  const e=(await edition(title))!
  const fields={ouvrage:e.work,version:String(e.version),aura_accord:'oui',aura_version:'prix suivant',aura_points:'3'}
  await edit(f.member,{...fields,choix:'soumettre'})
  await edit(f.staff,{...fields,choix:'correction',motif:'Le texte demande des précisions.'})
  assert.equal((await balance(f.member))?.reserved,0)
  await edit(f.member,{...form,titre:'Seconde rédaction'})
  const next=(await edition('Seconde rédaction'))!
  const submitted={...fields,ouvrage:next.work,version:String(next.version)}
  await edit(f.member,{...submitted,choix:'soumettre'})
  const request=await transaction(db=>requestDeath(db,f.member,f.member.person,'Départ de recette','oui'))
  await transaction(db=>decideDeath(db,f.staff,request,'recognized','Décès reconnu dans la recette'))
  await assert.rejects(edit(f.staff,{...submitted,choix:'publier'}),{code:'aura_réservation'})
  assert.equal(await one(pool(),publicWorks+' AND w.id=$1',[next.work]),undefined)
})
