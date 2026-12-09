import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import pg from 'pg'
import {
  inspectDossiers,
  stageDossiers,
  type PublicDossier,
  type PrivateDossier,
} from '../lib/dynasty-import'
import {
  castingAction,
  performerBrief,
  reviewRoles,
} from '../lib/dynasty-casting'
import { dynastyAge } from '../lib/dynasty-tree'
import { publicFamily, publicLineageTrail, publicPeople } from '../lib/community'
import { snapshot, restore } from '../lib/backup'
import { migrate, setStaff } from '../lib/setup'
import { historicalReferences } from '../lib/history'
import {
  one,
  pool,
  rows,
  transaction,
  type Actor,
  type Fields,
} from '../lib/db'
import { closeTestPool, startCluster } from './cluster'
import { makeFixtureActor } from './campagne-terrestre'
import { fictionalDossiers } from './dynasties-fixture'

test('Chronologie, effectifs et identifiants des dynasties', () => {
  const { pub, priv } = fictionalDossiers()
  assert.deepEqual(inspectDossiers(pub, priv), {
    personnes: 43,
    vivants: 36,
    archives: 7,
    filiations: 48,
    unions: 5,
    cour: 1,
    réservés: 4,
    proposés: 32,
  })
  assert.equal(dynastyAge('529', null, 'vivant'), 83)
  assert.equal(dynastyAge('529', '600', 'décédé'), 71)
  assert.equal(dynastyAge('529', null, null), null)
  pub.personnes[1].deces = 560
  assert.throws(() => inspectDossiers(pub, priv))
})

test('Import, arbitrage ducal, attribution concurrente, confidentialité et restauration', async () => {
  let pub: PublicDossier, priv: PrivateDossier
  if (process.env.DYNASTIES_PUBLIC && process.env.DYNASTIES_REGIE) {
    pub = JSON.parse(await readFile(process.env.DYNASTIES_PUBLIC, 'utf8'))
    priv = JSON.parse(await readFile(process.env.DYNASTIES_REGIE, 'utf8'))
  } else ({ pub, priv } = fictionalDossiers())
  const cluster = await startCluster()
  process.env.DATABASE_URL = cluster.url
  process.env.CAMPAIGN_KIND = 'test'
  const db = pool(),
    role = (ref: string) => pub.personnes.find((p) => p.ref === ref)!.id
  const act = (a: Actor, f: Fields) =>
    transaction((c) => castingAction(c, a, f))
  const accounts = async () => {
    const id = randomUUID()
    await db.query(
      "INSERT INTO accounts(id,email,alias,hash,terms,verified,kind) VALUES($1,$2,'Interprète témoin','-','test',true,'test')",
      [id, id + '@example.test'],
    )
    return { id, elevated: false }
  }
  try {
    await migrate()
    await transaction(historicalReferences)
    await transaction(async (client) => {
      async function person(house: string, name: string, published = true) {
        const created = await one(client, `INSERT INTO people(house,historical,state,published,sheet)
          VALUES($1,true,'historique',$2,jsonb_build_object('nom',$3::text)) RETURNING id`,
          [house,published,name])
        return created!.id as string
      }
      const parentA=await person('varkhan','Parent A')
      const parentB=await person('ordan','Parent B')
      const child=await person('valdrenn','Enfant transféré')
      const secretParent=await person('valdrenn','Parent sous scellés')
      const privateChild=await person('valdrenn','Enfant privé',false)
      async function record(a:string,b:string,kind:string) {
        const link=await one(client,`INSERT INTO family(a,b,kind,state,source) VALUES($1,$2,$3,'reconnu','Archive témoin') RETURNING id`,[a,b,kind])
        return link!.id
      }
      const marriage=await record(parentA,parentB,'union')
      const secret=await record(secretParent,child,'filiation')
      await record(parentA,child,'filiation')
      await record(parentB,child,'adoption')
      await record(parentA,privateChild,'filiation')
      await record(parentB,privateChild,'filiation')
      await client.query('INSERT INTO family_cases(link,secret) VALUES($1,true)',[secret])
      await client.query(`INSERT INTO family_cases(link,union_year,transmitted_name,transmission_reason) VALUES($1,570,'Maison témoin','Convention reconnue')`,[marriage])
      for(const house of ['varkhan','ordan']) {
        const links=await publicFamily(client,house)
        assert.deepEqual(new Set(links.filter(link=>link.b===child).map(link=>link.a)),new Set([parentA,parentB]))
        assert.equal(links.find(link=>link.a===parentA && link.b===parentB)?.union_year,570)
        assert.ok(!links.some(link=>link.b===privateChild || link.a===secretParent))
      }
      assert.deepEqual(new Set((await publicLineageTrail(client,child,'ascendance')).map(person=>person.id)),new Set([parentA,parentB]))
      assert.deepEqual((await publicLineageTrail(client,parentA,'descendance')).map(person=>person.id),[child])
      await client.query('DELETE FROM family_cases WHERE link=ANY($1::uuid[])',[[marriage,secret]])
      const fixtures=[parentA,parentB,child,secretParent,privateChild]
      await client.query('DELETE FROM family WHERE a=ANY($1::uuid[]) OR b=ANY($1::uuid[])',[fixtures])
      await client.query('DELETE FROM people WHERE id=ANY($1::uuid[])',[fixtures])
    })
    const owner = await makeFixtureActor('varkhan', 'Titulaire de recette'),
      gm = { ...(await accounts()), elevated: true },
      first = await accounts(),
      second = await accounts()
    await transaction((c) => setStaff(c, gm.id))
    const deed = await one(
      db,
      "INSERT INTO acts(house,kind,actor,details) VALUES('varkhan','reconnaissance',$1,'{}') RETURNING id",
      [gm.id],
    )
    await db.query(
      "INSERT INTO titles(house,person,act) VALUES('varkhan',$1,$2)",
      [owner.person, deed!.id],
    )
    const baseline = await snapshot(db)
    const dry = await stageDossiers(db, pub, priv)
    assert.equal(dry.links.filter((l) => l.etat === 'nouveau').length, 53)
    assert.equal(dry.mapping.filter((x) => x.existant).length, 1)
    assert.deepEqual(
      dry.mapping.filter((x) => x.conflits.length).map((x) => x.ref),
      ['VA1'],
    )
    assert.equal(await one(db, 'SELECT 1 FROM dynasty_batches'), undefined)
    for (let i = 0; i < 2; i++)
      await transaction((c) => stageDossiers(c, pub, priv, true))
    assert.equal(await one(db, 'SELECT 1 FROM approved_dynasties'), undefined)
    assert.equal(await performerBrief(db, first.id), undefined)
    const revision = (await one(db, 'SELECT digest FROM dynasty_batches'))!
      .digest
    const approve = { operation: 'publier', revision, confirmer: 'oui' }
    await assert.rejects(act(first, approve))
    await assert.rejects(act(gm, approve))
    await act(gm, {
      operation: 'rapprocher',
      role: role('VA1'),
      personne: owner.person,
    })
    await assert.rejects(
      act(first, {
        operation: 'consentir',
        role: role('VA1'),
        personne: owner.person,
      }),
    )
    await assert.rejects(act(gm, approve))
    await assert.rejects(
      act(owner, {
        operation: 'consentir',
        role: role('VA1'),
        personne: owner.person,
        relecture: randomUUID(),
      }),
    )
    await act(owner, {
      relecture: (await one(
        db,
        'SELECT review_token FROM dynasty_roles WHERE candidate=$1',
        [role('VA1')],
      ))!.review_token,
      operation: 'consentir',
      role: role('VA1'),
      personne: owner.person,
    })
    assert.equal(
      (await reviewRoles(db)).filter((r) => r.check.reasons.length).length,
      0,
    )
    await act(gm, approve)
    await act(gm, approve)
    const replay = await transaction((c) => stageDossiers(c, pub, priv, true))
    assert.equal(replay.mapping.filter((r) => r.conflits.length).length, 0)
    assert.equal(replay.mapping.filter((r) => r.existant).length, 43)
    assert.equal(replay.links.filter((l) => l.etat === 'nouveau').length, 0)
    const after = await snapshot(db)
    assert.equal(after.data.people.length - baseline.data.people.length, 41)
    assert.equal(after.data.family.length - baseline.data.family.length, 53)
    assert.equal(after.data.dynasty_court_relations.length, 1)
    assert.equal(after.data.dynasty_roles.length, 43)
    assert.equal(after.data.dynasty_briefings.length, 36)
    assert.equal(
      (await one(db, 'SELECT count(*)::int n FROM approved_dynasties'))!.n,
      42,
    )
    assert.equal(
      (await one(db, 'SELECT status FROM dynasty_roles WHERE person=$1', [
        owner.person,
      ]))!.status,
      'réservé',
    )
    for (const table of ['people', 'family']) {
      const current = new Map(
        (after.data[table] as { id: string }[]).map((r) => [r.id, r]),
      )
      for (const row of baseline.data[table] as { id: string }[])
        assert.deepEqual(current.get(row.id), row)
    }
    const controls = [
      'fiefs',
      'seats',
      'titles',
      'mandates',
      'grants',
      'political_seats',
      'pro_mandates',
    ]
    for (const table of controls)
      assert.deepEqual(after.data[table], baseline.data[table])
    const publicRows = JSON.stringify(await rows(db, publicPeople))
    for (const r of priv.roles) {
      assert.ok(!publicRows.includes(r.objectif_de_jeu))
      assert.ok(!publicRows.includes(r.rumeur_proposee.texte))
    }
    const apply = {
      operation: 'candidater',
      motivation: 'Interpréter ce rôle.',
      disponibilites: 'Le week-end',
      jeu: 'Diplomatie',
      role: role('SE3'),
    }
    await assert.rejects(act(owner, apply))
    await assert.rejects(act(first, { ...apply, role: role('AE1') }))
    await act(first, apply)
    await assert.rejects(act(first, apply))
    await act(second, apply)
    const pending = await rows(
      db,
      "SELECT id,applicant FROM casting_requests WHERE state='soumis' ORDER BY applicant",
    )
    const outcomes = await Promise.allSettled(
      pending.map((r) =>
        act(gm, {
          operation: 'attribuer',
          role: apply.role,
          demande: r.id,
          confirmer: 'oui',
          motif: 'Lecture validée',
        }),
      ),
    )
    assert.equal(outcomes.filter((x) => x.status === 'fulfilled').length, 1)
    const winner = (await one(
      db,
      "SELECT id,applicant FROM casting_requests WHERE state='attribué'",
    ))!
    const loser = winner.applicant === first.id ? second : first
    assert.equal(await performerBrief(db, loser.id), undefined)
    const brief = (await performerBrief(db, winner.applicant))!
    assert.deepEqual(Object.keys(brief).sort(), [
      'name',
      'objective',
      'person',
      'temperament',
    ])
    assert.ok(
      brief.objective ===
        priv.roles.find((r) => r.id === apply.role)!.objectif_de_jeu,
    )
    await assert.rejects(
      db.query("INSERT INTO people(account,house) VALUES($1,'sereim')", [
        winner.applicant,
      ]),
    )
    await assert.rejects(
      db.query('UPDATE people SET account=$1 WHERE id=$2', [
        loser.id,
        apply.role,
      ]),
    )
    await act(loser, { ...apply, role: role('SE4') })
    const withdrawn = (await one(
      db,
      "SELECT id FROM casting_requests WHERE state='soumis'",
    ))!
    await act(loser, {
      operation: 'retirer',
      role: role('SE4'),
      demande: withdrawn.id,
    })
    if (process.env.DYNASTIES_BROWSER) {
      const { checkBrowser } = await import('./dynasties-navigation')
      await checkBrowser(pub, priv, gm, winner.applicant, loser.id, owner.id)
    }
    await act(gm, {
      operation: 'passation',
      role: apply.role,
      demande: winner.id,
      confirmer: 'oui',
      motif: 'Fin de la distribution',
    })
    assert.equal(await performerBrief(db, winner.applicant), undefined)
    assert.equal(
      (await one(db, 'SELECT status FROM dynasty_roles WHERE candidate=$1', [
        apply.role,
      ]))!.status,
      'réservé',
    )
    const final = await snapshot(db)
    for (const table of controls)
      assert.deepEqual(final.data[table], baseline.data[table])
    for (const [dbName, copy] of [
      ['avant', baseline],
      ['apres', final],
    ] as const) {
      await db.query('CREATE DATABASE ' + dbName)
      const url = new URL(cluster.url)
      url.pathname = '/' + dbName
      await promisify(execFile)(
        process.execPath,
        ['--import', 'tsx', 'scripts/database.ts', 'migrate'],
        { env: { ...process.env, DATABASE_URL: url.href } },
      )
      const target = new pg.Pool({ connectionString: url.href })
      try {
        await restore(target, copy)
        assert.deepEqual((await snapshot(target)).data, copy.data)
      } finally {
        await closeTestPool(target)
      }
    }
  } finally {
    await closeTestPool(db)
    await cluster.stop()
  }
})
