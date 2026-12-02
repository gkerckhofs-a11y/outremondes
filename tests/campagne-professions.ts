import { randomUUID } from 'node:crypto'
import { pool, one, transaction, type Fields } from '../lib/db'
import { professionalAction, professionalStaff } from '../lib/professional-actions'
import { landFixture, makeFixtureActor, publishStep, amber, opal, a0, type FixtureActor } from './campagne-terrestre'
export { a0, amber, opal }
export const play = (a: FixtureActor, f: Fields) => transaction(db => professionalAction(db, a, f))
export const greffe = (a: FixtureActor, f: Fields) => transaction(db => professionalStaff(db, a, f))
export const instruct = (staff: FixtureActor, person: FixtureActor, charge: string, domaine: string, choix = 'accorder') => greffe(staff, { operation: 'mandat', personne: person.person, charge, domaine, choix, fin: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10), acte: 'Commission datée du Conservatoire des Verrières' })
export async function publishListing(person: FixtureActor, competence: string, type: string, description: string) {
  const id = randomUUID()
  await play(person, { operation: 'annonce', id, competence, type, description, disponibilite: 'Sur rendez-vous, à distance', version: '0' })
  return id
}
export async function professionFixture() {
  const base = await landFixture(), db = pool()
  await db.query("UPDATE houses SET listed=true WHERE id=ANY($1::text[])", [[amber, opal]])
  const artist = await makeFixtureActor(amber, 'Ariane des Verrières', ['ARTS', 'CHRONIQUE', 'MECENAT', 'PROTOCOLE'])
  const cartographer = await makeFixtureActor(amber, 'Éléonore du Levant', ['CARTOGRAPHIE', 'CHRONIQUE', 'CONTRATS', 'NAVIGATION'])
  const scholar = await makeFixtureActor(opal, 'Lysandre des Archives', ['RECHERCHE', 'ANALYSE', 'ARCHIVES', 'CARTOGRAPHIE'])
  const peer = await makeFixtureActor(amber, 'Maëlle des Registres', ['ARTS', 'CHRONIQUE', 'ARCHIVES', 'RECHERCHE'])
  const examiner = await makeFixtureActor(opal, 'Silas du Collège', ['ARTS', 'CHRONIQUE', 'ARCHIVES', 'RECHERCHE'])
  const patrons = []
  for (const [house, name] of [['valdrenn', 'Lady Mirande'], ['sereim', 'Lady Séréna'], ['varkhan', 'Lord Séverin']]) {
    const a = await makeFixtureActor(house, name)
    const deed = await one(db, "INSERT INTO acts(house,kind,actor,details) VALUES($1,'reconnaissance',$2,'{}') RETURNING id", [house, base.staff.id])
    await db.query('INSERT INTO titles(house,person,act) VALUES($1,$2,$3)', [house, a.person, deed!.id])
    patrons.push(a)
  }
  for (const [who, job] of [[artist, 'MENESTREL_ARTISTE'], [cartographer, 'EXPLORATEUR'], [scholar, 'CHERCHEUR_ARCHIVISTE'], [peer, 'CHRONIQUEUR'], [examiner, 'CHRONIQUEUR']] as const) {
    await db.query("UPDATE people SET published=true,profession=$2,sheet=sheet||jsonb_build_object('métier',$2::text) WHERE id=$1", [who.person, job])
    await db.query("INSERT INTO grants(kind,beneficiary,goods,source) VALUES('personnage',$1,$2,'Dotation de campagne isolée')", [who.person, { crédits: 3, prestige: 3 }])
  }
  await db.query("UPDATE people SET published=true WHERE id=$1", [base.lord.person])
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'intendance',$2)", [cartographer.id, amber])
  await publishStep(base.staff, 1, 'ouvrir')
  await instruct(base.staff, scholar, 'enseigner', 'ARCHIVES')
  await instruct(base.staff, peer, 'attester', 'ARTS')
  await instruct(base.staff, examiner, 'attester', 'ARTS')
  await instruct(base.staff, peer, 'enseigner', 'ARTS')
  for (const x of [peer, examiner])
    await instruct(base.staff, x, 'examiner', 'ARTS')
  await instruct(base.staff, peer, 'admettre', 'arts')
  const listing = await publishListing(artist, 'ARTS', 'service', 'Je compose une complainte pour les archives de votre Maison.')
  const teaching = await publishListing(scholar, 'ARCHIVES', 'formation', 'Lire, dater et comparer deux actes de Maison.')
  const mapListing = await publishListing(cartographer, 'CARTOGRAPHIE', 'service', 'Je prépare le relevé d’une route consignée.')
  const lead = randomUUID()
  await greffe(base.staff, {
    operation: 'préparer-piste', id: lead, titre: 'L’Index des sept verrières', indice: 'Trois feuilles du même atlas portent une marque en filigrane.', source: 'Scénario local des Verrières',
    degre1: 'Le filigrane date les feuilles d’un même hiver.', degre2: 'La troisième feuille représente une station de veille.', degre3: 'Les trois vues dessinent le relevé de la station des Iris.'
  })
  for (const x of [cartographer, scholar])
    await greffe(base.staff, { operation: 'confier-piste', id: lead, personne: x.person })
  return { ...base, artist, cartographer, scholar, peer, examiner, patrons, listing, teaching, mapListing, lead }
}
export const commissionFields = (id: string, annonce: string, cycle = '1', autres: Fields = {}) => ({ operation: 'commander', id, annonce, cycle, prix: '2', compte: 'personnel', livrable: 'Complainte des deux verrières', diffusion: 'Présentation à la Maison', portee: 'cycle', ...autres })
export const studyFields = (id: string, lead: string, who: FixtureActor, n: number) => ({ operation: 'proposer-étude', id, piste: lead, partenaire: who.person, depot: a0, cycle: String(n), compte: 'maison' })
