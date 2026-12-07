import { digest, token } from '../lib/auth'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { GET as media } from '../app/media/[id]/route'
import { chartedWorlds, publicWorlds } from '../lib/atlas'
import { commissionDesk, formationCommission, publishedFormationImages } from '../lib/formation-commissions'
import { formationArt } from '../lib/formation-art'
import { pool, one, transaction, type Actor, type Fields } from '../lib/db'
import { migrate } from '../lib/setup'
import { warTable } from '../lib/war-table'
import { configureIndividualModule } from '../lib/individual-modules'
import { closeTestPool,startCluster } from './cluster'
import { amber, landFixture, opal, publishStep } from './campagne-terrestre'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url,APP_URL:'http://127.0.0.1:3000'})
  await migrate();f=await landFixture()
  await transaction(async db=>{
    await configureIndividualModule(db,f.staff,{module:'orbite',actif:'oui'})
    await db.query('UPDATE houses SET listed=true WHERE id=ANY($1)',[[amber,opal]])
    await db.query("UPDATE people SET profession='MENESTREL_ARTISTE',published=true WHERE id=$1",[f.other.person])
    await db.query("INSERT INTO war_sites(fief,source) VALUES('ronce','Essai de portrait')")
  })
  await publishStep(f.staff,1,'ouvrir')
  await pool().query("INSERT INTO war_groups(id,house,place,depot,display_name) VALUES('art-sol',$1,'ronce','ronce','Les Veilleurs')",[amber])
  await pool().query("INSERT INTO war_groups(id,house,depot,display_name,orbit,orbital) VALUES('art-ciel',$1,'ronce','Les Orpailleurs','meros',true)",[amber])
  await pool().query("INSERT INTO war_units(id,army,born,source) VALUES('art-u-sol','art-sol',1,'ill-sol'),('art-u-ciel','art-ciel',1,'ill-ciel')")
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
const act=(a:Actor,f:Fields,decode?:()=>Promise<Buffer>)=>transaction(db=>formationCommission(db,a,f,decode))
const readPublic=(id:string)=>media(new NextRequest('http://127.0.0.1/media/'+id),{params:Promise.resolve({id})})
test('Chaque planète connue a une notice commune à la carte et à l’Atlas. Les signaux gardent leur anonymat.',async()=>{
  const db=pool(),atlas=await chartedWorlds(db),board=await warTable(db,null)
  assert.equal(atlas.length,121)
  assert.equal((await publicWorlds(db,'acc-aulneve')).length,0)
  assert.equal((await chartedWorlds(db,'acc-prevaine')).length,0)
  for(const w of atlas){
    const target=board.worlds.find(t=>t.id===w.id)
    assert.deepEqual(target?.sheet,w.sheet)
    assert.equal(w.sheet.href,'/atlas/'+w.id)
    assert.equal(w.sheet.landscape,'/planche/paysage/'+w.id)
    assert.ok(w.sheet.resources && w.sheet.production)
  }
  assert.ok(board.worlds.filter(w=>w.state==='inexplorée').every(w=>!w.sheet))
  assert.match(atlas.find(w=>w.id==='nacrel')!.sheet.resources,/Gisements attestés de Nacre noire/)
  assert.match(atlas.find(w=>w.id==='acc-aulneve')!.sheet.production,/6 vivres/)
})
test('Commande nominative et commande ouverte, dépôt privé, validation, publication et retour aux deux images par défaut',async()=>{
  const bytes=Buffer.from('image-de-recette')
  for(const [kind,group] of [['legion','art-sol'],['flotte','art-ciel']] as const){
    const id=randomUUID(),db=pool()
    assert.ok(formationArt[kind].src && !(await publishedFormationImages(db,[group])).size)
    const request={id,formation:group,demande:'Peindre notre bannière en campagne.',operation:'commander',artiste:kind==='legion'?f.other.person:''}
    await assert.rejects(act(f.other,request),{code:'maison'})
    await act(f.member,request);await act(f.member,request)
    await assert.rejects(act(f.member,{...request,id:randomUUID()}),{code:'commande'})
    assert.ok((await commissionDesk(db,f.other))?.orders.some(o=>o.id===id))
    if(kind==='flotte') await act(f.other,{operation:'prendre',id})
    const proposal={operation:'proposer',id,description:'Une bannière rouge au-dessus de la formation.',accord:'oui'}
    await assert.rejects(act(f.member,proposal,async()=>bytes),{code:'artiste'})
    await assert.rejects(act(f.other,proposal,async()=>{throw Error('Image illisible')}),/Image illisible/)
    await act(f.other,proposal,async()=>bytes)
    await act(f.other,proposal,async()=>{throw Error('Double dépôt')})
    const image=(await one(db,'SELECT image FROM war_illustrations WHERE id=$1',[id]))!.image
    assert.equal((await readPublic(image)).status,404)
    await assert.rejects(act(f.other,{operation:'publier',id}),{code:'maison'})
    await act(f.member,{operation:'publier',id});await act(f.member,{operation:'publier',id})
    const visual=(await publishedFormationImages(db,[group])).get(group)!
    assert.equal(visual.signature,'Lord Nadir');assert.equal(visual.src,'/media/'+image)
    assert.equal((await readPublic(image)).status,404)
    const raw=token()
    await db.query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,false,now()+interval '10 minutes')",[digest(raw),f.lord.id])
    const memberImage=await media(new NextRequest('http://127.0.0.1/media/'+image,{headers:{cookie:'om_session='+raw}}),{params:Promise.resolve({id:image})})
    assert.equal(memberImage.status,200)
    const board=await warTable(db,null)
    assert.deepEqual(kind==='legion'?board.worlds.find(w=>w.id==='ronce')?.counter?.picture:board.orbitalZones.find(z=>z.system==='Meros')?.fleet?.picture,visual)
    await act(f.member,{operation:'retirer',id})
    assert.equal((await readPublic(image)).status,404)
    assert.equal((await publishedFormationImages(db,[group])).size,0)
  }
})
