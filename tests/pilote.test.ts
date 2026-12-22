import { chooseWorld, activeChoice } from '../lib/reservations'
import { seedAtlasReview } from '../lib/welcome-catalogue'
import { manageReception, worldEdition, availableWorlds } from '../lib/reception'
import { defaultArms, studioArms, validArms, contrast } from '../lib/armorial'
import { shieldSvg } from '../lib/armorial-server'
import { charges, searchFigures } from '../lib/figures'
import { publicCousins } from '../lib/genealogy'
import { rankLabel } from '../lib/identity'
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises'
import pg from 'pg'
import { closeTestPool, startCluster } from './cluster'
import { books, catalogue, startingJobs } from '../lib/catalogue'
import { allowed, one, pool, rows, transaction, safePath, type Actor, type Fields } from '../lib/db'
import { digest, register, consume, login, session, askLink, TERMS } from '../lib/auth'
import { migrate, setStaff } from '../lib/setup'
import {
  foundation,
  apply,
  application,
  invite,
  redeem,
  leave,
  agree,
  seat,
  directorySettings,
} from '../lib/recruit'
import { homage, submitHouse, recognize, invest, fiefAdmin } from '../lib/founding'
import { saveSheet, reviewSheet, getPerson } from '../lib/characters'
import {
  familyAction,
  editWork,
  staffAction,
  publicFamily,
  publicPeople,
  publicWorks,
} from '../lib/community'
import { canonEdit } from '../lib/publication'
import {
  proposeHistorical,
  declareStatus,
  latestDeclaration,
  reviewDeclaration,
  revokeRecognition,
} from '../lib/nobility'
import { historicalReferences } from '../lib/history'
import { snapshot, restore } from '../lib/backup'

import { tmpdir } from 'node:os'
import { join } from 'node:path'
let local: string
let cluster: Awaited<ReturnType<typeof startCluster>>, admin: Actor, duke: Actor, editor: Actor
const tx = transaction,
  db = () => pool()
const makeActor = async (name: string, kind = 'player'): Promise<Actor> => {
  const a = await one(
    db(),
    `INSERT INTO accounts(alias,email,hash,verified,kind,terms) VALUES($1,$2,'unused',true,$3,$4) RETURNING id`,
    [name, randomUUID() + '@example.test', kind, TERMS],
  )
  return { id: a!.id, elevated: false }
}
const current = async (id: string) =>
  String((await one(db(), 'SELECT revision FROM houses WHERE id=$1', [id]))!.revision)
const makeFoundation = async (a: Actor, name = 'Maison ' + randomUUID()) =>
  tx((c) =>
    foundation(c, a, {
      suzerain: 'valdrenn',
      nom: name,
      devise: 'Une devise de test',
      présentation: 'Campagne de test',
      armes: 'Écu de test',
      couleurs: 'Ivoire',
    }),
  )
const readyFields: Fields = {
  nom: 'Personnage pilote',
  origine: 'Meros',
  présentation: 'Notice publique',
  histoire: 'Histoire secrète du test',
  ambition: 'Réunir les guildes',
  métier: 'DIPLOMATE',
  complément: 'HERALDIQUE',
  rumeur1: 'Rumeur confidentielle A',
  rumeur2: 'Rumeur confidentielle B',
  rumeur3: 'Rumeur confidentielle C',
  cercle1: 'Régie',
  cercle2: 'Maison',
  cercle3: 'Public RP',
  publication: 'oui',
}
async function sheet(a: Actor, identity: Fields = {}) {
  const p = (await getPerson(db(), a.id))!
  await tx((c) =>
    saveSheet(c, a, {
      ...readyFields,
      ...identity,
      nom: 'Nom ' + a.id.slice(0, 8),
      choix: 'soumettre',
      revision: String(p.revision),
    }),
  )
  const submitted = (await getPerson(db(), a.id))!
  await tx((c) =>
    reviewSheet(c, admin, {
      id: p.id,
      revision: String(submitted.revision),
      choix: 'approuvé',
      motif: '',
    }),
  )
}
async function reserveFor(id: string, fief?: string) {
  const h = (await one(db(), 'SELECT founder,overlord,revision FROM houses WHERE id=$1', [id]))!
  const old = await activeChoice(db(), id)
  const world = fief || old?.fief || (await availableWorlds(db(), id, h.overlord))[0]?.id
  return tx((c) =>
    chooseWorld(
      c,
      { id: h.founder, elevated: false },
      {
        maison: id,
        choix: 'réserver',
        confirmer: 'oui',
        fief: world,
        revision: String(h.revision),
      },
    ),
  )
}
async function add(h: string, founder: Actor, actor: Actor) {
  const token = await tx((c) => invite(c, founder, { maison: h }))
  await tx((c) => redeem(c, actor, { jeton: token }))
  return token
}
async function approvedHomage(h: string, founder: Actor) {
  const rev = await current(h)
  await tx((c) =>
    homage(c, founder, {
      maison: h,
      revision: rev,
      choix: 'proposer',
      clauses: 'Protection, service, modalités et révision.',
    }),
  )
  const he = await one(db(), 'SELECT max(version) AS v FROM homages WHERE house=$1', [h])
  await tx((c) => homage(c, duke, { maison: h, choix: 'accepté', acte: String(he!.v) }))
}
async function submit(h: string, who: Actor, group: Actor[]) {
  const rev = await current(h)
  return tx((c) =>
    submitHouse(c, who, { maison: h, revision: rev, membres: group.map((x) => x.id).join(',') }),
  )
}
let firstHouse = '',
  firstGroup: Actor[] = [],
  solo: Actor
before(async () => {
  local = await mkdtemp(join(tmpdir(), 'outremondes-integration-'))
  process.env.OUTREMONDES_LOCAL_DIR = local
  cluster = await startCluster()
  process.env.DATABASE_URL = cluster.url
  process.env.CAMPAIGN_KIND = 'test'
  process.env.MAIL_MODE = 'file'
  process.env.APP_URL = 'http://localhost:3000'
  await migrate()
  await tx(seedAtlasReview)
  admin = { ...(await makeActor('Régie')), elevated: true }
  duke = await makeActor('Recruteur')
  editor = await makeActor('Arts')
  await tx(async (c) => {
    await setStaff(c, admin.id)
    for (const role of ['recruter', 'hommage'])
      await c.query('INSERT INTO mandates(account,role,scope) VALUES($1,$2,$3)', [
        duke.id,
        role,
        'valdrenn',
      ])
    await c.query("INSERT INTO mandates(account,role,scope) VALUES($1,'éditer','arts')", [
      editor.id,
    ])
    await c.query("UPDATE houses SET open=true WHERE id IN ('valdrenn','varkhan')")
    await c.query("INSERT INTO mandates(account,role,scope) VALUES($1,'recruter','varkhan')", [
      duke.id,
    ])
  })
})
after(async () => {
  await closeTestPool(pool())
  if (cluster) await cluster.stop()
  if (local) await rm(local, { recursive: true, force: true })
})
test('T01, T63–65 · sept guides, neuf livres publics et aucun chapitre scellé', async () => {
  const library = await books()
  assert.equal(library.filter((b) => b.category === 'guide').length, 7)
  assert.equal(library.filter((b) => b.category === 'monde').length, 9)
  assert.equal(library.filter((b) => b.slug === 'regles-viii').length, 0)
  assert.doesNotMatch(
    JSON.stringify(library.find((b) => b.slug === 'monde-8')),
    /Seconde partie|archives scellées/i,
  )
  assert.equal(catalogue.jobs.length, 22)
  for (const job of catalogue.jobs) {
    assert.equal(new Set([...job.initial, ...job.options]).size, job.initial.length + job.options.length)
  }
  assert.equal(catalogue.planets.length, 25)
  assert.equal(
    catalogue.systems.reduce((n, s) => n + s.links.length, 0),
    24,
  )
})
test('T02–07 · vérification, reprise, lien utilisé et récupération avec révocation', async () => {
  const email = 'auth-' + randomUUID() + '@example.test',
    pw = 'mot-de-passe-fiable-de-test'
  const link = async () => {
    for (const file of (await readdir(join(local, 'courrier'))).sort().reverse()) {
      const m = JSON.parse(await readFile(join(local, 'courrier', file), 'utf8'))
      if (m.to === email) return new URL(m.body).searchParams.get('jeton')!
    }
    throw Error('Courrier absent')
  }
  await register({
    email,
    pseudonyme: 'Essai',
    password: pw,
    conditions: 'oui',
    suite: '/maisons/valdrenn',
  })
  await assert.rejects(login({ email, password: pw }), /Confirmez/)
  const key = await link()
  assert.equal(await consume({ jeton: key }, 'verification'), '/maisons/valdrenn')
  await assert.rejects(consume({ jeton: key }, 'verification'), /expiré/)
  const s = await login({ email, password: pw })
  assert.equal(s.dest, '/maisons/valdrenn')
  assert.ok(await session(s.raw))
  await askLink({ email }, 'reset')
  await consume({ jeton: await link(), password: 'nouveau-mot-de-passe-test' }, 'reset')
  assert.equal(await session(s.raw), null)
  await assert.rejects(login({ email, password: pw }))
  assert.equal(safePath('//exemple.test'), '/accueil')
  await askLink({ email: 'absent@example.test' }, 'reset')
})
test('T08–14, T28–36 · candidatures concurrentes, métier, examen et patrimoine personnel', async () => {
  solo = await makeActor('Joueur seul')
  for (const h of ['valdrenn', 'varkhan'])
    await tx((c) => apply(c, solo, { maison: h, message: 'Bonjour' }))
  const requests = await rows(db(), 'SELECT id FROM applications WHERE account=$1 ORDER BY house', [
    solo.id,
  ])
  await assert.rejects(
    tx((c) => application(c, editor, { id: requests[0].id, choix: 'proposée' })),
    /mandat/,
  )
  for (const x of requests) await tx((c) => application(c, duke, { id: x.id, choix: 'proposée' }))
  const decisions = await Promise.allSettled(
    requests.map((x) => tx((c) => application(c, solo, { id: x.id, choix: 'confirmer' }))),
  )
  assert.equal(decisions.filter((x) => x.status === 'fulfilled').length, 1)
  assert.ok(await seat(db(), solo.id))
  const p = (await getPerson(db(), solo.id))!
  await assert.rejects(
    tx((c) =>
      saveSheet(c, solo, {
        ...readyFields,
        complément: 'CHAMP',
        choix: 'soumettre',
        revision: String(p.revision),
      }),
    ),
    /compétences/,
  )
  await sheet(solo)
  const active = (await getPerson(db(), solo.id))!
  assert.equal(active.state, 'actif')
  assert.equal(active.skills.length, 4)
  assert.deepEqual(
    (await one(db(), 'SELECT goods FROM grants WHERE beneficiary=$1', [active.id]))!.goods,
    { 'sceaux rouges': 3, crédits: 3, prestige: 3 },
  )
  const projection = await one(db(), publicPeople + ' AND p.id=$1', [active.id])
  assert.ok(projection)
  assert.doesNotMatch(JSON.stringify(projection), /Rumeur|Histoire secrète|@example/)
  await assert.rejects(
    tx((c) => leave(c, solo)),
    /préparatoire/,
  )
})
test('T03 · une suspension pendant la relecture empêche l’activation individuelle', async () => {
  const a = await makeActor('Compte en relecture')
  await tx((c) => apply(c, a, { maison: 'valdrenn' }))
  const applicationId = (await one(db(), 'SELECT id FROM applications WHERE account=$1', [a.id]))!
    .id
  await tx((c) => application(c, duke, { id: applicationId, choix: 'proposée' }))
  await tx((c) => application(c, a, { id: applicationId, choix: 'confirmer' }))
  const p = (await getPerson(db(), a.id))!
  await tx((c) =>
    saveSheet(c, a, { ...readyFields, choix: 'soumettre', revision: String(p.revision) }),
  )
  await db().query('UPDATE accounts SET suspended=true WHERE id=$1', [a.id])
  const next = (await getPerson(db(), a.id))!
  await assert.rejects(
    tx((c) =>
      reviewSheet(c, admin, { id: p.id, revision: String(next.revision), choix: 'approuvé' }),
    ),
    /compte vérifié/,
  )
  assert.equal((await getPerson(db(), a.id))!.state, 'soumis')
  assert.equal((await rows(db(), 'SELECT 1 FROM grants WHERE beneficiary=$1', [p.id])).length, 0)
})

test('T09, T11, T13, T14 · retrait, expiration, relance et conservation du brouillon', async () => {
  const a = await makeActor('Candidat')
  await tx((c) => apply(c, a, { maison: 'valdrenn' }))
  const req = (await one(db(), 'SELECT id FROM applications WHERE account=$1', [a.id]))!
  await tx((c) => application(c, a, { id: req.id, choix: 'relancer' }))
  await assert.rejects(
    tx((c) => application(c, a, { id: req.id, choix: 'relancer' })),
    /relance/,
  )
  await tx((c) => application(c, duke, { id: req.id, choix: 'proposée' }))
  await db().query("UPDATE applications SET expires=now()-interval '1 hour' WHERE id=$1", [req.id])
  await assert.rejects(
    tx((c) => application(c, a, { id: req.id, choix: 'confirmer' })),
    /offre/,
  )
  await tx((c) => application(c, duke, { id: req.id, choix: 'refusée' }))
  const founder = await makeActor('Fondatrice'),
    h = await makeFoundation(founder)
  await add(h, founder, a)
  const p = (await getPerson(db(), a.id))!
  await tx((c) => saveSheet(c, a, { nom: 'Brouillon gardé', revision: String(p.revision) }))
  await tx((c) => leave(c, a))
  assert.equal((await getPerson(db(), a.id))?.sheet.nom, 'Brouillon gardé')
  assert.equal(await seat(db(), a.id), undefined)
})
test('CF10–CF11 · T15–26, T45, T58–61 · fondation à six, septième en attente, double reconnaissance et investiture', async () => {
  const founder = await makeActor('Fondateur')
  firstHouse = await makeFoundation(founder)
  const h = firstHouse
  await reserveFor(h, 'acc-aulneve')
  firstGroup = [founder]
  await sheet(founder)
  await approvedHomage(h, founder)
  for (let i = 0; i < 5; i++) await tx((c) => invite(c, founder, { maison: h }))
  await assert.rejects(submit(h, founder, firstGroup), /cinq/)
  for (let i = 0; i < 5; i++) {
    const m = await makeActor('Compagnon ' + i)
    firstGroup.push(m)
    const raw = await add(h, founder, m)
    await assert.rejects(
      tx((c) => redeem(c, m, { jeton: raw })),
      /utilisée/,
    )
    await sheet(m)
    if (i === 3) await assert.rejects(submit(h, founder, firstGroup), /cinq/)
  }
  const seventh = await makeActor('Septième')
  await add(h, founder, seventh)
  await submit(h, founder, firstGroup)
  const rev = await current(h)
  const replay = await Promise.allSettled(
    [1, 2].map(() =>
      tx((c) => recognize(c, admin, { maison: h, revision: rev, choix: 'reconnu' })),
    ),
  )
  assert.equal(replay.filter((x) => x.status === 'fulfilled').length, 2)
  assert.equal(
    (await one(db(), "SELECT count(*)::int n FROM seats WHERE house=$1 AND state='actif'", [h]))!.n,
    6,
  )
  assert.equal((await seat(db(), seventh.id))!.state, 'préparatoire')
  assert.equal((await getPerson(db(), seventh.id))!.state, 'brouillon')
  assert.equal((await one(db(), 'SELECT count(*)::int n FROM titles WHERE house=$1', [h]))!.n, 1)
  assert.equal(
    (await one(db(), 'SELECT count(*)::int n FROM grants WHERE beneficiary=$1', [h]))!.n,
    2,
  )
  assert.equal((await one(db(), 'SELECT mode FROM houses WHERE id=$1', [h]))!.mode, 'Conservation')
  await Promise.all([1, 2].map(() => tx((c) => invest(c, admin, h, 'acc-aulneve'))))
  assert.deepEqual(
    (await one(db(), "SELECT goods FROM grants WHERE beneficiary=$1 AND kind='premier-fief'", [h]))!
      .goods,
    { vivres: 4, alliages: 2, Nacre: 1, légion: 1 },
  )
  assert.deepEqual(
    await one(db(), "SELECT holder,controller,ancestral FROM fiefs WHERE id='acc-aulneve'"),
    { holder: h, controller: h, ancestral: h },
  )
  assert.equal(
    (await one(db(), 'SELECT count(*)::int n FROM grants WHERE beneficiary=$1', [h]))!.n,
    2,
  )
})
test('T19–21, T27 · révocation, consentement renouvelé et exclusion des PNJ', async () => {
  const f = await makeActor('Second fondateur'),
    h = await makeFoundation(f),
    mate = await makeActor('Compagnon'),
    npc = await makeActor('PNJ', 'npc')
  const raw = await tx((c) => invite(c, f, { maison: h }))
  const i = await one(db(), 'SELECT id FROM invitations WHERE digest=$1', [digest(raw)])
  await tx((c) => invite(c, f, { maison: h, révoquer: i!.id }))
  await assert.rejects(tx((c) => redeem(c, mate, { jeton: raw })))
  await add(h, f, mate)
  await approvedHomage(h, f)
  await approvedHomage(h, f)
  const terms = (await one(db(), 'SELECT terms_revision FROM houses WHERE id=$1', [h]))!
    .terms_revision
  assert.notEqual((await seat(db(), mate.id))!.agreement, terms)
  await tx((c) => agree(c, mate, { maison: h, termes: String(terms) }))
  assert.equal((await seat(db(), mate.id))!.agreement, terms)
  const team = [f, mate, npc]
  await add(h, f, npc)
  for (let i = 0; i < 3; i++) {
    const m = await makeActor('Équipier')
    team.push(m)
    await add(h, f, m)
  }
  for (const m of team) await sheet(m)
  await assert.rejects(submit(h, f, team), /cinq/)
  const extra = await makeActor('Sixième joueur')
  await add(h, f, extra)
  await sheet(extra)
  await reserveFor(h)
  const eligible = team.filter((a) => a.id !== npc.id).concat(extra)
  await submit(h, f, eligible)
  const old = await current(h)
  await tx((c) => leave(c, mate))
  await assert.rejects(
    tx((c) => recognize(c, admin, { maison: h, revision: old, choix: 'reconnu' })),
    /changé/,
  )
})
test('T46–49, T56 · consentements facultatifs, absence de cycles et profils historiques', async () => {
  const [a, b] = firstGroup,
    ha = firstHouse,
    pa = (await getPerson(db(), a.id))!,
    pb = (await getPerson(db(), b.id))!
  await tx((c) => directorySettings(c, a, { maison: ha, visible: 'oui', ouvert: 'oui' }))
  await tx((c) => familyAction(c, a, { choix: 'proposer', personne: pb.id, lien: 'union' }))
  const ur = await one(db(), "SELECT id FROM family WHERE kind='union' AND proposed_by=$1", [a.id])
  await tx((c) => familyAction(c, b, { choix: 'refuser', id: ur!.id }))
  assert.equal((await seat(db(), b.id))!.state, 'actif')
  for (const [actor, other, receiver] of [
    [a, pb, b],
    [b, pa, a],
  ] as const) {
    await tx((c) =>
      familyAction(c, actor, {
        choix: 'proposer',
        personne: other.id,
        lien: 'filiation',
        sens: 'parent',
      }),
    )
    const link = (await one(
      db(),
      "SELECT id FROM family WHERE kind='filiation' AND proposed_by=$1",
      [actor.id],
    ))!
    await tx((c) => familyAction(c, receiver, { choix: 'accepter', id: link.id }))
  }
  const links = await rows(db(), "SELECT id FROM family WHERE state='consenti'")
  for (const l of links)
    await tx((c) => familyAction(c, a, { choix: 'accord-maison', maison: ha, id: l.id }))
  const results = await Promise.allSettled(
    links.map((l) => tx((c) => familyAction(c, admin, { choix: 'reconnaître', id: l.id }))),
  )
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal((await publicFamily(db(), ha)).length, 1)
  await tx((c) =>
    familyAction(c, admin, {
      choix: 'historique',
      maison: ha,
      nom: 'Ancêtre du test',
      présentation: 'Personnage historique.',
    }),
  )
  const hist = await one(db(), publicPeople + ' AND p.historical AND p.house=$1', [ha])
  assert.ok(hist)
  assert.equal((await rows(db(), 'SELECT * FROM grants WHERE beneficiary=$1', [hist.id])).length, 0)
})
test('T37, T50–57 · mandats éditoriaux, version concurrente et séparation des effets', async () => {
  const author = firstGroup[0],
    p = (await getPerson(db(), author.id))!,
    initial = {
      titre: 'Complainte des portes',
      texte: 'Première rédaction',
      sources: 'Témoignage RP',
      catégorie: 'Complainte',
      références: p.id,
      choix: 'proposer',
    }
  await tx((c) => editWork(c, author, initial))
  const e = (await one(db(), 'SELECT work,version FROM editions WHERE author=$1', [author.id]))!
  assert.equal((await rows(db(), publicWorks + ' AND w.id=$1', [e.work])).length, 0)
  const decision = { ouvrage: e.work, version: String(e.version), choix: 'publier' }
  await assert.rejects(tx((c) => editWork(c, author, decision)))
  await assert.rejects(tx((c) => editWork(c, duke, decision)))
  await tx((c) => editWork(c, editor, decision))
  for (const texte of ['Seconde version A', 'Seconde version B'])
    await tx((c) => editWork(c, author, { ...initial, texte, ouvrage: e.work, base: '1' }))
  const results = await Promise.allSettled(
    ['2', '3'].map((version) => tx((c) => editWork(c, editor, { ...decision, version }))),
  )
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal((await rows(db(), publicWorks + ' AND w.id=$1', [e.work])).length, 1)
  assert.equal(
    (await rows(db(), 'SELECT goods FROM grants WHERE beneficiary=$1', [p.id])).length,
    1,
  )
  await tx((c) =>
    staffAction(c, admin, {
      choix: 'mandat',
      rôle: 'éditer',
      portée: 'arts',
      compte: editor.id,
      opération: 'retirer',
      motif: 'Fin de mandat',
    }),
  )
  assert.equal(await allowed(db(), editor, 'éditer', 'arts'), false)
})
test('CF11 · T23, T26 · deux régisseurs investissent le même fief pour deux Maisons, puis l’autre dossier reprend', async () => {
  const secondReg = await makeActor('Régisseur de relève')
  secondReg.elevated = true
  await tx((c) => setStaff(c, secondReg.id))
  const applicants = []
  for (const label of ['A', 'B']) {
    const founder = await makeActor('Fondateur ' + label),
      maison = await makeFoundation(founder)
    await reserveFor(maison)
    const group = [founder]
    await approvedHomage(maison, founder)
    for (let i = 0; i < 5; i++) {
      const m = await makeActor('Compagnon ' + label + i)
      group.push(m)
      await add(maison, founder, m)
    }
    for (const m of group) await sheet(m)
    await submit(maison, founder, group)
    applicants.push({ maison, revision: await current(maison), choix: 'reconnu' })
  }
  const planet = (await activeChoice(db(), applicants[0].maison))!.fief
  const attempts = await Promise.allSettled(
    applicants.map((f, i) =>
      tx((c) => recognize(c, i ? secondReg : admin, { ...f, fief: planet })),
    ),
  )
  assert.equal(attempts.filter((r) => r.status === 'fulfilled').length, 1)
  const other = applicants[attempts.findIndex((r) => r.status === 'rejected')]
  assert.equal(
    (await one(db(), 'SELECT state FROM houses WHERE id=$1', [other.maison]))!.state,
    'soumis',
  )
  assert.equal(
    (await one(db(), 'SELECT count(*)::int n FROM acts WHERE house=$1', [other.maison]))!.n,
    0,
  )
  assert.equal(
    (await one(db(), "SELECT count(*)::int n FROM people WHERE house=$1 AND state='actif'", [
      other.maison,
    ]))!.n,
    0,
  )
  await tx((c) => recognize(c, admin, other))
  assert.equal(
    (await one(db(), 'SELECT count(*)::int n FROM grants WHERE beneficiary=$1', [other.maison]))!.n,
    2,
  )
})

test('T32, T35 · correction motivée puis approbation d’une nouvelle fiche avec le rôle requis', async () => {
  const f = await makeActor('Correction'),
    h = await makeFoundation(f)
  const draft = (await getPerson(db(), f.id))!
  await tx((c) =>
    saveSheet(c, f, { ...readyFields, choix: 'soumettre', revision: String(draft.revision) }),
  )
  const submitted = (await getPerson(db(), f.id))!
  await assert.rejects(
    tx((c) =>
      reviewSheet(c, f, { id: draft.id, choix: 'approuvé', revision: String(submitted.revision) }),
    ),
  )
  await tx((c) =>
    reviewSheet(c, admin, {
      id: draft.id,
      choix: 'correction',
      motif: 'Préciser l’origine.',
      revision: String(submitted.revision),
    }),
  )
  const corrected = (await getPerson(db(), f.id))!
  assert.equal(corrected.review, 'Préciser l’origine.')
  await assert.rejects(
    tx((c) =>
      saveSheet(c, f, {
        ...readyFields,
        ban: 'Rôle inconnu',
        revision: String(corrected.revision),
      }),
    ),
  )
  await sheet(f)
  assert.equal((await getPerson(db(), f.id))!.state, 'approuvé')
  assert.equal(
    (await rows(db(), 'SELECT 1 FROM grants WHERE beneficiary=ANY($1)', [[h, draft.id]])).length,
    0,
  )
})

test('T48–49 · les lignages attestés relient les Maisons et peuvent être réimportés', async () => {
  await tx(historicalReferences)
  await tx(historicalReferences)
  const ancestor = await one(db(), publicPeople + " AND p.sheet->>'nom'='Mira Valdrenn'")
  const child = await one(db(), publicPeople + " AND p.sheet->>'nom'='Yselle I Valdrenn'")
  assert.ok(ancestor?.historical && child?.historical)
  const links = await publicFamily(db(), ancestor.id, true)
  assert.ok(links.some((l) => l.kind === 'filiation' && l.b === child.id))
  assert.ok(
    links.some(
      (l) => l.kind === 'union' && (l.nom_a === 'Hélian Sereïm' || l.nom_b === 'Hélian Sereïm'),
    ),
  )
  assert.equal(
    (await rows(db(), 'SELECT * FROM grants WHERE beneficiary=$1', [ancestor.id])).length,
    0,
  )
})

async function projectForNobility(identities: Fields[] = [], protectedIntake = false) {
  const founder = await makeActor('Origine du projet'),
    id = await makeFoundation(founder),
    actors = [founder]
  if (protectedIntake) {
    const hidden = await db().query(
      "UPDATE welcome_worlds SET published=false WHERE banner='valdrenn' AND published RETURNING fief",
    )
    try {
      const revision = await current(id)
      await tx((c) =>
        chooseWorld(c, founder, { maison: id, choix: 'protégé', confirmer: 'oui', revision }),
      )
    } finally {
      await db().query('UPDATE welcome_worlds SET published=true WHERE fief=ANY($1)', [
        hidden.rows.map((w) => w.fief),
      ])
    }
  } else await reserveFor(id)
  for (let i = 1; i < 6; i++) {
    const a = await makeActor('Compagnon ' + i)
    await add(id, founder, a)
    actors.push(a)
  }
  await approvedHomage(id, founder)
  const people = []
  for (const [i, a] of actors.entries()) {
    await sheet(a, identities[i])
    people.push((await getPerson(db(), a.id))!.id as string)
  }
  return { id, actors, people, founder }
}
async function claimFor(a: Actor, fields: Fields) {
  const p = (await getPerson(db(), a.id))!,
    old = await latestDeclaration(db(), p.id)
  return tx((c) =>
    declareStatus(c, a, p.id, {
      situation: 'LINEAGE',
      fondement: 'ADMISSION',
      provenance: 'Acte RP confidentiel N05',
      consentement: 'oui',
      déclarationRevision: String(old?.revision || 0),
      ...fields,
    }),
  )
}
const projection = (person: string) => one(db(), publicPeople + ' AND p.id=$1', [person])
const currentStatus = async (person: string) =>
  Boolean(
    (await one(db(), 'SELECT eligible FROM public_nobility WHERE person=$1', [person]))?.eligible,
  )
async function familyLink(a: Actor, b: Actor, kind: string) {
  const pb = (await getPerson(db(), b.id))!
  await tx((c) =>
    familyAction(c, a, { choix: 'proposer', personne: pb.id, lien: kind, sens: 'parent' }),
  )
  const value = (await one(
    db(),
    "SELECT id FROM family WHERE proposed_by=$1 AND state='proposé' AND kind=$2",
    [a.id, kind],
  ))!
  await tx((c) => familyAction(c, b, { choix: 'accepter', id: value.id }))
  const holder = (await one(db(), 'SELECT founder FROM houses WHERE id=$1', [pb.house]))!.founder
  await tx((c) =>
    familyAction(
      c,
      { id: holder, elevated: false },
      { choix: 'accord-maison', maison: pb.house, id: value.id },
    ),
  )
  await tx((c) => familyAction(c, admin, { choix: 'reconnaître', id: value.id }))
  return value.id as string
}

test('N01–N03 · six voix, quatre nobles explicites, deux motifs du Lord et aucun droit du seul mariage', async () => {
  for (const immediate of [false, true]) {
    const { id, actors, people, founder } = await projectForNobility([], !immediate)
    await tx((c) => directorySettings(c, founder, { maison: id, visible: 'oui' }))
    await claimFor(founder, { visibilité: 'PUBLIC' })
    const kin = await familyLink(founder, actors[1], 'filiation'),
      adoption = await familyLink(founder, actors[2], 'adoption')
    await familyLink(founder, actors[4], 'union')
    await claimFor(actors[1], { fondement: 'FILIATION', parenté: kin, visibilité: 'PRIVATE' })
    await claimFor(actors[2], { fondement: 'ADOPTION', parenté: adoption, visibilité: 'PUBLIC' })
    await claimFor(actors[3], {})
    await assert.rejects(
      claimFor(actors[4], { fondement: 'FILIATION', parenté: kin }),
      /vous concernant/,
    )
    const payload = {
      maison: id,
      membres: actors.map((x) => x.id).join(','),
      nobles: people.slice(0, 4).join(','),
      nomLignage: 'Lignée du registre de test',
      revision: await current(id),
    }
    await tx((c) => submitHouse(c, founder, payload))
    let revision = await current(id)
    await claimFor(actors[3], { provenance: 'Amendement de consentement' })
    await assert.rejects(
      tx((c) => recognize(c, admin, { maison: id, choix: 'reconnu', revision })),
      /changé/,
    )
    const amended = await current(id)
    await tx((c) => submitHouse(c, founder, { ...payload, revision: amended }))
    revision = await current(id)
    const fief = (await activeChoice(db(), id))?.fief ?? ''
    const f = { maison: id, choix: 'reconnu', revision, fief: immediate ? fief : '' }
    await Promise.all([tx((c) => recognize(c, admin, f)), tx((c) => recognize(c, admin, f))])
    for (const [i, person] of people.entries()) assert.equal(await currentStatus(person), i < 4)
    const counts = await one(
      db(),
      `SELECT (SELECT count(*)::int FROM seats WHERE house=$1 AND state='actif') membres,
      (SELECT count(*)::int FROM titles WHERE house=$1 AND ended_at IS NULL) titres,
      (SELECT count(*)::int FROM grants WHERE beneficiary=$1 AND kind='trésor') trésor,
      (SELECT count(*)::int FROM nobility_recognitions n JOIN people p ON p.id=n.person WHERE p.house=$1 AND kind='LINEAGE') lignage,
      (SELECT count(*)::int FROM fiefs WHERE ancestral=$1) fiefs`,
      [id],
    )
    assert.deepEqual(counts, {
      membres: 6,
      titres: 1,
      trésor: 1,
      lignage: 4,
      fiefs: immediate ? 1 : 0,
    })
    if (!immediate) {
      const late = (await availableWorlds(db(), id, 'valdrenn'))[0].id
      await reserveFor(id, late)
      await Promise.all([
        tx((c) => invest(c, admin, id, late)),
        tx((c) => invest(c, admin, id, late)),
      ])
      assert.equal(
        (await rows(db(), "SELECT 1 FROM grants WHERE beneficiary=$1 AND kind='trésor'", [id]))
          .length,
        1,
      )
      assert.equal(
        (
          await rows(db(), "SELECT 1 FROM grants WHERE beneficiary=$1 AND kind='premier-fief'", [
            id,
          ])
        ).length,
        1,
      )
      assert.equal(
        (await rows(db(), 'SELECT 1 FROM welcome_waitlist WHERE house=$1', [id])).length,
        0,
      )
    }
    assert.deepEqual((await projection(people[0]))?.public_kinds, ['LINEAGE', 'TITLE'])
    const pub = (await projection(people[1]))!
    assert.equal(pub.eligible, true)
    assert.equal(pub.lord, false)
    assert.deepEqual(pub.public_kinds, [])
    assert.doesNotMatch(
      JSON.stringify([
        pub,
        await publicFamily(db(), id),
        await rows(db(), 'SELECT body FROM notifications WHERE account=$1', [actors[1].id]),
      ]),
      /Acte RP confidentiel|Amendement de consentement/,
    )
    assert.deepEqual((await projection(people[2]))?.public_kinds, ['LINEAGE'])
    const src = (await one(
      db(),
      "SELECT source FROM nobility_recognitions WHERE person=$1 AND kind='TITLE'",
      [people[0]],
    ))!.source
    const revoke = { nature: 'TITLE', acte: src, personne: people[0], motif: 'Fin du titre' }
    await tx((c) => revokeRecognition(c, admin, revoke))
    await tx((c) => revokeRecognition(c, admin, revoke))
    assert.deepEqual((await projection(people[0]))?.public_kinds, ['LINEAGE'])
    assert.equal((await projection(people[0]))?.lord, false)
    await tx((c) => revokeRecognition(c, admin, { ...revoke, nature: 'LINEAGE' }))
    await tx((c) => recognize(c, admin, f))
    assert.equal(await currentStatus(people[0]), false)
  }
})

test('N01 · lignage extérieur, mandats ciblés, consentement et acte personnel de mérite', async () => {
  const { id, actors, people, founder } = await projectForNobility()
  const herald = await makeActor('Héraut indépendant')
  await db().query("INSERT INTO mandates(account,role,scope) VALUES($1,'héraut','sereim')", [
    herald.id,
  ])
  await assert.rejects(claimFor(actors[1], { situation: 'EXTERNAL_NOBLE', lignage: 'inconnu' }))
  await assert.rejects(
    claimFor(actors[1], { situation: 'EXTERNAL_NOBLE', lignage: 'sereim', consentement: '' }),
  )
  await assert.rejects(claimFor(actors[1], { situation: 'DUC' }))
  await assert.rejects(claimFor(actors[1], { isNoble: 'true' }))
  const rev = await claimFor(actors[1], { situation: 'EXTERNAL_NOBLE', lignage: 'sereim' })
  const decision = {
    personne: people[1],
    déclarationRevision: String(rev),
    choix: 'reconnaître',
    attestation: 'Acte du héraut de Sereïm',
  }
  await assert.rejects(tx((c) => reviewDeclaration(c, duke, decision)))
  await db().query("INSERT INTO mandates(account,role,scope) VALUES($1,'héraut','sereim')", [
    actors[1].id,
  ])
  await assert.rejects(tx((c) => reviewDeclaration(c, actors[1], decision)))
  await assert.rejects(
    tx((c) => reviewDeclaration(c, herald, { ...decision, sourceActId: randomUUID() })),
  )
  await assert.rejects(tx((c) => reviewDeclaration(c, herald, { ...decision, attestation: '' })))
  await Promise.all([
    tx((c) => reviewDeclaration(c, herald, decision)),
    tx((c) => reviewDeclaration(c, herald, decision)),
  ])
  await claimFor(actors[2], {})
  await submit(id, founder, actors)
  const approval = { maison: id, revision: await current(id), choix: 'reconnu' }
  await tx((c) => recognize(c, admin, approval))
  assert.equal(await currentStatus(people[1]), true)
  assert.equal(await currentStatus(people[2]), false)
  const receipt = (await one(db(), 'SELECT source FROM nobility_recognitions WHERE person=$1', [
    people[1],
  ]))!.source
  await assert.rejects(
    db().query(
      "INSERT INTO nobility_recognitions(person,kind,source,visibility) VALUES($1,'MERIT',$2,'PUBLIC')",
      [people[2], receipt],
    ),
    /provenance/,
  )
  // A signed act supplied by a future module, never issued by a pilot action.
  const merit = (await one(
    db(),
    "INSERT INTO nobility_acts(act_type,person,signer,attest) VALUES('IMPERIAL_ENNOBLEMENT',$1,$2,'Acte d’essai d’un module futur') RETURNING id",
    [people[3], admin.id],
  ))!.id
  await db().query(
    "INSERT INTO nobility_recognitions(person,kind,source,visibility) VALUES($1,'MERIT',$2,'PRIVATE')",
    [people[3], merit],
  )
  await familyLink(actors[3], actors[4], 'filiation')
  assert.equal(await currentStatus(people[3]), true)
  assert.equal(await currentStatus(people[4]), false)
  const child = (await getPerson(db(), actors[4].id))!,
    honored = (await getPerson(db(), actors[3].id))!
  assert.equal(honored.skills.length, 4)
  assert.equal(child.skills.length, 4)
  assert.ok(!honored.skills.includes('CHAMP_CHEVALERESQUE'))
  assert.equal((await rows(db(), 'SELECT * FROM titles WHERE person=$1', [honored.id])).length, 0)
  assert.equal(
    (await rows(db(), 'SELECT * FROM grants WHERE beneficiary=$1', [honored.id])).length,
    1,
  )
})

test('N03 · un personnage historique nécessite un passage publié et une seconde autorité', async () => {
  await tx(historicalReferences)
  const p = (await one(
    db(),
    "SELECT id FROM people WHERE historical AND sheet->>'nom'='Yselle I Valdrenn'",
  ))!
  const source = (await books())
    .find((b) => b.slug === 'monde-2')!
    .body.find(
      ([, s]) => s.includes('Mira Valdrenn et Hélian Sereïm') && s.includes('Yselle I Valdrenn'),
    )!
  const f = { personne: p.id, lignage: 'valdrenn', livre: 'monde-2', citation: source[1] }
  await assert.rejects(tx((c) => proposeHistorical(c, editor, f)))
  await assert.rejects(tx((c) => proposeHistorical(c, admin, { ...f, livre: 'regles-viii' })))
  await assert.rejects(
    tx((c) =>
      proposeHistorical(c, admin, {
        ...f,
        citation: 'Texte qui ne figure dans aucun acte public.',
      }),
    ),
  )
  await tx((c) => proposeHistorical(c, admin, f))
  assert.equal(await currentStatus(p.id), false)
  const d = (await latestDeclaration(db(), p.id))!
  const decision = {
    personne: p.id,
    déclarationRevision: String(d.revision),
    choix: 'reconnaître',
    attestation: 'Sources dynastiques examinées pour la recette.',
  }
  await assert.rejects(tx((c) => reviewDeclaration(c, admin, decision)))
  const reviewer = { ...(await makeActor('Régie des archives')), elevated: true }
  await tx((c) => setStaff(c, reviewer.id))
  await tx((c) => reviewDeclaration(c, reviewer, decision))
  assert.equal(await currentStatus(p.id), true)
  assert.deepEqual((await projection(p.id))?.public_kinds, [])
  assert.equal((await rows(db(), 'SELECT 1 FROM titles WHERE person=$1', [p.id])).length, 0)
})

test('C01 et C02 · les 21 métiers de départ, leurs combinaisons et le Gardien des Cérémonials en jeu', async () => {
  const sacred = ['LAME_ENERGETIQUE', 'CHAMP_CHEVALERESQUE']
  assert.equal(catalogue.skills.filter((s) => !sacred.includes(s.id)).length, 29)
  assert.equal(catalogue.skills.filter((s) => sacred.includes(s.id)).length, 2)
  const guard = catalogue.jobs.find((j) => j.id === 'GARDIEN_CEREMONIALS')!
  assert.deepEqual(guard.initial, ['PROTOCOLE', 'CEREMONIAL', 'HERALDIQUE'])
  assert.deepEqual(guard.options, ['ARTS', 'CONTRATS', 'CHRONIQUE'])
  assert.equal(startingJobs.length,21)
  assert.ok(!startingJobs.some(j=>j.id==='GARDE'))
  for (const j of startingJobs)
    for (const extra of j.options) {
      const a = await makeActor(j.name)
      await tx((c) => apply(c, a, { maison: 'valdrenn' }))
      const req = (await one(db(), 'SELECT id FROM applications WHERE account=$1', [a.id]))!
      await tx((c) => application(c, duke, { id: req.id, choix: 'proposée' }))
      await tx((c) => application(c, a, { id: req.id, choix: 'confirmer' }))
      const p = (await getPerson(db(), a.id))!,
        f = {
          ...readyFields,
          choix: 'soumettre',
          revision: String(p.revision),
          métier: j.id,
          complément: extra,
        }
      await assert.rejects(
        tx((c) => saveSheet(c, a, { ...f, complément: sacred[0] })),
        /compétences/,
      )
      await assert.rejects(
        tx((c) => saveSheet(c, a, { ...f, complément: j.initial[0] })),
        /compétences/,
      )
      await tx((c) => saveSheet(c, a, f))
      const submitted = (await getPerson(db(), a.id))!
      await tx((c) =>
        reviewSheet(c, admin, {
          id: p.id,
          choix: 'approuvé',
          revision: String(submitted.revision),
        }),
      )
      const active = (await getPerson(db(), a.id))!
      assert.deepEqual(active.skills, [...j.initial, extra])
      assert.equal(active.rules, 'V0.5')
      await tx((c) =>
        saveSheet(c, a, {
          métier: 'AUTRE',
          revision: String(active.revision),
          présentation: 'Texte autorisé',
        }),
      )
      assert.equal((await getPerson(db(), a.id))?.profession, j.id)
      assert.equal(
        (await rows(db(), 'SELECT 1 FROM grants WHERE beneficiary=$1', [p.id])).length,
        1,
      )
      assert.equal(await currentStatus(p.id), false)
    }
})

test('Identité RP · formes de titre et désignations neutres des sept rangs', () => {
  const ranks = [
    'LORD',
    'BARON',
    'COMTE',
    'COMTE_ELECTEUR',
    'DUC',
    'EMPEREUR',
    'CHEVALIER',
  ] as const
  assert.deepEqual(
    ranks.map((r) => rankLabel(r, 'féminine')),
    ['Lady', 'Baronne', 'Comtesse', 'Comtesse électrice', 'Duchesse', 'Impératrice', 'Chevalière'],
  )
  for (const rank of ranks) {
    assert.equal(rankLabel(rank), rankLabel(rank, 'neutre'))
    assert.notEqual(rankLabel(rank, 'neutre'), rankLabel(rank, 'masculine'))
  }
})

test('Identité RP · même fondation, métier, compétences et droits dans les quatre parcours', async () => {
  for (const form of ['masculine', 'féminine']) {
    const { id, actors, people, founder } = await projectForNobility([
      {
        genre: form === 'féminine' ? 'femme' : 'homme',
        formeAdresse: form,
        diffusionAdresse: 'publique',
        pronoms: 'Pronom réservé',
        diffusionIdentité: 'privée',
      },
      { genre: 'homme', formeAdresse: 'féminine' },
      { genre: 'femme' },
      { genre: 'autre', autodésignation: 'Autre identité RP', diffusionIdentité: 'publique' },
      { genre: '' },
      {},
    ])
    await tx((c) => directorySettings(c, founder, { maison: id, visible: 'oui' }))
    await submit(id, founder, actors)
    const revision = await current(id)
    await tx((c) => recognize(c, admin, { maison: id, choix: 'reconnu', revision }))
    const profiles = await rows(db(), 'SELECT profession,skills,state FROM people WHERE house=$1', [
      id,
    ])
    assert.equal(profiles.length, 6)
    for (const profile of profiles) assert.deepEqual(profile, profiles[0])
    assert.equal(profiles[0].state, 'actif')
    assert.deepEqual((await projection(people[0]))?.identity, { formeAdresse: form })
    assert.deepEqual((await projection(people[1]))?.identity, {})
    assert.deepEqual((await projection(people[3]))?.identity, {
      genre: 'autre',
      autodésignation: 'Autre identité RP',
    })
    const mechanics = async () => ({
      titles: await rows(db(), 'SELECT * FROM titles WHERE house=$1', [id]),
      grants: await rows(
        db(),
        'SELECT * FROM grants WHERE beneficiary=ANY($1) ORDER BY beneficiary,kind',
        [[id, ...people]],
      ),
      mandates: await rows(db(), 'SELECT * FROM mandates WHERE account=$1', [founder.id]),
      account: await one(db(), 'SELECT * FROM accounts WHERE id=$1', [founder.id]),
      seat: await seat(db(), founder.id),
    })
    const before = await mechanics()
    assert.equal(before.titles.length, 1)
    assert.equal(before.titles[0].person, people[0])
    assert.equal(await allowed(db(), founder, 'recruter', id), true)
    assert.equal(await allowed(db(), actors[1], 'recruter', id), false)
    const p = (await getPerson(db(), founder.id))!
    const link = await familyLink(founder, actors[1], 'filiation')
    assert.ok(link)
    assert.equal((await publicFamily(db(), people[0], true))[0].address_a, form)
    await tx((c) =>
      saveSheet(c, founder, {
        revision: String(p.revision),
        genre: 'autre',
        autodésignation: 'Identité confidentielle',
        formeAdresse: 'neutre',
        diffusionAdresse: 'privée',
      }),
    )
    assert.deepEqual((await projection(people[0]))?.identity, {})
    assert.equal((await publicFamily(db(), people[0], true))[0].address_a, null)
    assert.equal((await projection(people[0]))?.lord, true)
    assert.deepEqual(await mechanics(), before)
    const edited = (await getPerson(db(), founder.id))!
    assert.deepEqual(edited.skills, p.skills)
    assert.equal(edited.sheet.pronoms, 'Pronom réservé')
    assert.equal(edited.sheet.présentation, p.sheet.présentation)
    await assert.rejects(
      tx((c) => saveSheet(c, founder, { revision: String(edited.revision), formeAdresse: 'DUC' })),
      /Choisissez une option d’identité dans la liste/,
    )
  }
})

test('CF18 · Armorial · chaque figure du catalogue possède une gravure exportable dans les deux positions', () => {
  assert.equal(new Set(charges).size, charges.length)
  assert.ok(searchFigures('fleur de lys').includes('Fleur'))
  assert.ok(searchFigures('phoenix').includes('Phénix'))
  assert.ok(searchFigures('chene arrache').includes('Chêne arraché'))
  const base = studioArms(defaultArms)
  const outlines = new Set<string>()
  for (const [index, charge] of charges.entries()) {
    const companion = charges[(index + 1) % charges.length]
    const composition = {
      ...base,
      charge,
      studio: { ...base.studio, companion, layout: 'En quartiers alternés' as const },
    }
    assert.ok(validArms(composition), charge)
    const svg = shieldSvg(composition)
    const first = /<g id="first"><path d="([^"]+)"/.exec(svg)?.[1]
    assert.ok(first, charge)
    outlines.add(first)
    assert.match(svg, /<g id="second"><path d="M/)
    assert.doesNotMatch(svg, /\/art\/armorial|undefined/)
  }
  assert.equal(outlines.size, charges.length)
})

test('Armorial · composition structurée, image exportable, contraste et réservation des figures historiques', async () => {
  const actor = await makeActor('Dessinatrice')
  const fields = {
    nom: 'Maison de la Comète',
    devise: 'Nos étoiles',
    présentation: 'Société test',
    armes: 'Comète',
    couleurs: 'Or et azur',
    suzerain: 'valdrenn',
    composition: JSON.stringify({ ...defaultArms, charge: 'Comète' }),
    origines: 'Archives du premier jour',
    branche: 'Meros',
    lignage: 'Auréal',
  }
  const id = await tx((c) => foundation(c, actor, fields))
  const d = await one(
    db(),
    'SELECT d.*,m.bytes FROM founding_designs d JOIN houses h ON h.id=d.house JOIN media m ON m.id=h.image WHERE h.id=$1',
    [id],
  )
  assert.equal(d?.composition.charge, 'Comète')
  assert.equal(d?.bytes.toString('ascii', 8, 12), 'WEBP')
  assert.equal(d?.lineage, 'Auréal')
  assert.ok(shieldSvg(d?.composition).startsWith('<svg'))
  assert.ok(contrast(d?.composition) >= 3)
  assert.equal(validArms({ ...defaultArms, charge: 'Cerf couronné de Valdrenn' }), false)
  const revision = await current(id)
  await assert.rejects(
    tx((c) =>
      foundation(c, actor, {
        ...fields,
        maison: id,
        revision,
        composition: JSON.stringify({ ...defaultArms, field: 'Or' }),
      }),
    ),
    /contrastées/,
  )
  assert.equal((await rows(db(), 'SELECT * FROM titles WHERE house=$1', [id])).length, 0)
})
test('CF16 · Premier fief · priorités, passage, réservation persistante, exception motivée et publication cosmétique', async () => {
  const { id, founder, actors } = await projectForNobility()
  const local = (await activeChoice(db(), id))!.fief,
    adjacent = 'recette-halys'
  await tx(async (c) => {
    await c.query(
      "INSERT INTO fiefs(id,name,system_name,kind) VALUES($1,'Accueil de Halys','Halys','accueil')",
      [adjacent],
    )
    await c.query(
      "INSERT INTO reception_policies(fief,viable,official,reason) VALUES($1,true,false,'Recette dédiée')",
      [adjacent],
    )
    await c.query(
      "INSERT INTO atlas_reviews(asset,approved,reason) VALUES($1,true,'Planche de recette hors canon')",
      ['p/' + adjacent],
    )
    await c.query(
      "INSERT INTO welcome_worlds(fief,banner,profile,opening,published,content_version,record) VALUES($1,'valdrenn','Mixte','ouvert',true,'test','{}')",
      [adjacent],
    )
  })
  const pass = {
    choix: 'passage',
    suzerain: 'valdrenn',
    destination: 'Halys',
    fonctionnelle: 'oui',
    autorisé: 'oui',
    motif: 'Mandat de passage',
  }
  assert.ok(!(await availableWorlds(db(), id, 'valdrenn')).some((x) => x.id === adjacent))
  await tx((c) => manageReception(c, admin, pass))
  assert.ok((await availableWorlds(db(), id, 'valdrenn')).some((x) => x.id === adjacent))
  const initial = await activeChoice(db(), id)
  assert.equal(initial!.fief, local)
  await Promise.all([reserveFor(id), reserveFor(id)])
  assert.equal(
    (await rows(db(), 'SELECT * FROM world_reservations WHERE house=$1', [id])).length,
    1,
  )
  await submit(id, founder, actors)
  await assert.rejects(
    tx((c) =>
      recognize(c, admin, { maison: id, revision: String(1), choix: 'reconnu', fief: adjacent }),
    ),
  )
  await assert.rejects(
    tx((c) =>
      manageReception(c, founder, {
        choix: 'invalider',
        réservation: initial!.id,
        motif: 'Autre préférence',
      }),
    ),
  )
  await tx((c) =>
    manageReception(c, admin, { choix: 'profil', fief: local, motif: 'Profil suspendu' }),
  )
  await tx((c) =>
    manageReception(c, admin, {
      choix: 'invalider',
      réservation: initial!.id,
      motif: 'Profil devenu non viable',
    }),
  )
  await reserveFor(id, adjacent)
  await approvedHomage(id, founder)
  const terms = (await one(db(), 'SELECT terms_revision FROM houses WHERE id=$1', [id]))!
    .terms_revision
  for (const a of actors.slice(1))
    await tx((c) => agree(c, a, { maison: id, termes: String(terms) }))
  await submit(id, founder, actors)
  const rev = await current(id)
  await assert.rejects(
    tx((c) => recognize(c, admin, { maison: id, revision: rev, choix: 'reconnu', fief: local })),
    /réservé/,
  )
  await tx((c) => manageReception(c, admin, { ...pass, autorisé: '' }))
  await assert.rejects(
    tx((c) => recognize(c, admin, { maison: id, revision: rev, choix: 'reconnu', fief: adjacent })),
    /éligible/,
  )
  await tx((c) => manageReception(c, admin, pass))
  await tx((c) =>
    recognize(c, admin, { maison: id, revision: rev, choix: 'reconnu', fief: adjacent }),
  )
  const holdings = await one(db(), 'SELECT * FROM fiefs WHERE id=$1', [adjacent])
  await tx((c) =>
    worldEdition(c, actors[1], {
      choix: 'proposer',
      fief: adjacent,
      nom: 'Clairciel',
      capitale: 'Équinoxe',
      palais: 'Le Zénith',
      récit: 'Récit de la Maison',
    }),
  )
  const edition = await one(db(), 'SELECT * FROM world_editions WHERE fief=$1', [adjacent])
  assert.equal(edition!.status, 'soumis')
  await tx((c) =>
    worldEdition(c, admin, {
      choix: 'publier',
      fief: adjacent,
      id: edition!.id,
      motif: 'Canon vérifié',
    }),
  )
  assert.deepEqual(await one(db(), 'SELECT * FROM fiefs WHERE id=$1', [adjacent]), holdings)
  assert.equal(
    (await rows(db(), "SELECT 1 FROM grants WHERE beneficiary=$1 AND kind='premier-fief'", [id]))
      .length,
    1,
  )
  await assert.rejects(
    tx((c) =>
      worldEdition(c, firstGroup[0], {
        choix: 'proposer',
        fief: 'acc-aulneve',
        nom: 'Autre nom',
        récit: 'Recette',
      }),
    ),
    /officiel/,
  )
})
test('Registre · actes inter-Maisons, chronologie, secret, révélation et recours versionné', async () => {
  const a = firstGroup[0],
    p = (await getPerson(db(), a.id))!
  const house2 = await projectForNobility(),
    b = house2.founder,
    q = (await getPerson(db(), b.id))!
  await tx((c) => directorySettings(c, b, { maison: house2.id, visible: 'oui' }))
  await submit(house2.id, b, house2.actors)
  const rev = await current(house2.id)
  await tx((c) => recognize(c, admin, { maison: house2.id, revision: rev, choix: 'reconnu' }))
  await tx((c) =>
    familyAction(c, a, {
      choix: 'proposer',
      lien: 'filiation',
      personne: q.id,
      sens: 'parent',
      secret: 'oui',
      branche: 'Branche de test privée',
    }),
  )
  const link = (await one(db(), 'SELECT id FROM family WHERE a=$1 AND b=$2', [p.id, q.id]))!.id
  const act = (who: Actor, choice: string, extra: Fields = {}) =>
    tx((c) => familyAction(c, who, { choix: choice, id: link, version: '1', ...extra }))
  await act(b, 'accepter')
  await act(a, 'accord-maison', { maison: p.house })
  await assert.rejects(act(admin, 'reconnaître'), /Maisons/)
  await act(b, 'accord-maison', { maison: q.house })
  await db().query(
    "UPDATE people SET sheet=sheet||jsonb_build_object('naissance',CASE WHEN id=$1 THEN '30' ELSE '20' END) WHERE id IN ($1,$2)",
    [p.id, q.id],
  )
  await assert.rejects(act(admin, 'reconnaître'), /naissance/)
  await db().query('UPDATE people SET sheet=sheet||\'{"naissance":"10"}\' WHERE id=$1', [p.id])
  await act(admin, 'reconnaître')
  assert.ok(!(await publicFamily(db(), q.id, true)).some((x) => x.a === p.id))
  await act(b, 'révéler', { motif: 'Note confidentielle du dossier' })
  await assert.rejects(act(b, 'accepter'), /version/)
  for (const who of [a, b]) await act(who, 'accepter', { version: '2' })
  await act(a, 'accord-maison', { version: '2', maison: p.house })
  await act(b, 'accord-maison', { version: '2', maison: q.house })
  await act(admin, 'reconnaître', { version: '2' })
  const projected = await publicFamily(db(), q.id, true)
  assert.ok(projected.some((x) => x.a === p.id))
  assert.doesNotMatch(JSON.stringify(projected), /Note confidentielle/)
  await act(a, 'contester', { version: '2', motif: 'Contradiction de source' })
  assert.ok(!(await publicFamily(db(), q.id, true)).some((x) => x.a === p.id))
  assert.equal(
    (await one(db(), 'SELECT count(*)::int n FROM titles WHERE person=$1', [q.id]))!.n,
    1,
  )
  const proof = await rows(db(), 'SELECT decision FROM family_history WHERE link=$1', [link])
  assert.ok(proof.some((x) => x.decision === 'révéler'))

  await tx(c=>familyAction(c,a,{choix:'proposer',personne:q.id,lien:'concubinage',secret:'oui',
    annee:'612',transmission:'Nom ignoré',motifTransmission:'Hors convention'}))
  const partnership=(await one(db(),`SELECT f.id,f.a<f.b canonical,c.union_year,c.transmitted_name
    FROM family f JOIN family_cases c ON c.link=f.id WHERE f.proposed_by=$1 AND f.kind='concubinage'`,[a.id]))!
  assert.equal(partnership.canonical,true)
  assert.equal(partnership.union_year,null)
  assert.equal(partnership.transmitted_name,null)
  await assert.rejects(tx(c=>familyAction(c,b,{choix:'proposer',personne:p.id,lien:'concubinage'})),{code:'23505'})
  const partnershipAct=(who:Actor,choice:string,extra:Fields={})=>act(who,choice,{id:partnership.id,...extra})
  await partnershipAct(a,'accord-maison',{maison:p.house})
  await partnershipAct(b,'accord-maison',{maison:q.house})
  await assert.rejects(partnershipAct(admin,'reconnaître'),/consenti/)
  await partnershipAct(b,'accepter')
  await partnershipAct(admin,'reconnaître')
  assert.ok(!(await publicFamily(db(),q.id,true)).some(l=>l.kind==='concubinage'))
  await partnershipAct(a,'révéler',{motif:'Le lien peut être présenté au registre.'})
  await partnershipAct(a,'accepter',{version:'2'})
  await partnershipAct(b,'accepter',{version:'2'})
  await partnershipAct(a,'accord-maison',{version:'2',maison:p.house})
  await partnershipAct(b,'accord-maison',{version:'2',maison:q.house})
  await partnershipAct(admin,'reconnaître',{version:'2'})
  for(const person of [p,q]){
    const visible=(await publicFamily(db(),person.id,true)).filter(l=>l.kind==='concubinage')
    assert.equal(visible.length,1)
    assert.equal(visible[0].transmitted_name,null)
  }
  assert.equal((await one(db(),"SELECT count(*)::int n FROM titles WHERE person=$1",[q.id]))!.n,1)
})
test('Ancêtres et cousinage · revue indépendante, mêmes noms distincts, fermeture de toute dérivation confidentielle', async () => {
  const leader = firstGroup[0]
  await tx((c) =>
    familyAction(c, leader, {
      choix: 'proposer-ancêtre',
      maison: firstHouse,
      nom: 'Astrel',
      présentation: 'Source de test',
      naissance: '210',
      décès: '267',
    }),
  )
  const proposal = await one(
    db(),
    'SELECT * FROM ancestor_proposals WHERE author=$1 ORDER BY name LIMIT 1',
    [leader.id],
  )
  await assert.rejects(
    tx((c) =>
      familyAction(c, leader, {
        choix: 'approuver-ancêtre',
        id: proposal!.id,
        motif: 'Auto-approbation',
      }),
    ),
  )
  await tx((c) =>
    familyAction(c, admin, {
      choix: 'approuver-ancêtre',
      id: proposal!.id,
      motif: 'Source historique contrôlée',
    }),
  )
  const root = (await one(db(), 'SELECT person FROM ancestor_proposals WHERE id=$1', [
    proposal!.id,
  ]))!.person
  const ids = [root]
  for (let i = 0; i < 4; i++) {
    const p = await one(
      db(),
      "INSERT INTO people(historical,state,published,house,sheet) VALUES(true,'historique',true,$1,$2) RETURNING id",
      [firstHouse, { nom: 'Astrel', naissance: '2' + (30 + i * 10) }],
    )
    ids.push(p!.id)
  }
  async function connect(parent: number, child: number, secret = false) {
    await tx((c) =>
      familyAction(c, leader, {
        choix: 'proposer',
        originePersonne: ids[parent],
        personne: ids[child],
        lien: 'filiation',
        sens: 'parent',
        secret: secret ? 'oui' : '',
      }),
    )
    const l = (await one(db(), 'SELECT id FROM family WHERE a=$1 AND b=$2', [
      ids[parent],
      ids[child],
    ]))!
    await tx((c) =>
      familyAction(c, leader, { choix: 'accord-maison', id: l.id, maison: firstHouse }),
    )
    await tx((c) => familyAction(c, admin, { choix: 'reconnaître', id: l.id }))
    return l.id
  }
  await connect(0, 1)
  await connect(0, 2)
  await connect(1, 3)
  const hidden = await connect(2, 4, true)
  assert.equal((await publicCousins(db(), ids[3])).length, 0)
  await tx((c) =>
    familyAction(c, leader, { choix: 'révéler', id: hidden, motif: 'Autorisation de publication' }),
  )
  await tx((c) =>
    familyAction(c, leader, {
      choix: 'accord-maison',
      id: hidden,
      version: '2',
      maison: firstHouse,
    }),
  )
  await tx((c) => familyAction(c, admin, { choix: 'reconnaître', id: hidden, version: '2' }))
  assert.deepEqual(
    (await publicCousins(db(), ids[3])).map((p) => p.id),
    [ids[4]],
  )
  assert.equal(
    (await rows(db(), 'SELECT person FROM titles WHERE person=ANY($1::uuid[])', [ids])).length,
    0,
  )
})

test('T37–44 · éditions publiques, sauvegarde cohérente, restauration sur une base distincte', async () => {
  const copy = await snapshot(db())
  for (const table of [
    'events',
    'world_reservations',
    'world_editions',
    'family_history',
    'founding_designs',
    'ancestor_proposals',
  ])
    assert.ok(copy.data[table].length, table)
  await tx((c) =>
    canonEdit(c, admin, {
      livre: 'regles-i',
      choix: 'proposer',
      titre: 'Brouillon privé',
      texte: 'Exemple de texte réservé au test',
      base: '0',
    }),
  )
  assert.equal((await rows(db(), "SELECT 1 FROM canon_editions WHERE state='publié'")).length, 0)
  await assert.rejects(
    tx((c) => canonEdit(c, admin, { livre: 'regles-i', choix: 'publier', version: '1' })),
  )
  await cluster.pg.createDatabase('restauration')
  const target = new pg.Pool({
    connectionString: cluster.url.replace(/\/postgres$/, '/restauration'),
  })
  try {
    await target.query(
      'CREATE TABLE migrations(name text PRIMARY KEY,applied_at timestamptz DEFAULT now())',
    )
    for (const m of copy.migrations) {
      await target.query(await readFile('migrations/' + m, 'utf8'))
      await target.query('INSERT INTO migrations(name) VALUES($1)', [m])
    }
    await target.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(target, copy)
    assert.deepEqual(await snapshot(target), copy)
    await assert.rejects(restore(target, copy), /neuve/)
    assert.equal((await one(target, 'SELECT count(*)::int n FROM sessions'))!.n, 0)
  } finally {
    await closeTestPool(target)
  }
})
