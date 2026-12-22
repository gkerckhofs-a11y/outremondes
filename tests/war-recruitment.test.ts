import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {one,pool,transaction} from '../lib/db'
import pg from 'pg'
import {readFile} from 'node:fs/promises'
import {migrate,installReferenceWorlds} from '../lib/setup'
import {installWelcome} from '../lib/welcome-catalogue'
import {snapshot,restore} from '../lib/backup'
import {configureIndividualModule} from '../lib/individual-modules'
import {post,houseAccount} from '../lib/economy-ledger'
import {supplyOrProject} from '../lib/economy-orders'
import {publishedFormationImages} from '../lib/formation-commissions'
import {closeTestPool,startCluster} from './cluster'
import {a0,a1,amber,freeze,landFixture,publishStep,warrant} from './campagne-terrestre'

test('Une légion de base, deux renforts ciblés et une flotte personnalisée, du projet au commandement',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  const db=pool()
  try{
    await migrate()
    const {staff,lord,member,officer,deputy}=await landFixture()
    await db.query("UPDATE fiefs SET system_name='Meros' WHERE holder=$1",[amber])
    await transaction(async c=>{
      for(const module of ['orbite','cohortes'])await configureIndividualModule(c,staff,{module,actif:'oui'})
      await post(c,{id:'dotation/recrutement',cycle:null,kind:'essai',label:'Approvisionnement',detail:{}},[
        {asset:'C',units:30,from:'source:essai',to:houseAccount(amber)},
        ...[a0,a1].flatMap(fief=>(['V','A'] as const).map(asset=>({asset,units:10,from:'source:essai',to:houseAccount(amber),fief})))])
    })
    await db.query("INSERT INTO eco_buildings(fief,kind,active_from,source) VALUES($1,'chantier naval',1,'Scénario de recrutement')",[a0])
    await publishStep(staff,1,'ouvrir')
    const order=(fields:Record<string,string>)=>transaction(c=>supplyOrProject(c,lord,fields,async()=>Buffer.from('portrait')))
    const draft={operation:'projet',cycle:'1',fief:a1,id:randomUUID(),modèle:'légion/légion',formation:'creer',nom:'Les Lions',devise:'En avant',histoire:'Fondée à Lilas',officier:officer.id,visuel:'defile'}
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'intendance',$2)",[member.id,amber])
    await assert.rejects(transaction(c=>supplyOrProject(c,member,draft)),{code:'mandat'})
    await assert.rejects(order({...draft,effectif:'2'}),{code:'formation'})
    await assert.rejects(order({...draft,officier:member.id}),{code:'mandat'})
    await assert.rejects(order({...draft,visuel:'import'}),{code:'image'})
    await assert.rejects(order({...draft,visuel:'port'}),{code:'image'})
    await Promise.all([order(draft),order(draft)])
    await assert.rejects(order({...draft,id:randomUUID()}),{code:'formation'})
    const ship={...draft,fief:a0,id:randomUUID(),modèle:'escadre/escadre',nom:'Les Voiles',visuel:'import',accord:'oui',officier:deputy.id}
    await order(ship)
    const advance=async(n:number)=>{
      await freeze(staff,n)
      await publishStep(staff,n,'publier')
      await publishStep(staff,n+1,'ouvrir')
    }
    await advance(1)
    const legion='garde-projet-'+draft.id,fleet='flottille-'+ship.id
    const size=async()=>Number((await one(db,'SELECT count(*) n FROM war_units WHERE army=$1 AND retired IS NULL',[legion]))?.n)
    assert.equal(await size(),1)
    assert.deepEqual(await one(db,'SELECT display_name,description FROM war_groups WHERE id=$1',[legion]),{display_name:'Les Lions',description:'« En avant »\nFondée à Lilas'})
    assert.equal((await one(db,'SELECT display_name FROM war_groups WHERE id=$1',[fleet]))?.display_name,'Les Voiles')
    const pictures=await publishedFormationImages(db,[legion,fleet])
    assert.match(pictures.get(legion)!.src,/defile-imperial/)
    assert.match(pictures.get(fleet)!.src,/^\/media\//)
    const command=(group:string)=>one(db,'SELECT officer FROM war_commands WHERE cycle=2 AND army=$1',[group])
    assert.ok(!await command(legion))
    await db.query("UPDATE accounts SET suspended=true WHERE id=$1",[deputy.id])
    await warrant(staff,amber,2)
    assert.equal((await command(legion))?.officer,officer.id)
    assert.ok(!await command(fleet))
    const extra={...draft,id:randomUUID(),cycle:'2',formation:'renforcer',cible:legion,effectif:'2',nom:'Autre nom'}
    await assert.rejects(order({...extra,cible:fleet}),{code:'formation'})
    await assert.rejects(order({...extra,effectif:'3'}),{code:'créneau'})
    await Promise.all([order(extra),order(extra)])
    await assert.rejects(order({...extra,id:randomUUID(),effectif:'1'}),{code:'créneau'})
    await advance(2)
    assert.equal(await size(),3)
    assert.equal((await one(db,'SELECT display_name FROM war_groups WHERE id=$1',[legion]))?.display_name,'Les Lions')
    assert.deepEqual((await publishedFormationImages(db,[legion])).get(legion),pictures.get(legion))
    const copy=await snapshot(db)
    await cluster.pg.createDatabase('restauration')
    const restored=new pg.Pool({connectionString:cluster.url.replace(/postgres$/,'restauration')})
    try{
      await restored.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
      for(const name of copy.migrations){
        await restored.query(await readFile('migrations/'+name,'utf8'))
        await restored.query('INSERT INTO migrations(name) VALUES($1)',[name])
      }
      await restored.query("INSERT INTO campaign(kind) VALUES('test')")
      await installReferenceWorlds(restored)
      await installWelcome(restored)
      await restore(restored,copy)
      assert.deepEqual(await publishedFormationImages(restored,[legion,fleet]),pictures)
      assert.equal((await one(restored,'SELECT count(*)::int n FROM war_recruitment_units WHERE target=$1',[legion]))?.n,2)
    }finally{await restored.end()}
  }finally{await closeTestPool(db);await cluster.stop()}
})
