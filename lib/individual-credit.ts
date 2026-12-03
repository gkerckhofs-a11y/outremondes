import { randomBytes } from 'node:crypto'
import { audit, field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { available, economyTest, personalAccount, post, type Move } from './economy-ledger'
import { instant } from './encounter-access'
import { individualModule, requireIndividualModule } from './individual-modules'
import { amount, mayContact, uuid, type Professional } from './professional'

const argentier = 'BANQUIER_COURTIER'
const escrow = (id: string) => 'séquestre:lettre-crédit/' + id
const tokenFormat = /^[A-Za-z0-9_-]{43}$/

type CreditLetter = {
  id: string
  issuer: string
  beneficiary: string
  verifier: string
  operation_reference: string
  operation_amount: number
  terms: string
  valid_until: Date
  state: 'proposée' | 'émise' | 'révoquée' | 'expirée'
  token: string | null
  live: boolean
}

type Funder = { person: string; amount: number; consented_at: Date | null }

function positiveCredit(raw: string) {
  const credit = amount(raw, 2147483647)
  requireThat(credit > 0, 'montant', 'Choisissez un montant strictement positif.')
  return credit
}

function pledges(f: Fields) {
  const result: Pick<Funder, 'person' | 'amount'>[] = []
  const slots = new Set(Object.keys(f).flatMap((key) => /^(?:financeur|part)([1-9]\d*)$/.exec(key)?.[1] ?? []))
  for (const slot of slots) {
    const person = f['financeur' + slot]?.trim()
    const value = f['part' + slot]?.trim()
    if (person || value) result.push({ person: uuid(person || '').toLowerCase(), amount: positiveCredit(value || '') })
  }
  requireThat(result.length > 0 && new Set(result.map((entry) => entry.person)).size === result.length,
    'financeurs', 'Sélectionnez des financeurs distincts et leurs engagements en crédits.')
  return result.sort((a, b) => a.person.localeCompare(b.person))
}

async function activeProfessional(db: Db, account: string) {
  return one<Professional>(db, 'SELECT * FROM pro_players WHERE account=$1', [account])
}

async function contactable(db: Db, origin: Professional, target: string) {
  const person = await one<Professional>(db, `SELECT p.* FROM pro_players p JOIN houses h ON h.id=p.house
    WHERE p.id=$1 AND (p.house=$2 OR p.published AND h.listed)`, [target, origin.house])
  requireThat(person && await mayContact(db, origin.id, target),
    'partie', 'Une des parties n’est pas disponible.')
  return person
}

async function funders(db: Db, id: string) {
  return rows<Funder>(db, `SELECT person,amount,consented_at FROM individual_credit_funders
    WHERE letter=$1 ORDER BY person`, [id])
}

async function propose(db: Db, issuer: Professional, f: Fields, cycle: number, id: string, previous?: CreditLetter) {
  requireThat(issuer.profession === argentier, 'argentier', 'Seul un Argentier peut préparer une lettre de crédit.')
  const beneficiary = uuid(f.bénéficiaire).toLowerCase(), verifier = uuid(f.vérificateur).toLowerCase()
  const reference = field(f, 'référence', 160), terms = field(f, 'conditions', 1400)
  const key = reference.normalize('NFKC').toLocaleLowerCase('fr').replace(/\s+/gu, ' ')
  const operationAmount = positiveCredit(f.montant), expiry = await instant(db, f.échéance)
  const parts = pledges(f)
  requireThat(verifier !== issuer.id && verifier !== beneficiary && parts.every((entry) => entry.person !== verifier),
    'vérificateur', 'Le vérificateur doit être distinct de l’Argentier, du bénéficiaire et des financeurs.')
  if (previous) {
    const existing = await funders(db, id)
    requireThat(
      previous.issuer === issuer.id && previous.beneficiary === beneficiary && previous.verifier === verifier &&
      previous.operation_reference === reference && previous.terms === terms &&
      previous.operation_amount === operationAmount && previous.valid_until.getTime() === expiry.getTime() &&
      existing.length === parts.length && existing.every((entry, i) =>
        entry.person === parts[i].person && entry.amount === parts[i].amount),
      'référence', 'Cette référence appartient à une autre proposition.',
    )
    return
  }
  requireThat(await one(db, 'SELECT 1 WHERE $1::timestamptz > statement_timestamp()', [expiry]),
    'échéance', 'Choisissez une échéance future.')
  const participants = new Map<string, Professional>()
  for (const person of new Set([beneficiary, verifier, ...parts.map((entry) => entry.person)]))
    participants.set(person, await contactable(db, issuer, person))
  const inserted = await one(db, `INSERT INTO individual_credit_letters
    (id,issuer,beneficiary,verifier,operation_reference,operation_key,operation_amount,terms,valid_until,proposed_cycle)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(beneficiary,verifier,operation_key) DO NOTHING RETURNING id`,
    [id, issuer.id, beneficiary, verifier, reference, key, operationAmount, terms, expiry, cycle])
  requireThat(inserted, 'opération', 'Une lettre est déjà associée à cette opération.')
  for (const part of parts) {
    await db.query('INSERT INTO individual_credit_funders(letter,person,amount) VALUES($1,$2,$3)', [id, part.person, part.amount])
    const funder = participants.get(part.person)!
    if (funder.account !== issuer.account)
      await notify(db, funder.account, 'Une proposition de financement de lettre de crédit attend votre accord.')
  }
  await audit(db, issuer.account, 'lettre-crédit.proposer', id)
}

async function release(db: Db, letter: CreditLetter, cycle: number, state: 'révoquée' | 'expirée', actor?: string) {
  if (letter.state === 'émise') {
    const parts = await funders(db, letter.id), from = escrow(letter.id)
    const total = parts.reduce((sum, part) => sum + part.amount, 0)
    requireThat(total > 0 && await available(db, from, 'C') === total,
      'séquestre', 'La réserve de cette lettre doit être rapprochée du registre.')
    await post(db, {
      id: 'lettre-crédit/' + letter.id + '/restituer', cycle, kind: 'lettre-crédit-restitution',
      actor, label: 'Restitution d’une réserve de lettre de crédit', detail: { lettre: letter.id },
    }, parts.map((part) => ({ asset: 'C', units: part.amount, from, to: personalAccount(part.person) })))
  }
  await db.query('UPDATE individual_credit_letters SET state=$2 WHERE id=$1', [letter.id, state])
  await audit(db, actor ?? null, 'lettre-crédit.' + state, letter.id)
}

export async function creditLetterAction(db: Db, a: Actor, f: Fields) {
  const { cycle } = await requireIndividualModule(db, 'lettres', Number(f.cycle))
  const actor = await activeProfessional(db, a.id)
  requireThat(actor, 'personnage', 'Un personnage actif est nécessaire.')
  const id = uuid(f.id).toLowerCase()
  const letter = await one<CreditLetter>(db, `SELECT *,valid_until>statement_timestamp() AS live
    FROM individual_credit_letters WHERE id=$1 FOR UPDATE`, [id])
  if (f.operation === 'proposer') return propose(db, actor, f, cycle, id, letter)
  requireThat(letter, 'lettre', 'Cette lettre est indisponible.')

  if (f.operation === 'révoquer') {
    requireThat(letter.issuer === actor.id && ['proposée', 'émise', 'révoquée'].includes(letter.state),
      'lettre', 'Cette lettre est indisponible.')
    if (letter.state !== 'révoquée') await release(db, letter, cycle, 'révoquée', a.id)
    return
  }
  requireThat(letter.live, 'lettre', 'Cette lettre a atteint son échéance.')
  if (f.operation === 'consentir' || f.operation === 'retirer-consentement') {
    requireThat(letter.state === 'proposée' && (await funders(db, id)).some((part) => part.person === actor.id),
      'accord', 'Cette demande de financement est indisponible.')
    const consent = f.operation === 'consentir'
    const changed = await one(db, `UPDATE individual_credit_funders
      SET consented_at=CASE WHEN $3 THEN statement_timestamp() ELSE NULL END
      WHERE letter=$1 AND person=$2 AND (consented_at IS NULL)=$3 RETURNING person`,
      [id, actor.id, consent])
    if (changed) await audit(db, a.id, 'lettre-crédit.' + f.operation, id)
    return
  }
  requireThat(f.operation === 'émettre' && letter.issuer === actor.id && actor.profession === argentier,
    'argentier', 'Seul l’Argentier qui a préparé cette lettre peut l’émettre.')
  if (letter.state === 'émise') return
  requireThat(letter.state === 'proposée', 'lettre', 'Cette lettre est close.')
  const parts = await funders(db, id)
  requireThat(parts.length > 0 && parts.every((part) => part.consented_at),
    'accord', 'Chaque financeur doit avoir accepté cette proposition.')
  const beneficiary = await contactable(db, actor, letter.beneficiary)
  await contactable(db, actor, letter.verifier)
  const movements: Move[] = []
  for (const part of parts) {
    await contactable(db, actor, part.person)
    const from = personalAccount(part.person)
    requireThat(await available(db, from, 'C') >= part.amount,
      'provision', 'La réserve convenue ne peut plus être constituée.')
    movements.push({ asset: 'C', units: part.amount, from, to: escrow(id) })
  }
  await post(db, {
    id: 'lettre-crédit/' + id + '/réserver', cycle, kind: 'lettre-crédit-réserve',
    actor: a.id, label: 'Réserve d’une lettre de crédit', detail: { lettre: id },
  }, movements)
  await db.query(`UPDATE individual_credit_letters SET state='émise',token=$2,issued_at=statement_timestamp(),
    issued_cycle=$3,covers=$4 WHERE id=$1`,
    [id, randomBytes(32).toString('base64url'), cycle, movements.reduce((sum, move) => sum + move.units, 0) >= letter.operation_amount])
  await audit(db, a.id, 'lettre-crédit.émettre', id)
  if (beneficiary.id !== actor.id)
    await notify(db, beneficiary.account, 'Une lettre de crédit émise vous attend au bureau de l’Argentier.')
}

export async function expireCreditLetters(db: Db, cycle: number) {
  if (!await economyTest(db) || !await one(db, `SELECT 1 FROM eco_cycles WHERE number=$1 AND state<>'publié'
    AND number=(SELECT max(number) FROM eco_cycles)`, [cycle])) return 0
  const expired = await rows<CreditLetter>(db, `SELECT * FROM individual_credit_letters
    WHERE state IN ('proposée','émise') AND valid_until<=statement_timestamp() ORDER BY id FOR UPDATE`)
  for (const letter of expired) await release(db, letter, cycle, 'expirée')
  return expired.length
}

export async function verifyCreditLetter(db: Db, a: Actor, token: string): Promise<boolean | null> {
  if (!tokenFormat.test(token) || !await economyTest(db)) return null
  const result = await one<{ covers: boolean }>(db, `SELECT l.covers FROM individual_credit_letters l
    JOIN pro_players p ON p.id=l.verifier WHERE l.token=$1 AND p.account=$2
    AND l.state='émise' AND l.valid_until>statement_timestamp()`, [token, a.id])
  return result?.covers ?? null
}

type CreditDeskRow = CreditLetter & {
  issuer_name: string
  beneficiary_name: string
  verifier_name: string
  own_part: number | null
  own_consent: Date | null
  ready: boolean
}

export async function creditLetterDesk(db: Db, a: Actor) {
  const activation = await individualModule(db, 'lettres')
  if (!activation) return null
  const actor = await activeProfessional(db, a.id)
  if (!actor) return null
  const isArgentier = actor.profession === argentier
  const named = await rows<CreditDeskRow>(db, `SELECT l.*,l.valid_until>statement_timestamp() AS live,
    issuer.sheet->>'nom' issuer_name, beneficiary.sheet->>'nom' beneficiary_name, verifier.sheet->>'nom' verifier_name,
    own.amount own_part, own.consented_at own_consent,
    NOT EXISTS(SELECT 1 FROM individual_credit_funders f WHERE f.letter=l.id AND f.consented_at IS NULL) AS ready
    FROM individual_credit_letters l JOIN people issuer ON issuer.id=l.issuer
    JOIN people beneficiary ON beneficiary.id=l.beneficiary JOIN people verifier ON verifier.id=l.verifier
    LEFT JOIN individual_credit_funders own ON own.letter=l.id AND own.person=$1
    WHERE l.issuer=$1 OR own.person=$1 OR l.beneficiary=$1 AND l.issued_at IS NOT NULL
    ORDER BY l.created_at DESC,l.id`, [actor.id])
  const parties = isArgentier ? await rows<{ id: string; name: string }>(db, `SELECT p.id,p.name
    FROM pro_players p JOIN houses h ON h.id=p.house WHERE p.house=$1 OR p.published AND h.listed ORDER BY p.name,p.id`, [actor.house]) : []
  return {
    isArgentier, cycle: activation.cycle, parties,
    letters: named.map((letter) => {
      const issuer = letter.issuer === actor.id
      const pending = letter.live && letter.state === 'proposée'
      const active = letter.live && letter.state === 'émise'
      const state = !letter.live && (letter.state === 'proposée' || letter.state === 'émise') ? 'expirée' : letter.state
      return {
        id: letter.id, state, reference: letter.operation_reference, amount: letter.operation_amount, terms: letter.terms,
        expiry: letter.valid_until, issuer: letter.issuer, beneficiary: letter.beneficiary, verifier: letter.verifier,
        issuerName: letter.issuer_name, beneficiaryName: letter.beneficiary_name, verifierName: letter.verifier_name,
        ownPart: letter.own_part, token: active && (issuer || letter.beneficiary === actor.id) ? letter.token : null,
        canConsent: pending && letter.own_part !== null && !letter.own_consent,
        canWithdraw: pending && Boolean(letter.own_consent),
        canIssue: pending && issuer && isArgentier && letter.ready,
        canRevoke: issuer && (pending || active),
      }
    }),
  }
}
