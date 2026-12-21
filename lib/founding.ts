import { launchEnabled, refreshFeudalRanks } from './feudal-v54'
import { activeChoice, availableWorlds } from './reservations'
import { rankLabel } from './identity'
import {
  audit,
  field,
  notify,
  one,
  permit,
  requireThat,
  rows,
  version,
  type Actor,
  type Db,
  type Fields,
} from './db'
import { house, recalc, changeTerms } from './recruit'
import { foundingRoster, registerFoundation } from './nobility'
import { activate } from './characters'

export async function homage(db: Db, a: Actor, f: Fields) {
  const h = await house(db, f.maison)
  requireThat(
    ['projet', 'correction', 'refusé', 'soumis'].includes(h.state),
    'projet_fermé',
    'Ce projet est clos.',
  )
  const last = await one(db, 'SELECT * FROM homages WHERE house=$1 ORDER BY version DESC LIMIT 1', [
    h.id,
  ])
  if (f.choix === 'proposer') {
    requireThat(
      h.founder === a.id && h.revision === version(f),
      'revision_obsolète',
      'Seul le fondateur peut modifier le dossier courant.',
    )
    if (last) await changeTerms(db, h.id, a.id)
    await db.query('INSERT INTO homages(house,version,overlord,clauses) VALUES($1,$2,$3,$4)', [
      h.id,
      (last?.version || 0) + 1,
      h.overlord,
      field(f, 'clauses', 3500),
    ])
  } else {
    await permit(db, a, 'hommage', h.overlord)
    requireThat(
      last &&
        last.version === Number(f.acte) &&
        last.overlord === h.overlord &&
        last.decision === 'proposé',
      'acte_obsolète',
      'Cette version de l’hommage a changé.',
    )
    requireThat(
      ['accepté', 'correction', 'refusé'].includes(f.choix),
      'décision',
      'Décision invalide.',
    )
    await db.query(
      'UPDATE homages SET decision=$3,signer=$4,reason=$5 WHERE house=$1 AND version=$2',
      [h.id, last.version, f.choix, a.id, field(f, 'motif', 1000, f.choix !== 'accepté')],
    )
    await notify(db, h.founder, `Votre hommage à la Maison ducale est ${f.choix}.`)
  }
  await recalc(db, h.id)
  await audit(db, a.id, 'hommage.' + f.choix, h.id)
}
async function dossier(db: Db, h: Record<string, any>, ids: string[]) {
  const campaign = await one(db, 'SELECT kind FROM campaign')
  const members = await rows(
    db,
    `SELECT a.id,p.id AS person,p.revision FROM seats s JOIN accounts a ON a.id=s.account
    JOIN people p ON p.account=s.account WHERE s.house=$1 AND a.id=ANY($2::uuid[])
    AND s.agreement=(SELECT terms_revision FROM houses WHERE id=s.house) AND s.state='préparatoire' AND ((p.state='approuvé' AND p.house=s.house) OR EXISTS(SELECT FROM independent_players i WHERE i.id=p.id)) AND a.verified AND NOT a.suspended
    AND (a.kind='player' OR ($3='test' AND a.kind='test')) ORDER BY a.id`,
    [h.id, ids, campaign?.kind],
  )
  const act = await one(db, 'SELECT * FROM homages WHERE house=$1 ORDER BY version DESC LIMIT 1', [
    h.id,
  ])
  requireThat(
    act?.decision === 'accepté' && act.overlord === h.overlord,
    'hommage_attendu',
    'L’hommage courant doit être accepté par le suzerain.',
  )
  requireThat(
    ids.includes(h.founder) && members.length >= 6 && members.length === ids.length,
    'dossier_incomplet',
    'Il faut le fondateur et au moins cinq compagnons distincts, vérifiés et munis de fiches approuvées.',
  )
  return { members, homage: act.version }
}
export async function submitHouse(db: Db, a: Actor, f: Fields) {
  const h = await house(db, f.maison)
  requireThat(
    h.founder === a.id &&
      ['projet', 'correction', 'refusé'].includes(h.state) &&
      h.revision === version(f),
    'revision_obsolète',
    'Rechargez le dossier du fondateur.',
  )
  const ids = [...new Set((f.membres || '').split(',').filter(Boolean))]
  const proof = await dossier(db, h, ids)
  const nobles = await foundingRoster(
    db,
    h.id,
    proof.members.map((m) => m.person),
    (f.nobles || '').split(',').filter(Boolean),
  )
  const charter = await one(
    db,
    'SELECT d.lineage,d.branch,d.origins,d.composition,p.capital,p.palace FROM founding_designs d LEFT JOIN founding_places p USING(house) WHERE d.house=$1',
    [h.id],
  )
  const reservation = await activeChoice(db, h.id)
  const protectedIntake = await one(
    db,
    'SELECT 1 FROM welcome_waitlist WHERE house=$1 AND banner=$2 AND protected',
    [h.id, h.overlord],
  )
  requireThat(
    (reservation?.status === 'active' &&
      (await availableWorlds(db, h.id, h.overlord)).some((x) => x.id === reservation.fief)) ||
      protectedIntake,
    'monde',
    'Confirmez votre monde fondateur ou votre accueil protégé.',
  )
  requireThat(
    h.motto && h.arms && h.colors && h.description,
    'identité',
    'Complétez l’identité héraldique de la Maison.',
  )
  if (reservation)
    await db.query(
      'UPDATE world_reservations SET review_until=now()+make_interval(days=>(SELECT review_days FROM welcome_settings)) WHERE id=$1',
      [reservation.id],
    )
  const snapshot = {
    world: reservation?.fief ?? null,
    protectedIntake: !!protectedIntake,
    ...proof,
    charter: charter || {},
    image: h.image,
    nobles,
    lineageName: field(f, 'nomLignage', 100, false) || h.name,
  }
  await db.query(
    "UPDATE houses SET state='soumis',selected=$2,snapshot=$3,revision=revision+1 WHERE id=$1",
    [h.id, ids, snapshot],
  )
  await audit(db, a.id, 'fondation.soumettre', h.id)
}
export async function invest(db: Db, a: Actor, houseId: string, planet: string) {
  await permit(db, a, 'régie')
  const h = await house(db, houseId)
  requireThat(h.state === 'reconnu', 'maison_inactive', 'La Maison doit être reconnue.')
  const assigned = await one(db, 'SELECT id FROM fiefs WHERE ancestral=$1', [h.id])
  if (assigned) {
    requireThat(assigned.id === planet, 'fief_déjà_attribué', 'La Maison a déjà un fief ancestral.')
    return
  }
  const choice = await activeChoice(db, h.id)
  requireThat(
    choice?.status === 'active' &&
      choice.fief === planet &&
      choice.banner === h.overlord &&
      (await availableWorlds(db, h.id, h.overlord)).some((w) => w.id === planet),
    'réservation',
    'Le monde choisi doit être réservé, confirmé et éligible.',
  )
  await db.query("UPDATE world_reservations SET status='consommée' WHERE id=$1", [choice.id])
  const f = await one(
    db,
    `UPDATE fiefs SET holder=$1,controller=$1,ancestral=$1,reserved_for=NULL,reserved_until=NULL
    WHERE id=$2 AND kind='accueil' AND holder IS NULL AND (reserved_for IS NULL OR reserved_for=$1 OR reserved_until<=now()) RETURNING id`,
    [h.id, planet],
  )
  requireThat(f, 'fief_indisponible', 'Ce fief ne peut plus être investi.')
  const act = await one(
    db,
    "INSERT INTO acts(house,kind,actor,details) VALUES($1,'investiture',$2,$3) RETURNING id",
    [h.id, a.id, { planète: planet }],
  )
  await db.query(
    "INSERT INTO grants(kind,beneficiary,goods,source) VALUES('premier-fief',$1,$2,$3)",
    [h.id, { vivres: 4, alliages: 2, Nacre: 1, légion: 1 }, act!.id],
  )
  await db.query('DELETE FROM welcome_waitlist WHERE house=$1', [h.id])
  await audit(db, a.id, 'fief.investir', h.id, planet)
}
export async function recognize(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  const h = await house(db, f.maison)
  if (h.state === 'reconnu' && f.choix === 'reconnu') return
  requireThat(
    h.state === 'soumis' && h.revision === version(f),
    'revision_obsolète',
    'Le dossier a changé depuis son examen.',
  )
  const reason = field(f, 'motif', 1000, f.choix !== 'reconnu')
  if (['correction', 'refusé'].includes(f.choix)) {
    await db.query('UPDATE houses SET state=$2,reason=$3,revision=revision+1 WHERE id=$1', [
      h.id,
      f.choix,
      reason,
    ])
    await db.query(
      "UPDATE world_reservations SET expires_at=greatest(expires_at,coalesce(review_until,expires_at)),review_until=NULL WHERE house=$1 AND status='active'",
      [h.id],
    )
    await notify(db, h.founder, `Fondation · ${f.choix}. ${reason}`)
  } else {
    requireThat(f.choix === 'reconnu', 'décision', 'Décision invalide.')
    requireThat(
      Array.isArray(h.snapshot.nobles) && h.snapshot.lineageName,
      'revision_obsolète',
      'Renvoyez le dossier au fondateur pour présenter la version V0.5 et sa liste de lignage.',
    )
    requireThat(
      !(await one(
        db,
        'SELECT 1 FROM founding_designs WHERE house=$1 AND pending_image IS NOT NULL',
        [h.id],
      )),
      'blason',
      'Examinez le blason importé avant la reconnaissance.',
    )
    const core = await dossier(db, h, h.selected)
    requireThat(
      !core.members.some((m) => m.id === a.id),
      'mandat_absent',
      'Une autre personne habilitée doit reconnaître cette fondation.',
    )
    const nobles = await foundingRoster(
      db,
      h.id,
      core.members.map((m) => m.person),
      h.snapshot.nobles.map((x: { person: string }) => x.person),
    )
    const proof = {
      ...core,
      charter: h.snapshot.charter || {},
      image: h.snapshot.image || null,
      nobles,
      lineageName: h.snapshot.lineageName,
    }
    requireThat(
      nobles.length === h.snapshot.nobles.length &&
        nobles.every(
          (n, i) =>
            n.person === h.snapshot.nobles[i].person &&
            n.revision === h.snapshot.nobles[i].revision &&
            n.visibility === h.snapshot.nobles[i].visibility,
        ),
      'revision_obsolète',
      'Le dossier de lignage doit être présenté à nouveau.',
    )
    requireThat(
      proof.homage === h.snapshot.homage &&
        proof.members.every(
          (m, i) =>
            m.id === h.snapshot.members[i]?.id && m.revision === h.snapshot.members[i]?.revision,
        ),
      'revision_obsolète',
      'Les fiches ou l’hommage ont changé.',
    )
    const act = await one(
      db,
      `INSERT INTO acts(house,kind,actor,details) VALUES($1,'reconnaissance',$2,$3) RETURNING id`,
      [
        h.id,
        a.id,
        {
          ...proof,
          suzerain: h.overlord,
          monde: h.snapshot.world || null,
          accueilProtégé: !!h.snapshot.protectedIntake,
        },
      ],
    )
    await db.query(
      "UPDATE houses SET state='reconnu',mode='Conservation',revision=revision+1 WHERE id=$1",
      [h.id],
    )
    for (const member of proof.members) await activate(db, member.id, h.id, act!.id)
    // An independent who was not selected never becomes a member implicitly.
    const unselected=await rows(db,`DELETE FROM seats s USING people p WHERE s.house=$1 AND s.state='préparatoire'
      AND p.account=s.account AND p.house IS NULL AND p.state='actif' AND p.active_at IS NOT NULL RETURNING s.account,p.id`,[h.id])
    for(const x of unselected){
      await db.query("UPDATE lineage_declarations SET status='SUPERSEDED' WHERE person=$1 AND lineage=$2 AND status='PENDING'",[x.id,h.id])
      await notify(db,x.account,'La Maison '+h.name+' est reconnue. Vous n’êtes pas inclus dans son acte : vous restez Sans Maison et libre de postuler.')
    }
    await db.query(
      'INSERT INTO titles(house,person,act) SELECT $1,id,$3 FROM people WHERE account=$2',
      [h.id, h.founder, act!.id],
    )
    const founder = await one(
      db,
      "SELECT sheet->>'formeAdresse' address FROM people WHERE account=$1",
      [h.founder],
    )
    await notify(
      db,
      h.founder,
      `Votre titre est reconnu · ${rankLabel(await launchEnabled(db)?'BARON':'LORD', founder?.address)} de la Maison ${h.name}.`,
    )
    if(await launchEnabled(db)) await notify(db,h.founder,
      'Premiers pas à la tête de votre Maison · Votre sceau vous donne accès à l’administration. Réunissez vos compagnons, répartissez les responsabilités et choisissez ensemble votre première ambition. Votre guide vous attend à l’accueil du palais.')
    await registerFoundation(
      db,
      a,
      act!.id,
      h.id,
      proof.lineageName,
      proof.members.find((m) => m.id === h.founder)!.person,
      nobles,
    )
    await db.query("INSERT INTO grants(kind,beneficiary,goods,source) VALUES('trésor',$1,$2,$3)", [
      h.id,
      { crédits: 6 },
      act!.id,
    ])
    await db.query(
      "INSERT INTO mandates(account,role,scope) VALUES($1,'recruter',$2) ON CONFLICT DO NOTHING",
      [h.founder, h.id],
    )
    const selection = await activeChoice(db, h.id)
    if (h.snapshot.world) {
      requireThat(
        selection?.fief === h.snapshot.world && (!f.fief || f.fief === h.snapshot.world),
        'réservation',
        'Investissez uniquement le monde réservé au dossier.',
      )
      await invest(db, a, h.id, h.snapshot.world)
    } else {
      requireThat(
        !f.fief &&
          h.snapshot.protectedIntake &&
          (await one(db, 'SELECT 1 FROM welcome_waitlist WHERE house=$1 AND protected', [h.id])),
        'protection',
        'Un accueil protégé exige un accord explicite du groupe.',
      )
    }
  }
  await refreshFeudalRanks(db,a.id)
  await audit(db, a.id, 'fondation.' + f.choix, h.id, reason)
}
export async function fiefAdmin(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  if (f.choix === 'investir') return invest(db, a, f.maison, f.fief)
  const p = await one(db, 'SELECT * FROM fiefs WHERE id=$1', [f.fief])
  requireThat(p && !p.holder, 'fief_indisponible', 'Ce monde est déjà attribué.')
  requireThat(
    !(await one(db, 'SELECT 1 FROM welcome_worlds WHERE fief=$1', [p.id])),
    'catalogue',
    'Utilisez le tableau du catalogue pour ce monde d’accueil.',
  )
  requireThat(
    f.choix !== 'accueil' && f.choix !== 'réserver',
    'catalogue',
    'Un monde historique ne devient pas un monde d’accueil.',
  )
  requireThat(
    ['accueil', 'fermé', 'protégé', 'neutre'].includes(f.choix),
    'statut',
    'Statut inconnu.',
  )
  requireThat(
    !p.reserved_for || new Date(p.reserved_until) <= new Date(),
    'réservation',
    'Une réservation est en cours.',
  )
  await db.query('UPDATE fiefs SET kind=$2,reserved_for=NULL,reserved_until=NULL WHERE id=$1', [
    p.id,
    f.choix,
  ])
  await audit(db, a.id, 'fief.' + f.choix, p.id, field(f, 'motif', 500))
}
