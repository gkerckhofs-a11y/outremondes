import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { auraBalance } from '../lib/aura'
import { decideDeath, requestDeath } from '../lib/aura-death'
import { auraOffice } from '../lib/aura-office'
import { one, pool, transaction } from '../lib/db'
import { supplyOrProject } from '../lib/economy-orders'
import { migrate } from '../lib/setup'
import { a0, amber, appoint, freeze, order, publishStep, simulate, warrant } from './campagne-terrestre'
import { greffe, play, professionFixture } from './campagne-professions'
import { closeTestPool, startCluster } from './cluster'

test('Primes de fonction · actes vérifiés, plafond, maintien de la confidentialité et aucun versement posthume', async () => {
  const cluster = await startCluster()
  Object.assign(process.env, { DATABASE_URL:cluster.url, CAMPAIGN_KIND:'test', OUTRECIEL_V51_SOUFFLE:'1' })
  try {
    await migrate()
    const f = await professionFixture()
    await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
    const points = (p: typeof f.lord) => auraBalance(pool(),p,p.person)
    const aid = (n: number, matière: string) => transaction(db => supplyOrProject(db,f.lord,{
      id:randomUUID(), operation:'secours', cycle:String(n), fief:a0, matière, quantité:'1',
    }))
    await aid(1,'V')
    assert.equal(await one(pool(),'SELECT 1 FROM official_duty_facts_v51'),undefined)
    await pool().query("UPDATE aura_action_policies SET enabled=true WHERE code IN ('fonction-officielle','direction-officielle')")
    await aid(1,'V')
    await aid(1,'A')
    await warrant(f.staff,amber,1)
    await appoint(f.lord,f.officer,f.deputy)
    await order(f.deputy,{ operation:'brouillon', ordre:'défendre' })
    await order(f.officer,{ ordre:'défendre' })
    await pool().query("UPDATE people SET profession='DESSERVANT' WHERE id=ANY($1::uuid[])", [[f.artist.person,f.examiner.person,f.scholar.person]])
    const leaders = [[f.artist,'naera','grand pontife'],[f.examiner,'eren','premier guide'],[f.scholar,'ilyr','premier maître']] as const
    for (const [leader,tradition,role] of leaders) {
      const election=randomUUID(), kind=tradition==='naera'?'conclave':'direction'
      await pool().query(`INSERT INTO souffle_polls_v51(id,kind,tradition,title,text_version,prepared_by,closed_at,result)
        VALUES($1,$2,$3,'Élection de recette','Élection close.',$4,now(),$5)`,[election,kind,tradition,f.staff.id,{ elected:leader.person }])
      await greffe(f.staff,{id:election,operation:'souffle-installer-élu',acte:'Mandat attesté'})
      const office=await one(pool(),'SELECT id,role FROM souffle_offices_v51 WHERE election=$1',[election])
      assert.equal(office?.role,role)
      await play(leader,{id:office!.id,operation:'souffle-répondre',accord:'oui',choix:'accepter'})
      const poll=randomUUID()
      await pool().query(`INSERT INTO souffle_polls_v51(id,kind,tradition,title,text_version,prepared_by,closed_at,result)
        VALUES($1,'ordinaire',$2,'Proclamation de recette','Texte adopté.',$3,now(),'{"adopted":true}')`,[poll,tradition,f.staff.id])
      const publish={id:poll,operation:'souffle-promulguer-acte',acte:'Proclamation authentifiée par les institutions'}
      await assert.rejects(play(f.peer,publish),{code:'souffle_acte'})
      await play(leader,publish)
    }
    await assert.rejects(auraOffice(pool(),f.member),{code:'mandat_absent'})
    const before = await Promise.all([f.lord,f.officer,f.deputy,...leaders.map(([p])=>p)].map(points))
    await freeze(f.staff,1)
    await simulate(1,'publier')
    const afterSimulation = await points(f.lord)
    assert.equal(afterSimulation?.total,before[0]?.total)
    await publishStep(f.staff,1,'publier')
    assert.equal((await points(f.lord))?.total,before[0]!.total+2)
    assert.equal((await points(f.officer))?.total,before[1]!.total+1)
    assert.equal((await points(f.deputy))?.total,before[2]!.total)
    for (const [i,[leader]] of leaders.entries()) assert.equal((await points(leader))?.total,before[i+3]!.total+2)
    const duties = (await auraOffice(pool(),f.staff)).duties
    assert.ok(duties.some(d=>d.person===f.lord.person && d.action==='achat de secours pour la Maison' && d.awarded))
    assert.ok(duties.some(d=>d.person===f.officer.person && d.action==='ordre militaire au gel' && d.awarded))
    assert.equal(duties.filter(d=>d.person===f.deputy.person).length,0)

    await publishStep(f.staff,2,'ouvrir')
    await aid(2,'V')
    const loss = await transaction(db=>requestDeath(db,f.lord,f.lord.person,'Mort constatée dans la campagne','oui'))
    await transaction(db=>decideDeath(db,f.staff,loss,'recognized','Décès reconnu par le greffe.'))
    await freeze(f.staff,2)
    await publishStep(f.staff,2,'publier')
    assert.equal(await one(pool(),'SELECT 1 FROM eco_operations WHERE id=$1',['aura/attribution/fonction/'+f.lord.person+'/2']),undefined)
  } finally {
    await closeTestPool(pool())
    await cluster.stop()
  }
})
