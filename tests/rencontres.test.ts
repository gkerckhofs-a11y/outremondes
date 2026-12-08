import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { readFile, readdir } from 'node:fs/promises'
import sharp from 'sharp'
import jsQR from 'jsqr'
import { qrDrawing } from '../lib/encounter-qr'
import { activeGuest, eventAccess, instant } from '../lib/encounter-access'
import { readProp } from '../lib/encounter-props'
import { planEffect, applyEffect } from '../lib/encounter-effects'
import { resolveLand } from '../lib/war-resolver'
import { freezeWar } from '../lib/war-cycle'
import { stageNames } from '../lib/encounter-roles'
import { myMeetings } from '../lib/encounter-court'
import { encounterAction } from '../lib/encounter-actions'
import { salonCard } from '../lib/professional-salons'
import { socialAction } from '../lib/social'
import { pool, one, transaction, type Actor, type Fields } from '../lib/db'
import { migrate } from '../lib/setup'
import { snapshot, restore } from '../lib/backup'
import { localTime } from '../ui/encounter-common'
import { startCluster, closeTestPool } from './cluster'
import { professionFixture, play, greffe } from './campagne-professions'
let cl: Awaited<ReturnType<typeof startCluster>>,
  f: Awaited<ReturnType<typeof professionFixture>>,
  id: string,
  code: string,
  mid: string,
  model: string
const send = (a: Actor, operation: string, data: Fields = {}, staff = false) =>
  transaction((db) =>
    encounterAction(db, a, { requete: randomUUID(), rencontre: id, operation, ...data }, staff)
  )
const detail = async (a: Actor) => eventAccess(pool(), await activeGuest(pool(), a), id)
const read = async (a: Actor) => readProp(pool(), await activeGuest(pool(), a), code)
const get = (sql: string, args: unknown[] = []) => one(pool(), sql, args)
const reply = async (a: Actor) =>
  (await get('SELECT reply FROM social_guests WHERE reception=$1 AND guest=$2', [id, a.id]))?.reply
const t = (n: number) => localTime(new Date(Date.now() + n * 60000))
const settings = () => ({
  format: 'Bal',
  titre: 'Le Bal des verrières',
  texte: 'Sous la comète des Hyades',
  pratique: 'Adresse réservée 71B',
  debut: t(-20),
  fin: t(120),
  portee: 'cartons',
  admission: 'directe',
  signature: 'personnelle',
  jauge: '1',
})
before(async () => {
  cl = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cl.url })
  await migrate()
  f = await professionFixture()
})
after(async () => {
  if (cl) {
    await closeTestPool(pool())
    await cl.stop()
  }
})
test('Heures de Bruxelles : dates impossibles, heure sautée et heure répétée', async () => {
  for (const s of ['2027-02-30T12:00', '2027-03-28T02:30', '2027-10-31T02:30'])
    await assert.rejects(instant(pool(), s))
  assert.equal(
    (await instant(pool(), '2027-03-28T03:30')).toISOString().slice(0, 16),
    '2027-03-28T01:30'
  )
})
test('Brouillon privé, mandat de signature, calendrier unique et envoi rejouable', async () => {
  await assert.rejects(send(f.artist, 'nouvelle', { ...settings(), signature: 'maison' }), /mandat/)
  const data = { ...settings(), requete: randomUUID() },
    dest = await send(f.artist, 'nouvelle', data)
  id = new URL(dest, 'https://exemple.invalid').searchParams.get('rencontre')!
  const repeat = await transaction((db) =>
    encounterAction(db, f.artist, {
      operation: 'nouvelle',
      rencontre: undefined as unknown as string,
      ...data,
    })
  )
  assert.equal(dest, repeat)
  await assert.rejects(send(f.artist, 'nouvelle', { ...data, titre: 'Autre' }), /changé/)
  assert.equal(await detail(f.scholar), undefined)
  await send(f.artist, 'publier', { version: '1' })
  assert.equal(await detail(f.scholar), undefined)
  assert.equal(
    (await get('SELECT count(*) n FROM social_receptions WHERE title=$1', [settings().titre]))?.n,
    '1'
  )
})
test('Dernière place, attente et proposition volontaire, y compris depuis la route du lot 2', async () => {
  for (const a of [f.scholar, f.cartographer]) await send(f.artist, 'inviter', { destinataire: a.id })
  const [x, y] = await Promise.all([
    send(f.scholar, 'répondre', { choix: 'accepté' }),
    send(f.cartographer, 'répondre', { choix: 'accepté' }),
  ])
  assert.equal(x, y)
  const people = [f.scholar, f.cartographer],
    first = (await reply(f.scholar)) === 'accepté' ? people[0] : people[1],
    second = first === people[0] ? people[1] : people[0]
  assert.equal(await reply(second), 'en attente')
  await transaction((db) => socialAction(db, first, { operation: 'répondre', id, choix: 'décliné' }))
  assert.equal(await reply(second), 'place proposée')
  await send(second, 'répondre', { choix: 'accepté' })
  const saved = (await detail(f.artist))!.e
  await send(f.artist, 'modifier', {
    ...settings(),
    debut: localTime(saved.starts_at),
    fin: localTime(saved.ends_at),
    jauge: '6',
    version: String(saved.revision),
  })
  for (const a of people) await send(a, 'répondre', { choix: 'accepté' })
  for (const a of [f.peer, f.examiner]) {
    await send(f.artist, 'inviter', { destinataire: a.id })
    await send(a, 'répondre', { choix: 'accepté' })
  }
})
test('Atelier, version stable du QR, lectures par compétences et fermeture des voies de lecture antérieures', async () => {
  const base = {
    niveau: 'A',
    partage: 'oui',
    titre: 'Sceau de la Verrière',
    description: 'Un pli bleu porte une étoile.',
    source: 'Cabinet de la duchesse',
    competence1: 'ARCHIVES',
    note1: 'Secret des archives',
    competence2: 'CARTOGRAPHIE',
    note2: 'Secret du méridien',
  }
  await send(f.artist, 'support', base)
  const n = await get(
    'SELECT p.*,d.card FROM gn_props p JOIN gn_editions d ON d.prop=p.id WHERE p.event=$1',
    [id]
  )
  code = n!.code
  assert.equal((await read(f.scholar))?.card.notes.length, 2)
  assert.equal((await read(f.cartographer))?.card.notes.length, 1)
  assert.equal(await read(f.other), undefined)
  await send(f.cartographer, 'annuaire', { choix: 'oui' })
  await send(f.scholar, 'transmettre-note', {
    code,
    personne: f.cartographer.person,
    competence: 'ARCHIVES',
    version: '1',
  })
  assert.equal(
    (await read(f.cartographer))?.card.notes.find((n) => n.skill === 'ARCHIVES')?.transmitted,
    true
  )
  assert.equal(
    (
      await get("SELECT 'ARCHIVES'=ANY(skills) AS known FROM people WHERE id=$1", [
        f.cartographer.person,
      ])
    )?.known,
    false
  )
  await assert.rejects(
    send(f.cartographer, 'transmettre-note', {
      code,
      personne: f.artist.person,
      competence: 'ARCHIVES',
      version: '1',
    }),
    /personnelle/
  )
  assert.equal(await salonCard(pool(), f.other.person, n!.card), undefined)
  await assert.rejects(
    play(f.artist, {
      operation: 'inviter-salon',
      id: randomUUID(),
      support: n!.card,
      personne: f.other.person,
    }),
    /cartons/
  )
  await send(f.artist, 'support', {
    ...base,
    support: n!.id,
    version: '1',
    motif: 'Rectification de la provenance',
    source: 'Fonds de la duchesse',
  })
  assert.equal((await read(f.scholar))?.prop.version, 2)
  assert.equal((await read(f.cartographer))?.card.notes.length, 1)
  assert.equal(await salonCard(pool(), f.scholar.person, n!.card), undefined)
  await assert.rejects(send(f.artist, 'support', { ...base, niveau: 'C' }), /greffe/)
  const target = 'https://exemple.invalid/jeu/rencontres?code=' + code,
    { size, path } = qrDrawing(target)
  const raw = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        size * 6 +
        '" height="' +
        size * 6 +
        '" viewBox="0 0 ' +
        size +
        ' ' +
        size +
        '"><rect width="100%" height="100%" fill="white"/><path d="' +
        path +
        '"/></svg>'
    )
  )
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  assert.equal(jsQR(new Uint8ClampedArray(raw.data), raw.info.width, raw.info.height)?.data, target)
})
test('Modèle du greffe et objet du chapitre : provenance protégée, accès délégué, aucune prise de garde au scan', async () => {
  const modelCard = randomUUID(),
    item = randomUUID()
  await greffe(f.staff, {
    operation: 'modèle-salon',
    id: modelCard,
    titre: 'Pièce du conservatoire',
    description: 'Un sceau daté.',
    source: 'Registre des conservateurs',
    technique: 'ANALYSE',
    question: 'Dater le sceau.',
    resultat: 'Le sceau appartient à une édition tardive.',
  })
  await assert.rejects(send(f.artist, 'support', { niveau: 'B', modele: modelCard }), /indisponible/)
  await greffe(f.staff, { operation: 'confier-modèle', id: modelCard, personne: f.artist.person })
  await send(f.artist, 'support', {
    niveau: 'B',
    modele: modelCard,
    titre: 'Texte local écarté',
    note1: 'Ajout libre écarté',
  })
  const b = await get(
    "SELECT p.code,d.card FROM gn_props p JOIN gn_editions d ON d.prop=p.id WHERE p.event=$1 AND p.level='B'",
    [id]
  )
  const player = await activeGuest(pool(), f.scholar)
  assert.equal((await readProp(pool(), player, b!.code))?.card.title, 'Pièce du conservatoire')
  assert.equal((await readProp(pool(), player, b!.code))?.card.reading, undefined)
  const dest = await send(f.scholar, 'approfondir', { code: b!.code, cycle: '1' })
  assert.equal(dest, '/jeu/rencontres?code=' + b!.code)
  const reading = (await readProp(pool(), player, b!.code))?.card.reading
  assert.equal(reading?.state, 'engagée')
  await send(f.scholar, 'retirer-lecture', { code: b!.code, cycle: '1', analyse: reading!.id })
  const { auraBalance, awardAura } = await import('../lib/aura')
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES (true,true)')
  await transaction(db => awardAura(db, f.scholar.person, 3, 'recette/carton', 'Analyse du carton', 1))
  const consent = { code: b!.code, cycle: '1', aura_version: 'V5.1-essai-1', aura_points: '3', aura_accord: 'oui' }
  await assert.rejects(send(f.scholar, 'approfondir', consent), /barème/)
  await pool().query("UPDATE aura_action_policies SET enabled=true WHERE code='analyse-approfondie'")
  await assert.rejects(send(f.scholar, 'approfondir', { ...consent, aura_accord: '' }), /confirmez/)
  await send(f.scholar, 'approfondir', consent)
  assert.equal((await auraBalance(pool(), f.scholar, f.scholar.person))?.reserved, 3)
  const pending = (await readProp(pool(), player, b!.code))!.card.reading
  await send(f.scholar, 'retirer-lecture', { code: b!.code, cycle: '1', analyse: pending!.id })
  assert.equal((await auraBalance(pool(), f.scholar, f.scholar.person))?.reserved, 0)
  await pool().query('UPDATE aura_settings SET enabled=false')

  await pool().query(
    "INSERT INTO pro_relics VALUES($1,'sous-la-voute','armure','Cartel de la garde','Inventaire du chapitre')",
    [item]
  )
  await assert.rejects(
    send(f.artist, 'objet-enregistré', { objet: item, texte: 'Cartel' }, true),
    /mandat/
  )
  await send(f.staff, 'objet-enregistré', { objet: item, texte: 'Exposé sous verre.' }, true)
  const c = await get("SELECT code FROM gn_props WHERE level='C' AND event=$1", [id])
  const itemRead = await readProp(pool(), player, c!.code)
  assert.equal(itemRead?.prop.object_id, item)
  assert.equal((await get('SELECT count(*) n FROM pro_custody WHERE item=$1', [item]))?.n, '0')
})
test('Distribution : rôle secondaire ou masqué, accord individuel, identité du compte et droits inchangés', async () => {
  const counts = async () =>
    get(
      'SELECT (SELECT count(*) FROM accounts) users,(SELECT count(*) FROM pro_affiliations) affiliates,(SELECT count(*) FROM eco_moves) entries,(SELECT count(*) FROM political_voters) votes,(SELECT skills FROM people WHERE id=$1) skills',
      [f.cartographer.person]
    )
  const before = await counts()
  for (const kind of ['rôle secondaire', 'identité masquée']) {
    await send(f.artist, 'proposer-rôle', {
      destinataire: f.cartographer.id,
      genre: kind,
      nom: 'L’hôte du miroir',
      texte: 'Lecture confidentielle d’une lettre.',
    })
    const role = (await get("SELECT id FROM gn_roles WHERE event=$1 AND state='proposé'", [id]))!.id
    assert.deepEqual(await stageNames(pool(), id), [])
    await assert.rejects(send(f.peer, 'répondre-rôle', { role, choix: 'oui' }), /indisponible/)
    await send(f.cartographer, 'répondre-rôle', { role, choix: 'oui' })
    assert.deepEqual(await stageNames(pool(), id), [{ name: 'L’hôte du miroir', kind }])
    assert.equal((await detail(f.cartographer))?.host, false)
    await send(f.cartographer, 'répondre-rôle', { role, choix: 'retirer' })
  }
  assert.deepEqual(await counts(), before)
})
test('Mandat de programme limité, entretien consenti, conflit privé et révocation', async () => {
  await send(f.artist, 'déléguer', { destinataire: f.peer.id, portee: 'programme', choix: 'oui' })
  await assert.rejects(send(f.peer, 'scénario', { version: '0' }), /atelier/)
  for (const a of [f.scholar, f.cartographer]) await send(a, 'annuaire', { choix: 'oui' })
  const slot = (await get('SELECT id FROM gn_programme WHERE event=$1 AND meetings', [id]))!.id
  for (const [a, who, label] of [
    [f.scholar, f.cartographer, 'Missive privée'],
    [f.peer, f.cartographer, 'Second entretien'],
  ] as const) {
    await send(a, 'entretien', { sequence: slot, destinataire: who.id, objet: label })
    const appointment = (await get('SELECT id FROM gn_appointments WHERE subject=$1', [label]))!.id
    const action = send(who, 'réponse-entretien', { entretien: appointment, choix: 'confirmer' })
    if (a === f.scholar) await action
    else await assert.rejects(action, /engagement/)
  }
  assert.equal((await myMeetings(pool(), id, f.artist.id)).length, 0)
  await send(f.artist, 'déléguer', { destinataire: f.peer.id, portee: 'programme', choix: 'non' })
  await assert.rejects(send(f.peer, 'séquence', { version: '3' }), /responsables/)
})
test('Mission préparée, consentement, révision, indépendance du greffe et validation séparée', async () => {
  await send(
    f.staff,
    'modèle',
    {
      diffusion: 'dossier',
      titre: 'Lire le registre de veille',
      texte: 'Comparer les sceaux du registre.',
      preuve: 'Rapport sur deux empreintes',
      source: 'Commission du Conservatoire',
      piste: f.lead,
    },
    true
  )
  await pool().query('DELETE FROM pro_lead_readers WHERE lead=$1 AND person=$2', [
    f.lead,
    f.scholar.person,
  ])
  model = (await get('SELECT id FROM gn_templates WHERE title=$1', ['Lire le registre de veille']))!.id
  await send(f.artist, 'soumettre-mission', {
    modele: model,
    destinataire: f.scholar.id,
    texte: 'Comparer deux cartes ou remettre un rapport.',
  })
  mid = (await get('SELECT id FROM gn_missions WHERE event=$1', [id]))!.id
  const fields = { mission: mid, version: '1', cycle: '1', arbitre: f.peer.id }
  await assert.rejects(send(f.staff, 'prévalider', fields, true), /consentant/)
  await send(f.scholar, 'consentir-mission', { ...fields, choix: 'oui' })
  await assert.rejects(send(f.artist, 'prévalider', fields, true), /mandat/)
  await send(f.staff, 'prévalider', fields, true)
  await send(f.artist, 'réviser-mission', {
    ...fields,
    texte: 'Comparer trois cartes ou déposer le rapport.',
  })
  await assert.rejects(send(f.peer, 'ouvrir-mission', fields), /suspendue|validité/)
  await send(f.scholar, 'consentir-mission', { mission: mid, version: '2', choix: 'oui' })
  await send(f.staff, 'prévalider', { ...fields, version: '2' }, true)
  await send(
    f.staff,
    'arbitre',
    { mission: mid, version: '2', arbitre: f.examiner.id, choix: 'oui' },
    true
  )
  const e = (await detail(f.artist))!.e
  await send(
    f.staff,
    'exercice',
    {
      mission: mid,
      version: '2',
      debut: localTime(e.starts_at),
      fin: localTime(e.ends_at),
      phase_titre: 'Lecture du registre',
      objectif_titre: 'Sceau concordant',
      critere: 'Concordance des cartes datées',
    },
    true
  )
  await send(f.peer, 'ouvrir-mission', { mission: mid })
})
test('Carte d’état sur table : consentement, durée, sortie libre et retour entre phases', async () => {
  const ctx = {
    mission: mid,
    genre: 'hors d’action',
    texte: 'Votre personnage laisse le registre à son voisin.',
    alternative: 'Continuer en racontant la scène.',
    duree: '15',
  }
  await send(f.peer, 'proposer-scène', ctx)
  const carte = (await get('SELECT id FROM gn_scene_cards WHERE mission=$1', [mid]))!.id
  await assert.rejects(send(f.cartographer, 'accepter-scène', { mission: mid, carte }), /indisponible/)
  await send(f.scholar, 'accepter-scène', { mission: mid, carte })
  await pool().query("UPDATE people SET skills=array_append(skills,'PREMIERS_SOINS') WHERE id=$1", [
    f.cartographer.person,
  ])
  await send(f.scholar, 'demander-soin', {
    carte,
    competence: 'PREMIERS_SOINS',
    intervenant: f.cartographer.id,
  })
  await send(f.cartographer, 'commencer-soin', { carte })
  await assert.rejects(send(f.cartographer, 'confirmer-soin', { carte }), /écoulée/)
  await pool().query("UPDATE gn_treatments SET begun=now()-interval '61 seconds' WHERE card=$1", [carte])
  await send(f.cartographer, 'confirmer-soin', { carte })
  assert.equal((await get('SELECT state FROM gn_scene_cards WHERE id=$1', [carte]))?.state, 'stabilisée')
  await send(f.peer, 'retour-scène', {
    mission: mid,
    carte,
    motif: 'Retour depuis le salon de lecture.',
  })
  await send(f.peer, 'proposer-scène', { ...ctx, genre: 'retenue narrative' })
  const other = (await get("SELECT id FROM gn_scene_cards WHERE mission=$1 AND state='proposée'", [
    mid,
  ]))!.id
  await send(f.scholar, 'quitter-scène', { mission: mid, carte: other })
  assert.equal((await get('SELECT state FROM gn_scene_cards WHERE id=$1', [other]))?.state, 'retirée')
})
test('STOP, reprise indépendante, rapports contradictoires, arbitrage et résultat unique du lot 5', async () => {
  const phase = (await get('SELECT id FROM gn_windows WHERE mission=$1', [mid]))!.id,
    objectif = (await get('SELECT id FROM gn_goals WHERE mission=$1', [mid]))!.id,
    ctx = { mission: mid, version: '2', phase, objectif }
  await send(f.peer, 'phase', { ...ctx, choix: 'ouvrir' })
  await send(f.cartographer, 'stop')
  await assert.rejects(
    send(f.peer, 'constat', { ...ctx, camp: 'Azur', preuve: 'Carton bleu' }),
    /suspendue/
  )
  await assert.rejects(send(f.artist, 'reprendre', { motif: 'Annonce' }, true), /mandat/)
  await send(f.staff, 'reprendre', { motif: 'Tous les participants ont repris place.' }, true)
  await send(f.peer, 'phase', { ...ctx, choix: 'ouvrir' })
  await send(f.peer, 'constat', { ...ctx, camp: 'Azur', preuve: 'Carton bleu daté' })
  await send(f.examiner, 'constat', { ...ctx, camp: 'Or', preuve: 'Copie de couleur or' })
  assert.equal((await get('SELECT count(*) n FROM gn_scores'))?.n, '0')
  await send(f.peer, 'phase', { ...ctx, choix: 'clore' })
  await send(f.peer, 'rapporter', { ...ctx, texte: 'Les deux copies sont jointes.' })
  await assert.rejects(
    send(f.staff, 'reconnaître', { ...ctx, preuve: 'Cartes vérifiées' }, true),
    /arbitrer/
  )
  await send(
    f.staff,
    'arbitrer',
    { ...ctx, score_version: '0', camp: 'aucune', motif: 'Les deux cartes portent la même date.' },
    true
  )
  const proof = { ...ctx, requete: randomUUID(), preuve: 'Rapport daté, résultat reconnu.' }
  await Promise.all([
    send(f.staff, 'reconnaître', proof, true),
    send(f.staff, 'reconnaître', proof, true),
  ])
  assert.equal((await get('SELECT count(*) n FROM gn_facts WHERE mission=$1', [mid]))?.n, '1')
  assert.ok(
    await get('SELECT FROM pro_lead_readers WHERE lead=$1 AND person=$2', [f.lead, f.scholar.person])
  )
})
test('Rapport papier après la rencontre, daté, mandaté et rejouable avant le gel', async () => {
  await send(
    f.staff,
    'modèle',
    {
      diffusion: 'dossier',
      titre: 'Registre papier',
      texte: 'Lecture du carton',
      preuve: 'Carton annoté',
      source: 'Programme de la soirée',
    },
    true
  )
  const model = (await get("SELECT id FROM gn_templates WHERE title='Registre papier'"))!.id
  await send(f.artist, 'soumettre-mission', {
    modele: model,
    destinataire: f.scholar.id,
    texte: 'Lecture sans téléphone.',
  })
  const m = (await get('SELECT id FROM gn_missions WHERE model=$1', [model]))!.id
  await send(f.scholar, 'consentir-mission', { mission: m, version: '1', choix: 'oui' })
  await send(f.staff, 'prévalider', { mission: m, version: '1', cycle: '1', arbitre: f.peer.id }, true)
  const e = (await detail(f.artist))!.e
  await pool().query(
    "UPDATE gn_events SET state='clos',ends_at=now()-interval '2 minutes' WHERE event=$1",
    [id]
  )
  await pool().query("UPDATE gn_missions SET until_at=now()-interval '2 minutes' WHERE id=$1", [m])
  try {
    const paper = {
      mission: m,
      version: '1',
      constate_le: t(-5),
      texte: 'Fiche papier P-17. Deux copies examinées.',
    }
    await assert.rejects(send(f.examiner, 'rapport-papier', paper), /autorisées/)
    await assert.rejects(send(f.peer, 'rapport-papier', { ...paper, constate_le: t(90) }), /autorisées/)
    await send(f.peer, 'rapport-papier', paper)
    assert.equal(
      (await get('SELECT state FROM gn_missions WHERE id=$1', [m]))?.state,
      'soumise au greffe'
    )
    assert.equal(await get('SELECT FROM gn_facts WHERE mission=$1', [m]), undefined)
    await send(f.staff, 'reconnaître', { mission: m, version: '1', preuve: 'P-17 vérifiée.' }, true)
  } finally {
    await pool().query('UPDATE gn_events SET state=$2,ends_at=$3 WHERE event=$1', [
      id,
      e.state,
      e.ends_at,
    ])
  }
})
test('Rectification du greffe : preuve antérieure, motif, version et instruction d’un réexamen sans second effet', async () => {
  const a = {
    mission: mid,
    version: '2',
    acte_version: '0',
    decision: 'précision',
    motif: 'Le numéro du carton joint a été relu.',
    preuve: 'Fiche P-14 certifiée.',
  }
  const prior = (await get('SELECT evidence FROM gn_facts WHERE mission=$1', [mid]))!.evidence
  await send(f.staff, 'rectifier-acte', a, true)
  const review = await get('SELECT * FROM gn_fact_reviews WHERE mission=$1 AND revision=1', [mid])
  assert.equal(review?.prior_evidence, prior)
  assert.equal((await get('SELECT evidence FROM gn_facts WHERE mission=$1', [mid]))?.evidence, a.preuve)
  await assert.rejects(send(f.staff, 'rectifier-acte', a, true), /changé/)
  await send(
    f.staff,
    'rectifier-acte',
    {
      ...a,
      acte_version: '1',
      decision: 'réexamen',
      preuve: 'Vérifier le témoignage sur le numéro de rayon.',
    },
    true
  )
  assert.equal((await get('SELECT evidence FROM gn_facts WHERE mission=$1', [mid]))?.evidence, a.preuve)
  assert.equal(
    (
      await get('SELECT count(*) n FROM pro_lead_readers WHERE lead=$1 AND person=$2', [
        f.lead,
        f.scholar.person,
      ])
    )?.n,
    '1'
  )
})
test('Modification substantielle, retrait des lectures et des rendez-vous, duplication sans droits, campagne officielle fermée', async () => {
  const before = (await detail(f.artist))!.e
  await send(f.artist, 'modifier', {
    ...settings(),
    jauge: '6',
    version: String(before.revision),
    pratique: 'Deuxième adresse réservée',
  })
  assert.equal(await reply(f.scholar), 'à confirmer')
  assert.equal(await read(f.scholar), undefined)
  assert.equal((await myMeetings(pool(), id, f.scholar.id)).length, 0)
  const copy = await send(f.artist, 'dupliquer', { debut: t(200), fin: t(260) })
  const copyId = new URL(copy, 'https://exemple.invalid').searchParams.get('rencontre')!
  assert.equal((await get('SELECT state FROM gn_events WHERE event=$1', [copyId]))?.state, 'brouillon')
  assert.equal((await get('SELECT count(*) n FROM social_guests WHERE reception=$1', [copyId]))?.n, '0')
  await assert.rejects(send(f.artist, 'annuler', { version: String(before.revision) }), /changé/)
  const e = (await detail(f.artist))!.e
  await send(f.artist, 'annuler', { version: String(e.revision) })
  assert.equal(await read(f.artist), undefined)
  process.env.CAMPAIGN_KIND = 'officielle'
  try {
    await assert.rejects(send(f.artist, 'nouvelle', settings()), /essai/)
  } finally {
    process.env.CAMPAIGN_KIND = 'test'
  }
})
test('Plateau abstrait : effet annoncé, unique par bataille, gel du cycle et absence de cumul', async () => {
  const tmodel = randomUUID(),
    site = 'essai-opaline',
    army = (await get(
      "SELECT id FROM war_groups WHERE house='essai-ambre' AND place IS NOT NULL LIMIT 1"
    ))!.id
  await pool().query(
    "INSERT INTO gn_templates(id,title,brief,proof,source,kind,registrar) VALUES($1,'Jeu des couleurs','Cartes','Sceaux','Greffe','constat',$2)",
    [tmodel, f.staff.id]
  )
  await transaction((db) =>
    planEffect(db, tmodel, { cycle: '1', effet: 'avantage', site, groupe: army })
  )
  const trial = randomUUID()
  await pool().query(
    "INSERT INTO gn_missions(id,event,model,applicant,proposal,guest,referee,consent,state,cycle) VALUES($1,$2,$3,$4,'Résultat de table',$5,$6,true,'reconnue',1)",
    [trial, id, tmodel, f.artist.id, f.scholar.id, f.peer.id]
  )
  await pool().query(
    "INSERT INTO gn_facts(mission,model,beneficiary,evidence,registrar) VALUES($1,$2,$3,'Constat de table vérifié',$4)",
    [trial, tmodel, f.scholar.person, f.staff.id]
  )
  const target = (await get('SELECT * FROM gn_missions WHERE id=$1', [trial]))!
  await transaction((db) => applyEffect(db, target))
  await assert.rejects(
    transaction((db) => applyEffect(db, target)),
    /déjà/
  )
  const correction = {
    operation: 'rectifier-acte',
    requete: randomUUID(),
    rencontre: id,
    mission: trial,
    version: '1',
    acte_version: '0',
    decision: 'retirer du plateau',
    preuve: 'Référence d’essai retirée.',
    motif: 'Répétition de rapprochement.',
  }
  await assert.rejects(
    transaction(async (db) => {
      await encounterAction(db, f.staff, correction, true)
      assert.equal(await one(db, 'SELECT FROM gn_effects WHERE mission=$1', [trial]), undefined)
      assert.equal(
        (await one(db, 'SELECT impact FROM gn_fact_reviews WHERE mission=$1', [trial]))?.impact.plateau
          .army,
        army
      )
      throw Error('Fin de la répétition transactionnelle')
    }),
    /Fin de la répétition/
  )
  await transaction((db) => freezeWar(db, 1))
  await assert.rejects(
    transaction((db) => encounterAction(db, f.staff, correction, true)),
    /gelée/
  )
  assert.equal(
    (
      await get(
        "SELECT item->'encounterEffect'->>'army' army FROM war_freezes w CROSS JOIN LATERAL jsonb_array_elements(w.terrain) item WHERE item->>'id'=$1",
        [site]
      )
    )?.army,
    army
  )
  await assert.rejects(
    transaction((db) => applyEffect(db, target)),
    /fenêtre/
  )
  const sites = [
    { id: 's', system: 'V', holder: 'a', controller: 'a', fort: false, ancestral: null },
    { id: 't', system: 'V', holder: 'b', controller: 'b', fort: true, ancestral: null },
  ]
  const units = sites.map((s, i) => ({
      id: i ? 'B' : 'A',
      house: s.holder,
      origin: s.id,
      units: [{ id: s.id, paid: true }],
    })),
    orders = { A: { action: 'attaquer' as const, target: 't' } }
  const battle = (eff?: { kind: string; army: string | null }) =>
    resolveLand([sites[0], { ...sites[1], encounterEffect: eff }], units, orders).battles[0]
  assert.equal(battle().attackers[0].strength, 1)
  assert.equal(battle({ kind: 'avantage', army: 'A' }).attackers[0].strength, 2)
  assert.equal(battle({ kind: 'neutralisation', army: null }).defenders?.strength, 1)
  assert.equal(battle().defenders?.strength, 2)
})
test('Restauration complète des cartons, versions, dossiers privés, constats et décisions', async () => {
  const copy = await snapshot(pool()),
    target = await startCluster(),
    dest = new pg.Pool({ connectionString: target.url })
  try {
    await dest.query(
      'CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())'
    )
    for (const n of (await readdir('migrations')).filter((x) => x.endsWith('.sql')).sort()) {
      await dest.query(await readFile('migrations/' + n, 'utf8'))
      await dest.query('INSERT INTO migrations(name) VALUES($1)', [n])
    }
    await dest.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(dest, copy)
    const result = await snapshot(dest)
    for (const k of Object.keys(copy.data).filter((k) => k.startsWith('gn_')))
      assert.deepEqual(result.data[k], copy.data[k], k)
  } finally {
    await closeTestPool(dest)
    await target.stop()
  }
})
