import { qualifyMajorAchievement } from '../lib/major-achievements'
import { configureIndividualModule } from '../lib/individual-modules'
import { possessionAction,makeWorkshopItem } from '../lib/possessions'
import { workshopAction } from '../lib/workshops'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { startCluster, closeTestPool } from './cluster'
import { migrate } from '../lib/setup'
import { one, pool, rows, transaction, type Fields } from '../lib/db'
import { available, houseAccount, personalAccount } from '../lib/economy-ledger'
import { catalogue } from '../lib/catalogue'
import { civilSkills, directory } from '../lib/professional'
import { snapshot, restore } from '../lib/backup'
import { staffEconomy } from '../lib/economy-cycle'
import { freeze, simulate, publishStep } from './campagne-terrestre'
import { professionFixture, instruct, greffe, play, commissionFields, studyFields, amber, opal, a0 } from './campagne-professions'
let cluster: Awaited<ReturnType<typeof startCluster>>, f: Awaited<ReturnType<typeof professionFixture>>
const order = randomUUID(), lesson = randomUUID(), ordinary = randomUUID(), studies: string[] = [], pieces: string[] = []
const count = async (q: string, args: unknown[] = []) => Number((await one(pool(), q, args))!.n)
const credits = (person: string) => available(pool(), personalAccount(person), 'C')
const marks = (p: string) => count('SELECT count(*) n FROM pro_marks WHERE person=$1 AND spent IS NULL', [p])
before(async () => { cluster = await startCluster(); Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url }); await migrate(); f = await professionFixture() })
after(async () => {
  if (cluster) {
    await closeTestPool(pool())
    await cluster.stop()
  }
})
test('Catalogue, annonces volontaires, mandat de transmission et vie privée', async () => {
  assert.equal(catalogue.jobs.length, 22)
  assert.equal(civilSkills.length, 29)
  assert.ok(catalogue.jobs.every(j => j.initial.length === 3 && j.options.length === (['OFFICIER','NEGOCIANT','COURTISAN'].includes(j.id) ? 4 : 3) && new Set([...j.initial, ...j.options]).size === 3 + j.options.length))
  const legionnaire = catalogue.jobs.find(j => j.id==='LEGIONNAIRE')!
  const garde = catalogue.jobs.find(j => j.id==='GARDE')!
  assert.deepEqual(legionnaire.initial, ['COMBAT_CONVENTIONNEL','LOGISTIQUE','PREMIERS_SOINS'])
  assert.deepEqual(legionnaire.options, ['COMMANDEMENT','RENSEIGNEMENTS','NAVIGATION'])
  assert.deepEqual(garde.initial, ['COMBAT_CONVENTIONNEL','PROTECTION','PROTOCOLE'])
  assert.deepEqual(garde.options, ['PREMIERS_SOINS','RENSEIGNEMENTS','COMMANDEMENT'])
  assert.deepEqual(catalogue.jobs.find(j => j.id==='OFFICIER')?.options,
    ['NAVIGATION','GESTION','PREMIERS_SOINS','COMBAT_CONVENTIONNEL'])
  assert.ok(civilSkills.some(skill=>skill.id==='COMBAT_CONVENTIONNEL'))
  assert.ok(civilSkills.some(skill=>skill.id==='PROTECTION'))
  assert.equal((await directory(pool(), f.lord.person, 'ARCHIVES', 'formation')).length, 1)
  await assert.rejects(play(f.artist, { operation: 'annonce', id: randomUUID(), competence: 'LAME_ENERGETIQUE', type: 'formation' }), /civile/)
  await assert.rejects(play(f.artist, { operation: 'annonce', id: randomUUID(), competence: 'ARTS', type: 'formation' }), /transmission/)
  await instruct(f.staff, f.scholar, 'enseigner', 'ARCHIVES', 'retirer')
  assert.equal((await directory(pool(), f.lord.person, 'ARCHIVES', 'formation')).length, 0)
  await instruct(f.staff, f.scholar, 'enseigner', 'ARCHIVES')
  await pool().query('INSERT INTO social_blocks VALUES($1,$2)', [f.artist.id, f.lord.id])
  assert.equal((await directory(pool(), f.lord.person, 'ARTS')).length, 0)
  await pool().query('DELETE FROM social_blocks WHERE owner=$1 AND contact=$2', [f.artist.id, f.lord.id])
})
test('Commande versionnée, double signature, séquestre, remise et rémunération ordinaire indépendante du créneau', async () => {
  await play(f.scholar, commissionFields(order, f.listing))
  await play(f.scholar, commissionFields(order, f.listing))
  await assert.rejects(play(f.peer, { operation: 'signer-commande', id: order, cycle: '1', version: '1' }), /indisponible/)
  await play(f.artist, { operation: 'signer-commande', id: order, cycle: '1', version: '1' })
  assert.equal(await credits(f.scholar.person), 1)
  assert.equal(await credits(f.artist.person), 3)
  await assert.rejects(play(f.artist, { operation: 'livrer', id: order, cycle: '1', version: '1', preuve: 'Première version' }), /dossier a changé/)
  await play(f.artist, { operation: 'livrer', id: order, cycle: '1', version: '2', preuve: 'Le manuscrit et la partition sont remis au commanditaire.' })
  await play(f.scholar, { operation: 'recevoir', id: order, cycle: '1', version: '3' })
  await play(f.scholar, commissionFields(ordinary, f.listing, '1', { prix: '1', portee: 'ordinaire' }))
  await play(f.artist, { operation: 'signer-commande', id: ordinary, cycle: '1', version: '1' })
  await play(f.artist, { operation: 'livrer', id: ordinary, cycle: '1', version: '2', preuve: 'Lecture à distance de la complainte.' })
  await play(f.scholar, { operation: 'recevoir', id: ordinary, cycle: '1', version: '3' })
  assert.equal(await credits(f.artist.person), 4)
  assert.equal(await marks(f.artist.person), 0)
})
test('Enseignement à distance, attestation distincte, confirmation et exigence de trois marques', async () => {
  const request = { operation: 'solliciter', id: lesson, annonce: f.teaching, objet: 'Comparer deux actes de Maison', format: 'à distance' }
  await play(f.artist, request)
  await play(f.artist, request)
  await assert.rejects(play(f.peer, { operation: 'accepter-formation', id: lesson, version: '1' }), /privée/)
  await play(f.scholar, { operation: 'accepter-formation', id: lesson, version: '1' })
  await instruct(f.staff, f.scholar, 'enseigner', 'ARCHIVES', 'retirer')
  await assert.rejects(play(f.scholar, { operation: 'attester-formation', id: lesson, version: '2', preuve: 'Analyse datée' }), /transmission/)
  await instruct(f.staff, f.scholar, 'enseigner', 'ARCHIVES')
  await play(f.scholar, { operation: 'attester-formation', id: lesson, version: '2', preuve: 'Comparaison annotée des deux actes remise à distance.' })
  await play(f.artist, { operation: 'confirmer-formation', id: lesson, version: '3' })
  await assert.rejects(play(f.artist, { operation: 'acquérir', id: lesson, version: '4' }), /Trois marques/)
})
test('Expédition, concurrence entre métiers et restitutions atomiques si un des deux créneaux manque', async () => {
  const overlap = randomUUID(), s = randomUUID()
  studies.push(s)
  await play(f.lord, commissionFields(overlap, f.mapListing, '1', { prix: '0', compte: 'maison' }))
  await play(f.cartographer, { operation: 'signer-commande', id: overlap, cycle: '1', version: '1' })
  const funds = await available(pool(), houseAccount(amber), 'C')
  await play(f.cartographer, studyFields(s, f.lead, f.scholar, 1))
  await assert.rejects(play(f.scholar, { operation: 'accepter-étude', id: s, cycle: '1', version: '1' }), /action personnelle/)
  assert.equal(await count('SELECT count(*) n FROM pro_slots WHERE ref=$1', [s]), 0)
  assert.equal(await available(pool(), houseAccount(amber), 'C'), funds)
  await play(f.cartographer, { operation: 'annuler-commande', id: overlap, cycle: '1', version: '2' })
  await play(f.scholar, { operation: 'accepter-étude', id: s, cycle: '1', version: '1' })
  assert.equal(await available(pool(), houseAccount(amber), 'C'), funds - 2)
  assert.equal(await count("SELECT count(*) n FROM pro_slots WHERE ref=$1 AND state='réservée'", [s]), 2)
  await assert.rejects(play(f.lord, { operation: 'accepter-étude', id: s, cycle: '1', version: '2' }), /privé/)
})
test('Gel et simulation reproductible, publication unique, paiement et preuve distincts', async () => {
  await freeze(f.staff, 1)
  await assert.rejects(play(f.artist, { operation: 'annuler-commande', id: order, cycle: '1', version: '4' }), /cycle/)
  const before = await credits(f.artist.person), r = await simulate(1, 'publier')
  assert.equal(r.hash, (await simulate(1, 'publier')).hash)
  assert.equal(await credits(f.artist.person), before)
  assert.equal((await one(pool(), 'SELECT degree FROM pro_leads WHERE id=$1', [f.lead]))!.degree, 0)
  await assert.rejects(transaction(db => staffEconomy(db, f.staff, { operation: 'publier', cycle: '1', empreinte: 'erronée' })), /bilan a changé/)
  for (let i = 0; i < 2; i++)
    await transaction(db => staffEconomy(db, f.staff, { operation: 'publier', cycle: '1', empreinte: r.hash }))
  assert.equal(await credits(f.artist.person), before + 2)
  assert.equal(await marks(f.artist.person), 0)
  assert.equal(await marks(f.cartographer.person), 1)
  const proof = 'commande/' + order
  pieces.push(proof)
  await assert.rejects(play(f.artist, { operation: 'examiner-preuve', id: proof, version: '1', choix: 'reconnaître', motif: 'Auto' }), /mandat/)
  await play(f.peer, { operation: 'examiner-preuve', id: proof, version: '1', choix: 'reconnaître', motif: 'Texte et livraison recoupés.' })
  assert.equal(await marks(f.artist.person), 1)
})
test('Trois cycles, dossiers professionnels distincts et acquisition sans double dépense', async () => {
  for (const n of [2, 3]) {
    await publishStep(f.staff, n, 'ouvrir')
    const s = randomUUID()
    studies.push(s)
    await play(f.cartographer, studyFields(s, f.lead, f.scholar, n))
    await play(f.scholar, { operation: 'accepter-étude', id: s, cycle: String(n), version: '1' })
    for (let i = 0; i < 2; i++) {
      const id = randomUUID(), ev = 'pièce/' + id
      pieces.push(ev)
      await play(f.artist, { operation: 'déposer-preuve', id, cycle: String(n), competence: 'ARTS', objet: 'Manuscrit ' + n + ' ' + i, reference: 'acte-' + n + '-' + i, preuve: 'Présentation attestée dans la Gazette.' })
      await play(f.peer, { operation: 'examiner-preuve', id: ev, version: '1', choix: 'reconnaître', motif: 'La pièce a été vérifiée.' })
    }
    await freeze(f.staff, n)
    await publishStep(f.staff, n, 'publier')
  }
  assert.equal(await marks(f.artist.person), 3)
  await Promise.all([play(f.artist, { operation: 'acquérir', id: lesson, version: '4' }), play(f.artist, { operation: 'acquérir', id: lesson, version: '4' })])
  assert.equal(await marks(f.artist.person), 0)
  assert.deepEqual((await one(pool(), 'SELECT skills FROM people WHERE id=$1', [f.artist.person]))!.skills.filter((s: string) => s === 'ARCHIVES'), ['ARCHIVES'])
  await assert.rejects(play(f.artist, { operation: 'métier', metier: 'CHRONIQUEUR' }),{code:'reconversion'})
  const before=await one(pool(),'SELECT profession,skills FROM people WHERE id=$1',[f.artist.person])
  assert.equal(before!.profession,'MENESTREL_ARTISTE')
  assert.equal(before!.skills.length,5)
  // Simulation d'une acquisition déjà reconnue pour isoler le contrôle de reconversion.
  await pool().query("UPDATE people SET skills=array_append(skills,'RENSEIGNEMENTS') WHERE id=$1",[f.artist.person])
  await play(f.artist, { operation: 'métier', metier: 'CHRONIQUEUR' })
  const m = await one(pool(), 'SELECT profession,skills,sheet FROM people WHERE id=$1', [f.artist.person])
  assert.equal(m!.profession, 'CHRONIQUEUR')
  assert.equal(m!.sheet.métier, 'MENESTREL_ARTISTE')
  assert.equal(m!.skills.length, 6)
})
test('Bourse des découvertes · trois degrés, reconnaissance distincte, cession privée sans titre', async () => {
  const n = 4
  await publishStep(f.staff, n, 'ouvrir')
  assert.equal((await one(pool(), 'SELECT recognition FROM pro_leads WHERE id=$1', [f.lead]))!.recognition, null)
  await greffe(f.staff, { operation: 'reconnaître-piste', id: f.lead, reconnaissance: 'Relevé de la station des Iris, confirmé au greffe.' })
  assert.equal(await count('SELECT count(*) n FROM pro_dossier_rights WHERE lead=$1', [f.lead]), 2)
  const id = randomUUID()
  await play(f.cartographer, { operation: 'offrir-dossier', id, piste: f.lead, acheteur: f.artist.person, cycle: '4', prix: '2', transmission: 'non' })
  await assert.rejects(play(f.peer, { operation: 'acheter-dossier', id, cycle: '4' }), /indisponible/)
  const before = await credits(f.artist.person)
  await play(f.artist, { operation: 'acheter-dossier', id, cycle: '4' })
  await play(f.artist, { operation: 'acheter-dossier', id, cycle: '4' })
  assert.equal(await credits(f.artist.person), before - 2)
  assert.equal((await one(pool(), 'SELECT transferable FROM pro_dossier_rights WHERE lead=$1 AND person=$2', [f.lead, f.artist.person]))!.transferable, false)
  assert.equal(await count('SELECT count(*) n FROM pro_lead_readers WHERE lead=$1 AND person=$2', [f.lead, f.artist.person]), 0)
  await assert.rejects(play(f.artist, { operation: 'offrir-dossier', id: randomUUID(), piste: f.lead, acheteur: f.peer.person, cycle: '4', prix: '2' }), /droit de transmettre/)
})
test('Affiliation choisie, grade de compagnon et maîtrise après cinq faits, ouvrage et deux pairs', async () => {
  await play(f.artist, { operation: 'candidater', guilde: 'arts', version: '0' })
  await assert.rejects(play(f.artist, { operation: 'admission', guilde: 'arts', personne: f.artist.person, version: '1', choix: 'accepter' }), /mandat/)
  await play(f.peer, { operation: 'admission', guilde: 'arts', personne: f.artist.person, version: '1', choix: 'accepter' })
  await play(f.artist, { operation: 'confirmer-affiliation', guilde: 'arts', version: '2', choix: 'principale' })
  for (const [i, rank] of ['apprenti', 'compagnon', 'maître'].entries()) {
    const id = randomUUID(), d: Fields = { operation: 'demander-grade', id, competence: 'ARTS', grade: rank }
    if (i === 1)
      [d.piece1, d.piece2] = pieces.slice(0, 2)
    if (i === 2) {
      [d.piece1, d.piece2, d.piece3] = pieces.slice(2, 5)
      d.ouvrage = 'Recueil des verrières annoté et présenté au collège.'
    }
    await play(f.artist, d)
    await play(f.peer, { operation: 'avis-grade', id, independant: 'oui', avis: 'Examen des réalisations et du manuscrit.' })
    if (i === 2) {
      await assert.rejects(play(f.peer, { operation: 'avis-grade', id, independant: 'oui', avis: 'Deuxième signature.' }), /déjà/)
      assert.equal((await one(pool(), 'SELECT state FROM pro_grades WHERE id=$1', [id]))!.state, 'proposé')
      await play(f.examiner, { operation: 'avis-grade', id, independant: 'oui', avis: 'Examen indépendant de l’ouvrage.' })
    }
    assert.equal((await one(pool(), 'SELECT state FROM pro_grades WHERE id=$1', [id]))!.state, 'reconnu')
  }
  assert.equal(await count("SELECT count(*) n FROM pro_mandates WHERE person=$1 AND role='enseigner'", [f.artist.person]), 0)
})
test('Recours et rémunération · un second témoin indépendant, une marque sur le cycle réel, aucun achat de grade', async () => {
  const id = randomUUID(), e = 'pièce/' + id
  await play(f.artist, { operation: 'déposer-preuve', id, cycle: '2', competence: 'ARTS', objet: 'Réception du manuscrit', reference: 'audience-66', preuve: 'Témoignage du salon.' })
  await play(f.peer, { operation: 'examiner-preuve', id: e, version: '1', choix: 'refuser', motif: 'La pièce doit être corroborée.' })
  await play(f.artist, { operation: 'recours', id: e, version: '2', motif: 'Nouvel acte attesté au registre.' })
  await assert.rejects(play(f.peer, { operation: 'examiner-preuve', id: e, version: '3', choix: 'reconnaître', motif: 'Relecture' }), /indépendant/)
  await play(f.examiner, { operation: 'examiner-preuve', id: e, version: '3', choix: 'reconnaître', motif: 'Pièce recoupée.' })
  assert.equal(await marks(f.artist.person), 0)
})
test('Arts · une œuvre versionnée, bannières indépendantes, une voix par Maison et effet agrégé à la publication', async () => {
  const work = randomUUID(), id = randomUUID(), db = pool()
  await db.query("INSERT INTO works(id,category) VALUES($1,'Complainte')", [work])
  await db.query("INSERT INTO editions(work,version,author,title,body,sources) VALUES($1,1,$2,'La complainte des Iris','Trois feuilles ont traversé la nuit.','Acte des verrières')", [work, f.artist.id])
  await play(f.artist, { operation: 'présenter-œuvre', id, cycle: '4', edition: work + '/1', sujet_type: 'maison', sujet: opal, effet: '1', fait: 'La remise du manuscrit', partage: 'oui' })
  await assert.rejects(play(f.lord, { operation: 'reconnaître-œuvre', id, cycle: '4', independant: 'oui' }), /indépendante/)
  await assert.rejects(play(f.other, { operation: 'reconnaître-œuvre', id, cycle: '4', independant: 'oui' }), /indépendante/)
  const receipt = { operation: 'reconnaître-œuvre', id, cycle: '4', independant: 'oui' }
  for (const x of f.patrons)
    await play(x, receipt)
  await db.query("UPDATE houses SET overlord='valdrenn' WHERE id='sereim'")
  await freeze(f.staff, 4)
  const dry = await simulate(4, 'publier')
  assert.equal(await count('SELECT count(*) n FROM pro_prestige'), 0)
  assert.deepEqual('professions' in dry ? dry.professions?.œuvres : [], [{ œuvre: id, retenue: true, reconnaissances: 2 }])
  await publishStep(f.staff, 4, 'publier')
  const result = await one(db, 'SELECT * FROM pro_prestige WHERE cycle=4 AND target=$1', [opal])
  assert.equal(result!.final, 4)
  assert.equal(result!.delta, 1)
  assert.equal((await one(db, 'SELECT public_version FROM works WHERE id=$1', [work]))!.public_version, null)
})
test('Laboratoire de guilde en Conservation · accord local, financement autonome et créneau commun de fief', async () => {
  const n = 5
  await publishStep(f.staff, n, 'ouvrir')
  const { b0 } = await import('./campagne-terrestre'), { supplyOrProject } = await import('../lib/economy-orders')
  await instruct(f.staff, f.scholar, 'enseigner', 'RECHERCHE')
  await instruct(f.staff, f.scholar, 'trésor-guilde', 'sciences')
  await play(f.other, { operation: 'verser-guilde', id: randomUUID(), cycle: '5', guilde: 'sciences', compte: 'maison', depot: b0, credits: '8', alliages: '2', nacre: '1' })
  const db = pool(), id = randomUUID()
  await play(f.scholar, { operation: 'proposer-établissement', id, cycle: '5', type: 'laboratoire', nom: 'Cabinet des Verrières', competence: 'RECHERCHE', fief: b0, proprietaire: 'sciences' })
  await assert.rejects(play(f.lord, { operation: 'financer-établissement', id, cycle: '5', version: '1' }), /propriétaire/)
  await play(f.scholar, { operation: 'financer-établissement', id, cycle: '5', version: '1' })
  await play(f.other, { operation: 'accord-local', id, cycle: '5', version: '2', acte: 'Délibération locale du fief d’Opaline' })
  assert.equal(await count("SELECT count(*) n FROM eco_projects WHERE cycle=5 AND fief=$1 AND state='préparé'", [b0]), 1)
  await assert.rejects(transaction(c => supplyOrProject(c, f.other, { operation: 'projet', id: randomUUID(), cycle: '5', fief: b0, modèle: 'entrepôt/entrepôt' })), /Expansion|créneau/)
  const before = await available(db, 'guilde:sciences', 'C')
  await freeze(f.staff, 5)
  await publishStep(f.staff, 5, 'publier')
  assert.equal((await one(db, 'SELECT state FROM pro_facilities WHERE id=$1', [id]))!.state, 'construit')
  assert.equal(await available(db, 'guilde:sciences', 'C'), before - 3)
  await publishStep(f.staff, 6, 'ouvrir')
  assert.equal((await one(db, 'SELECT state FROM pro_facilities WHERE id=$1', [id]))!.state, 'actif')
  assert.equal(await count("SELECT count(*) n FROM fiefs WHERE holder='guilde:sciences'"), 0)
})
test('Recherche · financement 3 C + 2 A + 1 N au lancement, créneau distinct à chaque cycle et résultat privé du modèle', async () => {
  const db = pool(), lab = (await one(db, "SELECT id FROM pro_facilities WHERE name='Cabinet des Verrières'"))!.id
  const { b0 } = await import('./campagne-terrestre')
  // Historic home profile supplies no alloys; use an explicit transfer in the isolated scenario.
  const { post } = await import('../lib/economy-ledger')
  await transaction(c => post(c, { id: 'apport-scientifique', kind: 'scénario', cycle: 6, label: 'Commandite attestée du scénario', detail: { source: 'Registre des Verrières' } }, [{ asset: 'A', units: 2, fief: b0, from: 'source:scénario', to: 'guilde:sciences' }]))
  const model = randomUUID(), id = randomUUID()
  await greffe(f.staff, { operation: 'modèle-scientifique', id: model, type: 'relevé de vestige', titre: 'Les plaques lunaires', objet: 'Dater les plaques du cabinet', resultat: 'Les marques attribuent les plaques à la Veille des Verrières.', source: 'Catalogue de l’essai' })
  await play(f.scholar, { operation: 'proposer-recherche', cycle: '6', id, laboratoire: lab, modele: model, mecene: f.scholar.person })
  const funding = { operation: 'financer-recherche', cycle: '6', id, version: '1', compte: 'guilde:sciences' }
  await play(f.scholar, funding)
  const balance = await available(db, 'guilde:sciences', 'C')
  await freeze(f.staff, 6)
  await publishStep(f.staff, 6, 'publier')
  assert.equal((await one(db, 'SELECT stage FROM pro_research WHERE id=$1', [id]))!.stage, 1)
  assert.equal(await available(db, 'guilde:sciences', 'C'), balance)
  await publishStep(f.staff, 7, 'ouvrir')
  await freeze(f.staff, 7)
  await publishStep(f.staff, 7, 'publier')
  assert.equal((await one(db, 'SELECT result FROM pro_research WHERE id=$1', [id]))!.result, '')
  await publishStep(f.staff, 8, 'ouvrir')
  await play(f.scholar, { operation: 'reprendre-recherche', cycle: '8', id, version: '3' })
  await freeze(f.staff, 8)
  await publishStep(f.staff, 8, 'publier')
  const r = await one(db, 'SELECT * FROM pro_research WHERE id=$1', [id])
  assert.equal(r!.state, 'achevée')
  assert.equal(r!.result, 'Les marques attribuent les plaques à la Veille des Verrières.')
  assert.equal(await count("SELECT count(*) n FROM eco_operations WHERE id=$1", ['profession/recherche/' + id + '/régler']), 1)
})
test('Distinction dorée · vérification et proclamation séparées, une seule distinction pour l’organisme et le fait, aucun revenu', async () => {
  const db = pool(), piece = (await one(db, "SELECT id FROM pro_art WHERE state='retenue'"))!.id, id = randomUUID(), second = randomUUID()
  const form = { operation: 'proposer-distinction', id, oeuvre: piece, embleme: 'Plume', reference: 'Acte des verrières 5', motif: 'Le manuscrit préserve la mémoire de la Maison.', sources: 'Version reconnue au cycle 4.' }
  const before = await count('SELECT count(*) n FROM grants')
  await play(f.artist, form)
  await assert.rejects(play(f.peer, { ...form, id: second }), /auteur/)
  const inspect = { operation: 'vérifier-distinction', id, version: '1', choix: 'reconnaître', constat: 'Le greffe a recoupé la remise et son bénéficiaire.' }
  await assert.rejects(greffe(f.staff, { operation: 'proclamer-distinction', id, version: '1', support: 'Gazette', acte: 'édition du salon' }), /vérifiée/)
  await greffe(f.staff, inspect)
  await play(f.artist, { ...form, id: second, reference: 'ACTE DES VERRIÈRES 5', embleme: 'Rose' })
  await assert.rejects(greffe(f.staff, { ...inspect, id: second }), /déjà distingué/)
  await greffe(f.staff, { operation: 'proclamer-distinction', id, version: '2', support: 'Jardin des Arts', acte: 'Procès-verbal du salon privé', diffusion: 'oui' })
  assert.equal((await one(db, 'SELECT state FROM pro_distinctions WHERE id=$1', [id]))!.state, 'proclamée')
  assert.equal(await count('SELECT count(*) n FROM grants'), before)
})
test('Pli, adhésion et mission · ni détail dans les notifications, ni lecture par un tiers, ni effet de jeu automatique', async () => {
  const { personalLetters } = await import('../lib/professional-secrets'), db = pool(), cell = randomUUID(), invite = randomUUID(), unaccepted = randomUUID(), mission = randomUUID()
  const secret = 'Le protocole de la quatrième verrière.', brief = 'Le rendez-vous au salon du lierre.'
  await greffe(f.staff, { operation: 'fonder-cellule', id: cell, nom: 'Cabinet du lierre', acte: 'Scénario privé de la recette' })
  for (const [id, person] of [[invite, f.artist.person], [unaccepted, f.peer.person]])
    await greffe(f.staff, { operation: 'inviter-cellule', id, cellule: cell, personne: person, invitation: 'Recevrez-vous ce pli ?', histoire: secret })
  await assert.rejects(play(f.peer, { operation: 'lire-invitation', id: invite, choix: 'accepter' }), /indisponible/)
  assert.ok(!JSON.stringify(await personalLetters(db, f.artist.person)).includes(secret))
  await play(f.peer, { operation: 'lire-invitation', id: unaccepted, choix: 'refuser' })
  await play(f.artist, { operation: 'lire-invitation', id: invite, choix: 'accepter' })
  const form = { operation: 'proposer-mission', id: mission, membre: invite, titre: 'Le salon du lierre', mission: brief, fin: new Date(Date.now() + 86400000).toISOString().slice(0, 10) }
  await assert.rejects(greffe(f.staff, { ...form, membre: unaccepted }), /consentant/)
  await greffe(f.staff, form)
  await greffe(f.staff, form)
  const alert = await rows(db, 'SELECT body FROM notifications WHERE account=ANY($1::uuid[])', [[f.artist.id, f.peer.id]])
  assert.ok(!JSON.stringify(alert).includes(secret) && !JSON.stringify(alert).includes('lierre'))
  assert.deepEqual(await personalLetters(db, f.peer.person), { invitations: [], missions: [] })
  const amount = await credits(f.artist.person), skills = (await one(db, 'SELECT skills FROM people WHERE id=$1', [f.artist.person]))!.skills
  await play(f.artist, { operation: 'répondre-mission', id: mission, choix: 'accepter' })
  await play(f.artist, { operation: 'remettre-mission', id: mission, rapport: 'La visite a eu lieu.' })
  await greffe(f.staff, { operation: 'clore-mission', id: mission, bilan: 'La rencontre est consignée.' })
  assert.equal((await personalLetters(db, f.artist.person)).missions[0].result, 'La rencontre est consignée.')
  await play(f.artist, { operation: 'quitter-cellule', id: invite })
  assert.deepEqual(await personalLetters(db, f.artist.person), { invitations: [], missions: [] })
  assert.equal(await credits(f.artist.person), amount)
  assert.deepEqual((await one(db, 'SELECT skills FROM people WHERE id=$1', [f.artist.person]))!.skills, skills)
})
test('Noviciat · deux cycles, trois services, trois sceaux au dépôt, deux avis et adoubement de mérite unique', async () => {
  const db = pool(), chapter = 'reliquaire', id = randomUUID(), proofs: string[] = [], skills = (await one(db, 'SELECT skills FROM people WHERE id=$1', [f.artist.person]))!.skills
  await publishStep(f.staff, 9, 'ouvrir')
  for (const knight of [f.peer, f.examiner])
    await greffe(f.staff, { operation: 'investiture-attestée', id: randomUUID(), personne: knight.person, chapitre: chapter, acte: 'Cérémonie antérieure documentée du scénario' })
  await instruct(f.staff, f.peer, 'maître-chevalier', chapter)
  await instruct(f.staff, f.peer, 'garde-chapitre', chapter)
  await assert.rejects(instruct(f.staff, f.cartographer, 'garde-chapitre', chapter), /investiture/)
  await play(f.artist, { operation: 'demander-noviciat', id, cycle: '9', maitre: f.peer.person, chapitre: chapter })
  await play(f.peer, { operation: 'accepter-noviciat', id, cycle: '9', version: '1' })
  for (const n of [9, 10, 11]) {
    const fact = randomUUID()
    proofs.push('pièce/' + fact)
    await play(f.artist, { operation: 'déposer-preuve', id: fact, cycle: String(n), competence: 'ARTS', objet: 'Service au chapitre ' + n, reference: 'novice-' + n, preuve: 'Service rendu pour la veillée des Iris.' })
    await greffe(f.staff, { operation: 'examiner-preuve', id: 'pièce/' + fact, version: '1', choix: 'reconnaître', motif: 'Service reconnu sur acte daté.' })
    const honor = (seals: number) => greffe(f.staff, { operation: 'constater-honneur', personne: f.artist.person, cycle: String(n), sceaux: String(seals), acte: 'Constat à la séance du chapitre' })
    await honor(n === 11 ? 2 : 3)
    const request = { operation: 'demander-adoubement', id, version: '2', cycle: String(n), piece1: proofs[0], piece2: proofs[1] || proofs[0], piece3: proofs[2] || proofs[0] }
    await assert.rejects(play(f.artist, request), /Deux cycles/)
    if (n === 11) {
      await honor(3)
      await play(f.artist, request)
      break
    }
    await freeze(f.staff, n)
    await publishStep(f.staff, n, 'publier')
    if(n===10)await transaction(async db=>{for(const module of ['ateliers','possessions'])await configureIndividualModule(db,f.staff,{module,actif:'oui'})})
    await publishStep(f.staff, n + 1, 'ouvrir')
  }
  const act = { operation: 'adoubement', id, acte: 'Adoubement à distance, minutes du chapitre des Verrières' }
  const opinion = { operation: 'avis-adoubement', id, cycle: '11', independant: 'oui', avis: 'Les trois services sont constatés au registre.' }
  await play(f.peer, opinion)
  await assert.rejects(greffe(f.staff, act), /deux avis/)
  await play(f.examiner, opinion)
  await greffe(f.staff, act)
  await greffe(f.staff, act)
  assert.equal(await count("SELECT count(*) n FROM nobility_recognitions WHERE person=$1 AND kind='MERIT' AND source=$2", [f.artist.person, id]), 1)
  assert.deepEqual((await one(db, 'SELECT skills FROM people WHERE id=$1', [f.artist.person]))!.skills, skills)
  assert.equal(await count('SELECT count(*) n FROM pro_custody WHERE knight=$1', [f.artist.person]), 0)
  assert.equal((await one(db, 'SELECT seals FROM pro_honors WHERE person=$1 AND cycle=11', [f.artist.person]))!.seals, 3)
})
test('Garde, double accord de communion et champion · une Nacre de mécène, projection au gel, restitution et mérite conservé', async () => {
  const { warrant, firstArmy } = await import('./campagne-terrestre'), { knightAt } = await import('../lib/professional')
  const db = pool(), knight = f.artist.person, id = randomUUID(), c = '11', chapter = 'reliquaire', items = []
  for (const kind of ['lame', 'armure']) {
    const item = randomUUID(), deed = randomUUID()
    items.push({ item, deed })
    await greffe(f.staff, { operation: 'inscrire-relique', id: item, chapitre: chapter, type: kind, nom: kind + ' des Iris', acte: 'Inventaire du chapitre' })
    await play(f.peer, { operation: 'confier-relique', id: deed, relique: item, chevalier: knight, acte: 'Acte de garde consenti' })
    await assert.rejects(play(f.member, { operation: 'accepter-relique', id: deed }), /privé/)
    await play(f.artist, { operation: 'accepter-relique', id: deed })
  }
  // The workshop suite covers fabrication. Place one completed, individually traced preparation with this knight.
  const ingredient=randomUUID(),cupModel=randomUUID(),recipe=randomUUID(),cup=randomUUID()
  await transaction(async db=>{
    for(const [model,nom,categorie] of [[ingredient,'Cristal du cloître','composant-mineral'],[cupModel,'Calice de l’Abîme','preparation']]){
      await possessionAction(db,f.staff,{operation:'créer-modèle',modele:model,nom,categorie,description:'Préparation fictionnelle de recette',rarete:'Rare',empilable:'non',legalite:'licite',cessible:'oui'})
      await possessionAction(db,f.staff,{operation:'publier-modèle',modele:model,version:'1',revision:'1'})
    }
    await workshopAction(db,f.staff,{operation:'publier',id:recipe,nom:'Rite du Calice',edition:'1',discipline:'alchimie',portee:'privée',resultat:cupModel+'/1',matiere1:ingredient+'/1',quantite1:'1',rite:'calice'})
    await makeWorkshopItem(db,{id:cup,model:cupModel,version:1,person:knight,title:'Rite du Calice'})
    await db.query("INSERT INTO craft_orders(id,cycle,person,recipe,edition,result,state) VALUES($1,11,$2,$3,1,$1,'achevé')",[cup,knight,recipe])
  })
  const req = { operation: 'demander-communion', calice:cup,id, cycle: c, chapitre: chapter, lame: items[0].item, armure: items[1].item, mecene: f.lord.person, depot: a0 }
  await play(f.artist, req)
  await assert.rejects(play(f.artist, { ...req, id: randomUUID() }), /déjà une demande/)
  await play(f.peer, { operation: 'autoriser-communion', id, cycle: c, version: '1' })
  const amount = await available(db, houseAccount(amber), 'N', a0)
  const sponsor = { operation: 'financer-communion', id, cycle: c, version: '2', compte: 'maison' }
  const results = await Promise.allSettled([play(f.lord, sponsor), play(f.lord, sponsor)])
  assert.equal(results.filter(x => x.status === 'fulfilled').length, 1)
  assert.equal(await available(db, houseAccount(amber), 'N', a0), amount - 1)
  await warrant(f.staff, amber, 11)
  const g = firstArmy(amber), nomination = { operation: 'désigner-champion', groupe: g, chevalier: knight, cycle: c, choix: 'accepter' }
  await play(f.lord, nomination)
  await assert.rejects(play(f.member, { ...nomination, operation: 'consentir-champion' }), /personnellement/)
  await play(f.artist, { ...nomination, operation: 'consentir-champion' })
  await freeze(f.staff, 11)
  const dry = await simulate(11, 'publier')
  assert.equal('professions' in dry ? dry.professions?.communions[0].champion : null, g)
  assert.equal((await one(db, 'SELECT state FROM pro_communions WHERE id=$1', [id]))!.state, 'financée')
  await publishStep(f.staff, 11, 'publier')
  assert.equal((await one(db,'SELECT status FROM possessions WHERE id=$1',[cup]))!.status,'consumed')
  assert.equal(await available(db, 'puits:communion', 'N', a0), 1)
  await play(f.artist, { operation: 'restituer-relique', id: items[0].deed })
  assert.ok(await knightAt(db, knight, chapter))
  await publishStep(f.staff, 12, 'ouvrir')
  await assert.rejects(play(f.artist, { ...req, cycle: '12', id: randomUUID() }), /gardes/)
})
test('Salon local et modèle signé · invitation, deux notes conditionnelles, lecture à blanc et créneau partagé', async () => {
  const { salonCard } = await import('../lib/professional-salons'), db = pool(), local = randomUUID(), model = randomUUID(), copy = randomUUID(), deep = randomUUID()
  const common = {
    titre: 'Salon des encres', description: 'Un folio est ouvert sur le pupitre.', source: 'Scénario du salon',
    competence1: 'CARTOGRAPHIE', note1: 'Les filigranes marquent une longitude.', competence2: 'ARCHIVES', note2: 'Le sceau porte la date du solstice.'
  }
  await play(f.artist, { ...common, operation: 'créer-salon', id: local })
  const invite = (card: string, person: string) => play(f.artist, { operation: 'inviter-salon', id: randomUUID(), support: card, personne: person })
  assert.equal(await salonCard(db, f.scholar.person, local), undefined)
  await invite(local, f.scholar.person)
  await invite(local, f.cartographer.person)
  assert.equal((await salonCard(db, f.cartographer.person, local))!.notes.length, 1)
  assert.equal((await salonCard(db, f.scholar.person, local))!.notes.length, 2)
  await assert.rejects(play(f.scholar, { operation: 'analyse-support', id: deep, cycle: '12', support: local }), /modèle/)
  const finding = 'L’encre et les filigranes conservent le même millésime.'
  await greffe(f.staff, { ...common, operation: 'modèle-salon', id: model, technique: 'ANALYSE', question: 'Les deux encres datent-elles de la même année ?', resultat: finding })
  await greffe(f.staff, { operation: 'confier-modèle', id: model, personne: f.artist.person })
  await play(f.artist, { operation: 'ouvrir-modèle', id: copy, modele: model, resultat: 'Résultat ajouté par l’hôte' })
  assert.ok(!JSON.stringify(await salonCard(db, f.artist.person, copy)).includes(finding))
  await invite(copy, f.scholar.person)
  await play(f.scholar, { operation: 'analyse-support', id: deep, support: copy, cycle: '12' })
  await assert.rejects(play(f.scholar, { operation: 'analyse-support', id: randomUUID(), support: copy, cycle: '12' }), /déjà engagé/)
  await freeze(f.staff, 12)
  await simulate(12, 'publier')
  assert.ok(!JSON.stringify(await salonCard(db, f.scholar.person, copy)).includes(finding))
  await publishStep(f.staff, 12, 'publier')
  assert.equal((await salonCard(db, f.scholar.person, copy))!.reading!.result, finding)
  await play(f.artist, { operation: 'retirer-invité', id: randomUUID(), support: copy, personne: f.scholar.person })
  assert.equal(await salonCard(db, f.scholar.person, copy), undefined)
})
test('Deux cycles d’exclusivité par vendeur, acquisition et revente de Maison par intendance en Conservation', async () => {
  const db = pool(), id = randomUUID(), cycle = '13'
  await publishStep(f.staff, 13, 'ouvrir')
  const offer = { operation: 'offrir-dossier', id, piste: f.lead, acheteur: f.other.person, cycle, prix: '2', transmission: 'oui', exclusivite: '2', beneficiaire: 'maison' }
  await assert.rejects(play(f.cartographer, { ...offer, id: randomUUID(), exclusivite: '3' }), /entre zéro et 2/)
  await play(f.cartographer, offer)
  const before = await available(db, houseAccount(opal), 'C')
  await play(f.other, { operation: 'acheter-dossier', id, cycle })
  assert.equal(await available(db, houseAccount(opal), 'C'), before - 2)
  assert.equal(await count('SELECT count(*) n FROM pro_house_dossiers WHERE house=$1 AND lead=$2', [opal, f.lead]), 1)
  assert.equal(await count('SELECT count(*) n FROM pro_dossier_rights WHERE person=$1', [f.other.person]), 0)
  const again = { ...offer, id: randomUUID(), acheteur: f.lord.person, beneficiaire: 'personnel', exclusivite: '0', prix: '0' }
  await assert.rejects(play(f.cartographer, again), /exclusivité/)
  const resale = { ...again, id: randomUUID(), vendeur: 'maison', acheteur: f.examiner.person, prix: '1' }
  await assert.rejects(play(f.scholar, resale), /droit de transmettre/)
  await play(f.other, resale)
  await play(f.examiner, { operation: 'acheter-dossier', id: resale.id, cycle })
  assert.equal(await available(db, houseAccount(opal), 'C'), before - 1)
  assert.ok(await one(db, 'SELECT 1 FROM pro_dossier_rights WHERE person=$1 AND lead=$2', [f.scholar.person, f.lead]))
  await freeze(f.staff, 13)
  await publishStep(f.staff, 13, 'publier')
  await publishStep(f.staff, 14, 'ouvrir')
  await assert.rejects(play(f.cartographer, { ...again, cycle: '14' }), /exclusivité/)
  await freeze(f.staff, 14)
  await publishStep(f.staff, 14, 'publier')
  await publishStep(f.staff, 15, 'ouvrir')
  await play(f.cartographer, { ...again, cycle: '15' })
})
test('Siège de guilde indépendant et prestige · demande institutionnelle plafonnée, pétition ordinaire et voix préservées', async () => {
  const db = pool(), r = f.patrons[2], id = randomUUID(), work = randomUUID(), cycle = '15'
  await db.query("UPDATE political_seats SET holder=$1 WHERE seat='arts'", [r.id])
  await db.query("INSERT INTO works(id,category) VALUES($1,'Complainte')", [work])
  await db.query("INSERT INTO editions(work,version,author,title,body,sources) VALUES($1,1,$2,'Les archives d’azur','Chant des archives.','Scénario de l’essai')", [work, f.scholar.id])
  await db.query("UPDATE people SET skills=array_append(skills,'CHRONIQUE') WHERE id=$1", [f.scholar.person])
  await play(f.scholar, { operation: 'présenter-œuvre', id, cycle, edition: work + '/1', sujet_type: 'maison', sujet: amber, effet: '1', fait: 'Le courrier des archives', partage: 'oui' })
  await play(f.patrons[0], { operation: 'reconnaître-œuvre', id, cycle, independant: 'oui' })
  await play(r, { operation: 'avis-culturel-guilde', id, cycle, guilde: 'arts', independant: 'oui' })
  await assert.rejects(play(r, { operation: 'reconnaître-œuvre', id, cycle, independant: 'oui' }), /indépendante/)
  const request = { operation: 'ordre-du-jour', id: randomUUID(), sujet_type: 'maison', chambre: 'guildes', cycle, titre: 'Préservation des archives', texte: 'La Maison souhaite proposer un fonds de conservation.' }
  await assert.rejects(play(f.artist, { ...request, id: randomUUID(), sujet_type: 'personnage' }), /prestige/)
  await play(f.other, request)
  await play(f.other, request)
  await assert.rejects(play(f.other, { ...request, id: randomUUID() }), /déjà enregistrée/)
  assert.equal(await count('SELECT count(*) n FROM political_petitions WHERE id=$1', [request.id]), 1)
  await freeze(f.staff, 15)
  await publishStep(f.staff, 15, 'publier')
  assert.equal((await one(db, 'SELECT votes FROM pro_art_counts WHERE piece=$1', [id]))!.votes, 2)
  assert.equal(await count("SELECT count(*) n FROM political_seats WHERE chamber='guildes'"), 3)
})
test('Reprise d’une investiture du registre antérieur · la reconnaissance existante garde sa visibilité et son acte', async () => {
  const db = pool(), act = randomUUID(), person = f.member.person
  await db.query("INSERT INTO nobility_acts(id,act_type,person,signer,attest) VALUES($1,'KNIGHTHOOD',$2,$3,'Investiture ancienne')", [act, person, f.staff.id])
  await db.query("INSERT INTO nobility_recognitions(person,kind,source,visibility) VALUES($1,'MERIT',$2,'PUBLIC')", [person, act])
  const f0 = { operation: 'investiture-attestée', id: randomUUID(), personne: person, chapitre: 'aube', acte: 'Référence du registre antérieur' }
  await assert.rejects(greffe(f.staff, f0), /déjà reconnu/)
  await greffe(f.staff, { ...f0, precedent: act })
  assert.equal((await one(db, 'SELECT act FROM pro_knights WHERE person=$1', [person]))!.act, act)
  assert.equal((await one(db, "SELECT count(*)::int AS num,min(visibility) AS visibility FROM nobility_recognitions WHERE person=$1 AND kind='MERIT'", [person]))!.visibility, 'PUBLIC')
  assert.equal(await count("SELECT count(*) n FROM nobility_recognitions WHERE person=$1 AND kind='MERIT'", [person]), 1)
})
test('Recherche en recette Aura · deux tarifs confirmés, annulation et règlement au lancement seulement', async () => {
  const { awardAura, auraBalance } = await import('../lib/aura')
  const { post } = await import('../lib/economy-ledger')
  const { b0 } = await import('./campagne-terrestre')
  const db = pool(), n = 16, scholar = f.scholar
  await publishStep(f.staff, n, 'ouvrir')
  await db.query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true) ON CONFLICT(singleton) DO UPDATE SET enabled=true')
  await transaction(c => awardAura(c, scholar.person, 8, 'recette/sciences', 'Recette sciences', n))
  const lab = (await one(db, "SELECT id FROM pro_facilities WHERE name='Cabinet des Verrières'"))!.id
  const vestige = (await one(db, "SELECT id FROM pro_science_models WHERE kind='relevé de vestige'"))!.id
  const liaison = randomUUID()
  await greffe(f.staff, { operation: 'modèle-scientifique', id: liaison, type: 'étude de liaison', titre: 'Liaison des Verrières',
    objet: 'Étudier une ancienne liaison', resultat: 'Une liaison ancienne est établie.', source: 'Catalogue de l’essai' })
  const proposal = { operation: 'proposer-recherche', cycle: String(n), id: randomUUID(), laboratoire: lab, modele: vestige, mecene: scholar.person,
    aura_version: 'V5.1-essai-1', aura_points: '3', aura_accord: 'oui' }
  const wallet = () => auraBalance(db, scholar, scholar.person)
  const terms = await rows(db, "SELECT points,enabled FROM aura_action_policies WHERE code LIKE 'recherche-%' ORDER BY code")
  assert.deepEqual(terms, [{ points: 3, enabled: false }, { points: 3, enabled: false }])
  await assert.rejects(play(scholar, proposal), /barème/)
  await db.query("UPDATE aura_action_policies SET enabled=true WHERE code LIKE 'recherche-%'")
  await assert.rejects(play(scholar, { ...proposal, aura_points: '2' }), /confirmez/)
  await play(scholar, proposal)
  await play(scholar, proposal)
  assert.equal((await wallet())?.reserved, 3)
  await play(scholar, { operation: 'annuler-recherche', cycle: String(n), id: proposal.id, version: '1' })
  assert.equal((await wallet())?.reserved, 0)
  assert.equal((await wallet())?.total, 8)

  await transaction(c => post(c, { id: 'mécénat-liaison', kind: 'scénario', cycle: n, label: 'Commandite de la liaison', detail: {} },
    [{ asset: 'C', units: 3, from: 'source:scénario', to: 'guilde:sciences' },
      { asset: 'A', units: 2, fief: b0, from: 'source:scénario', to: 'guilde:sciences' },
      { asset: 'N', units: 1, fief: b0, from: 'source:scénario', to: 'guilde:sciences' }]))
  const project = { ...proposal, id: randomUUID(), modele: liaison }
  const unfunded = { ...proposal, id: randomUUID() }
  await play(scholar, project)
  await play(scholar, unfunded)
  await play(scholar, { operation: 'financer-recherche', cycle: String(n), id: project.id, version: '1', compte: 'guilde:sciences' })
  assert.equal((await wallet())?.reserved, 6)
  assert.equal((await wallet())?.total, 8)
  await db.query("UPDATE aura_action_policies SET enabled=false WHERE code LIKE 'recherche-%'")
  await freeze(f.staff, n)
  await simulate(n, 'publier')
  assert.equal((await wallet())?.reserved, 6)
  await publishStep(f.staff, n, 'publier')
  assert.equal((await wallet())?.reserved, 0)
  assert.equal((await wallet())?.total, 5)
  assert.equal((await one(db, 'SELECT state FROM pro_research WHERE id=$1', [unfunded.id]))?.state, 'annulée')
  assert.equal(await count('SELECT count(*) n FROM pro_slots WHERE ref=$1', [project.id]), 0)

  await publishStep(f.staff, n + 1, 'ouvrir')
  await db.query("UPDATE aura_action_policies SET enabled=true WHERE code LIKE 'realisation-%'")
  const opened = (await wallet())?.total
  await play(scholar, { operation: 'reprendre-recherche', cycle: String(n + 1), id: project.id, version: '3' })
  await freeze(f.staff, n + 1)
  await simulate(n + 1, 'publier')
  assert.equal(await one(db,'SELECT 1 FROM major_achievement_facts_v51 WHERE realization=$1',[project.id]),undefined)
  await publishStep(f.staff, n + 1, 'publier')
  assert.equal((await wallet())?.total, opened)
  assert.equal((await one(db, 'SELECT result FROM pro_research WHERE id=$1', [project.id]))?.result, 'Une liaison ancienne est établie.')
  assert.equal(await count('SELECT count(*) n FROM eco_operations WHERE id=$1', ['aura/engagement/recherche/' + project.id]), 1)
  const merit={type:'recherche',realisation:project.id,categorie:'majeure',motif:'Le rapport de liaison établit un résultat vérifiable.'}
  await assert.rejects(transaction(c=>qualifyMajorAchievement(c,scholar,merit)),{code:'mandat_absent'})
  await transaction(c=>qualifyMajorAchievement(c,f.staff,merit))
  assert.equal((await wallet())?.total, opened!+3)
  await assert.rejects(transaction(c=>qualifyMajorAchievement(c,f.staff,{...merit,categorie:'exceptionnelle',preuve:'Rapport des Sciences'})),{code:'réalisation'})
})
test('Prestige en recette Aura · la parution et l’effet sont distincts, seul un effet retenu est débité', async () => {
  const { awardAura, auraBalance } = await import('../lib/aura')
  const { reserveComplaintePublication, commitComplaintePublication } = await import('../lib/edition-aura')
  const db = pool(), n = 18, artist = f.artist
  await publishStep(f.staff, n, 'ouvrir')
  await transaction(c => awardAura(c, artist.person, 15, 'recette/prestige', 'Recette des Arts', n))
  const wallet = () => auraBalance(db, artist, artist.person)
  const initial = (await wallet())!.total
  const work = randomUUID(), rejectedWork = randomUUID(), withdrawnWork = randomUUID()
  for (const [id, title] of [[work, 'La complainte du cristal'], [rejectedWork, 'La complainte du verre'], [withdrawnWork, 'La complainte de l’ambre']]) {
    await db.query("INSERT INTO works(id,category) VALUES($1,'Complainte')", [id])
    await db.query("INSERT INTO editions(work,version,author,title,body,sources) VALUES($1,1,$2,$3,'Un texte des Verrières.','Acte des verrières')", [id, artist.id, title])
  }
  await db.query("UPDATE aura_action_policies SET enabled=true WHERE code='parution-complainte'")
  const receipt = { aura_version: 'V5.1-essai-1', aura_points: '2', aura_accord: 'oui' }
  await transaction(async c => {
    await reserveComplaintePublication(c, artist, work, 1, receipt)
    await commitComplaintePublication(c, work, 1, artist.id)
    await c.query('UPDATE works SET public_version=1 WHERE id=$1', [work])
  })
  assert.equal((await wallet())?.total, initial - 2)
  const offer = { operation: 'présenter-œuvre', id: randomUUID(), cycle: String(n), edition: work + '/1',
    sujet_type: 'maison', sujet: opal, effet: '1', fait: 'La remise du manuscrit', partage: 'oui', ...receipt, aura_points: '3' }
  assert.deepEqual(await one(db, "SELECT points,enabled FROM aura_action_policies WHERE code='oeuvre-prestige'"), {points: 3, enabled: false})
  await assert.rejects(play(artist, offer), /barème/)
  await db.query("UPDATE aura_action_policies SET enabled=true WHERE code='oeuvre-prestige'")
  await assert.rejects(play(artist, { ...offer, aura_points: '2' }), /confirmez/)
  await play(artist, offer)
  await play(artist, offer)
  const rejected = { ...offer, id: randomUUID(), edition: rejectedWork + '/1' }
  const withdrawn = { ...offer, id: randomUUID(), edition: withdrawnWork + '/1' }
  await play(artist, rejected)
  await play(artist, withdrawn)
  assert.equal((await wallet())?.reserved, 9)
  await play(artist, { operation: 'retirer-œuvre', id: withdrawn.id, cycle: String(n) })
  assert.equal((await wallet())?.reserved, 6)
  const attest = { operation: 'reconnaître-œuvre', id: offer.id, cycle: String(n), independant: 'oui' }
  for (const patron of f.patrons) await play(patron, attest)
  await freeze(f.staff, n)
  await simulate(n, 'publier')
  assert.equal((await wallet())?.total, initial - 2)
  await publishStep(f.staff, n, 'publier')
  assert.equal((await wallet())?.total, initial - 5)
  assert.equal((await wallet())?.reserved, 0)
  assert.equal((await one(db, 'SELECT state FROM pro_art WHERE id=$1', [offer.id]))?.state, 'retenue')
  assert.equal((await one(db, 'SELECT state FROM pro_art WHERE id=$1', [rejected.id]))?.state, 'écartée')
  assert.equal(await count('SELECT count(*) n FROM eco_operations WHERE id=$1', ['aura/engagement/oeuvre/' + offer.id]), 1)
  assert.equal(await count('SELECT count(*) n FROM pro_slots WHERE ref=$1', [offer.id]), 0)
  assert.equal(await one(db,'SELECT 1 FROM major_achievement_facts_v51 WHERE realization=$1',[rejectedWork]),undefined)
  const merit={type:'œuvre',realisation:work,categorie:'exceptionnelle',motif:'Les reconnaissances ont produit un changement de prestige documenté.'}
  await assert.rejects(transaction(c=>qualifyMajorAchievement(c,f.staff,merit)),{code:'champ_invalide'})
  await transaction(c=>qualifyMajorAchievement(c,f.staff,{...merit,preuve:'Rapport du cycle 18 et avis des deux Maisons indépendantes'}))
  assert.equal((await wallet())?.total, initial + 3)
  await assert.rejects(transaction(c=>qualifyMajorAchievement(c,f.staff,{...merit,categorie:'majeure'})),{code:'réalisation'})
})
test('Analyse approfondie · révélation privée débitée une seule fois à l’analyste et retrait remboursé', async () => {
  const { auraBalance } = await import('../lib/aura')
  const { salonCard } = await import('../lib/professional-salons')
  const db = pool(), n = 19, scholar = f.scholar
  await publishStep(f.staff, n, 'ouvrir')
  const model = (await one(db, "SELECT id,finding FROM pro_cards WHERE registrar IS NOT NULL AND technique='ANALYSE' ORDER BY id LIMIT 1"))!
  const card = randomUUID(), id = 'ffff0000-0000-4000-8000-000000000001'
  await play(f.artist, { operation: 'ouvrir-modèle', id: card, modele: model.id })
  await play(f.artist, { operation: 'inviter-salon', id: randomUUID(), support: card, personne: scholar.person })
  const form = { operation: 'analyse-support', id, support: card, cycle: String(n), aura_points: '3', aura_accord: 'oui', aura_version: 'V5.1-essai-1' }
  const wallet = () => auraBalance(db, scholar, scholar.person)
  const initial = (await wallet())!.total
  await assert.rejects(play(scholar, form), /barème/)
  await db.query("UPDATE aura_action_policies SET enabled=true WHERE code='analyse-approfondie'")
  await assert.rejects(play(scholar, { ...form, aura_accord: '' }), /confirmez/)
  await play(scholar, form)
  await play(scholar, form)
  assert.equal((await wallet())?.reserved, 3)
  await play(scholar, { operation: 'retirer-analyse', id, support: card, cycle: String(n) })
  assert.equal((await wallet())?.reserved, 0)
  assert.equal((await wallet())?.total, initial)
  const second = '00000000-0000-4000-8000-000000000001'
  await play(scholar, { ...form, id: second })
  assert.equal((await salonCard(db, scholar.person, card))?.reading?.result, '')
  await freeze(f.staff, n)
  await publishStep(f.staff, n, 'publier')
  assert.equal((await wallet())?.total, initial - 3)
  assert.equal((await salonCard(db, scholar.person, card))?.reading?.result, model.finding)
  assert.equal((await salonCard(db, f.artist.person, card))?.reading, undefined)
  assert.equal(await count('SELECT count(*) n FROM eco_operations WHERE id=$1', ['aura/engagement/analyse/' + second]), 1)
})
test('Étude cartographique · le cartographe paie le relevé achevé et le partenaire ne paie aucune Aura', async () => {
  const { awardAura, auraBalance } = await import('../lib/aura')
  const { post } = await import('../lib/economy-ledger')
  const db = pool(), n = 20, cart = f.cartographer, partner = f.scholar
  await publishStep(f.staff, n, 'ouvrir')
  await transaction(async c => {
    await awardAura(c, cart.person, 8, 'recette/cartographie', 'Recette cartographique', n)
    await post(c, { id: 'mécénat-cartographique', cycle: n, kind: 'scénario', label: 'Commandite de cartographie', detail: {} },
      [{ asset: 'A', units: 1, fief: a0, from: 'source:scénario', to: houseAccount(amber) }])
  })
  const wallet = (p: typeof cart) => auraBalance(db, p, p.person)
  const initial = (await wallet(cart))!.total, freePartner = (await wallet(partner))!.total
  const lead = randomUUID(), id = randomUUID(), unsigned = randomUUID()
  await greffe(f.staff, { operation: 'préparer-piste', id: lead, titre: 'Les balises des verrières', indice: 'Deux routes à comparer.',
    source: 'Cahier de campagne', degre1: 'Un relevé des deux routes.', degre2: 'Le trajet principal réapparaît.', degre3: 'Les bornes d’accès sont reconnues.' })
  for (const p of [cart, partner]) await greffe(f.staff, { operation: 'confier-piste', id: lead, personne: p.person })
  const proposal = { ...studyFields(id, lead, partner, n), aura_accord: 'oui', aura_points: '3', aura_version: 'V5.1-essai-1' }
  await assert.rejects(play(cart, proposal), /barème/)
  await db.query("UPDATE aura_action_policies SET enabled=true WHERE code='etude-cartographique'")
  await assert.rejects(play(cart, { ...proposal, aura_version: 'ancienne' }), /confirmez/)
  await play(cart, proposal)
  await play(cart, proposal)
  await play(cart, { ...proposal, id: unsigned })
  const accept = { operation: 'accepter-étude', cycle: String(n), id, version: '1' }
  await assert.rejects(play(cart, accept), /participants/)
  await play(partner, accept)
  assert.equal((await wallet(cart))?.reserved, 6)
  assert.equal((await wallet(partner))?.reserved, 0)
  await freeze(f.staff, n)
  await simulate(n, 'publier')
  assert.equal((await wallet(cart))?.total, initial)
  await publishStep(f.staff, n, 'publier')
  assert.equal((await wallet(cart))?.total, initial - 3)
  assert.equal((await wallet(cart))?.reserved, 0)
  assert.equal((await wallet(partner))?.total, freePartner)
  assert.equal((await one(db, 'SELECT result FROM pro_studies WHERE id=$1', [id]))?.result, 'Un relevé des deux routes.')
  assert.equal((await one(db, 'SELECT state FROM pro_studies WHERE id=$1', [unsigned]))?.state, 'expirée')
  assert.equal(await count('SELECT count(*) n FROM eco_operations WHERE id=$1', ['aura/engagement/etude/' + id]), 1)
  assert.equal(await count('SELECT count(*) n FROM pro_slots WHERE ref=$1', [id]), 0)
})
test('Commande à effet de cycle · le prestataire réserve 3 points et paie après confirmation et règlement', async () => {
  const { auraBalance } = await import('../lib/aura')
  const db = pool(), n = 21, cycle = String(n), provider = f.artist, client = f.scholar
  await publishStep(f.staff, n, 'ouvrir')
  const wallet = () => auraBalance(db, provider, provider.person)
  const initial = (await wallet())!.total
  const [delivered, expired, cancelled] = Array.from({ length: 3 }, () => randomUUID())
  const sign = (id: string) => ({ operation: 'signer-commande', id, cycle, version: '1',
    aura_accord: 'oui', aura_points: '3', aura_version: 'V5.1-essai-1' })
  for (const id of [delivered, expired, cancelled])
    await play(client, commissionFields(id, f.listing, cycle, { prix: '0' }))
  await assert.rejects(play(provider, sign(delivered)), /barème/)
  await db.query("UPDATE aura_action_policies SET enabled=true WHERE code='commande-cycle'")
  await assert.rejects(play(provider, { ...sign(delivered), aura_points: '2' }), /confirmez/)
  for (const id of [delivered, expired, cancelled]) await play(provider, sign(id))
  assert.equal((await wallet())?.reserved, 9)
  await play(client, { operation: 'annuler-commande', id: cancelled, cycle, version: '2' })
  assert.equal((await wallet())?.reserved, 6)
  await play(provider, { operation: 'livrer', id: delivered, cycle, version: '2', preuve: 'Le manuscrit est remis au client.' })
  await play(client, { operation: 'recevoir', id: delivered, cycle, version: '3' })
  assert.equal((await wallet())?.total, initial)
  await freeze(f.staff, n)
  await simulate(n, 'publier')
  assert.equal((await wallet())?.reserved, 6)
  await publishStep(f.staff, n, 'publier')
  assert.equal((await wallet())?.total, initial - 3)
  assert.equal((await wallet())?.reserved, 0)
  assert.equal((await one(db, 'SELECT state FROM pro_contracts WHERE id=$1', [delivered]))?.state, 'réglée')
  assert.equal((await one(db, 'SELECT state FROM pro_contracts WHERE id=$1', [expired]))?.state, 'expirée')
  assert.equal(await count('SELECT count(*) n FROM eco_operations WHERE id=$1', ['aura/engagement/commande/' + delivered]), 1)
  assert.equal(await count('SELECT count(*) n FROM pro_slots WHERE ref=$1', [delivered]), 0)
})
test('Service rendu · récompense au règlement, plafond commun et cumul avec le coût du cycle suivant', async () => {
  const { auraBalance } = await import('../lib/aura')
  const db = pool(), provider = f.artist, client = f.scholar
  const wallet = () => auraBalance(db, provider, provider.person)
  const prepare = async (n: number, scope: 'ordinaire' | 'cycle') => {
    const id = randomUUID(), cycle = String(n)
    await play(client, commissionFields(id, f.listing, cycle, { prix: '0', portee: scope }))
    await play(provider, { operation: 'signer-commande', id, cycle, version: '1',
      aura_accord: 'oui', aura_points: '3', aura_version: 'V5.1-essai-1' })
    await play(provider, { operation: 'livrer', id, cycle, version: '2', preuve: 'La partition a été remise au client.' })
    return { operation: 'recevoir', id, cycle, version: '3' }
  }
  await publishStep(f.staff, 22, 'ouvrir')
  const initial = (await wallet())!.total
  const disabled = await prepare(22, 'ordinaire')
  await play(client, disabled)
  assert.equal((await wallet())?.total, initial)
  await db.query("UPDATE aura_action_policies SET enabled=true WHERE code='service-rendu'")

  const ordinary = await prepare(22, 'ordinaire')
  assert.equal((await wallet())?.total, initial)
  await assert.rejects(play(provider, ordinary), /commanditaire/)
  await play(client, ordinary)
  assert.equal((await wallet())?.total, initial + 2)
  await assert.rejects(play(client, ordinary), /dossier a changé/)
  await play(client, await prepare(22, 'ordinaire'))
  const significant = await prepare(22, 'cycle')
  await play(client, significant)
  assert.equal((await wallet())?.total, initial + 2)
  assert.equal((await wallet())?.reserved, 3)
  await freeze(f.staff, 22)
  await publishStep(f.staff, 22, 'publier')
  assert.equal((await wallet())?.total, initial - 1)
  assert.equal(await count('SELECT count(*) n FROM eco_operations WHERE id=$1', ['aura/attribution/service/' + provider.person + '/22']), 1)

  await publishStep(f.staff, 23, 'ouvrir')
  const next = (await wallet())!.total
  const qualifying = await prepare(23, 'cycle')
  await play(client, qualifying)
  assert.equal((await wallet())?.total, next)
  await freeze(f.staff, 23)
  await simulate(23, 'publier')
  assert.equal((await wallet())?.total, next)
  await publishStep(f.staff, 23, 'publier')
  assert.equal((await wallet())?.total, next - 1)
  assert.equal(await count("SELECT count(*) n FROM events WHERE action='aura-service-reconnu' AND target=$1", [qualifying.id]), 1)
})
test('Le règlement d’un service dont le prestataire est devenu historique ne déclenche aucun gain posthume', async () => {
  const db = pool(), n = 24, cycle = String(n), id = randomUUID(), provider = f.artist, client = f.scholar
  await publishStep(f.staff, n, 'ouvrir')
  await play(client, commissionFields(id, f.listing, cycle, { prix: '0', portee: 'ordinaire' }))
  await play(provider, { operation: 'signer-commande', id, cycle, version: '1' })
  await play(provider, { operation: 'livrer', id, cycle, version: '2', preuve: 'Le recueil avait été remis au client.' })
  await db.query("UPDATE people SET state='historique' WHERE id=$1", [provider.person])
  await play(client, { operation: 'recevoir', id, cycle, version: '3' })
  assert.equal((await one(db, 'SELECT state FROM pro_contracts WHERE id=$1', [id]))?.state, 'réglée')
  assert.equal(await count('SELECT count(*) n FROM eco_operations WHERE id=$1', ['aura/attribution/service/' + provider.person + '/24']), 0)
})
test('Une sauvegarde complète restaure les actes professionnels, les arbres de droits et les dossiers confidentiels', async () => {
  const { default: pg } = await import('pg'), { readFile, readdir } = await import('node:fs/promises')
  const copy = await snapshot(pool()), target = await startCluster(), dest = new pg.Pool({ connectionString: target.url })
  try {
    await dest.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for (const m of (await readdir('migrations')).filter(f => f.endsWith('.sql')).sort()) {
      await dest.query(await readFile('migrations/' + m, 'utf8'))
      await dest.query('INSERT INTO migrations(name) VALUES($1)', [m])
    }
    await dest.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(dest, copy)
    const reloaded = await snapshot(dest)
    for (const table of Object.keys(copy.data).filter(k => k.startsWith('pro_') || ['research_aura_funding_v51','art_aura_funding_v51','analysis_aura_funding_v51','study_aura_funding_v51','contract_aura_funding_v51','major_achievement_facts_v51','major_achievement_awards_v51'].includes(k)))
      assert.deepEqual(reloaded.data[table], copy.data[table], table)
  }
  finally {
    await closeTestPool(dest)
    await target.stop()
  }
})
test('Résolution terrestre · le champion compte une fois sur la force principale et aucun bonus en soutien ou sans légion entretenue', async () => {
  const { resolveLand } = await import('../lib/war-resolver')
  const sites = ['base', 'cible', 'appui'].map(id => ({ id, system: 'Verrières', holder: id === 'cible' ? 'opale' : 'ambre', controller: id === 'cible' ? 'opale' : 'ambre', fort: false, ancestral: null }))
  const armies = sites.map(site => ({ id: site.id, origin: site.id, house: site.holder, units: [{ id: 'légion-' + site.id, paid: true }] }))
  const orders = { base: { action: 'attaquer' as const, target: 'cible' }, cible: { action: 'tenir' as const }, appui: { action: 'soutenir' as const, principal: 'base', side: 'attaque' as const, target: 'cible' } }
  const score = (groups: Set<string>) => resolveLand(sites, armies, orders, groups).battles[0]
  assert.equal(score(new Set()).attackers[0].strength, 2)
  assert.equal(score(new Set(['appui'])).attackers[0].strength, 2)
  assert.equal(score(new Set(['base', 'appui'])).attackers[0].strength, 3)
  assert.equal(score(new Set(['cible'])).defenders?.strength, 2)
  armies[1].units[0].paid = false
  assert.equal(score(new Set(['cible'])).defenders?.strength, 0)
})
