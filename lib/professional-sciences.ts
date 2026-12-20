import { majorAchievementRates, recordMajorAchievement } from './major-achievements'
import { auraEnabled, reserveAura, resolveAura } from './aura'
import { pilotPremium } from './premium'
import { field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { authority, available, economyTest, houseAccount, openForOrders, personalAccount, post, type Move } from './economy-ledger'
import { amount, civil, current, escrow, finishSlots, guilds, hasMandate, mayContact, payerFor, profile, reserveSlot, uuid, type Professional } from './professional'
async function canSpend(db: Db, p: Professional, wallet: string) {
  if (wallet.startsWith('guilde:'))
    return hasMandate(db, p.id, 'trésor-guilde', wallet.slice(7))
  if (wallet === houseAccount(p.house))
    return (await authority(db, { id: p.account, elevated: false }, p.house)).manage
  return wallet === personalAccount(p.id)
}
export async function scienceWallet(db: Db, a: Actor, p: Professional, key: string) {
  if (!key.startsWith('guilde:'))
    return payerFor(db, p, a, key)
  requireThat(Object.hasOwn(guilds, key.slice(7)) && await canSpend(db, p, key), 'trésorerie', 'Un mandat de trésorerie de cette guilde est requis.')
  return key
}
export async function gift(db: Db, a: Actor, p: Professional, f: Fields) {
  const n = await openForOrders(db, Number(f.cycle)), id = uuid(f.id), to = 'guilde:' + f.guilde, from = await payerFor(db, p, a, f.compte)
  requireThat(Object.hasOwn(guilds, f.guilde), 'guilde', 'Choisissez une guilde.')
  const depot = f.depot || null, cs = amount(f.credits || '0'), al = amount(f.alliages || '0'), na = amount(f.nacre || '0')
  requireThat(cs + al + na > 0 && (!(al + na) || await one(db, 'SELECT 1 FROM fiefs WHERE id=$1 AND holder=$2 AND controller=$2', [depot, p.house])), 'versement', 'Choisissez une quantité et un dépôt autorisé pour les matières.')
  const key = 'profession/versement/' + id, detail = { from, to, depot, cs, al, na }
  const prior = await one(db, 'SELECT 1 FROM eco_operations WHERE id=$1 AND actor=$2 AND cycle=$3 AND detail=$4::jsonb', [key, a.id, n, detail])
  if (prior)
    return
  const moves: Move[] = []
  for (const [asset, units] of [['C', cs], ['A', al], ['N', na]] as const)
    if (units) {
      const fief = asset === 'C' ? undefined : depot!
      requireThat(await available(db, from, asset, fief) >= units, 'provision', 'Provision insuffisante pour ce versement.')
      moves.push({ asset, units, fief, from, to })
    }
  await post(db, { id: key, cycle: n, kind: 'versement guilde', actor: a.id, label: 'Versement professionnel', detail }, moves)
}
export async function facilityBlock(db: Db, id: string, cycle: number) {
  const x = await one(db, 'SELECT * FROM pro_facilities WHERE id=$1 AND cycle=$2', [id, cycle])
  if (!x || !x.local_signer || !x.financier || !['inscrit', 'financé'].includes(x.state))
    return 'Les signatures du maître, du financeur et de l’autorité locale sont requises.'
  const master = await profile(db, x.master), sponsor = await profile(db, x.financier), local = await profile(db, x.local_signer)
  if (!master || !sponsor || !local || !await hasMandate(db, x.master, 'enseigner', x.skill) || !await canSpend(db, sponsor, x.owner))
    return 'Le maître ou le financeur a perdu son mandat.'
  if (x.kind === 'laboratoire' && x.skill !== 'RECHERCHE')
    return 'Le laboratoire exige une maîtrise habilitée en Recherche.'
  if (local.house !== x.house || !(await authority(db, { id: local.account, elevated: false }, x.house)).manage ||
    !await one(db, 'SELECT 1 FROM fiefs WHERE id=$1 AND holder=$2 AND controller=$2', [x.fief, x.house]))
    return 'Le droit local sur le fief a changé.'
  if (x.owner === houseAccount(x.house) && !await one(db, "SELECT 1 FROM eco_modes WHERE cycle=$1 AND house=$2 AND mode='Expansion'", [cycle, x.house]))
    return 'Un établissement de Maison requiert le mode Expansion.'
  return ''
}
export async function facility(db: Db, a: Actor, p: Professional, f: Fields) {
  const n = await openForOrders(db, Number(f.cycle)), id = uuid(f.id)
  const x = await one(db, 'SELECT * FROM pro_facilities WHERE id=$1', [id])
  if (f.operation === 'proposer-établissement') {
    const place = await one(db, `SELECT f.id,f.holder FROM fiefs f JOIN houses h ON h.id=f.holder WHERE f.id=$1 AND f.controller=f.holder
      AND (f.holder=$2 OR h.listed AND h.state IN ('historique','reconnu'))`, [f.fief, p.house])
    const skill = civil(f.competence), kind = f.type, name = field(f, 'nom', 160)
    requireThat(place && ['école', 'atelier', 'comptoir', 'salon', 'laboratoire'].includes(kind) && await hasMandate(db, p.id, 'enseigner', skill) && (kind !== 'laboratoire' || skill === 'RECHERCHE'), 'établissement', 'Le lieu, le maître et la spécialité doivent être habilités.')
    const owner = f.proprietaire === 'maison' ? houseAccount(place.holder) : 'guilde:' + f.proprietaire
    requireThat(f.proprietaire === 'maison' || Object.hasOwn(guilds, f.proprietaire), 'établissement', 'Choisissez un propriétaire reconnu.')
    if (x) {
      requireThat(x.master === p.id && x.kind === kind && x.name === name && x.fief === place.id && x.owner === owner && x.skill === skill && x.cycle === n, 'référence', 'Référence déjà utilisée.')
      return
    }
    await db.query('INSERT INTO pro_facilities(id,cycle,fief,house,master,skill,owner,name,kind) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, n, place.id, place.holder, p.id, skill, owner, name, kind])
    return
  }
  requireThat(x, 'établissement', 'Établissement indisponible.')
  if (f.operation === 'accès-laboratoire') {
    requireThat(x.state === 'actif' && x.master === p.id && x.kind === 'laboratoire' && await hasMandate(db, p.id, 'enseigner', x.skill), 'laboratoire', 'Le responsable effectif du laboratoire doit autoriser son usage.')
    const who = uuid(f.personne)
    requireThat(await profile(db, who) && ['accorder', 'retirer'].includes(f.choix), 'accès', 'Décision ou personne indisponible.')
    if (f.choix === 'retirer')
      await db.query('DELETE FROM pro_lab_users WHERE facility=$1 AND person=$2', [id, who])
    else
      await db.query('INSERT INTO pro_lab_users VALUES($1,$2) ON CONFLICT DO NOTHING', [id, who])
    return
  }
  requireThat(x.cycle === n, 'cycle', 'Ce projet appartient à un autre cycle.')
  current(x, f)
  if (f.operation === 'financer-établissement') {
    requireThat(x.state === 'proposé' && await canSpend(db, p, x.owner), 'mandat', 'Le propriétaire doit autoriser le financement.')
    await db.query("UPDATE pro_facilities SET state='financé',financier=$2,revision=revision+1 WHERE id=$1", [id, p.id])
    return
  }
  requireThat(f.operation === 'accord-local' && x.state === 'financé' && p.house === x.house && (await authority(db, a, x.house)).manage, 'accord', 'Un accord local de l’intendance est nécessaire.')
  await db.query('UPDATE pro_facilities SET local_signer=$2,accord=$3 WHERE id=$1', [id, p.id, field(f, 'acte', 350)])
  const reason = await facilityBlock(db, id, n)
  requireThat(!reason, 'établissement', reason)
  requireThat(!await one(db, "SELECT 1 FROM eco_projects WHERE cycle=$1 AND fief=$2 AND recruit_slot IS NULL AND state IN ('préparé','exécuté')", [n, x.fief]), 'créneau', 'Un projet occupe déjà le créneau du fief.')
  await db.query("INSERT INTO eco_projects(id,cycle,house,fief,actor,task,building) VALUES($1,$2,$3,$4,$5,'établissement',$6)", [id, n, p.house, x.fief, a.id, x.kind])
  await db.query("UPDATE pro_facilities SET state='inscrit',revision=revision+1 WHERE id=$1", [id])
}
export async function scientificModel(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Campagne d’essai requise.')
  const id = uuid(f.id), kind = f.type, title = field(f, 'titre', 160), brief = field(f, 'objet', 700), finding = field(f, 'resultat', 1200), source = field(f, 'source', 300)
  requireThat(['relevé de vestige', 'étude de liaison'].includes(kind), 'modèle', 'Choisissez un modèle scientifique documentaire.')
  const prior = await one(db, 'SELECT * FROM pro_science_models WHERE id=$1', [id])
  if (prior) {
    requireThat(prior.registrar === a.id && prior.kind === kind && prior.title === title && prior.brief === brief && prior.finding === finding && prior.source === source, 'référence', 'Modèle déjà enregistré.')
    return
  }
  await db.query('INSERT INTO pro_science_models VALUES($1,$2,$3,$4,$5,$6,$7)', [id, title, kind, brief, finding, source, a.id])
}
async function labAccess(db: Db, lab: string, person: string) {
  return one(db, `SELECT f.* FROM pro_facilities f JOIN pro_players p ON p.id=$2 WHERE f.id=$1 AND f.kind='laboratoire' AND f.state='actif'
    AND 'RECHERCHE'=ANY(p.skills) AND (f.master=p.id OR EXISTS(SELECT FROM pro_lab_users u WHERE u.facility=f.id AND u.person=p.id))`, [lab, person])
}
const launchCost = (fief: string) => [{ asset: 'C' as const, units: 3 }, { asset: 'A' as const, units: 2, fief }, { asset: 'N' as const, units: 1, fief }]
const researchCodes = {
  'relevé de vestige': 'recherche-vestige',
  'étude de liaison': 'recherche-liaison',
} as const

export async function researchAuraPrices(db: Db) {
  if (!await auraEnabled(db)) return null
  return await economyTest(db) ? await rows<{code: string; version: string; points: number}>(db,
    'SELECT code,version,points FROM aura_action_policies WHERE enabled AND code=ANY($1) ORDER BY code', [Object.values(researchCodes)]) : []
}

export function researchAuraCode(kind: string) {
  return Object.hasOwn(researchCodes, kind) ? researchCodes[kind as keyof typeof researchCodes] : undefined
}

async function releaseResearchAura(db: Db, reservation: string) {
  await db.query("UPDATE aura_reservations SET state='released',resolved_at=now() WHERE reference=$1 AND state='reserved'", [reservation])
}

export async function research(db: Db, a: Actor, p: Professional, f: Fields) {
  const id = uuid(f.id), n = await openForOrders(db, Number(f.cycle))
  const s = await one(db, `SELECT s.*,l.fief,d.reservation,r.state AS aura_state FROM pro_research s JOIN pro_facilities l ON l.id=s.facility
    LEFT JOIN research_aura_funding_v51 d ON d.research=s.id LEFT JOIN aura_reservations r ON r.reference=d.reservation WHERE s.id=$1`, [id])
  if (f.operation === 'proposer-recherche') {
    const lab = await labAccess(db, uuid(f.laboratoire), p.id), model = uuid(f.modele), patron = uuid(f.mecene)
    const template = await one<{kind:string}>(db, 'SELECT kind FROM pro_science_models WHERE id=$1', [model])
    requireThat(lab && template && await profile(db, patron) && await mayContact(db, p.id, patron), 'recherche', 'Il faut un modèle préparé, un laboratoire autorisé et un mécène disponible.')
    if (s) {
      requireThat(s.model === model && s.facility === lab.id && s.researcher === p.id && s.patron === patron && s.cycle === n, 'référence', 'Référence déjà utilisée.')
      return
    }
    const prices = await researchAuraPrices(db)
    const price = prices?.find(terms => terms.code === researchAuraCode(template.kind))
    if (prices) {
      requireThat(price, 'aura-barème', 'Ce modèle de recherche attend l’ouverture de son barème d’Aura.')
      requireThat(f.aura_accord === 'oui' && f.aura_version === price.version && f.aura_points === String(price.points),
        'aura_consentement', 'Relisez le coût et confirmez la réservation pour ce projet.')
      requireThat(await pilotPremium(db, 'individuel', p.account, n), 'premium_individuel', 'Cette activité requiert le droit individuel pour ce cycle.')
    }
    await db.query('INSERT INTO pro_research(id,model,facility,researcher,patron,cycle) VALUES($1,$2,$3,$4,$5,$6)', [id, model, lab.id, p.id, patron, n])
    await db.query("INSERT INTO events(actor,action,target,reason) VALUES($1,'nexus.recherche',$2,$3)",[a.id,id,f.operation])
    if (price) {
      const reservation = 'recherche/' + id
      await reserveAura(db, a, p.id, price.points, price.code, reservation)
      await db.query('INSERT INTO research_aura_funding_v51 VALUES($1,$2,$3)', [id, reservation, price.version])
    }
    return
  }
  requireThat(s && [s.researcher, s.patron].includes(p.id), 'recherche', 'Cette recherche est privée.')
  current(s, f)
  if (f.operation === 'annuler-recherche') {
    requireThat(['proposée', 'réservée', 'en cours'].includes(s.state), 'recherche', 'Cette recherche est close.')
    if (s.state === 'réservée' && !s.stage)
      await escrow(db, n, id, 'recherche', 'rendre', s.payer, 'puits:recherche', launchCost(s.fief))
    if (s.reservation && !s.stage) await releaseResearchAura(db, s.reservation)
    if (s.state === 'réservée')
      await finishSlots(db, s.cycle, 'recherche', id, false)
    await db.query("UPDATE pro_research SET state='annulée',revision=revision+1 WHERE id=$1", [id])
    await db.query("INSERT INTO events(actor,action,target,reason) VALUES($1,'nexus.recherche',$2,$3)",[a.id,id,f.operation])
    return
  }
  requireThat(await labAccess(db, s.facility, s.researcher), 'laboratoire', 'L’accès au laboratoire est requis.')
  if (f.operation === 'financer-recherche') {
    requireThat(p.id === s.patron && s.state === 'proposée' && s.cycle === n, 'recherche', 'Le mécène doit signer la proposition du cycle.')
    const payer = await scienceWallet(db, a, p, f.compte)
    requireThat(await one(db, `SELECT 1 FROM pro_facilities l JOIN fiefs w ON w.id=l.fief WHERE l.id=$1 AND
      ((w.holder=$2 AND w.controller=$2) OR (l.owner=$3 AND l.owner LIKE 'guilde:%' AND w.controller=l.house))`, [s.facility, p.house, payer]), 'dépôt', 'Un droit de prélèvement dans le dépôt du laboratoire est requis.')
    requireThat(!await one(db, "SELECT 1 FROM pro_research WHERE state IN ('réservée','en cours') AND (facility=$1 OR researcher=$2)", [s.facility, s.researcher]), 'laboratoire', 'Le laboratoire ou le chercheur mène déjà un projet.')
    if (s.reservation) {
      requireThat(await auraEnabled(db) && s.aura_state === 'reserved', 'aura_réservation', 'La réservation du chercheur doit être active.')
    } else {
      await reserveSlot(db, n, [s.researcher], 'recherche', id)
    }
    await escrow(db, n, id, 'recherche', 'réserver', payer, 'puits:recherche', launchCost(s.fief))
    await db.query("UPDATE pro_research SET payer=$2,state='réservée',revision=revision+1 WHERE id=$1", [id, payer])
    await db.query("INSERT INTO events(actor,action,target,reason) VALUES($1,'nexus.recherche',$2,$3)",[a.id,id,f.operation])
  }
  else {
    requireThat(f.operation === 'reprendre-recherche' && p.id === s.researcher && s.state === 'en cours' && s.stage === 1 && s.cycle < n, 'recherche', 'Le chercheur peut consacrer un nouveau cycle au projet lancé.')
    if (!s.reservation && !await auraEnabled(db)) await reserveSlot(db, n, [p.id], 'recherche', id)
    await db.query("UPDATE pro_research SET state='réservée',cycle=$2,revision=revision+1 WHERE id=$1", [id, n])
    await db.query("INSERT INTO events(actor,action,target,reason) VALUES($1,'nexus.recherche',$2,$3)",[a.id,id,f.operation])
  }
}
export async function sealResearch(db: Db, n: number) {
  for (const s of await rows(db, `SELECT s.*,d.reservation,r.state AS aura_state FROM pro_research s
    LEFT JOIN research_aura_funding_v51 d ON d.research=s.id LEFT JOIN aura_reservations r ON r.reference=d.reservation
    WHERE s.cycle=$1 AND s.state IN ('réservée','proposée') ORDER BY s.id`, [n])) {
    const sponsor = await profile(db, s.patron)
    const auraReady = !s.reservation || s.stage > 0 || s.aura_state === 'reserved' && await auraEnabled(db)
    const ok = auraReady && s.state === 'réservée' && await labAccess(db, s.facility, s.researcher) && (s.stage > 0 || sponsor && await canSpend(db, sponsor, s.payer))
    await db.query("INSERT INTO pro_seals VALUES($1,'recherche',$2,$3,$4)", [n, s.id, Boolean(ok), ok ? '' : 'Le laboratoire, les accords ou le financement font défaut.'])
  }
}
export async function settleResearch(db: Db, n: number) {
  const results = [], rates = await majorAchievementRates(db)
  for (const s of await rows(db, `SELECT r.*,l.fief,z.accepted,m.finding,m.title,d.reservation,held.state AS aura_state FROM pro_research r JOIN pro_facilities l ON l.id=r.facility
    LEFT JOIN research_aura_funding_v51 d ON d.research=r.id LEFT JOIN aura_reservations held ON held.reference=d.reservation
    JOIN pro_science_models m ON m.id=r.model JOIN pro_seals z ON z.ref=r.id AND z.kind='recherche' WHERE z.cycle=$1 ORDER BY r.id`, [n])) {
    let accepted = s.accepted
    if (s.reservation) {
      const researcher = await profile(db, s.researcher)
      accepted = accepted && Boolean(researcher && await labAccess(db, s.facility, s.researcher))
      if (!s.stage) {
        const sponsor = await profile(db, s.patron)
        accepted = accepted && s.aura_state === 'reserved' && await auraEnabled(db) && Boolean(sponsor && await canSpend(db, sponsor, s.payer))
        if (accepted && researcher) await resolveAura(db, { id: researcher.account, elevated: false }, s.researcher, s.reservation, 'committed')
        else await releaseResearchAura(db, s.reservation)
      }
    }
    if (s.state === 'réservée' && !s.stage)
      await escrow(db, n, s.id, 'recherche', accepted ? 'régler' : 'rendre', s.payer, 'puits:recherche', launchCost(s.fief))
    await finishSlots(db, n, 'recherche', s.id, accepted)
    const next = s.stage + Number(accepted), state = next === 2 ? 'achevée' : next === 1 ? 'en cours' : 'annulée'
    await db.query('UPDATE pro_research SET stage=$2,state=$3,result=$4,revision=revision+1 WHERE id=$1', [s.id, next, state, next === 2 ? s.finding : ''])
    await db.query("INSERT INTO events(action,target,reason) VALUES('nexus.recherche',$1,$2)",[s.id,'Recherche '+state])
    if (next === 2) {
      if (rates && s.finding.trim()) await recordMajorAchievement(db, rates, 'recherche', s.id, s.id, s.researcher, n)
      const ref = 'recherche/' + s.id
      await db.query(`INSERT INTO pro_evidence(id,person,cycle,skill,title,proof,reference,state,reason)
        VALUES($1,$2,$3,'RECHERCHE',$4,'Résultat scientifique du modèle reconnu.',$1,'reconnue','Résultat du cycle')`, [ref, s.researcher, n, s.title])
      await db.query('INSERT INTO pro_marks(person,cycle,evidence) VALUES($1,$2,$3) ON CONFLICT(person,cycle) DO NOTHING', [s.researcher, n, ref])
    }
    results.push({ recherche: s.id, étape: next, état: state })
  }
  await db.query("UPDATE pro_facilities SET state='écarté',revision=revision+1 WHERE cycle=$1 AND state IN ('proposé','financé')", [n])
  return results
}
