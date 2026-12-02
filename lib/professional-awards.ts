import { audit, field, one, permit, requireThat, type Actor, type Db, type Fields } from './db'
import { economyTest, openForOrders } from './economy-ledger'
import { current, uuid, type Professional } from './professional'
import { artRights, representsHouse } from './professional-arts'
export const emblems: Record<string, string> = { Laurier: 'Vaillance et service', Lys: 'Parole tenue', Soleil: 'Sagacité et découverte', Plume: 'Talent et mémoire', Rose: 'Concorde et hospitalité' }
export async function proposeAward(db: Db, p: Professional, f: Fields) {
  const piece = await one(db, "SELECT x.* FROM pro_art x JOIN works w ON w.id=x.work AND NOT w.hidden WHERE x.id=$1 AND x.author=$2 AND x.state='retenue'", [uuid(f.oeuvre), p.id])
  requireThat(piece && artRights(p) && Object.hasOwn(emblems, f.embleme), 'distinction', 'Une œuvre reconnue dont vous êtes l’auteur et un emblème doré sont requis.')
  const id = uuid(f.id), ref = field(f, 'reference', 200).normalize('NFKC').toLocaleLowerCase('fr').replace(/\s+/g, ' '), why = field(f, 'motif', 950), sources = field(f, 'sources', 850)
  const prior = await one(db, 'SELECT * FROM pro_distinctions WHERE id=$1', [id])
  if (prior) {
    requireThat(prior.piece === piece.id && prior.emblem === f.embleme && prior.event_ref === ref && prior.motive === why && prior.sources === sources, 'distinction', 'Acte déjà employé.')
    return
  }
  await db.query('INSERT INTO pro_distinctions(id,piece,emblem,beneficiary,kind,event_ref,motive,sources) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [id, piece.id, f.embleme, piece.target, piece.target_kind, ref, why, sources])
}
export async function recordAward(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Campagne d’essai requise.')
  const id = uuid(f.id), v = await one(db, 'SELECT d.*,pp.account FROM pro_distinctions d JOIN pro_art x ON x.id=d.piece JOIN people pp ON pp.id=x.author WHERE d.id=$1', [id])
  current(v, f)
  requireThat(v && v.account !== a.id, 'distinction', 'Un greffier distinct de l’artiste doit vérifier le fait.')
  if (f.operation === 'vérifier-distinction') {
    requireThat(v.state === 'proposée' && ['reconnaître', 'refuser'].includes(f.choix), 'distinction', 'Cette proposition a déjà été examinée.')
    const accepted = f.choix === 'reconnaître'
    if (accepted)
      requireThat(!await one(db, "SELECT 1 FROM pro_distinctions WHERE kind=$1 AND beneficiary=$2 AND event_ref=$3 AND state IN ('vérifiée','proclamée')", [v.kind, v.beneficiary, v.event_ref]), 'fait', 'Ce fait est déjà distingué pour ce bénéficiaire.')
    await db.query('UPDATE pro_distinctions SET state=$2,verification=$3,registrar=$4,revision=revision+1 WHERE id=$1', [id, accepted ? 'vérifiée' : 'refusée', field(f, 'constat', 850), a.id])
  }
  else {
    requireThat(v.state === 'vérifiée' && ['Jardin des Arts', 'Gazette'].includes(f.support), 'distinction', 'Une distinction vérifiée doit être proclamée dans un Jardin des Arts ou dans la Gazette.')
    const ref = field(f, 'acte', 500)
    await db.query("UPDATE pro_distinctions SET state='proclamée',proclamation=$2,public=$3,revision=revision+1 WHERE id=$1", [id, f.support + ' · ' + ref, f.diffusion === 'oui'])
  }
  await audit(db, a.id, 'profession.distinction', id, f.operation)
}
export async function agenda(db: Db, a: Actor, p: Professional, f: Fields) {
  const n = await openForOrders(db, Number(f.cycle)), id = uuid(f.id), kind = f.sujet_type, scope = kind === 'maison' ? p.house : p.id, chamber = f.chambre, title = field(f, 'titre', 140), body = field(f, 'texte', 2500)
  requireThat(['maison', 'personnage'].includes(kind) && ['guildes', 'lords'].includes(chamber) && (kind === 'personnage' || await representsHouse(db, p.id, p.house)), 'institution', 'Choisissez un sujet représenté et une chambre compétente.')
  const prior = await one(db, 'SELECT g.*,q.title,q.body,q.author FROM pro_agenda g JOIN political_petitions q ON q.id=g.petition WHERE g.cycle=$1 AND g.kind=$2 AND g.subject=$3', [n, kind, scope])
  if (prior) {
    requireThat(prior.petition === id && prior.author === a.id && prior.title === title && prior.body === body && prior.chamber === chamber, 'ordre-du-jour', 'Une demande est déjà enregistrée pour ce sujet et ce cycle.')
    return
  }
  const register = await one(db, 'SELECT final FROM pro_prestige WHERE target_kind=$1 AND target=$2 ORDER BY cycle DESC LIMIT 1', [kind, scope])
  const initial = await one(db, "SELECT goods->>'prestige' AS score FROM grants WHERE beneficiary=$1 AND kind=$2", [scope, kind === 'maison' ? 'trésor' : 'personnage'])
  requireThat(Number(register?.final ?? initial?.score ?? 3) >= 4, 'prestige', 'Un prestige reconnu d’au moins quatre est nécessaire pour cette demande.')
  await db.query('INSERT INTO political_petitions(id,author,title,body) VALUES($1,$2,$3,$4)', [id, a.id, title, body])
  await db.query('INSERT INTO pro_agenda VALUES($1,$2,$3,$4,$5)', [n, kind, scope, chamber, id])
}
