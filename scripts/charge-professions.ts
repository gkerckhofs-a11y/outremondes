import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { one, pool, rows, transaction } from '../lib/db'
import { available, checkBooks, personalAccount, post } from '../lib/economy-ledger'
import { migrate } from '../lib/setup'
import { startCluster, closeTestPool } from '../tests/cluster'
import { amber, opal, a0, b0, makeFixtureActor, freeze, publishStep, type FixtureActor } from '../tests/campagne-terrestre'
import { commissionFields, greffe, instruct, play, professionFixture, publishListing, studyFields } from '../tests/campagne-professions'
const cluster = await startCluster(), start = performance.now()
Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url })
try {
  await migrate()
  const f = await professionFixture(), db = pool(), participants: {
    actor: FixtureActor
    listing: string
  }[] = [], houses = [amber, opal]
  for (let i = 1; i <= 98; i++) {
    const house = 'charge-profession-' + i, name = 'Cabinet ' + i
    await db.query("INSERT INTO houses(id,name,state,mode,listed) VALUES($1,$2,'reconnu',$3,true)", [house, 'Maison du ' + name, i % 2 ? 'Conservation' : 'Expansion'])
    houses.push(house)
    const actor = await makeFixtureActor(house, name, ['ARTS'])
    const listing = await publishListing(actor, 'ARTS', 'service', 'Lecture musicale sur commande')
    await transaction(c => post(c, { id: 'charge/bourse/' + house, cycle: 1, kind: 'scénario', label: 'Dotation d’essai', detail: { source: 'Scénario de charge des Verrières' } }, [{ asset: 'C', units: 12, from: 'source:scénario', to: personalAccount(actor.person) }]))
    participants.push({ actor, listing })
  }
  await instruct(f.staff, f.scholar, 'enseigner', 'RECHERCHE')
  await instruct(f.staff, f.scholar, 'trésor-guilde', 'sciences')
  await play(f.other, { operation: 'verser-guilde', id: randomUUID(), cycle: '1', guilde: 'sciences', compte: 'maison', depot: b0, credits: '8', alliages: '2', nacre: '1' })
  const lab = randomUUID(), model = randomUUID(), science = randomUUID(), work = randomUUID(), lesson = randomUUID(), grade = randomUUID()
  await play(f.scholar, { operation: 'proposer-établissement', id: lab, cycle: '1', type: 'laboratoire', nom: 'Cabinet de charge', competence: 'RECHERCHE', fief: b0, proprietaire: 'sciences' })
  await play(f.scholar, { operation: 'financer-établissement', id: lab, cycle: '1', version: '1' })
  await play(f.other, { operation: 'accord-local', id: lab, cycle: '1', version: '2', acte: 'Délibération de la Maison du scénario' })
  await greffe(f.staff, { operation: 'modèle-scientifique', id: model, type: 'étude de liaison', titre: 'Plaques du Collège', objet: 'Lire les plaques du Collège', resultat: 'Les marques renvoient à un relais ancien.', source: 'Scénario de charge' })
  await db.query("INSERT INTO works(id,category) VALUES($1,'Complainte')", [work])
  await db.query("INSERT INTO editions(work,version,author,title,body,sources) VALUES($1,1,$2,'La complainte du Collège','Les verrières ont gardé le souvenir du Collège.','Scénario de charge')", [work, f.artist.id])
  await play(f.artist, { operation: 'solliciter', id: lesson, annonce: f.teaching, objet: 'Dater des archives', format: 'à distance' })
  await play(f.scholar, { operation: 'accepter-formation', id: lesson, version: '1' })
  await play(f.scholar, { operation: 'attester-formation', id: lesson, version: '2', preuve: 'Les dates sont établies.' })
  await play(f.artist, { operation: 'confirmer-formation', id: lesson, version: '3' })
  await play(f.artist, { operation: 'candidater', guilde: 'arts', version: '0' })
  await play(f.peer, { operation: 'admission', guilde: 'arts', personne: f.artist.person, version: '1', choix: 'accepter' })
  await play(f.artist, { operation: 'confirmer-affiliation', guilde: 'arts', version: '2', choix: 'principale' })
  await play(f.artist, { operation: 'demander-grade', id: grade, competence: 'ARTS', grade: 'apprenti' })
  await play(f.peer, { operation: 'avis-grade', id: grade, independant: 'oui', avis: 'Lecture du dossier.' })
  const chapter = 'reliquaire', knight = f.peer, items = []
  await greffe(f.staff, { operation: 'investiture-attestée', id: randomUUID(), personne: knight.person, chapitre: chapter, acte: 'Investiture documentée du scénario de charge' })
  await instruct(f.staff, knight, 'garde-chapitre', chapter)
  for (const kind of ['lame', 'armure']) {
    const item = randomUUID(), deed = randomUUID()
    items.push(item)
    await greffe(f.staff, { operation: 'inscrire-relique', id: item, chapitre: chapter, type: kind, nom: kind + ' du Collège', acte: 'Inventaire de la campagne' })
    await play(knight, { operation: 'confier-relique', id: deed, relique: item, chevalier: knight.person, acte: 'Garde du Collège' })
    await play(knight, { operation: 'accepter-relique', id: deed })
  }
  for (let n = 1; n <= 26; n++) {
    if (n > 1)
      await publishStep(f.staff, n, 'ouvrir')
    for (let i = 0; i < 12; i++) {
      const index = ((n - 1) * 12 + i) % 98, provider = participants[index], client = participants[(index + 31) % 98], id = randomUUID(), cycle = String(n)
      await play(client.actor, commissionFields(id, provider.listing, cycle, { prix: '1', portee: i % 2 === 0 ? 'cycle' : 'ordinaire' }))
      await play(provider.actor, { operation: 'signer-commande', id, cycle, version: '1' })
      if (i === 11)
        continue
      await play(provider.actor, { operation: 'livrer', id, cycle, version: '2', preuve: 'Service rendu et attesté.' })
      await play(client.actor, { operation: 'recevoir', id, cycle, version: '3' })
    }
    const cycle = String(n)
    if (n === 1) {
      const id = randomUUID()
      await play(knight, { operation: 'demander-communion', id, cycle, chapitre: chapter, lame: items[0], armure: items[1], mecene: f.lord.person, depot: a0 })
      await play(knight, { operation: 'autoriser-communion', id, cycle, version: '1' })
      await play(f.lord, { operation: 'financer-communion', id, cycle, version: '2', compte: 'maison' })
    }
    if (n >= 2 && n <= 3) {
      if (n === 2) {
        await transaction(c => post(c, { id: 'charge/don-alliages', kind: 'scénario', cycle: n, label: 'Alliages de la dotation d’essai', detail: { source: 'Scénario de charge' } }, [{ asset: 'A', units: 2, fief: b0, from: 'source:scénario', to: 'guilde:sciences' }]))
        await play(f.scholar, { operation: 'proposer-recherche', cycle, id: science, laboratoire: lab, modele: model, mecene: f.scholar.person })
        await play(f.scholar, { operation: 'financer-recherche', cycle, id: science, version: '1', compte: 'guilde:sciences' })
      }
      else
        await play(f.scholar, { operation: 'reprendre-recherche', cycle, id: science, version: '3' })
    }
    if ([1, 4, 5].includes(n)) {
      const study = randomUUID()
      await play(f.cartographer, studyFields(study, f.lead, f.scholar, n))
      await play(f.scholar, { operation: 'accepter-étude', id: study, cycle, version: '1' })
    }
    if (n <= 3) {
      const id = randomUUID()
      await play(f.artist, { operation: 'déposer-preuve', id, cycle, competence: 'ARTS', objet: 'Récital ' + n, reference: 'charge-récital-' + n, preuve: 'Récital effectivement présenté.' })
      await play(f.examiner, { operation: 'examiner-preuve', id: 'pièce/' + id, version: '1', choix: 'reconnaître', motif: 'Acte du récital daté.' })
    }
    if (n === 4) {
      await play(f.artist, { operation: 'acquérir', id: lesson, version: '4' })
      const id = randomUUID()
      await play(f.artist, { operation: 'présenter-œuvre', id, cycle, edition: work + '/1', sujet_type: 'maison', sujet: opal, effet: '1', fait: 'Les travaux du Collège', partage: 'oui' })
      for (const patron of f.patrons.slice(0, 2))
        await play(patron, { operation: 'reconnaître-œuvre', id, cycle, independant: 'oui' })
    }
    if (n === 6) {
      await greffe(f.staff, { operation: 'reconnaître-piste', id: f.lead, reconnaissance: 'Relevé documentaire du relais du Collège.' })
      const id = randomUUID()
      await play(f.cartographer, { operation: 'offrir-dossier', id, piste: f.lead, acheteur: f.artist.person, cycle, prix: '2', transmission: 'non' })
      await play(f.artist, { operation: 'acheter-dossier', id, cycle })
    }
    if (n === 13)
      await db.query("UPDATE houses SET mode=CASE WHEN mode='Expansion' THEN 'Conservation' ELSE 'Expansion' END WHERE id=ANY($1::text[])", [houses.slice(2, 12)])
    await freeze(f.staff, n)
    await publishStep(f.staff, n, 'publier')
    const evidence = await rows(db, "SELECT id FROM pro_evidence WHERE cycle=$1 AND state='à examiner' AND skill='ARTS' ORDER BY id", [n])
    for (const ev of evidence)
      await play(f.peer, { operation: 'examiner-preuve', id: ev.id, version: '1', choix: 'reconnaître', motif: 'Remise vérifiée par un témoin indépendant.' })
    await checkBooks(db, n)
  }
  const tally = async (q: string) => Number((await one(db, q))!.n)
  const total = await tally('SELECT count(*) n FROM pro_contracts'), paid = await tally("SELECT count(*) n FROM pro_contracts WHERE state='réglée'"), refunded = await tally("SELECT count(*) n FROM pro_contracts WHERE state='expirée'")
  assert.equal(total, 312)
  assert.equal(paid, 286)
  assert.equal(refunded, 26)
  const balances = await rows(db, `SELECT resource,sum(total)::int AS solde FROM eco_balances WHERE owner LIKE 'séquestre:profession/%' GROUP BY resource ORDER BY resource`)
  assert.ok(balances.every(x => x.solde === 0))
  assert.equal(await available(db, 'puits:communion', 'N', a0), 1)
  const report = {
    maisons: houses.length, cycles: await tally("SELECT count(*) n FROM eco_cycles WHERE state='publié'"), commandes: total, réglées: paid, remboursées: refunded,
    marques: await tally('SELECT count(*) n FROM pro_marks'), compétencesAcquises: await tally("SELECT count(*) n FROM pro_lessons WHERE state='acquise'"), grades: await tally("SELECT count(*) n FROM pro_grades WHERE state='reconnu'"),
    œuvres: await tally("SELECT count(*) n FROM pro_art WHERE state='retenue'"), études: await tally("SELECT count(*) n FROM pro_studies WHERE state='achevée'"), ventesDeDossier: await tally("SELECT count(*) n FROM pro_dossier_sales WHERE state='réglée'"),
    recherches: await tally("SELECT count(*) n FROM pro_research WHERE state='achevée'"), communions: await tally("SELECT count(*) n FROM pro_communions WHERE state IN ('active','échue')"), changementsDeMode: 10, soldesDeSéquestre: balances, secondes: Math.round((performance.now() - start) / 1000)
  }
  assert.equal(report.cycles, 26)
  assert.equal(report.recherches, 1)
  assert.equal(report.études, 3)
  assert.equal(report.ventesDeDossier, 1)
  assert.equal(report.compétencesAcquises, 1)
  console.log(JSON.stringify(report, null, 2))
}
finally {
  await closeTestPool(pool())
  await cluster.stop()
}
