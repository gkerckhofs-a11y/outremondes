import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { startCluster, closeTestPool } from './cluster'
import { pool, one, rows, transaction as tx, type Actor } from '../lib/db'
import { migrate, setStaff } from '../lib/setup'
import { seedAtlasReview, validateCatalogue, welcomeRecords } from '../lib/welcome-catalogue'
import { catalogue } from '../lib/catalogue'
import { publicWorlds } from '../lib/atlas'
import { foundation, invite, redeem, leave } from '../lib/recruit'
import {
  chooseWorld,
  activeChoice,
  availableWorlds,
  expireChoices,
  reviewChoice,
} from '../lib/reservations'
import { manageReception } from '../lib/reception'
import index from '../data/atlas/index.json'
import { simulate } from '../scripts/simuler-fondation.mjs'
let cluster: Awaited<ReturnType<typeof startCluster>>, staff: Actor
const db = pool
async function person(verified = true): Promise<Actor> {
  const a = await one(
    db(),
    "INSERT INTO accounts(alias,email,hash,verified,terms) VALUES('Joueur recette',$1,'test',$2,'recette') RETURNING id",
    [randomUUID() + '@example.test', verified],
  )
  return { id: a!.id, elevated: false }
}
async function project(banner = 'valdrenn', name = '') {
  const a = await person()
  const h = await tx((c) =>
    foundation(c, a, {
      suzerain: banner,
      nom: name,
      devise: name ? 'Toujours debout' : '',
      armes: name ? 'Lion' : '',
      couleurs: name ? 'Or' : '',
      présentation: name ? 'Récit du projet' : '',
    }),
  )
  return { h, a, banner }
}
type Project = Awaited<ReturnType<typeof project>>
async function command(
  g: Project,
  choix: string,
  fief = '',
  actor = g.a,
  extra: Record<string, string> = {},
) {
  const row = await one(db(), 'SELECT revision FROM houses WHERE id=$1', [g.h])
  return tx((c) =>
    chooseWorld(c, actor, {
      maison: g.h,
      choix,
      fief,
      confirmer: 'oui',
      revision: String(row!.revision),
      ...extra,
    }),
  )
}
const candidates = (g: Project) => availableWorlds(db(), g.h, g.banner)
before(async () => {
  cluster = await startCluster()
  process.env.DATABASE_URL = cluster.url
  process.env.CAMPAIGN_KIND = 'test'
  await migrate()
  await tx(seedAtlasReview)
  staff = { ...(await person()), elevated: true }
  await tx((c) => setStaff(c, staff.id))
})
after(async () => {
  await closeTestPool(db())
  await cluster.stop()
})
test('CF01 · 120 notices, répartition croisée et 25 identifiants historiques', async () => {
  validateCatalogue()
  const matrix = await rows(
    db(),
    'SELECT banner,profile,opening,count(*)::int n FROM welcome_worlds GROUP BY 1,2,3',
  )
  assert.equal(matrix.length, 48)
  assert.ok(matrix.every((x) => x.n === (x.opening === 'ouvert' ? 4 : 1)))
  assert.equal((await rows(db(), 'SELECT id FROM fiefs')).length, 145)
  for (const h of catalogue.planets)
    assert.equal((await one(db(), 'SELECT name FROM fiefs WHERE id=$1', [h.id]))?.name, h.name)
  assert.throws(() => validateCatalogue([...welcomeRecords, welcomeRecords[0]]))
})
test('CF02 · import répétable après suspension, réservation et révision du nom officiel', async () => {
  const g = await project('sereim'),
    open = await candidates(g),
    choice = await command(g, 'réserver', open[0].id),
    fief = open[1].id
  await tx((c) =>
    reviewChoice(c, staff, { choix: 'suspendre', fief, motif: 'Validation locale différée' }),
  )
  await tx((c) =>
    reviewChoice(c, staff, {
      choix: 'renommer-officiel',
      fief,
      confirmer: 'oui',
      nom: 'Rive du Sceau',
      motif: 'Acte exceptionnel fictif',
    }),
  )
  await migrate()
  await tx(seedAtlasReview)
  assert.equal((await activeChoice(db(), g.h))?.id, choice?.id)
  assert.deepEqual(
    await one(db(), 'SELECT opening,published FROM welcome_worlds WHERE fief=$1', [fief]),
    { opening: 'suspendu', published: false },
  )
  assert.equal(
    (await one(db(), 'SELECT name FROM fiefs WHERE id=$1', [fief]))!.name,
    'Rive du Sceau',
  )
  assert.equal(
    (await rows(db(), 'SELECT 1 FROM official_name_history WHERE fief=$1', [fief])).length,
    1,
  )
})
test('Les anciens noms restent recherchables et la migration garde la réservation et sa date', async () => {
  const w = welcomeRecords.find((w) => w.name === 'Medros')!,
    g = await project(w.banner)
  await command(g, 'réserver', w.id)
  const reservation = await activeChoice(db(), g.h)
  await db().query('UPDATE fiefs SET name=$2 WHERE id=$1', [w.id, w.formerName])
  await db().query(
    "UPDATE welcome_worlds SET content_version='1.1', record=(record-'formerName')||jsonb_build_object('name',$2::text) WHERE fief=$1",
    [w.id, w.formerName],
  )
  await migrate()
  await migrate()
  const after = await activeChoice(db(), g.h)
  assert.equal(after?.id, reservation?.id)
  assert.deepEqual(after?.expires_at, reservation?.expires_at)
  const [world] = await publicWorlds(db(), w.id)
  assert.equal(world.name, 'Medros')
  assert.equal(world.record.formerName, w.formerName)
})
test('CF03 · contrôle serveur de huit motifs d’inéligibilité', async () => {
  const g = await project('kryos'),
    foreign = welcomeRecords.find((w) => w.banner !== g.banner)!,
    reserve = welcomeRecords.find((w) => w.banner === g.banner && w.opening === 'réserve')!
  for (const id of [foreign.id, reserve.id, 'ronce'])
    await assert.rejects(command(g, 'réserver', id), /inéligible/)
  const occupant = await project('kryos')
  const ws = await candidates(g)
  for (const [i, sql] of [
    "UPDATE fiefs SET holder='kryos'",
    "UPDATE fiefs SET controller='kryos'",
    "UPDATE fiefs SET ancestral=$2,holder=$2",
    "UPDATE fiefs SET kind='neutre'",
    "UPDATE fiefs SET system_name='Neris'",
  ].entries()) {
    const id = ws[i].id
    await db().query(sql + ' WHERE id=$1', i===2 ? [id,occupant.h] : [id])
    await assert.rejects(command(g, 'réserver', id), /inéligible/)
  }
  await db().query('UPDATE reception_policies SET viable=false WHERE fief=$1', [ws[6].id])
  await assert.rejects(command(g, 'réserver', ws[6].id), /inéligible/)
})
test('CF04 · projet privé stable avant le choix et sauvegarde des armes après le choix', async () => {
  const g = await project('aelys'),
    f = (await candidates(g))[0]
  const draft = {
    maison: g.h,
    suzerain: g.banner,
    nom: 'Les Verriers',
    devise: 'La lumière demeure',
    armes: 'Une étoile',
    couleurs: 'Or',
    présentation: 'Les ateliers du levant',
    étape: '3',
  }
  let rev = (await one(db(), 'SELECT revision,name,listed FROM houses WHERE id=$1', [g.h]))!
  assert.equal(rev.listed, false)
  assert.equal(rev.name, 'Projet ' + g.h)
  await assert.rejects(
    tx((c) => foundation(c, g.a, { ...draft, revision: String(rev.revision) })),
    /monde/,
  )
  await command(g, 'réserver', f.id)
  rev = (await one(db(), 'SELECT revision FROM houses WHERE id=$1', [g.h]))!
  assert.equal(
    await tx((c) => foundation(c, g.a, { ...draft, revision: String(rev.revision) })),
    g.h,
  )
  assert.ok(f.record.custom && f.record.figures.length === 2)
})
test('CF05–CF07 · concurrence, rejeu, même échéance, substitution atomique et aucun gain', async () => {
  const g = await project('ordan'),
    other = await project('ordan'),
    w = await candidates(g)
  const results = await Promise.allSettled([
    command(g, 'réserver', w[0].id),
    command(other, 'réserver', w[0].id),
  ])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  const [winner, loser] = results[0].status === 'fulfilled' ? [g, other] : [other, g]
  const saved = (await activeChoice(db(), winner.h))!
  const replay = await command(winner, 'réserver', w[0].id, winner.a, { revision: '0' })
  assert.equal(replay?.id, saved.id)
  assert.equal(+replay?.expires_at, +saved.expires_at)
  await command(loser, 'réserver', w[1].id)
  await assert.rejects(command(winner, 'réserver', w[1].id))
  assert.equal((await activeChoice(db(), winner.h))?.fief, w[0].id)
  await command(winner, 'réserver', w[2].id)
  assert.equal(
    (await one(db(), 'SELECT status FROM world_reservations WHERE id=$1', [saved.id]))?.status,
    'libérée',
  )
  assert.equal(
    (await rows(db(), 'SELECT * FROM grants WHERE beneficiary=ANY($1)', [[g.h, other.h]])).length,
    0,
  )
})
test('CF08 · progression attestée, un renouvellement, expiration, maintien en examen et abandon', async () => {
  const g = await project('varkhan'),
    w = (await candidates(g))[0],
    old = (await command(g, 'réserver', w.id))!
  await assert.rejects(command(g, 'renouveler'), /confirmation ou fiche/)
  const mate = await person(),
    token = await tx((c) => invite(c, g.a, { maison: g.h }))
  await tx((c) => redeem(c, mate, { jeton: token }))
  const renewed = (await command(g, 'renouveler'))!
  assert.equal(+renewed.expires_at - +old.expires_at, 7 * 86400000)
  await assert.rejects(command(g, 'renouveler'))
  await db().query(
    "UPDATE world_reservations SET expires_at=now()-interval '1 minute',review_until=now()+interval '1 day' WHERE id=$1",
    [old.id],
  )
  assert.equal(await tx(expireChoices), 0)
  await db().query(
    "UPDATE world_reservations SET review_until=now()-interval '1 second' WHERE id=$1",
    [old.id],
  )
  assert.equal(await tx(expireChoices), 1)
  assert.equal(await tx(expireChoices), 0)
  await command(g, 'réserver', w.id)
  await tx((c) => leave(c, g.a))
  assert.equal(await activeChoice(db(), g.h), undefined)
})
test('CF09 · changement d’allégeance, brouillon conservé et nouveau consentement', async () => {
  const g = await project('valdrenn', 'Maison des Tilleuls'),
    w = (await candidates(g))[0]
  await command(g, 'réserver', w.id)
  const old = (await one(db(), 'SELECT * FROM houses WHERE id=$1', [g.h]))!
  await tx((c) =>
    foundation(c, g.a, {
      maison: g.h,
      suzerain: 'aelys',
      étape: '1',
      revision: String(old.revision),
    }),
  )
  const after = (await one(db(), 'SELECT * FROM houses WHERE id=$1', [g.h]))!
  assert.equal(after.overlord, 'aelys')
  assert.equal(after.name, old.name)
  assert.equal(after.motto, old.motto)
  assert.ok(after.terms_revision > old.terms_revision)
  assert.equal(await activeChoice(db(), g.h), undefined)
})
test('CF12 · saturation, choix volontaire, vague de quatre relue et notification', async () => {
  const g = await project('sereim')
  await db().query("UPDATE welcome_worlds SET published=false WHERE banner='sereim'")
  await command(g, 'attendre')
  await assert.rejects(command(g, 'protégé', '', g.a, { confirmer: '' }), /Confirmez/)
  await command(g, 'protégé')
  assert.equal(
    (await one(db(), 'SELECT protected FROM welcome_waitlist WHERE house=$1', [g.h]))?.protected,
    true,
  )
  const f = {
    choix: 'ouvrir',
    bannière: g.banner,
    vague: 'oui',
    motif: 'Quatre notices reçues en recette',
  }
  await assert.rejects(
    tx((c) => reviewChoice(c, staff, f)),
    /planche/,
  )
  const reserve = welcomeRecords.filter((w) => w.banner === g.banner && w.opening === 'réserve')
  for (const w of reserve)
    await tx((c) =>
      reviewChoice(c, staff, {
        choix: 'illustration',
        asset: 'p/' + w.id,
        approuver: 'oui',
        motif: 'Validation de test',
      }),
    )
  await tx((c) => reviewChoice(c, staff, f))
  assert.equal((await candidates(g)).length, 4)
  assert.ok((await rows(db(), 'SELECT 1 FROM notifications WHERE account=$1', [g.a.id])).length > 0)
})
test('CF13 · reprise du tirage ancien, confirmation sur la même ligne, expiration et patrimoine investi', async () => {
  for (const expired of [false, true]) {
    const g = await project('valdrenn'),
      fief = 'ancien-' + g.h
    await db().query(
      "INSERT INTO fiefs(id,name,kind,system_name,reserved_for,reserved_until) VALUES($1,$1,'accueil','Meros',$2,now()+make_interval(days=>$3))",
      [fief, g.h, expired ? -1 : 3],
    )
    await db().query(
      "INSERT INTO reception_register(fief,actor,source,profile) VALUES($1,$2,'Archives pilotes','Mixte')",
      [fief, staff.id],
    )
    await db().query("INSERT INTO reception_policies VALUES($1,true,false,'Viabilité attestée')", [
      fief,
    ])
    await db().query(
      "INSERT INTO reception_draws(house,fief,suzerain,actor,candidates) VALUES($1,$2,'valdrenn',$3,'[]')",
      [g.h, fief, staff.id],
    )
    await db().query('SELECT import_legacy_reception()')
    const r = (await one(db(), 'SELECT * FROM world_reservations WHERE house=$1', [g.h]))!
    assert.equal(r.status, expired ? 'expirée' : 'héritée')
    if (!expired) {
      const updated = await command(g, 'réserver', fief)
      assert.equal(updated?.id, r.id)
      assert.equal(updated?.status, 'active')
    }
    await db().query('SELECT import_legacy_reception()')
    assert.equal(
      (await rows(db(), 'SELECT 1 FROM world_reservations WHERE house=$1', [g.h])).length,
      1,
    )
    if (expired)
      assert.equal(
        (await candidates(g)).some((w) => w.id === fief),
        false,
      )
  }
  const previous = await project('valdrenn', 'Maison déjà investie')
  await db().query("UPDATE houses SET state='reconnu' WHERE id=$1", [previous.h])
  await db().query("UPDATE fiefs SET holder=$1,ancestral=$1,controller=$1 WHERE id='ronce'", [
    previous.h,
  ])
  await db().query(
    "INSERT INTO reception_draws(house,fief,suzerain,actor,candidates,state) VALUES($1,'ronce','valdrenn',$2,'[]','investi')",
    [previous.h, staff.id],
  )
  await db().query(
    "INSERT INTO grants(kind,beneficiary,goods,source) VALUES('trésor',$1,$2,'acte-antérieur'),('premier-fief',$1,$3,'acte-antérieur')",
    [previous.h, { crédits: 6 }, { vivres: 4, alliages: 2, Nacre: 1, légion: 1 }],
  )
  const registry = await rows(db(), 'SELECT * FROM grants WHERE beneficiary=$1 ORDER BY kind', [
    previous.h,
  ])
  const historical = await one(db(), "SELECT holder,ancestral FROM fiefs WHERE id='ronce'")
  await db().query('SELECT import_legacy_reception()')
  assert.deepEqual(
    await rows(db(), 'SELECT * FROM grants WHERE beneficiary=$1 ORDER BY kind', [previous.h]),
    registry,
  )
  assert.equal(await activeChoice(db(), previous.h), undefined)
  assert.deepEqual(
    await one(db(), "SELECT holder,ancestral FROM fiefs WHERE id='ronce'"),
    historical,
  )
})
test('CF14–CF15 · autorité du fondateur, anonymat des holdings et projections publiques', async () => {
  const g = await project('valdrenn'),
    w = (await candidates(g))[0]
  const mate = await person(),
    other = await person(),
    unverified = await person(false)
  const token = await tx((c) => invite(c, g.a, { maison: g.h }))
  await tx((c) => redeem(c, mate, { jeton: token }))
  for (const a of [other, mate, unverified, staff])
    await assert.rejects(command(g, 'réserver', w.id, a))
  await command(g, 'réserver', w.id)
  const publicView = (await publicWorlds(db(), w.id))[0]
  assert.equal(publicView.status, 'Réservé')
  assert.ok(
    !JSON.stringify(publicView).includes(g.a.id) && !JSON.stringify(publicView).includes(g.h),
  )
  const secret = welcomeRecords.find((r) => r.opening === 'réserve' && r.banner === 'valdrenn')!
  assert.equal((await publicWorlds(db(), secret.id)).length, 0)
  await assert.rejects(
    tx((c) => manageReception(c, staff, { choix: 'tirer', maison: g.h })),
    /choisi/,
  )
})
test('CF17 · économie hors ligne, ration non stockable, Nacre réellement débitée et scénarios', () => {
  for (const cycles of [4, 26]) {
    const r = simulate({ cycles })
    assert.deepEqual(r.profils, [24, 24, 24, 24])
    assert.equal(r.rationsLocales, 48 * cycles)
    assert.equal(r.stockPasseurs, 24 + r.achatsNacre - r.franchissements)
    assert.equal(r.tarifsRéglés, 3 * r.franchissements)
    const strict = simulate({ cycles, preference: 'ruée agricole', alternatives: false })
    assert.equal(strict.attente, 72)
    const idle = simulate({ cycles, offerEvery: 100000, guildStock: 0, guildCash: 0 })
    assert.ok(idle.stocksFinaux.every((v) => v >= 0))
  }
})
test('AT03/AT05 · 154 WebP spécifiques, sources versionnées et réseau réciproque', async () => {
  const hashes = new Set()
  const all = [
    ...catalogue.systems.map((s) => 's/' + s.id),
    ...catalogue.planets.map((w) => 'p/' + w.id),
    ...welcomeRecords.map((w) => 'p/' + w.id),
  ]
  for (const key of all) {
    const [system, offset, n] = (index as unknown as Record<string, [string, number, number]>)[key]
    const pack = await readFile('data/atlas/' + system + '.pack')
    const b = pack.subarray(offset, offset + n)
    assert.equal(b.toString('ascii', 8, 12), 'WEBP')
    hashes.add(createHash('sha256').update(b).digest('hex'))
  }
  assert.equal(hashes.size, 154)
  assert.equal(
    catalogue.systems.reduce((n, s) => n + s.links.length, 0),
    24,
  )
  for (const s of catalogue.systems)
    for (const link of s.links)
      assert.ok(catalogue.systems.find((k) => k.name === link)?.links.includes(s.name))
})
