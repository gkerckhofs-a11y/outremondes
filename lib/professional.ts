import { randomUUID } from 'node:crypto'
import { societies } from './court'
import { catalogue } from './catalogue'
import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activeMember, authority, available, economyTest, houseAccount, personalAccount, post, type Move } from './economy-ledger'
import { reserveActivitySlots, settleActivitySlots, type ProfessionalActivity } from './individual-pa'
import { auraEnabled } from './aura'
export const guilds: Record<string, string> = { commerce: 'Guilde du Commerce', sciences: 'Guilde des Sciences', arts: 'Guilde des Arts', passeurs: 'Guilde des Passeurs', explorateurs: 'Guilde des Explorateurs' }
export const chapters = Object.fromEntries(Object.entries(societies).filter(([, v]) => !v.guild).map(([id, v]) => [id, v.name]))
export const knightAt = (db: Db, person: string, chapter: string) => one(db, `SELECT 1 FROM pro_knights k JOIN nobility_recognitions r
  ON r.person=k.person AND r.source=k.act AND r.kind='MERIT' AND r.status='ACTIVE' JOIN pro_players p ON p.id=k.person WHERE k.person=$1 AND k.chapter=$2`, [person, chapter])
export const civilSkills = catalogue.skills.filter(s => catalogue.jobs.some(j => j.initial.includes(s.id) || j.options.includes(s.id)))
export const skillName = (id: string) => catalogue.skills.find(s => s.id === id)?.name || id
export function civil(id: string) {
  requireThat(civilSkills.some(s => s.id === id), 'compétence', 'Choisissez une compétence civile du Livre des Métiers.')
  return id
}
export function uuid(s: string) {
  requireThat(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s || ''), 'référence', 'Cette référence est indisponible.')
  return s
}
export function amount(v: string, max = 1000000) {
  requireThat(/^\d+$/.test(v || '') && Number(v) <= max, 'montant', 'Choisissez un entier entre zéro et ' + max + '.')
  return Number(v)
}
export function current(row: {
  revision?: number
} | undefined, f: Fields) {
  requireThat(row && row.revision === Number(f.version), 'version', 'Le dossier a changé. Relisez sa dernière version.')
}
export type Professional = {
  id: string
  account: string
  house: string
  skills: string[]
  name: string
  profession: string | null
  sheet: Record<string, string>
}
export const profile = (db: Db, person: string) => one<Professional>(db, 'SELECT * FROM pro_players WHERE id=$1', [person])
export const civilProfile = (db:Db,person:string)=>one<Professional>(db,'SELECT * FROM civil_players WHERE id=$1',[person])
export async function visitor(db: Db, a: Actor, personal=false) {
  requireThat(await economyTest(db), 'campagne', 'Les Comptoirs professionnels sont fermés pour le moment.')
  const p = await one<Professional>(db, personal?'SELECT * FROM civil_players WHERE account=$1':'SELECT * FROM pro_players WHERE account=$1', [a.id])
  requireThat(p, 'personnage', 'Un personnage actif est nécessaire.')
  return p
}
export async function hasMandate(db: Db, person: string, role: string, scope: string) {
  if(role==='admettre' && Object.hasOwn(guilds,scope) && await one(db,'SELECT 1 FROM institution_admins a JOIN pro_players p ON p.id=a.person WHERE a.person=$1 AND a.institution=$2',[person,scope]))return true
  if (['maître-chevalier', 'garde-chapitre'].includes(role) && !await knightAt(db, person, scope))
    return false
  return Boolean(await one(db, `SELECT 1 FROM pro_mandates m JOIN pro_players p ON p.id=m.person
    WHERE m.person=$1 AND role=$2 AND scope=$3 AND active AND until_at>statement_timestamp()
    AND (role IN ('admettre','trésor-guilde','maître-chevalier','garde-chapitre') OR scope=ANY(p.skills))`, [person, role, scope]))
}
export async function mayContact(db: Db, p: string, q: string) {
  return !await one(db, `SELECT 1 FROM social_blocks b JOIN people a ON a.account=b.owner JOIN people z ON z.account=b.contact
    WHERE (a.id=$1 AND z.id=$2) OR (a.id=$2 AND z.id=$1)`, [p, q])
}
export async function writing(db: Db, p: Professional, other: string, title: string, body: string) {
  const who = await civilProfile(db, other)
  requireThat(who && await mayContact(db, p.id, other), 'destinataire', 'Cette personne est indisponible.')
  await db.query("INSERT INTO political_messages(id,author,recipient,title,body) VALUES($1,$2,$3,$4,$5)", [randomUUID(), p.account, who.account, title, body])
  await notify(db, who.account, 'Une nouvelle demande vous attend dans les Comptoirs professionnels.')
}
export async function payerFor(db: Db, p: Professional, a: Actor, choice: string) {
  if (choice === 'personnel')
    return personalAccount(p.id)
  requireThat(choice === 'maison' && p.house && (await authority(db, a, p.house)).manage, 'mandat', 'Un mandat d’intendance est nécessaire pour engager la Maison.')
  return houseAccount(p.house)
}
export async function stillPayer(db: Db, person: string, wallet: string) {
  const m = await civilProfile(db, person)
  if (wallet?.startsWith('chapitre:'))
    return Boolean(m && await hasMandate(db, person, 'garde-chapitre', wallet.slice(9)))
  return Boolean(m && (wallet === personalAccount(person) || m.house && wallet === houseAccount(m.house) && (await authority(db, { id: m.account, elevated: false }, m.house)).manage))
}
export async function reserveSlot(db: Db, cycle: number, people: string[], kind: ProfessionalActivity, id: string,
  exception?: 'atelier-ordinaire') {
  // The legacy free fallback is only appropriate for ordinary production. A
  // significant action needs a versioned Aura policy and its own reservation.
  requireThat(!await auraEnabled(db) || exception === 'atelier-ordinaire', 'aura_politique',
    'Pour engager cette action, attendez l’entrée en vigueur du barème d’Aura.')
  if (await reserveActivitySlots(db, cycle, people, kind, id)) return
  requireThat(new Set(people).size === people.length && !await one(db, `SELECT 1 FROM pro_slots
    WHERE cycle=$1 AND person=ANY($2::uuid[]) AND pa_cost IS NULL AND state<>'libérée'`, [cycle, people]),
  'créneau', 'Une action personnelle est déjà engagée pour ce cycle. Les participants peuvent libérer leur action avant le gel.')
  for (const person of people)
    await db.query("INSERT INTO pro_slots(cycle,person,kind,ref,state) VALUES($1,$2,$3,$4,'réservée')", [cycle, person, kind, id])
}
export async function finishSlots(db: Db, cycle: number, kind: string, id: string, done: boolean) {
  await settleActivitySlots(db, cycle, kind, id, done)
}
export type Payment = {
  asset: 'C' | 'A' | 'N'
  units: number
  fief?: string
}
export async function escrow(db: Db, cycle: number, id: string, kind: string, step: 'réserver' | 'rendre' | 'régler', owner: string, recipient: string, cost: Payment[]) {
  const box = 'séquestre:profession/' + kind + '/' + id, from = step === 'réserver' ? owner : box, to = step === 'réserver' ? box : step === 'rendre' ? owner : recipient
  const moves: Move[] = []
  for (const c of cost)
    if (c.units) {
      requireThat(await available(db, from, c.asset, c.fief) >= c.units, 'provision', 'Les crédits ou matières disponibles ne couvrent pas cet engagement.')
      moves.push({ ...c, from, to })
    }
  await post(db, {
    id: 'profession/' + kind + '/' + id + '/' + step, cycle, kind: 'profession-' + kind, label: 'Engagement professionnel · ' + step,
    detail: { operation: id, payeur: owner, bénéficiaire: recipient }
  }, moves)
}
export async function directory(db: Db, viewer: string, skill = '', kind = '') {
  return rows(db, `SELECT l.id,l.skill,l.kind,l.description,l.availability,l.revision,p.name,p.profession,p.id AS person
    FROM pro_listings l JOIN civil_players p ON p.id=l.person WHERE l.active AND l.skill=ANY(p.skills)
    AND ($2='' OR l.skill=$2) AND ($3='' OR l.kind=$3)
    AND (l.kind='service' OR EXISTS(SELECT FROM pro_mandates m WHERE m.person=p.id AND m.role='enseigner' AND m.scope=l.skill AND m.active AND m.until_at>statement_timestamp()))
    AND NOT EXISTS(SELECT FROM social_blocks b JOIN people v ON v.id=$1 WHERE (b.owner=v.account AND b.contact=p.account) OR (b.contact=v.account AND b.owner=p.account))
    ORDER BY p.name,l.skill,l.kind,l.id`, [viewer, skill, kind])
}
export async function listing(db: Db, p: Professional, f: Fields) {
  const skill = civil(f.competence), kind = f.type, id = uuid(f.id)
  requireThat(['formation', 'service'].includes(kind), 'type', 'Choisissez un service ou une formation.')
  const prev = await one(db, 'SELECT * FROM pro_listings WHERE person=$1 AND skill=$2 AND kind=$3', [p.id, skill, kind])
  const active = f.operation !== 'retirer-annonce'
  if (active)
    requireThat(p.skills.includes(skill) && (kind === 'service' || await hasMandate(db, p.id, 'enseigner', skill)), 'droits', 'La compétence et les droits de transmission correspondants sont nécessaires.')
  const note = active ? field(f, 'description', 500) : prev?.description, availability = active ? field(f, 'disponibilite', 120) : prev?.availability
  if (prev && prev.active === active && prev.description === note && prev.availability === availability && prev.id === id)
    return
  requireThat((prev?.revision || 0) === Number(f.version) && (!prev || prev.id === id), 'version', 'Une annonce existe déjà ou a changé. Utilisez son formulaire de modification.')
  requireThat(active || prev, 'annonce', 'Annonce indisponible.')
  await db.query(`INSERT INTO pro_listings(id,person,skill,kind,description,availability,active) VALUES($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT(person,skill,kind) DO UPDATE SET description=excluded.description,availability=excluded.availability,active=excluded.active,revision=pro_listings.revision+1`, [id, p.id, skill, kind, note, availability, active])
}
export async function affiliation(db: Db, p: Professional, f: Fields) {
  const guild = f.guilde
  requireThat(Object.hasOwn(guilds, guild), 'guilde', 'Guilde inconnue.')
  const applicant = f.operation === 'admission' ? uuid(f.personne) : p.id
  const prev = await one(db, 'SELECT * FROM pro_affiliations WHERE guild=$1 AND person=$2 FOR UPDATE', [guild, applicant])
  requireThat((prev?.revision || 0) === Number(f.version), 'version', 'La candidature a changé. Relisez son état.')
  if (f.operation === 'candidater') {
    requireThat(!prev || ['retirée', 'refusée'].includes(prev.state), 'affiliation', 'Cette candidature est déjà enregistrée.')
    await db.query(`INSERT INTO pro_affiliations(person,guild,state) VALUES($1,$2,'demandée')
      ON CONFLICT(person,guild) DO UPDATE SET state='demandée',reviewer=NULL,principal=false,revision=pro_affiliations.revision+1`, [p.id, guild])
    return
  }
  if (f.operation === 'admission') {
    requireThat(prev?.state === 'demandée' && applicant !== p.id && await hasMandate(db, p.id, 'admettre', guild), 'affiliation', 'Un mandat d’admission et une candidature distincte sont nécessaires.')
    requireThat(['accepter', 'refuser'].includes(f.choix), 'choix', 'Décision inconnue.')
    await db.query('UPDATE pro_affiliations SET state=$3,reviewer=$4,revision=revision+1 WHERE person=$1 AND guild=$2', [applicant, guild, f.choix === 'accepter' ? 'admise' : 'refusée', p.id])
    return
  }
  if (f.operation === 'retirer-affiliation') {
    requireThat(prev && ['active', 'admise', 'demandée'].includes(prev.state), 'affiliation', 'Affiliation indisponible.')
    await db.query("UPDATE pro_affiliations SET state='retirée',principal=false,revision=revision+1 WHERE person=$1 AND guild=$2", [p.id, guild])
    return
  }
  requireThat(prev && (prev.state === 'active' || prev.state === 'admise' && await hasMandate(db, prev.reviewer, 'admettre', guild)), 'affiliation', 'Une admission valable est nécessaire.')
  requireThat(['principale', 'collaboration'].includes(f.choix), 'affiliation', 'Choix d’affiliation inconnu.')
  if (f.choix === 'principale')
    await db.query('UPDATE pro_affiliations SET principal=false,revision=revision+1 WHERE person=$1 AND guild<>$2 AND principal', [p.id, guild])
  await db.query("UPDATE pro_affiliations SET state='active',principal=$3,revision=revision+1 WHERE person=$1 AND guild=$2", [p.id, guild, f.choix === 'principale'])
}
export async function grantMandate(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Campagne d’essai requise.')
  const role = f.charge, scope = f.domaine, m = await profile(db, uuid(f.personne)), source = field(f, 'acte', 350)
  requireThat(m && ['admettre', 'trésor-guilde', 'enseigner', 'attester', 'examiner', 'maître-chevalier', 'garde-chapitre'].includes(role), 'mandat', 'Titulaire ou charge indisponible.')
  const active = f.choix === 'accorder'
  requireThat(active || f.choix === 'retirer', 'mandat', 'Décision inconnue.')
  if (['admettre', 'trésor-guilde'].includes(role))
    requireThat(Object.hasOwn(guilds, scope), 'guilde', 'Choisissez une des cinq guildes.')
  else if (['maître-chevalier', 'garde-chapitre'].includes(role))
    requireThat(Object.hasOwn(chapters, scope) && (!active || await knightAt(db, m.id, scope)), 'chapitre', 'Ce mandat exige une investiture en vigueur dans cet Ordre.')
  else
    requireThat(civil(scope) && (!active || m.skills.includes(scope)), 'compétence', 'La personne doit posséder la compétence du mandat.')
  if (active) {
    const end = new Date((f.fin || '') + 'T23:59:59Z')
    requireThat(Number.isFinite(end.getTime()) && end.getTime() > Date.now(), 'échéance', 'Choisissez une échéance future.')
    await db.query(`INSERT INTO pro_mandates(person,role,scope,source,registrar,until_at) VALUES($1,$2,$3,$4,$5,$6)
      ON CONFLICT(person,role,scope) DO UPDATE SET source=excluded.source,registrar=excluded.registrar,until_at=excluded.until_at,active=true`, [m.id, role, scope, source, a.id, end])
  }
  else
    await db.query('UPDATE pro_mandates SET active=false,source=$4,registrar=$5 WHERE person=$1 AND role=$2 AND scope=$3', [m.id, role, scope, source, a.id])
  await audit(db, a.id, 'profession.mandat', m.id, role + ' · ' + scope + ' · ' + source)
}
