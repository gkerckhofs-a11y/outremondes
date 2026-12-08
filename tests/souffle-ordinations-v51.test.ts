import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToReadableStream } from 'react-dom/server'
import { pool } from '../lib/db'
import { profile } from '../lib/professional'
import { migrate } from '../lib/setup'
import { SouffleOrdinations } from '../ui/souffle-ordinations'
import { greffe, instruct, play, professionFixture, publishListing } from './campagne-professions'
import { closeTestPool, startCluster } from './cluster'

test('Ordination consentie avec formation attestée, deux travaux reconnus et examen indépendant',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',OUTRECIEL_V51_SOUFFLE:'1'})
  try {
    await migrate()
    const {staff,peer,examiner,other}=await professionFixture()
    await pool().query("UPDATE people SET profession='DESSERVANT',skills=array_append(skills,'THEOLOGIE') WHERE id=ANY($1::uuid[])", [[peer.person,examiner.person]])
    const bishop=randomUUID()
    await greffe(staff,{id:bishop,operation:'souffle-proposer-charge',tradition:'naera',charge:'évêque',
      personne:examiner.person,siège:'Astréa',acte:'Nomination attestée'})
    await play(examiner,{id:bishop,operation:'souffle-répondre',accord:'oui',choix:'accepter'})
    await instruct(staff,examiner,'enseigner','THEOLOGIE')
    const lesson=randomUUID()
    const listing=await publishListing(examiner,'THEOLOGIE','formation','Formation destinée aux novices')
    await play(peer,{id:lesson,operation:'solliciter',annonce:listing,objet:'Transmission des rites',format:'à distance'})
    await play(examiner,{id:lesson,operation:'accepter-formation',version:'1'})
    await play(examiner,{id:lesson,operation:'attester-formation',version:'2',preuve:'Travail de formation terminé'})
    const works=[]
    for (const [index,title] of ['Première veillée','Recueil de rites'].entries()) {
      const id=randomUUID()
      await play(peer,{id,operation:'déposer-preuve',cycle:'1',competence:'THEOLOGIE',
        reference:'Travail '+index,objet:title,preuve:'Pièce confidentielle du novice'})
      const ref='pièce/'+id
      await greffe(staff,{id:ref,operation:'examiner-preuve',version:'1',choix:'reconnaître',motif:'Travail reconnu'})
      works.push(ref)
    }
    const id=randomUUID()
    const submit={id,operation:'souffle-demander-ordination',examinateur:bishop,formation:lesson,
      premier:works[0],second:works[1],accord:'oui'}
    await assert.rejects(play(peer,{...submit,second:works[0]}),{code:'souffle_pièces'})
    await assert.rejects(play(peer,{...submit,accord:'non'}),{code:'souffle_ordination'})
    await play(peer,submit)
    const p=(await profile(pool(),other.person))!
    const outsider=await new Response(await renderToReadableStream(createElement(SouffleOrdinations,{p}))).text()
    assert.doesNotMatch(outsider,/Pièce confidentielle du novice/)
    const decide={id,operation:'souffle-juger-ordination',choix:'ordonner',motif:'Conformité de la formation et des travaux'}
    await assert.rejects(play(peer,decide),{code:'souffle_ordination'})
    assert.equal((await pool().query("SELECT count(*)::int AS n FROM souffle_offices_v51 WHERE holder=$1",[peer.person])).rows[0].n,0)
    await play(examiner,decide)
    const result=(await pool().query(`SELECT d.state,o.role,o.place,o.state AS charge FROM souffle_ordinations_v51 d
      JOIN souffle_offices_v51 o ON o.id=d.ordination WHERE d.id=$1`,[id])).rows[0]
    assert.deepEqual(result,{state:'ordonnée',role:'desservant',place:'Astréa',charge:'active'})
    await assert.rejects(play(examiner,decide),{code:'souffle_ordination'})
  } finally {
    await closeTestPool(pool())
    await cluster.stop()
  }
})
