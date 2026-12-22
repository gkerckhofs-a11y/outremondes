import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderToReadableStream} from 'react-dom/server'
import {pool,transaction,type Actor} from '../lib/db'
import {migrate} from '../lib/setup'
import {closeTestPool,startCluster} from './cluster'
import {landFixture,amber,opal,publishStep,warrant,appoint} from './campagne-terrestre'
import {configureIndividualModule} from '../lib/individual-modules'
import {commandHref,credentialHref} from '../lib/palace-routes'
import {commandCandidates} from '../lib/war-command'
import {DiplomaticCredentials} from '../ui/diplomatic-credentials'
import {WarPalace} from '../ui/war-palace'
import {government} from '../lib/house-government'
import {board} from '../lib/house-board'
import {houseAdminAction} from '../lib/house-admin-v54'
import {HouseGovernment} from '../ui/house-government'

test('Gouvernement · un organigramme, droits hérités, confidentialité et charges par cycle',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  const db=pool()
  try{
    await migrate()
    const {lord,other,member,officer,deputy,staff}=await landFixture()
    const read=(a:Actor)=>government(db,a,amber)
    const page=async(a:Actor)=>new Response(await renderToReadableStream(await HouseGovernment({a,home:amber,name:'Ambre'}))).text()
    await assert.rejects(read(other),{code:'maison'})
    await assert.rejects(government(db,lord,opal),{code:'maison'})
    await db.query('UPDATE houses SET listed=true WHERE id=$1',[amber])
    await db.query("UPDATE people SET published=id=$1,sheet=sheet||jsonb_build_object('portrait',CASE WHEN id=$1 THEN 'chevalier' ELSE 'secret-test' END) WHERE house=$2",[lord.person,amber])
    const first=await read(member)
    assert.equal(first.leader?.id,lord.person)
    assert.equal(first.members.length,4)
    assert.deepEqual(first.members,(await board(db,member,amber)).members)
    assert.ok(first.offices.every(o=>!o.direct.length&&!o.inherited.length))
    assert.equal(first.casting,null)
    const html=await page(member)
    assert.match(html,/À pourvoir/)
    assert.doesNotMatch(html,/fonction=h%C3%A9raut/)
    const dashboard=await page(lord)
    assert.match(dashboard,/salon=mandats&amp;fonction=h%C3%A9raut/)
    assert.doesNotMatch(dashboard,/name="operation" value="mandat"/)
    assert.match(html,/chevalier.webp/)
    assert.doesNotMatch(html,/secret-test|Nadir|Confirmer la nomination|Confirmer le retrait/)
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'administration-maison',$2),($1,'recruter',$2)",[officer.id,amber])
    const inherited=await read(officer)
    assert.equal(inherited.manager,true)
    assert.equal(inherited.titular,false)
    assert.ok(inherited.offices.every(o=>o.direct.length+o.inherited.length===1 && !o.available.some(p=>p.id===officer.person)))
    assert.doesNotMatch(await page(officer),/value="hommage"/)
    const change=(choix:string)=>transaction(c=>houseAdminAction(c,lord,{maison:amber,operation:'mandat',role:'recruter',compte:member.id,choix}))
    await change('accorder')
    assert.equal((await read(lord)).offices.find(o=>o.role==='recruter')!.direct.length,2)
    await change('retirer')
    await db.query("DELETE FROM mandates WHERE account=$1 AND role='administration-maison'",[officer.id])
    assert.equal((await read(member)).offices.filter(o=>!o.direct.length&&!o.inherited.length).length,4)
    await db.query('UPDATE houses SET founder=$1 WHERE id=$2',[lord.id,amber])
    assert.equal((await read(lord)).administrators[0]?.id,lord.person)
    await transaction(c=>configureIndividualModule(c,staff,{module:'cohortes',actif:'oui'}))
    await publishStep(staff,1,'ouvrir')
    const recruit=async(a:Actor)=>new Response(await renderToReadableStream(await WarPalace({a,q:{salon:'recrutement'}}))).text()
    const recruitment=await recruit(lord)
    assert.match(recruitment,/Acheter des cohortes/)
    assert.match(recruitment,/Lever une légion/)
    assert.match(recruitment,/Flotte orbitale/)
    assert.match(recruitment,/commander son illustration/)
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'intendance',$2)",[officer.id,amber])
    const view=await recruit(officer)
    assert.match(view,/Seul le titulaire/)
    assert.doesNotMatch(view,/Acheter des cohortes|Lever une légion/)
    assert.equal((await read(lord)).military?.assignments.length,0)
    await warrant(staff,amber,1)
    await appoint(lord,officer,deputy)
    const command=(await read(lord)).military!.assignments[0]
    assert.equal(command.officer?.id,officer.person)
    assert.equal(command.deputy?.id,deputy.person)
    assert.equal((await read(member)).military,null)
    const link=new URL(commandHref(command.id,deputy.person),'https://example.test')
    assert.equal(link.hash,'#charge-'+command.id)
    const staffPage=async()=>new Response(await renderToReadableStream(await WarPalace({a:lord,q:Object.fromEntries(link.searchParams)}))).text()
    assert.match(await staffPage(),/Sa nomination libérera la suppléance/)
    await appoint(lord,officer,deputy,1,1)
    assert.equal((await db.query('SELECT revision FROM war_commands WHERE army=$1',[command.id])).rows[0].revision,1)
    await assert.rejects(appoint(lord,officer,officer,1,1),{code:'mandat'})
    await assert.rejects(appoint(lord,member,deputy,1,1),{code:'mandat'})
    await db.query("UPDATE people SET skills=ARRAY['PROTOCOLE'] WHERE id=$1",[member.person])
    const letter=new URL(credentialHref(member.person),'https://example.test')
    const issue=async(candidate:string)=>new Response(await renderToReadableStream(await DiplomaticCredentials({a:lord,candidate}))).text()
    assert.match(await issue(letter.searchParams.get('candidat')!),new RegExp('value="'+member.person+'" selected'))
    assert.match(await issue(other.person),/plus éligible/)
    await db.query('UPDATE accounts SET suspended=true WHERE id=$1',[officer.id])
    assert.ok(!(await commandCandidates(db,amber)).some(p=>p.account===officer.id))
    await assert.rejects(appoint(lord,officer,deputy,1,1),{code:'mandat'})
    assert.ok(!(await read(member)).members.some(p=>p.id===officer.person))
    assert.equal((await read(lord)).military!.assignments[0].pending,true)
  }finally{await closeTestPool(db);await cluster.stop()}
})
