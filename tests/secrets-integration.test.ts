import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pool,one,transaction,type Fields} from '../lib/db'
import {migrate} from '../lib/setup'
import {configureIndividualModule,snapshotIndividualModules} from '../lib/individual-modules'
import {available,personalAccount,post} from '../lib/economy-ledger'
import {secretStorefront,secretsAction,secretsDesk,secretsOfficeDesk} from '../lib/secrets'
import {researchDesk} from '../lib/secrets-social'
import {possessionForOwner,reservePossession,transferPossession} from '../lib/possessions'
import {prepareAtlasVisibility} from '../scripts/audit-atlas-v51'
import {makeFixtureActor,type FixtureActor} from './campagne-terrestre'
import {startCluster,closeTestPool} from './cluster'
test('Secrets : import privé, achats, copie, cercle, localisation et préflight en PostgreSQL isolé',async()=>{
 const instance=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:instance.url,OUTRECIEL_SECRETS_V61:'1',OUTRECIEL_COMPTOIRS_V60:'1',OUTRECIEL_V51_LEGAL:'0',OUTRECIEL_NEXUS_V1:'0'})
 const db=pool()
 try{
  await migrate();await prepareAtlasVisibility()
  const a=await makeFixtureActor('varkhan','Collectionneur de recette'),b=await makeFixtureActor('varkhan','Acheteur de recette',['CARTOGRAPHIE']),c=await makeFixtureActor('varkhan','Tiers de recette'),staff=await makeFixtureActor('varkhan','Régie des secrets')
  staff.elevated=true
  await transaction(async t=>{
   await t.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[staff.id])
   await t.query("UPDATE people SET profession='EXPLORATEUR' WHERE id=$1",[b.person])
   await t.query("INSERT INTO eco_cycles(number,state,starts,ends) VALUES(1,'ouvert',now()-interval '1 hour',now()+interval '14 days')")
   await configureIndividualModule(t,staff,{module:'possessions',actif:'oui'});await snapshotIndividualModules(t,1)
   for(const p of [a,b,c])await post(t,{id:'secrets-recette/'+p.person,cycle:1,kind:'dotation',label:'Dotation de recette',detail:{}},[{asset:'C',units:20,from:'source:recette',to:personalAccount(p.person)}])
  })
  const run=(who:FixtureActor,f:Fields,reference=randomUUID())=>transaction(t=>secretsAction(t,who,{...f,reference}))
  const hidden=await one(db,"SELECT id FROM fiefs WHERE NOT atlas_visible_v51(id) ORDER BY id LIMIT 1")
  assert.ok(hidden)
  const code={sector:'ZZ11',bearing:'ZZ22',resonance:'ZZ33',orbit:'09'}
  const shop=(ref:string)=>({ref,name:'Échoppe de recette '+ref,proprietor:'PNJ',location:'Solance',specialty:'Curiosités de recette',biography:'Fixture fictive',motto:'Recette'})
  const json=JSON.stringify({schema:'outreciel-secrets-v61',destinations:[{ref:'test-world',world:hidden.id,...code,reserve:false}],
   shops:[shop('a'),shop('b')],indices:[{ref:'test-clue',title:'Inscription de recette',body:'TEXTE-PRIVE-RECETTE',fallback:'Copie de recette'}],
   mysteries:[{ref:'test-mystery',destination:'test-world',title:'Mystère fictif',family:'astronomie',difficulty:'accessible',solution:'SOLUTION-PRIVEE-RECETTE',links:'Marque de recette',adventure:'Aventure de recette',indices:[{ref:'test-clue'}]}],
   objects:[{ref:'test-object',name:'Curiosité fictive de recette',description:'Objet d’essai',cap:3,indices:[{ref:'test-clue'}]}],
   arrivals:[{ref:'test-arrival',title:'Arrivage de recette',lots:[{shop:'a',object:'test-object',quantity:1,price:4},{shop:'b',object:'test-object',quantity:1,price:4}]}]})
  await assert.rejects(run(a,{operation:'importer',dossier:json}),/mandat/)
  await run(staff,{operation:'importer',dossier:json})
  const office=await secretsOfficeDesk(db,staff),dest=office.destinations[0],m=office.mysteries[0],o=office.objects[0],arrival=office.arrivals[0]
  assert.equal((await secretsDesk(db,a)).offers.length,0)
  await assert.rejects(run(staff,{operation:'liberer-arrivage',arrivage:arrival.id}),/Validez/)
  await run(staff,{operation:'valider-mystere',mystere:m.id,preuves:'oui'})
  await run(staff,{operation:'valider-objet',modele:o.model})
  await run(staff,{operation:'activer-destination',destination:dest.id,preuves:'oui'})
  await run(staff,{operation:'liberer-arrivage',arrivage:arrival.id})
  const desk=await secretsDesk(db,a)
  assert.equal(desk.offers.length,2)
  assert.deepEqual(await secretStorefront(db,a),{shops:desk.shops,offers:desk.offers})
  process.env.OUTRECIEL_SECRETS_V61='0'
  assert.equal(await secretStorefront(db,a),null)
  process.env.OUTRECIEL_SECRETS_V61='1'
  assert.ok(!JSON.stringify(desk).includes('TEXTE-PRIVE-RECETTE')&&!JSON.stringify(desk).includes('ZZ33')&&!JSON.stringify(desk).includes('test-object'))
  await assert.rejects(run(a,{operation:'acheter',lot:desk.offers[0].id,prix:'5',confirmation:'oui'}),/prix/)
  await db.query("INSERT INTO comptoir_addresses(shop,world) VALUES($1,'ronce')",[desk.offers[0].shop])
  assert.match((await secretStorefront(db,a))!.shops.find(s=>s.id===desk.offers[0].shop)!.location,/^Ronce · Meros$/)
  assert.ok(!(await secretStorefront(db,a))?.offers.some(o=>o.id===desk.offers[0].id))
  await assert.rejects(run(a,{operation:'acheter',lot:desk.offers[0].id,prix:'4',confirmation:'oui'}),{code:'commerce-distance'})
  await db.query('DELETE FROM comptoir_addresses WHERE shop=$1',[desk.offers[0].shop])
  const buy={operation:'acheter',lot:desk.offers[0].id,prix:'4',confirmation:'oui'},receipt=randomUUID()
  await run(a,buy,receipt);await run(a,buy,receipt)
  assert.equal(await available(db,personalAccount(a.person),'C'),16)
  await assert.rejects(run(a,{...buy,lot:desk.offers[1].id}),/déjà acquis/)
  const after=await secretsDesk(db,a),i=after.items[0]
  assert.equal(i.body,'TEXTE-PRIVE-RECETTE')
  const front=await secretStorefront(db,a)
  assert.equal(front?.offers.length,1)
  assert.ok(front?.offers[0].acquired)
  assert.ok(!JSON.stringify(front).includes('TEXTE-PRIVE-RECETTE'))
  await assert.rejects(run(c,{operation:'transcrire',objet:i.item,indice:i.clue,version:String(i.version)}),/accessible/)
  await run(a,{operation:'transcrire',objet:i.item,indice:i.clue,version:String(i.version)})
  const note=(await secretsDesk(db,a)).notes[0]
  const move=randomUUID()
  await transaction(async t=>{await reservePossession(t,{ref:move,item:i.item,owner:a.person,quantity:1});await transferPossession(t,{ref:move,item:i.item,owner:a.person,quantity:1,recipient:b.person})})
  assert.equal((await secretsDesk(db,a)).items.length,0);assert.equal((await secretsDesk(db,a)).notes[0].body,'TEXTE-PRIVE-RECETTE')
  assert.equal((await secretsDesk(db,b)).items[0].body,'TEXTE-PRIVE-RECETTE')
  const offer=randomUUID()
  await run(a,{operation:'document-proposer',note:note.id,personnage:c.person,prix:'3',confirmation:'oui'},offer)
  assert.ok(!JSON.stringify(await researchDesk(db,c)).includes('TEXTE-PRIVE-RECETTE'))
  await assert.rejects(run(b,{operation:'document-accepter',offre:offer,prix:'3',confirmation:'oui'}),/Confirmez/)
  await run(c,{operation:'document-accepter',offre:offer,prix:'3',confirmation:'oui'})
  assert.equal((await secretsDesk(db,c)).notes[0].body,'TEXTE-PRIVE-RECETTE')
  assert.equal(await available(db,personalAccount(a.person),'C'),19);assert.equal(await available(db,personalAccount(c.person),'C'),17)
  const circle=randomUUID()
  await run(a,{operation:'cercle-creer',nom:'Cercle de recette'},circle)
  await run(a,{operation:'cercle-partager',cercle:circle,note:note.id,confirmation:'oui'})
  await run(a,{operation:'cercle-inviter',cercle:circle,personnage:b.person})
  assert.equal((await researchDesk(db,b)).documents.length,0)
  await run(b,{operation:'cercle-accepter',cercle:circle})
  const shared=(await researchDesk(db,b)).documents[0];assert.equal(shared.body,'TEXTE-PRIVE-RECETTE')
  await run(b,{operation:'cercle-copier',cercle:circle,document:shared.id})
  await run(b,{operation:'cercle-quitter',cercle:circle})
  assert.equal((await researchDesk(db,b)).documents.length,0);assert.equal((await secretsDesk(db,b)).notes[0].body,'TEXTE-PRIVE-RECETTE')
  const search={operation:'localiser',secteur:code.sector,relevement:code.bearing,resonance:code.resonance,orbite:code.orbit}
  assert.match(await run(a,{...search,orbite:'08'}),/Aucune concordance/)
  assert.match(await run(a,search),/confirmée/)
  assert.match(await run(b,search),/confirmée/)
  assert.equal((await secretsDesk(db,a)).locations.length,1);assert.equal((await secretsDesk(db,b)).locations.length,1)
  assert.equal((await secretsDesk(db,c)).locations.length,0)
  const loc=(await secretsDesk(db,a)).locations[0],request=randomUUID()
  await assert.rejects(run(c,{operation:'expedition-inviter',localisation:loc.id,explorateur:b.person,confirmation:'oui'}),/Localisation/)
  await run(a,{operation:'expedition-inviter',localisation:loc.id,explorateur:b.person,confirmation:'oui'},request)
  assert.equal((await researchDesk(db,c)).requests.length,0)
  await run(b,{operation:'expedition-accepter',demande:request})
  await run(staff,{operation:'expedition-preparer',demande:request,titre:'Piste de recette',indice:'Brief privé de recette',degre1:'Premier relevé',degre2:'Deuxième relevé',degre3:'Troisième relevé',preuves:'oui'})
  const prepared=await one(db,'SELECT lead,state FROM secrets_expedition_requests WHERE id=$1',[request])
  assert.equal(prepared?.state,'prepared')
  assert.ok(await one(db,'SELECT 1 FROM pro_lead_readers WHERE lead=$1 AND person=$2',[prepared?.lead,b.person]))
  for(let n=0;n<10;n++)await run(a,{...search,orbite:'08'})
  assert.match(await run(a,search),/recalibrer/)
  assert.equal(await available(db,personalAccount(a.person),'C'),19)
  await run(staff,{operation:'attribuer-reserve',modele:o.model,personnage:c.person,motif:'Attribution de recette'})
  await assert.rejects(run(staff,{operation:'attribuer-reserve',modele:o.model,personnage:c.person,motif:'Dépassement'}),/Réserve/)
  assert.equal((await secretsOfficeDesk(db,staff)).dispersion.length,2)
  assert.equal((await one(db,'SELECT count(*)::int n FROM secrets_localizations'))?.n,2)
  assert.equal((await one(db,'SELECT count(*)::int n FROM collective_discoveries_v51'))?.n,0)
  assert.equal((await one(db,'SELECT atlas_visible_v51($1) visible',[hidden.id]))?.visible,false)
 }finally{await closeTestPool(db);await instance.stop()}
})
