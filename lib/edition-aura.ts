import { randomUUID } from 'node:crypto'
import { auraEnabled, reserveAura, resolveAura } from './aura'
import { one, requireThat, type Actor, type Db, type Fields } from './db'
import { economyTest } from './economy-ledger'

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
