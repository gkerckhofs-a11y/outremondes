import { randomUUID } from 'node:crypto'
import { auraEnabled, awardAura, reserveAura, resolveAura } from './aura'
import { audit, field, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { economyTest, latestCycle, openForOrders } from './economy-ledger'

const code='parution-complainte'
export async function complainteAuraPrice(db:Db) {
  if (!await auraEnabled(db)) return null
  const terms=await economyTest(db) ? await one<{points:number;version:string}>(db,
    'SELECT points,version FROM aura_action_policies WHERE code=$1 AND enabled',[code]) : undefined
  return {terms}
}

export async function reserveComplaintePublication(db:Db,actor:Actor,work:string,version:number,f:Fields) {
  const price=await complainteAuraPrice(db)
  if (!price) return
  const terms=price.terms
  requireThat(terms,'aura-barème','La parution officielle des complaintes attend l’ouverture de son barème.')
  requireThat(f.aura_accord==='oui' && f.aura_version===terms.version && f.aura_points===String(terms.points),
    'aura_consentement','Relisez le coût et confirmez la réservation pour cette version.')
  const person=await one<{id:string}>(db,"SELECT id FROM people WHERE account=$1 AND state='actif'",[actor.id])
  requireThat(person,'aura_personnage','Seul l’auteur actif peut financer la parution depuis son Nexus.')
  const reference='complainte/'+randomUUID()
  await reserveAura(db,actor,person.id,terms.points,code,reference)
  await db.query(`INSERT INTO edition_aura_funding_v51(work,version,reservation,policy) VALUES($1,$2,$3,$4)
    ON CONFLICT(work,version) DO UPDATE SET reservation=excluded.reservation,policy=excluded.policy`,[work,version,reference,terms.version])
}

export async function releaseComplaintePublication(db:Db,work:string,version?:number,otherVersions=false) {
  await db.query(`UPDATE aura_reservations r SET state='released',resolved_at=now()
    FROM edition_aura_funding_v51 d WHERE d.work=$1 AND r.reference=d.reservation AND r.state='reserved'
    AND ($2::integer IS NULL OR (d.version=$2)<>$3::boolean)`,[work,version??null,otherVersions])
}

export async function commitComplaintePublication(db:Db,work:string,version:number,author:string) {
  const funding=await one<{reference:string;person:string;state:string}>(db,`SELECT r.reference,r.person,r.state
    FROM edition_aura_funding_v51 d JOIN aura_reservations r ON r.reference=d.reservation JOIN people p ON p.id=r.person
    WHERE d.work=$1 AND d.version=$2 AND p.account=$3`,[work,version,author])
  if (!funding && !await auraEnabled(db)) return
  requireThat(funding?.state==='reserved','aura_réservation','L’auteur doit soumettre une version assortie d’une réservation active.')
  await resolveAura(db,{id:author,elevated:false},funding.person,funding.reference,'committed')
  await releaseComplaintePublication(db,work,version,true)
}

async function recognitionPolicy(db:Db) {
  if (!await auraEnabled(db) || !await economyTest(db)) return undefined
  return one<{points:number;version:string}>(db,`SELECT points,version FROM aura_action_policies
    WHERE code='reconnaissance-complainte' AND enabled`)
}

const publicSubjects = `SELECT p.id,p.account,p.sheet->>'nom' AS name FROM people p JOIN houses h ON h.id=p.house
  JOIN accounts a ON a.id=p.account
  WHERE p.state='actif' AND p.published AND h.listed AND h.state IN ('historique','reconnu')
    AND a.verified AND NOT a.suspended AND NOT EXISTS(SELECT FROM aura_wallets w WHERE w.person=p.id AND w.closed_at IS NOT NULL)`

export async function complainteRecognitionOptions(db:Db,viewer:string,refs:string[]) {
  if (!refs.length) return null
  const policy=await recognitionPolicy(db), cycle=policy && await latestCycle(db)
  if (!policy || !cycle?.trading) return null
  const people=await rows<{id:string;name:string}>(db,`SELECT s.id,s.name FROM (${publicSubjects}) s
    WHERE s.account<>$1 AND s.id::text=ANY($2) ORDER BY s.name,s.id`,[viewer,refs])
  return people.length ? {people,cycle:cycle.number,...policy} : null
}

export async function recognizeComplainteSubject(db:Db,actor:Actor,edition:{work:string;version:number;author:string;refs:string[]},f:Fields) {
  const policy=await recognitionPolicy(db)
  requireThat(policy && f.aura_version===policy.version && f.aura_points===String(policy.points) && f.aura_accord==='oui',
    'aura_consentement','Confirmez le barème de reconnaissance du cycle.')
  const cycle=await openForOrders(db,Number(f.cycle))
  const subject=edition.refs.includes(f.sujet) && await one<{id:string;account:string}>(db,
    `SELECT s.id,s.account FROM (${publicSubjects}) s WHERE s.id::text=$1`,[f.sujet])
  requireThat(subject && actor.id!==edition.author && actor.id!==subject.account,
    'indépendance','Un autre relecteur mandaté doit reconnaître un personnage actif cité dans cette version.')
  const reason=field(f,'motif',1000)
  const event='complainte/sujet/'+subject.id+'/'+cycle
  requireThat(!await one(db,'SELECT 1 FROM eco_operations WHERE id=$1',['aura/attribution/'+event]),
    'aura_plafond','Ce personnage a déjà reçu sa reconnaissance de complainte pour ce cycle.')
  await awardAura(db,subject.id,policy.points,event,'Sujet reconnu d’une complainte',cycle)
  await audit(db,actor.id,'complainte.sujet-reconnu',edition.work,'Version '+edition.version+' · '+subject.id+' · '+reason)
}
