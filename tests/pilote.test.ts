import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises'
import pg from 'pg'
import { startCluster } from './cluster'
import { books, catalogue } from '../lib/catalogue'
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
async function sheet(a: Actor) {
  const p = (await getPerson(db(), a.id))!
  await tx((c) =>
    saveSheet(c, a, {
      ...readyFields,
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
  await pool().end()
  if (cluster) await cluster.stop()
  if (local) await rm(local, { recursive: true, force: true })
})
test('T01, T63–65 · sept guides, huit livres publics et aucun chapitre scellé', async () => {
  const library = await books()
  assert.equal(library.filter((b) => b.category === 'guide').length, 7)
  assert.equal(library.filter((b) => b.category === 'monde').length, 8)
  assert.equal(library.filter((b) => b.slug === 'regles-viii').length, 0)
  assert.doesNotMatch(
    JSON.stringify(library.find((b) => b.slug === 'monde-8')),
    /Seconde partie|archives scellées/i,
  )
  assert.equal(catalogue.jobs.length, 17)
  for (const job of catalogue.jobs) {
    assert.equal(new Set([...job.initial, ...job.options]).size, 6)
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
test('T15–26, T45, T58–61 · fondation à six, septième en attente, double reconnaissance et investiture', async () => {
  const founder = await makeActor('Fondateur')
  firstHouse = await makeFoundation(founder)
  const h = firstHouse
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
    1,
  )
  assert.equal((await one(db(), 'SELECT mode FROM houses WHERE id=$1', [h]))!.mode, 'Conservation')
  await tx((c) => fiefAdmin(c, admin, { choix: 'accueil', fief: 'ronce', motif: 'Essai' }))
  await Promise.all([1, 2].map(() => tx((c) => invest(c, admin, h, 'ronce'))))
  assert.deepEqual(
    (await one(db(), "SELECT goods FROM grants WHERE beneficiary=$1 AND kind='premier-fief'", [h]))!
      .goods,
    { vivres: 4, alliages: 2, Nacre: 1, légion: 1 },
  )
  assert.deepEqual(
    await one(db(), "SELECT holder,controller,ancestral FROM fiefs WHERE id='ronce'"),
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
test('T23, T26 · deux régisseurs investissent le même fief pour deux Maisons, puis l’autre dossier reprend', async () => {
  const secondReg = await makeActor('Régisseur de relève')
  secondReg.elevated = true
  await tx((c) => setStaff(c, secondReg.id))
  const applicants = []
  for (const label of ['A', 'B']) {
    const founder = await makeActor('Fondateur ' + label),
      maison = await makeFoundation(founder)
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
  const planet = (await one(db(), "SELECT id FROM fiefs WHERE kind='fermé' ORDER BY id LIMIT 1"))!
    .id
  await tx((c) =>
    fiefAdmin(c, admin, { choix: 'accueil', fief: planet, motif: 'Recette de concurrence' }),
  )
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
    1,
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

test('T37–44 · éditions publiques, sauvegarde cohérente, restauration sur une base distincte', async () => {
  const copy = await snapshot(db())
  assert.ok(copy.data.events.length)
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
    await target.end()
  }
})
