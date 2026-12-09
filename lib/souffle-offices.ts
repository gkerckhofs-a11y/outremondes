import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { economyTest } from './economy-ledger'
import { profile, uuid, type Professional } from './professional'

export const souffleTraditions = {
  naera: { name: 'Première Parole de Naëra', roles: ['desservant','évêque','cardinal','doyen'] },
  eren: { name: 'Voie intérieure d’Éren', roles: ['desservant','guide','délégué'] },
  ilyr: { name: 'Ascension d’Ilyr', roles: ['desservant','maître du seuil','délégué'] },
} as const

export const souffleLeaders = {naera:'grand pontife',eren:'premier guide',ilyr:'premier maître'} as const
export const isSouffleElection = (kind: string) => kind==='conclave' || kind==='direction'
export const souffleElectionOffice = (tradition: string) => tradition==='naera' ? 'cardinal' : 'délégué'
const currentCycle = '(SELECT max(number) FROM eco_cycles WHERE starts<=statement_timestamp())'

export async function closeExpiredSouffleOffices(db: Db) {
  await db.query(`UPDATE souffle_offices_v51 SET state='terminée',ended_at=now(),
    end_reason=CASE WHEN term_until_cycle<=${currentCycle} THEN 'Mandat arrivé à son terme' ELSE 'Décès officiellement reconnu' END
    WHERE state IN ('proposée','active') AND (term_until_cycle<=${currentCycle} OR
      EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=holder))`)
}

export async function eligibleSouffleOffice(db: Db, person: string, tradition: string, role: string) {
  return one(db, `SELECT 1 FROM souffle_offices_v51
    WHERE holder=$1 AND tradition=$2 AND role=$3 AND state='active'
      AND (term_until_cycle IS NULL OR term_until_cycle>${currentCycle})`,[person,tradition,role])
}

export async function souffleEnabled(db: Db) {
  return process.env.OUTRECIEL_V51_SOUFFLE === '1' && await economyTest(db)
}

export async function ownSouffleOffices(db: Db, person: string) {
  return rows(db, `SELECT *,coalesce(term_until_cycle<=${currentCycle},false) AS expired
    FROM souffle_offices_v51 WHERE holder=$1 ORDER BY proposed_at DESC,id`, [person])
}

export async function souffleOfficeAction(db: Db, actor: Actor, person: Professional, fields: Fields) {
  requireThat(await souffleEnabled(db), 'souffle_fermé', 'Le registre des charges du Souffle est fermé.')
  const id = uuid(fields.id)
  const office = await one(db, 'SELECT * FROM souffle_offices_v51 WHERE id=$1 AND holder=$2 FOR UPDATE', [id, person.id])
  requireThat(office, 'souffle_charge', 'Cette charge est indisponible.')
  if (fields.operation === 'souffle-quitter') {
    requireThat(office.state === 'active' && fields.accord === 'oui', 'souffle_charge', 'Confirmez votre renonciation à cette charge.')
    await db.query("UPDATE souffle_offices_v51 SET state='terminée',ended_at=now(),end_reason='Renonciation du titulaire' WHERE id=$1", [id])
  } else {
    requireThat(office.state === 'proposée' && ['accepter','refuser'].includes(fields.choix) && fields.accord === 'oui',
      'souffle_charge', 'Confirmez votre réponse à la proposition.')
    if (fields.choix === 'accepter') {
      requireThat(person.profession === 'DESSERVANT', 'souffle_charge', 'Le parcours de Desservant est requis pour exercer cette charge.')
      await closeExpiredSouffleOffices(db)
      requireThat(office.role!=='doyen' || await eligibleSouffleOffice(db,person.id,'naera','cardinal'),
        'souffle_charge','Le doyen doit être cardinal en exercice.')
      const other = await one(db, "SELECT 1 FROM souffle_offices_v51 WHERE holder=$1 AND tradition<>$2 AND state='active'", [person.id, office.tradition])
      requireThat(!other, 'souffle_charge', 'Terminez vos charges d’une autre tradition avant d’accepter celle-ci.')
      const fixed = office.role==='premier guide' || office.role==='premier maître'
      const cycle = fixed ? (await one(db, `SELECT ${currentCycle} AS number`))?.number : null
      requireThat(!fixed || cycle,'souffle_charge','La prise de fonction exige un cycle de campagne démarré.')
      await db.query("UPDATE souffle_offices_v51 SET state='active',accepted_at=now(),term_until_cycle=$2 WHERE id=$1", [id, fixed ? cycle+6 : null])
    } else {
      await db.query("UPDATE souffle_offices_v51 SET state='refusée',ended_at=now(),end_reason='Refus du destinataire' WHERE id=$1", [id])
    }
  }
  await audit(db, actor.id, fields.operation, id)
}

export async function souffleOfficeStaff(db: Db, actor: Actor, fields: Fields) {
  await permit(db, actor, 'régie')
  requireThat(await souffleEnabled(db), 'souffle_fermé', 'Le registre des charges du Souffle est fermé.')
  const id = uuid(fields.id)
  if (fields.operation === 'souffle-clore-charge') {
    const changed = await one(db, `UPDATE souffle_offices_v51 SET state='terminée',ended_at=now(),end_reason=$2
      WHERE id=$1 AND state IN ('proposée','active') RETURNING id`, [id, field(fields,'motif',400)])
    requireThat(changed, 'souffle_charge', 'Cette charge est déjà close ou indisponible.')
  } else {
    const tradition = fields.tradition as keyof typeof souffleTraditions
    const roles: readonly string[] = Object.hasOwn(souffleTraditions, tradition) ? souffleTraditions[tradition].roles : []
    requireThat(roles.includes(fields.charge), 'souffle_charge', 'Choisissez une charge de cette tradition.')
    const person = await profile(db, uuid(fields.personne))
    requireThat(person?.profession === 'DESSERVANT', 'souffle_charge', 'Choisissez un personnage actif engagé dans le parcours de Desservant.')
    requireThat(fields.charge!=='doyen' || await eligibleSouffleOffice(db,person.id,'naera','cardinal'),
      'souffle_charge','Choisissez un cardinal en exercice comme doyen.')
    await closeExpiredSouffleOffices(db)
    const place = field(fields,'siège',120)
    const source = field(fields,'acte',400)
    const created = await one(db, `INSERT INTO souffle_offices_v51(id,tradition,role,place,holder,source,proposed_by)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id`, [id,tradition,fields.charge,place,person.id,source,actor.id])
    requireThat(created, 'souffle_charge', 'Cette charge est déjà proposée ou pourvue.')
    await notify(db, person.account, 'Une proposition de charge du Souffle vous attend aux Comptoirs professionnels.')
  }
  await audit(db, actor.id, fields.operation, id)
}
