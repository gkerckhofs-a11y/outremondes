import {activeHouseMemberSql} from './house-mandates'
import {
  authority,
  economyTest,
  holdings,
  houseAccount,
  latestCycle,
  titledWorlds,
} from './economy-ledger'
import { one, rows, type Actor, type Db } from './db'
import { administrationDue } from './individual-distribution'
import { imperialContribution, imperialPolicy } from './feudal-tax'
import { nextFiscalForecast } from './fiscal-forecast'
import { fiefIncome, projectCosts, type Resource } from './economy-rules'
import { projectBlock } from './economy-orders'
import { commandRight, warEnabled } from './war-command'
import { freightTerms } from './assistance-freight'

type Status = 'réalisé' | 'ferme' | 'conditionnel' | 'brouillon'
export type BudgetLine = {
  id: string
  source: string
  ref: string
  house: string
  cycle: number
  category: string
  asset: Resource
  side: 'recette' | 'charge'
  amount: number | null
  remaining: number | null
  status: Status
  href?: string
  note?: string
}
export function budgetTotals(lines: BudgetLine[], start: number, n: number) {
  const total = (cycle: number) => {
    const groups = {
      réalisé: { recette: 0, charge: 0 },
      ferme: { recette: 0, charge: 0 },
      conditionnel: { recette: 0, charge: 0 },
      brouillon: { recette: 0, charge: 0 },
    }
    for (const l of lines)
      if (l.cycle === cycle && l.asset === 'C') {
        const value = l.status === 'réalisé' ? l.amount : l.remaining
        if (value !== null) groups[l.status][l.side] += value
      }
    const balance = (key: Status) => groups[key].recette - groups[key].charge
    return {
      cycle,
      groups,
      firm: balance('ferme'),
      risk: balance('conditionnel'),
      draft: balance('brouillon'),
    }
  }
  const current = total(n),
    next = total(n + 1),
    closing = start + current.firm,
    following = closing + next.firm
  return { current, next, closing, following }
}

type NavalCost = {
  action: string
  target?: string
  depot?: string
  carrier?: string
  detach?: string[]
  retreats?: string[]
}
function orderCost(order: NavalCost, orbital: boolean, occupation: boolean) {
  if (orbital) {
    const crossing =
      ['attaquer', 'naviguer', 'soutenir', 'transporter'].includes(
        order.action,
      ) ||
      (order.action === 'réorganiser' && !!order.detach?.length)
    return {
      movement: crossing ? 1 : Number(order.action === 'bloquer'),
      passage: crossing ? 3 : 0,
      alloy: 0,
      retreat: 0,
      occupation: 0,
    }
  }
  const movement =
    order.action === 'assiéger'
      ? 2
      : Number(
          !order.carrier &&
            (['marcher', 'attaquer', 'soutenir'].includes(order.action) ||
              (order.action === 'réorganiser' && !!order.detach?.length)),
        )
  return {
    movement,
    passage: 0,
    alloy: Number(order.action === 'assiéger'),
    retreat: Number(!!order.retreats?.length),
    occupation: Number(occupation && order.action === 'attaquer'),
  }
}

export async function houseBudgetForecast(
  db: Db,
  a: Actor,
  house: string,
  includeDrafts = false,
) {
  const rights=await authority(db,a,house)
  if (!rights.read) return
  const owner = houseAccount(house),
    pilot = await economyTest(db)
  const [stock, book, cycle, worlds] = await Promise.all([
    holdings(db, owner),
    rows(
      db,
      `SELECT o.id,o.kind,o.label,o.cycle,o.created_at,m.line,m.resource,m.credit=$1 income,m.quantity,
      CASE WHEN m.credit=$1 THEN coalesce(m.arrival_fief,m.fief) ELSE m.fief END fief
      FROM eco_moves m JOIN eco_operations o ON o.id=m.operation
      WHERE (m.credit=$1)<>(m.debit=$1) ORDER BY o.created_at DESC,o.id,m.line`,
      [owner],
    ),
    pilot ? latestCycle(db) : undefined,
    titledWorlds(db),
  ])
  const yields = worlds
    .filter((w) => w.controller === house)
    .map((w) => ({ w, income: fiefIncome(w) }))
  if (!cycle)
    return { pilot, stock, book, cycle, worlds, yields, forecast: undefined }
  const n: number = cycle.number,
    closingPending = cycle.state !== 'publié'
  const lines: BudgetLine[] = [],
    uncovered = new Set<string>()
  const budget = '/jeu/ma-maison?onglet=intendance',
    war = '/jeu/ma-maison?onglet=guerre'
  const add = (
    source: string,
    ref: string,
    cycle: number,
    category: string,
    side: BudgetLine['side'],
    asset: Resource,
    amount: number | null,
    status: Status,
    options: { remaining?: number | null; href?: string; note?: string } = {},
  ) => {
    if (amount === 0) return
    if (amount === null) uncovered.add(category)
    lines.push({
      id: [cycle, source, ref, side, asset, status].join('/'),
      source,
      ref,
      house,
      cycle,
      category,
      side,
      asset,
      amount,
      status,
      remaining:
        status === 'réalisé'
          ? 0
          : options.remaining === undefined
            ? amount
            : options.remaining,
      href: options.href,
      note: options.note,
    })
  }
  if (rights.manage && await one(db,activeHouseMemberSql,[a.id,house])) {
    const dues=await rows(db,`SELECT x.contract,x.cycle,x.state,d.seller,d.resource,d.quantity,d.price,l.payer,l.fee
      FROM eco_supply_dues x JOIN eco_private_deals d ON d.id=x.contract
      LEFT JOIN eco_deliveries l ON l.deal=d.id
      WHERE $1 IN(d.seller,d.buyer) AND x.cycle BETWEEN $2::int AND $2::int+1
        AND x.state IN ('prévue','en attente') ORDER BY x.cycle,x.contract`,[house,n])
    for(const x of dues){
      const selling=x.seller===house
      const options={href:'/jeu/comptoirs#accord-'+x.contract,note:'Échéance '+x.state+' · sous réserve de disponibilité'}
      const line=(asset:Resource,amount:number,charge:boolean,freight=false)=>
        add('approvisionnement',x.contract+(freight?'/fret':''),x.cycle,freight?'Fret commercial':'Approvisionnement',
          charge?'charge':'recette',asset,amount,'conditionnel',options)
      line('C',x.price,!selling)
      line(x.resource,x.quantity,selling)
      if(x.payer===(selling?'vendeur':'acheteur'))line('C',x.fee,true,true)
    }
  }
  for (const entry of book)
    if (entry.cycle === n)
      add(
        'registre',
        entry.id + '/' + entry.line,
        n,
        entry.kind,
        entry.income ? 'recette' : 'charge',
        entry.resource,
        entry.quantity,
        'réalisé',
        {
          href:
            budget +
            '&cycle=' +
            n +
            '&nature=' +
            encodeURIComponent(entry.kind) +
            '#historique',
        },
      )
  const [projects, units, fiscal, military] = await Promise.all([
    rows(
      db,
      `SELECT p.* FROM eco_projects p
      WHERE p.house=$1 AND p.cycle IN ($2,$2+1) AND p.state IN ('préparé','exécuté')`,
      [house, n],
    ),
    rows(
      db,
      `SELECT u.id,g.id army,g.orbital,coalesce(NULLIF(o.instructions->>'depot',''),g.depot) depot,
      EXISTS(SELECT FROM war_upkeep_choices c JOIN pro_players pp ON pp.account=c.signer
        JOIN titles t ON t.person=pp.id AND t.house=g.house AND t.ended_at IS NULL
        WHERE c.unit=u.id AND c.cycle=$2 AND c.release AND pp.house=g.house
        AND (g.orbital OR EXISTS(SELECT FROM individual_cycle_modules m WHERE m.cycle=$2 AND m.module='cohortes'))) AS release,
      EXISTS(SELECT FROM eco_operations WHERE id='entretien/'||$2||'/'||u.id) AS processed
      FROM war_groups g JOIN war_units u ON u.army=g.id AND u.retired IS NULL
      LEFT JOIN war_orders o ON o.army=g.id AND o.cycle=$2
      WHERE g.house=$1 AND (g.place IS NOT NULL OR g.orbit IS NOT NULL)`,
      [house, n],
    ),
    nextFiscalForecast(db, a),
    warEnabled(db),
  ])
  for (const p of projects) {
    if (p.state === 'préparé' && (closingPending || p.cycle > n)) {
      const cost = projectCosts[p.task as keyof typeof projectCosts]
      if (p.task === 'établissement') {
        add(
          'projet',
          p.id,
          p.cycle,
          'Établissement professionnel',
          'charge',
          'C',
          null,
          'conditionnel',
          {
            note: 'Vérifier le payeur et la réservation de la commande professionnelle.',
          },
        )
      } else if (cost) {
        add(
          'projet',
          p.id,
          p.cycle,
          'Projets de Maison',
          'charge',
          'C',
          cost.C,
          'conditionnel',
          {
            href: '/jeu/intendance',
            note: 'Sous réserve de financement et de validation à la clôture.',
          },
        )
        add(
          'projet',
          p.id,
          p.cycle,
          'Projets de Maison',
          'charge',
          'A',
          cost.A,
          'conditionnel',
          { href: '/jeu/intendance', note: p.fief },
        )
      }
    }
    if (military && p.cycle === n && ['légion', 'escadre'].includes(p.task)) {
      const registered = await one(
        db,
        "SELECT 1 FROM war_units WHERE source IN('projet-'||$1,'escadre/'||$1)",
        [p.id],
      )
      if (registered) continue
      const eligible =
        p.state === 'exécuté' ||
        (closingPending &&
          !(await projectBlock(db, house, p.fief, n, p.task, p.building, p.id)))
      if (!eligible) continue
      for (const asset of ['C', 'V'] as const)
        add(
          'renfort',
          p.id,
          n + 1,
          'Entretien des renforts',
          'charge',
          asset,
          1,
          p.state === 'exécuté' ? 'ferme' : 'conditionnel',
          {
            href: war + '&salon=recrutement',
            note:
              p.state === 'exécuté'
                ? 'Renfort financé à mettre en service.'
                : 'Sous réserve de validation du recrutement.',
          },
        )
    }
  }
  for (const u of units) {
    if (!military || u.release) continue
    for (const [target, prospective] of [
      [n, false],
      [n + 1, true],
    ] as const) {
      if (!prospective && (!closingPending || u.processed)) continue
      for (const asset of ['C', 'V'] as const)
        add(
          'entretien',
          u.id,
          target,
          'Entretien des forces',
          'charge',
          asset,
          1,
          'ferme',
          {
            href: war + '&salon=logistique',
            note:
              asset === 'V'
                ? 'Besoin par unité avant ration locale · ' + u.depot
                : undefined,
          },
        )
    }
  }
  const upkeepV = lines.filter(
    (l) => l.cycle === n && l.asset === 'V' && l.source === 'entretien',
  ).length
  if (
    upkeepV >
    stock
      .filter((s) => s.resource === 'V')
      .reduce((sum, s) => sum + Number(s.available), 0)
  )
    uncovered.add(
      'Vivres mobilisables inférieurs au besoin brut d’entretien. Vérifier les dépôts et les rations locales.',
    )
  if (closingPending) {
    for (const f of await administrationDue(db, n, house))
      if (
        !(await one(
          db,
          "SELECT 1 FROM eco_operations WHERE id='charge/'||$1||'/'||$2",
          [n, f.fief],
        ))
      )
        add(
          'fief',
          f.fief,
          n,
          'Administration des fiefs stériles',
          'charge',
          'C',
          1,
          'ferme',
        )
  }
  for (const { w, income } of yields) {
    add(
      'fief',
      w.id,
      n + 1,
      'Production des fiefs',
      'recette',
      'C',
      income?.gross ?? null,
      'ferme',
      { href: '/atlas/' + w.id, note: 'À contrôle territorial constant.' },
    )
    if (!income) continue
    const sterile =
      w.profile === 'Stratégique stérile' && !w.reference && !income.occupied
    add(
      'administration',
      w.id,
      n + 1,
      'Administration des fiefs',
      'charge',
      'C',
      sterile ? 1 : income.admin,
      'ferme',
      { href: '/atlas/' + w.id },
    )
    for (const asset of ['V', 'A', 'N'] as const)
      add(
        'production',
        w.id,
        n + 1,
        'Production des fiefs',
        'recette',
        asset,
        income.occupied ? 0 : income.base[asset],
        'conditionnel',
        {
          href: '/atlas/' + w.id,
          note: 'Production brute. Vérifiez la place disponible dans le dépôt pour estimer la quantité que vous pourrez conserver.',
        },
      )
  }
  if (fiscal?.enabled) {
    const common = await imperialPolicy(db, n + 1)
    if (common)
      for (const { w, income } of yields)
        if (income && !income.occupied && income.gross > 0)
          add(
            'impôt impérial',
            w.id,
            n + 1,
            'Contribution impériale',
            'charge',
            'C',
            imperialContribution(income.gross, income.admin, common.rate),
            'ferme',
            { href: '/jeu/fiscalite' },
          )
    for (const pact of fiscal.pacts)
      add(
        'fiscalité',
        pact.vassal,
        n + 1,
        'Prélèvements féodaux',
        pact.liege === house ? 'recette' : 'charge',
        'C',
        pact.total,
        'ferme',
        { href: '/jeu/fiscalite' },
      )
    const tributes = await rows(
      db,
      `SELECT t.*,o.overlord FROM fiscal_tribute_terms t JOIN homages o ON o.house=t.vassal AND o.version=t.homage AND o.decision='accepté'
      JOIN houses h ON h.id=t.vassal AND h.overlord=o.overlord AND h.state IN ('historique','reconnu')
      JOIN houses l ON l.id=o.overlord AND l.state IN ('historique','reconnu')
      WHERE $1 BETWEEN t.first_cycle AND t.last_cycle AND $2 IN(t.vassal,o.overlord)
      AND NOT EXISTS(SELECT FROM homages z WHERE z.house=t.vassal AND z.version>t.homage)
      ORDER BY t.vassal,t.homage,t.clause`,
      [n + 1, house],
    )
    const matched = new Map<string, number>()
    for (const [index, t] of tributes.entries()) {
      const levy = fiscal.pacts.find((p) => p.vassal === t.vassal)?.total ?? 0
      const prior = matched.get(t.vassal) ?? 0,
        offset = t.same_obligation
          ? Math.min(t.due, Math.max(0, levy - prior))
          : 0
      matched.set(t.vassal, prior + offset)
      add(
        'tribut',
        t.vassal + '/' + t.homage + '/' + index,
        n + 1,
        'Tributs complémentaires',
        t.overlord === house ? 'recette' : 'charge',
        'C',
        t.due - offset,
        'ferme',
        { href: '/jeu/fiscalite' },
      )
    }
  } else if (!fiscal)
    uncovered.add('Prévision fiscale indisponible avec les droits actuels.')
  if (military && closingPending) {
    const orders = await rows(
      db,
      `SELECT o.*,g.orbital,p.holder FROM war_orders o JOIN war_groups g ON g.id=o.army
      LEFT JOIN fiefs p ON p.id=o.instructions->>'target' WHERE o.cycle=$1 AND g.house=$2`,
      [n, house],
    )
    const frozen =
      cycle.state === 'gelé'
        ? await one(db, 'SELECT permissions FROM war_freezes WHERE cycle=$1', [
            n,
          ])
        : null
    for (const o of orders) {
      const right = frozen ? null : await commandRight(db, o.issuer, o.army, n)
      if (
        !(frozen
          ? frozen.permissions?.[o.army]
          : right &&
            right.revision === o.command_revision &&
            right.warrant_revision === o.warrant_revision)
      )
        continue
      addOrder(o, 'conditionnel')
    }
    if (includeDrafts)
      for (const d of await rows(
        db,
        `SELECT o.*,g.orbital,p.holder FROM war_order_drafts o JOIN war_groups g ON g.id=o.army
      LEFT JOIN fiefs p ON p.id=o.instructions->>'target' WHERE o.cycle=$1 AND o.author=$2 AND g.house=$3`,
        [n, a.id, house],
      )) {
        if (await commandRight(db, a.id, d.army, n)) addOrder(d, 'brouillon')
      }
    function addOrder(
      o: (typeof orders)[number],
      status: 'brouillon' | 'conditionnel',
    ) {
      const cost = orderCost(o.instructions, o.orbital, o.holder !== house)
      for (const [name, amount, asset] of [
        ['Mobilisation', cost.movement, 'C'],
        ['Passage orbital', cost.passage, 'C'],
        ['Siège', cost.alloy, 'A'],
        ['Repli', cost.retreat, 'C'],
        ['Occupation', cost.occupation, 'C'],
      ] as const) {
        add('ordre:' + name, o.army, n, name, 'charge', asset, amount, status, {
          href: war + '&salon=ordres',
          note: 'Montant maximal selon exécution de l’ordre.',
        })
      }
    }
  }
  for (const f of await rows(
    db,
    `SELECT c.*,b.total escrow FROM eco_freight c LEFT JOIN eco_balances b ON b.owner='séquestre:'||c.id AND b.resource='C'
    WHERE c.house=$1 AND c.state IN ('préparé','en transit') AND c.cycle<=$2`,
    [house, n + 1],
  )) {
    const due = Math.max(f.cycle, closingPending ? n : n + 1)
    for (const [asset, key] of [
      ['V', 'v'],
      ['A', 'a'],
      ['N', 'n'],
    ] as const) {
      add(
        'fret',
        f.id,
        due,
        'Départ de cargaison',
        'charge',
        asset,
        f[key],
        'conditionnel',
        {
          remaining: f.state === 'en transit' ? 0 : f[key],
          href: '/jeu/convois',
          note: f.origin,
        },
      )
      add(
        'fret',
        f.id,
        due,
        'Arrivée de cargaison',
        'recette',
        asset,
        f[key],
        'conditionnel',
        { href: '/jeu/convois', note: f.destination },
      )
    }
    if (f.state === 'préparé')
      add(
        'fret',
        f.id,
        due,
        'Restitution éventuelle du fret',
        'recette',
        'C',
        Number(f.escrow ?? 0),
        'conditionnel',
        {
          href: '/jeu/convois',
          note: 'Frais déjà séquestrés. Restitution seulement si le départ est annulé.',
        },
      )
  }
  for (const pact of await rows(
    db,
    `SELECT a.*,b.total escrow FROM house_assistance a LEFT JOIN eco_balances b
    ON b.owner='séquestre:assistance/'||a.id AND b.resource='C'
    WHERE a.kind<>'vente-matières' AND $1 IN(a.giver,a.receiver) AND a.state IN ('signé','livré') AND a.cycle<=$2`,
    [house, n + 1],
  )) {
    const href = '/jeu/alliances-militaires',
      due = Math.max(pact.due ?? pact.cycle, closingPending ? n : n + 1)
    if (pact.kind === 'prêt-crédits' && due <= n + 1)
      add(
        'assistance',
        pact.id,
        due,
        'Échéances de prêts',
        pact.giver === house ? 'recette' : 'charge',
        'C',
        pact.remainder,
        'ferme',
        {
          href,
          note: 'Principal exigible. L’encaissement dépend de la provision du débiteur.',
        },
      )
    if (pact.kind === 'prêt-groupe')
      add(
        'assistance',
        pact.id,
        closingPending ? n : n + 1,
        'Prêts de formations',
        pact.giver === house ? 'charge' : 'recette',
        'C',
        null,
        'conditionnel',
        {
          remaining: 0,
          href,
          note: 'Le propriétaire de la formation conserve la charge de son entretien. Le prêt de commandement ne donne lieu à aucun versement au bénéficiaire.',
        },
      )
    if (pact.kind.endsWith('matières') && pact.state === 'signé') {
      add(
        'assistance',
        pact.id,
        closingPending ? n : n + 1,
        'Cargaisons alliées',
        pact.giver === house ? 'charge' : 'recette',
        pact.asset,
        pact.units,
        'conditionnel',
        { href, remaining: pact.giver === house ? 0 : pact.units },
      )
      if (pact.giver === house)
        add(
          'assistance',
          pact.id,
          closingPending ? n : n + 1,
          'Restitution éventuelle du fret allié',
          'recette',
          'C',
          Number(pact.escrow ?? 0),
          'conditionnel',
          { href },
        )
    }
    if (
      pact.kind === 'prêt-matières' &&
      pact.state === 'livré' &&
      due <= n + 1
    ) {
      add(
        'retour allié',
        pact.id,
        due,
        'Échéances de prêts de matières',
        pact.giver === house ? 'recette' : 'charge',
        pact.asset,
        pact.remainder,
        'conditionnel',
        { href },
      )
      if (pact.receiver === house) {
        const route = await freightTerms(
          db,
          {
            id: pact.id,
            giver: pact.receiver,
            receiver: pact.giver,
            origin: pact.destination,
            destination: pact.origin,
          },
          due,
          'retour',
        )
        add(
          'retour allié',
          pact.id,
          due,
          'Fret allié au retour',
          'charge',
          'C',
          route.fee,
          'conditionnel',
          { href, note: 'Sous réserve de route et réservation valides.' },
        )
      }
    }
  }
  for (const c of await rows(
    db,
    `SELECT c.id,c.cycle,c.state,c.price,s.accepted FROM pro_contracts c
    LEFT JOIN pro_seals s ON s.cycle=c.cycle AND s.kind='commande' AND s.ref=c.id
    WHERE c.payer=$1 AND c.cycle IN ($2,$2+1) AND c.state IN ('signée','livrée','confirmée')`,
    [owner, n],
  )) {
    add(
      'contrat',
      c.id,
      c.cycle,
      'Prestations signées',
      'charge',
      'C',
      c.price,
      'conditionnel',
      {
        remaining: 0,
        href: '/jeu/professions',
        note: 'Provision déjà sortie de la trésorerie.',
      },
    )
    add(
      'contrat',
      c.id,
      c.cycle,
      'Restitution éventuelle des prestations',
      'recette',
      'C',
      c.price,
      c.accepted === false ? 'ferme' : 'conditionnel',
      {
        href: '/jeu/professions',
        note: 'Restitution si la commande ne peut être réglée.',
      },
    )
  }
  const otherEscrows = await rows(
    db,
    `SELECT b.owner,b.total FROM eco_balances b WHERE b.resource='C' AND b.total>0
    AND b.owner LIKE 'séquestre:%' AND b.owner NOT LIKE 'séquestre:assistance/%'
    AND b.owner NOT LIKE 'séquestre:profession/commande/%'
    AND NOT EXISTS(SELECT FROM eco_freight f WHERE b.owner='séquestre:'||f.id AND f.house=$1)
    AND EXISTS(SELECT FROM eco_moves m WHERE m.resource='C' AND m.debit=$2 AND m.credit=b.owner)`,
    [house, owner],
  )
  for (const entry of otherEscrows)
    add(
      'séquestre',
      entry.owner,
      closingPending ? n : n + 1,
      'Autres provisions déjà versées',
      'charge',
      'C',
      Number(entry.total),
      'conditionnel',
      {
        remaining: 0,
        note: 'La provision a déjà été débitée. Cette prévision ne permet pas de chiffrer l’échéance ou la restitution.',
      },
    )
  if (otherEscrows.length)
    uncovered.add(
      'Les échéances des autres séquestres professionnels ou individuels ne sont pas chiffrées.',
    )
  uncovered.add(
    'La prévision suppose que votre Maison garde le contrôle des mêmes territoires. Elle exclut les pertes, les conquêtes, les effectifs à venir non encore engagés et les nouveaux contrats.',
  )
  const balance = stock.find((s) => s.resource === 'C'),
    start = Number(balance?.total ?? 0),
    reserved = Number(balance?.reserved ?? 0)
  return {
    pilot,
    stock,
    book,
    cycle,
    worlds,
    yields,
    forecast: {
      lines,
      start,
      reserved,
      available: Number(balance?.available ?? 0),
      uncovered: [...uncovered],
      ...budgetTotals(lines, start, n),
    },
  }
}
