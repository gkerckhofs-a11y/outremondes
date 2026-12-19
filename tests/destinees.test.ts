import jsQR from 'jsqr'
import sharp from 'sharp'
import { origin } from '../lib/auth'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToReadableStream } from 'react-dom/server'
import { pool, one, transaction, type Actor, type Fields } from '../lib/db'
import { RegieHome, directory } from '../ui/regie-nav'
import { snapshot } from '../lib/backup'
import { migrate } from '../lib/setup'
import { storyAction, conditions, scanPath } from '../lib/destinees'
import { Cabinet, Handouts, Reveal } from '../ui/destinees'
import { secretsDesk } from '../lib/secrets'
import { activeGuest, access } from '../lib/encounter-access'
import { amber, landFixture } from './campagne-terrestre'
import { startCluster, closeTestPool } from './cluster'

test('Cabinet · délégation, remise en rencontre et découvertes concurrentes', async () => {
  const cluster = await startCluster()
  Object.assign(process.env, {
    CAMPAIGN_KIND: 'test',
    DATABASE_URL: cluster.url,
    OUTRECIEL_COMPTOIRS_V60: '1',
    OUTRECIEL_SECRETS_V61: '1',
    OUTRECIEL_V51_LEGAL: '0',
  })
  const db = pool()
  try {
    await migrate()
    const { staff, member, lord, other, deputy } = await landFixture()
    const event = randomUUID()
    await db.query(
      `INSERT INTO social_receptions(id,host,kind,title,invitation,starts_at)
      VALUES($1,$2,'Bal','La veillée','Un salon',now()-interval '10 minutes')`,
      [event, lord.id],
    )
    await db.query(
      `INSERT INTO gn_events(event,state,audience,admission,ends_at,house_scope)
      VALUES($1,'publié','cartons','directe',now()+interval '1 hour',$2)`,
      [event, amber],
    )
    for (const a of [member, deputy])
      await db.query("INSERT INTO social_guests(reception,guest,reply) VALUES($1,$2,'accepté')", [
        event,
        a.id,
      ])
    let dossier = ''
    const run = (a: Actor, operation: string, f: Fields = {}) =>
      transaction(async (t) => {
        const revision = dossier
          ? String((await one(t, 'SELECT revision FROM story_cases WHERE id=$1', [dossier]))?.revision)
          : ''
        return storyAction(t, a, { dossier, operation, revision, ...f })
      })
    const story = { titre: 'Essai', synopsis: 'SYNOPSIS CONFIDENTIEL' }
    await assert.rejects(run(member, 'creer', story))
    dossier = (await run(staff, 'creer', story)).split('=')[1]
    await run(staff, 'modifier', { ...story, titre: 'Essai révisé' })
    await run(staff, 'lier', { cible: event })
    const draft = {
      titre: 'Fragment',
      texte: 'TEXTE SECRET',
      consigne: 'Après la scène',
      mode: 'unique',
      module: 'Corsaires',
      cible: event,
      art: 'Fragment du ciel perdu',
    }
    await assert.rejects(run(other, 'preparer', draft))
    await run(staff, 'inviter', { cible: other.id })
    await assert.rejects(run(other, 'preparer', { ...draft, precedent: 'oui' }))
    await run(other, 'preparer', draft)
    const html = async (element: React.ReactNode) =>
      new Response(await renderToReadableStream(element)).text()
    assert.match(await html(await Cabinet({ a: other, q: { dossier } })), /SYNOPSIS CONFIDENTIEL/)
    const { id } = (await one(db, 'SELECT id FROM story_clues'))!
    await run(other, 'corriger', { ...draft, indice: id, scene: 'La première porte' })
    await assert.rejects(run(other, 'confier', { cible: id }))
    await run(staff, 'retirer', { cible: other.id })
    await assert.rejects(Cabinet({ a: other, q: { dossier } }))
    const condition = conditions.find(([x]) => x.startsWith('skill:'))![0]
    await run(staff, 'preparer', { ...draft, mode: 'collectif', condition })
    await run(staff, 'preparer', {
      ...draft,
      mode: 'collectif',
      precedent: 'oui',
      suite_orga: 'Appeler le témoin',
    })
    const third = (await one(db, 'SELECT id FROM story_clues WHERE position=3'))!.id
    await assert.rejects(run(staff, 'ouvrir'))
    await run(staff, 'soumettre')
    await assert.rejects(run(staff, 'corriger', { ...draft, indice: id }))
    await run(staff, 'confier', { cible: id })
    await run(staff, 'confier', { cible: third })
    const code = (await one(db, 'SELECT ticket FROM story_clues WHERE position=1'))!.ticket
    const read = (a: Actor, key = code) => run(a, 'lire', { code: key })
    await assert.rejects(read(member))
    await run(staff, 'ouvrir')
    const kit = async (a: Actor) => Handouts({ v: await access(db, await activeGuest(db, a), event) })
    assert.equal(await kit(member), null)
    const paper = await html(await kit(lord))
    assert.match(paper, /Après la scène/)
    const svg = paper.match(/<svg.*?<[/]svg>/s)![0]
    const { data, info } = await sharp(Buffer.from(svg), { density: 180 })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    assert.equal(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data, origin() + scanPath(code))
    assert.doesNotMatch(paper, /SYNOPSIS|TEXTE SECRET/)
    assert.match(await html(Reveal({ code })), new RegExp(scanPath(code).replace('?', '[?]')))
    await assert.rejects(read(other))
    const result = await Promise.allSettled([read(member), read(deputy)])
    assert.equal(result.filter((x) => x.status === 'fulfilled').length, 1)
    const winner = result[0].status === 'fulfilled' ? member : deputy
    await read(winner)
    const notes = (await secretsDesk(db, winner)).notes
    assert.equal(notes.length, 1)
    assert.equal(notes[0].art, draft.art)
    assert.equal(notes[0].body, draft.texte)
    assert.equal((await one(db, 'SELECT count(*)::int n FROM secrets_notes'))!.n, 1)
    assert.doesNotMatch(await html(await kit(lord)), /Exemplaire unique/)
    const thirdKey = (await one(db, 'SELECT ticket FROM story_clues WHERE id=$1', [third]))!.ticket
    await assert.rejects(read(member, thirdKey), { code: 'indice' })
    const second = (await one(db, 'SELECT id FROM story_clues WHERE position=2'))!.id
    await run(staff, 'confier', { cible: second })
    const key = (await one(db, 'SELECT ticket FROM story_clues WHERE id=$1', [second]))!.ticket
    await assert.rejects(read(member, key))
    await db.query('UPDATE people SET skills=ARRAY[$1::text] WHERE id IN ($2,$3)', [
      condition.slice(6),
      member.person,
      deputy.person,
    ])
    await run(staff, 'suspendre')
    await assert.rejects(read(member, key))
    await run(staff, 'ouvrir')
    await db.query('UPDATE gn_events SET paused=true')
    await assert.rejects(read(member, key))
    await db.query('UPDATE gn_events SET paused=false')
    await Promise.all([read(member, key), read(deputy, key)])
    assert.equal((await one(db, 'SELECT count(*)::int n FROM story_finds'))!.n, 3)
    await run(staff, 'revoquer', { cible: second })
    await assert.rejects(read(member, key))
    await read(member, thirdKey)
    await assert.rejects(run(staff, 'cloturer'), { code: 'suites' })
    assert.match(await html(await RegieHome({ a: staff })), /Suites à traiter/)
    await run(staff, 'effectuer', { cible: third })
    await assert.rejects(run(staff, 'effectuer', { cible: third }))
    await run(staff, 'cloturer')
    await assert.rejects(read(deputy, thirdKey))
    await assert.rejects(run(staff, 'ouvrir'))
    await assert.rejects(RegieHome({ a: member }))
    const domain = 'Piraterie',
      compte = other.id
    await run(staff, 'acces', { domain, compte, access: 'lecture' })
    assert.doesNotMatch(
      await html(await RegieHome({ a: other })),
      /Essai révisé|Casting|Honneurs|Accès et mandats/,
    )
    await assert.rejects(run(other, 'creer', { ...story, domain }))
    await run(staff, 'acces', { domain, compte, access: 'animation' })
    await assert.rejects(run(other, 'creer', { ...story, domain: 'Exploration' }))
    dossier = (await run(other, 'creer', { ...story, domain })).split('=')[1]
    await run(other, 'modifier', { ...story, titre: 'Sur la piste' })
    await assert.rejects(run(other, 'modifier', { ...story, revision: '1' }), { code: 'revision' })
    await run(other, 'soumettre')
    await assert.rejects(run(other, 'ouvrir'))
    await run(staff, 'renvoyer')
    await run(staff, 'acces', { domain, compte, access: 'retirer' })
    await assert.rejects(Cabinet({ a: other, q: { dossier } }))
    assert.equal((await directory(other)).sections.length, 0)
    assert.equal((await one(db, 'SELECT owner FROM story_cases WHERE id=$1', [dossier]))!.owner, staff.id)
    const copy = await snapshot(db)
    assert.equal(copy.data.story_cases.length, 2)
    assert.equal((await one(db, 'SELECT count(*)::int n FROM story_clues WHERE ticket IS NOT NULL'))!.n, 0)
    await run(staff, 'acces', { domain, compte, access: 'lecture' })
    assert.match(await html(await Cabinet({ a: other, q: { dossier } })), /SYNOPSIS CONFIDENTIEL/)
    await assert.rejects(run(other, 'modifier', story))
    await assert.rejects(run(other, 'acces', { domain, compte, access: 'animation' }))
    assert.equal(copy.data.story_finds.length, 4)
  } finally {
    await closeTestPool(db)
    await cluster.stop()
  }
})
