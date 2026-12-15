import { field, one, rows, player, permit, requireThat, type Db, type Actor, type Fields } from './db'
import { economyTest } from './economy-ledger'
import { member, memberSql, canConvene, uuid } from './politics'
import {
  termsText,
  versionOffre,
  conditions,
  cents,
  settings,
  settlePass,
  orientation,
  quotation,
} from './pass-mode'
import { kinds, receive, type Movement } from './pass-receipts'
export const desk = '/jeu/pass',
  wallet = '/compte/achats',
  office = '/regie/commerce'
function need(ok: unknown, msg: string): asserts ok {
  requireThat(ok, 'commerce', msg)
}
const ref = (f: Fields, key = 'id') => {
  const s = field(f, key, 36)
  need(uuid(s), 'Référence invalide.')
  return s
}
export async function commerce(db: Db, a: Actor, f: Fields) {
  const account = await player(db, a)
  need(
    (await economyTest(db)) && account.kind !== 'npc',
    'Ce parcours est réservé aux comptes de recette.'
  )
  await settlePass(db)
  const op = f.operation,
    id = ref(f)
  if (op === 'résilier') {
    const o = await one(db, 'SELECT * FROM pass_orders WHERE id=$1 AND payer=$2', [id, a.id])
    need(o, 'Souscription personnelle introuvable.')
    if (['en attente', 'actif'].includes(o.state))
      await db.query(
        "UPDATE pass_orders SET state='arrêté',cancelled=now(),stop_reason='Arrêt demandé par le payeur' WHERE id=$1",
        [id]
      )
    return wallet
  }
  if (op === 'assistance') {
    await db.query(
      'INSERT INTO pass_tickets(id,customer,subject,body) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO NOTHING',
      [id, a.id, field(f, 'objet', 120), field(f, 'message', 1500)]
    )
    return wallet
  }
  const m = await member(db, a.id)
  need(m, 'Un siège actif dans une Maison reconnue est nécessaire.')
  need(!f.maison || f.maison === m.house, 'Cette Maison ne correspond pas à votre siège.')
  if (op === 'proposer') {
    need(
      await canConvene(db, a, { house: m.house, lord: m.lord }),
      'Le chef de Maison ou un conseiller ouvre le scrutin.'
    )
    need(['Expansion', 'Conservation'].includes(f.mode), 'Choisissez un mode prévu.')
    const existing = await one(db, 'SELECT * FROM pass_decisions WHERE id=$1', [id])
    if (existing) {
      need(
        existing.author === a.id && existing.house === m.house && existing.mode === f.mode,
        'Proposition différente.'
      )
      return desk
    }
    need(
      !(await one(db, 'SELECT 1 FROM pass_decisions WHERE house=$1 AND result IS NULL', [m.house])),
      'Une consultation est déjà ouverte.'
    )
    await db.query('INSERT INTO pass_decisions(id,house,author,mode) VALUES($1,$2,$3,$4)', [
      id,
      m.house,
      a.id,
      f.mode,
    ])
    await db.query(
      `INSERT INTO pass_ballots(decision,account) SELECT $1,account FROM (` +
        memberSql +
        `) m WHERE house=$2`,
      [id, m.house]
    )
    return desk
  }
  if (op === 'voter') {
    need(['pour', 'contre', 'abstention'].includes(f.choix), 'Bulletin inconnu.')
    const vote = await one(
      db,
      `UPDATE pass_ballots b SET ballot=$3 FROM pass_decisions d WHERE b.decision=d.id AND b.account=$1 AND d.id=$2 AND d.house=$4 AND d.result IS NULL AND d.closes>now() RETURNING b.account`,
      [a.id, id, f.choix, m.house]
    )
    need(vote, 'Ce scrutin ne vous est pas ouvert.')
    return desk
  }
  need(process.env.OUTRECIEL_PREMIUM_LAUNCH!=='offert','Le Premium est offert au lancement.')
  need(op === 'souscrire', 'Opération inconnue.')
  need(!f.payeur || f.payeur === a.id, 'Le consentement est personnel.')
  need(
    f.accord === 'oui' &&
      f.offre === versionOffre &&
      f.conditions === conditions &&
      f.montant === String(cents) &&
      f.devise === 'EUR',
    'Vérifiez le prix et les conditions du Pass.'
  )
  const previous = await one(db, 'SELECT * FROM pass_orders WHERE id=$1', [id])
  if (previous) {
    need(
      previous.payer === a.id &&
        previous.house === m.house &&
        previous.anchor.toISOString() === f.debut &&
        previous.decision === f.decision,
      'Commande différente.'
    )
    return wallet
  }
  need((await settings(db))?.sales, 'Les simulations de souscription sont fermées.')
  const decision = await orientation(db, m.house)
  need(
    decision?.mode === 'Expansion' && decision.id === f.decision,
    'Une décision reconnue en faveur de l’Expansion est nécessaire.'
  )
  const q = await quotation(db, m.house)
  need(
    q &&
      f.debut === q.start.toISOString() &&
      f.fin === q.end.toISOString() &&
      f.cycle === String(q.cycle),
    'Les dates ont changé, relisez la période proposée.'
  )
  need(
    !(await one(db, "SELECT 1 FROM pass_orders WHERE house=$1 AND state IN ('actif','en attente')", [
      m.house,
    ])),
    'Une souscription est déjà en cours pour cette Maison.'
  )
  await db.query(
    `INSERT INTO pass_orders(id,house,payer,decision,offer,terms,cents,currency,anchor,target_cycle,terms_text,expires,state) VALUES($1,$2,$3,$4,$5,$6,$7,'EUR',$8,$9,$10,least(now()+interval '30 minutes',$8::timestamptz),'en attente')`,
    [id, m.house, a.id, decision.id, versionOffre, conditions, cents, q.start, q.cycle, termsText]
  )
  return wallet
}
function webAddress(f: Fields, key: string) {
  let u: URL
  try {
    u = new URL(field(f, key, 500))
  } catch {
    need(false, 'Adresse HTTPS attendue.')
  }
  need(
    u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash,
    'Lien HTTPS public sans identifiant ni suivi requis.'
  )
  return u.href
}
export async function commercialStaff(db: Db, a: Actor, f: Fields) {
  const acc = await player(db, a)
  need((await economyTest(db)) && acc.kind === 'test', 'Administration réservée à la recette.')
  const op = f.operation
  await permit(
    db,
    a,
    op === 'répondre'
      ? 'assistance-achats'
      : op === 'fiche' || op === 'retirer'
      ? 'catalogue-marchand'
      : 'finance'
  )
  await settlePass(db)
  const note = field(f, 'motif', 500)
  if (op === 'ventes') {
    need(['ouvrir', 'suspendre'].includes(f.choix), 'Choisissez un état.')
    await db.query(
      `INSERT INTO pass_control(sales,changed_by) VALUES($1,$2) ON CONFLICT(singleton) DO UPDATE SET sales=excluded.sales,changed_by=excluded.changed_by,changed_at=now()`,
      [f.choix === 'ouvrir', a.id]
    )
    if (f.choix === 'suspendre')
      await db.query(
        "UPDATE pass_orders SET state='arrêté',cancelled=now(),stop_reason='Simulations suspendues' WHERE state='en attente'"
      )
  } else if (op === 'pilote') {
    need(await settings(db), 'Initialisez d’abord le pilote dans la rubrique des souscriptions.')
    const id = ref(f),
      house = field(f, 'maison', 100),
      q = await quotation(db, house)
    need(
      q &&
        (await one(db, "SELECT 1 FROM houses WHERE id=$1 AND state IN ('historique','reconnu')", [
          house,
        ])),
      'Maison ou prochaine ouverture indisponible.'
    )
    const prior = await one(db, 'SELECT * FROM pass_periods WHERE id=$1', [id])
    if (prior) {
      need(prior.issuer === a.id && prior.house === house, 'Attribution différente.')
      return office
    }
    need(
      !(await one(db, "SELECT 1 FROM pass_orders WHERE house=$1 AND state IN ('en attente','actif')", [
        house,
      ])),
      'Une souscription couvre déjà cette Maison.'
    )
    await db.query(
      'INSERT INTO pass_periods(id,house,starts,ends,issuer,reason) VALUES($1,$2,$3,$4,$5,$6)',
      [id, house, q.start, q.end, a.id, note]
    )
  } else if (op === 'avis') {
    const o = await one(db, 'SELECT * FROM pass_orders WHERE id=$1', [ref(f, 'commande')])
    need(o, 'Commande d’essai inconnue.')
    need(
      kinds.some((k) => k === f.type),
      'Type d’avis inconnu.'
    )
    const outcome = await receive(db, {
      event: ref(f),
      order: o.id,
      house: o.house,
      currency: o.currency,
      cents: Number(f.montant),
      installment: Number(f.echeance),
      serial: Number(f.sequence),
      kind: f.type as Movement['kind'],
    })
    await db.query('INSERT INTO pass_admin_log(actor,operation,source) VALUES($1,$2,$3)', [
      a.id,
      op + ' · ' + outcome,
      note,
    ])
    return office
  } else if (op === 'rejouer') {
    const e = await one(
      db,
      "SELECT * FROM pass_receipts WHERE event_id=$1 AND outcome='séquence manquante'",
      [ref(f)]
    )
    need(e, 'Aucun avis en attente de séquence.')
    await receive(db, {
      event: e.event_id,
      order: e.subscription,
      house: e.house_ref,
      kind: e.kind,
      serial: e.serial,
      installment: e.installment,
      currency: e.currency,
      cents: e.cents,
    })
  } else if (op === 'répondre') {
    need(
      await one(db, 'UPDATE pass_tickets SET answer=$3,handler=$2 WHERE id=$1 RETURNING id', [
        ref(f),
        a.id,
        field(f, 'reponse', 1500),
      ]),
      'Demande absente.'
    )
  } else if (op === 'fiche') {
    need(
      ['Livre imprimé', 'Armoiries', 'Accessoire de cour'].includes(f.categorie),
      'Catégorie hors catalogue.'
    )
    await db.query(
      `INSERT INTO pass_partners(id,label,seller,url,terms_url,help_url,price_note,available,reviewed_by,category) VALUES($1,$2,$3,$4,$5,$6,$7,true,$8,$9) ON CONFLICT(id) DO NOTHING`,
      [
        ref(f),
        field(f, 'nom', 120),
        field(f, 'vendeur', 120),
        webAddress(f, 'site'),
        webAddress(f, 'conditions'),
        webAddress(f, 'contact'),
        field(f, 'prix', 250),
        a.id,
        f.categorie,
      ]
    )
  } else if (op === 'retirer') {
    need(
      await one(
        db,
        'UPDATE pass_partners SET available=false,edition=edition+1 WHERE id=$1 RETURNING id',
        [ref(f)]
      ),
      'Fiche inconnue.'
    )
  } else need(false, 'Opération commerciale inconnue.')
  await db.query('INSERT INTO pass_admin_log(actor,operation,source) VALUES($1,$2,$3)', [a.id, op, note])
  return office
}
