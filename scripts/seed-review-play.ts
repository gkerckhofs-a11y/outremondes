import {randomUUID, randomBytes} from 'node:crypto'
import {one, pool, transaction, requireThat} from '../lib/db'
import {migrate} from '../lib/setup'
import {historicalReferences} from '../lib/history'
import {installComplaintes} from '../lib/complaintes'
import {passwordHash, TERMS} from '../lib/auth'
import {catalogue} from '../lib/catalogue'
import {assertReviewConfiguration, reviewDatabase, reviewRole, reviewLogin, reviewMarker} from '../lib/play-review-config'
import {amber, opal, landFixture} from '../tests/campagne-terrestre'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

// Invoked after the strict database/host guard in the hosted process. The test
// invokes this same function on its own newly-created loopback database.
export async function provisionSyntheticReview(hash: string) {
  if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash)) throw new Error('Empreinte invalide')
  const db = pool()
  const lock=await db.connect()
  try {
  await lock.query("SELECT pg_advisory_lock(84320261)")
  const state=await one(db,"SELECT to_regclass('public.accounts') AS accounts, to_regclass('public.play_review_seal') AS seal")
  if (state?.accounts && !state?.seal) requireThat(!await one(db,'SELECT 1 FROM accounts LIMIT 1'),'revue','La base de revue doit être vierge de comptes.')
  await migrate()
  // Refuse to repair or overwrite a database that happens to contain data.
  // The marker is written only after the fixture finished. An interrupted seed
  // must be inspected; it is never automatically cleared or reset.
  await db.query('CREATE TABLE IF NOT EXISTS play_review_seal(marker text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now())')
  const marker = await one(db,'SELECT marker FROM play_review_seal')
  if (marker) {
    requireThat(marker.marker === reviewMarker,'revue','Marqueur de revue inattendu')
    return 'déjà initialisée' // respect changes/deletions performed by reviewers
  }
  requireThat(!await one(db,'SELECT 1 FROM accounts LIMIT 1'),'revue','La base de revue doit être vierge de comptes.')
  const f = await landFixture()
  const job = catalogue.jobs.find(j=>j.id==='DIPLOMATE')!
  const complementary = job.options[0]
  const profile = {
    nom:'Lady Aurore — personnage de démonstration', origine:catalogue.planets[0].name,
    présentation:'Personnage entièrement fictif d’une campagne de démonstration.',
    histoire:'Aurore représente la Maison d’Ambre dans le système fictif des Verrières.',
    ambition:'Découvrir les fonctions du Nexus et la vie collective.', métier:job.id, complément:complementary,
    rumeur1:'Aurore accueille les voyageurs.', cercle1:'Maison', rumeur2:'Elle prépare un échange diplomatique.', cercle2:'Public RP',
    rumeur3:'Une réception se prépare dans les Verrières.', cercle3:'Public RP',
  }
  // All fixture credentials are either random, unknown to humans, or the one
  // dedicated reviewer password hash set separately in Secret Manager.
  const unknownHash = await passwordHash(randomBytes(32).toString('base64url'))
  await transaction(async c=>{
    await c.query("UPDATE accounts SET hash=$1 WHERE kind='test'",[unknownHash])
    await c.query("UPDATE accounts SET email=$2,alias='Revue Google Play',hash=$3,terms=$4,resume='/jeu',verified=true,kind='test' WHERE id=$1",[f.lord.id,reviewLogin,hash,TERMS])
    await c.query("UPDATE accounts SET suspended=true WHERE id=$1",[f.staff.id])
    await c.query('DELETE FROM mandates WHERE account=$1',[f.staff.id])
    await c.query("UPDATE people SET published=true,sheet=$2,profession=$3,skills=$4 WHERE id=$1",[f.lord.person,profile,job.id,[...job.initial,complementary]])
    await c.query("UPDATE houses SET open=true,listed=true WHERE id IN ($1,$2)",[amber,opal])
    await c.query("UPDATE launch_v54 SET mode='fondateurs'")
    // No new public registrations or real invitations in this environment.
    await c.query("INSERT INTO events(action,target) VALUES('campagne.prelancement','non-non')")
    await c.query("INSERT INTO political_messages(id,author,forum,title,body) VALUES($1,$2,$3,'Expédition vers les Verrières','Préparons une mission fictive de notre Maison.')",[randomUUID(),f.member.id,amber])
    await c.query("INSERT INTO political_messages(id,author,recipient,title,body) VALUES($1,$2,$3,'Invitation au bal des étoiles','La Maison d’Opale serait honorée de vous accueillir à sa prochaine réception. Message fictif.')",[randomUUID(),f.other.id,f.lord.id])
    await historicalReferences(c); await installComplaintes(c)
    // No reviewer administration/moderation privileges. The ordinary game
    // rights of the fictitious House remain enforced by the existing code.
    requireThat(!await one(c,"SELECT 1 FROM mandates WHERE account=$1 AND role IN ('régie','support','modération','comptes','canon','finance','assistance-achats','catalogue-marchand')",[f.lord.id]),'revue','Droits de régie interdits')
    await c.query('INSERT INTO play_review_seal(marker) VALUES($1)',[reviewMarker])
  })
  return 'initialisée avec des données fictives'
  } finally {
    try { await lock.query('SELECT pg_advisory_unlock(84320261)') } finally { lock.release() }
  }
}

async function main(){
  const {hash}=assertReviewConfiguration()
  const db=pool()
  try{
    const identity=await one(db,'SELECT current_database() AS database, current_user AS role')
    requireThat(identity?.database===reviewDatabase && identity?.role===reviewRole,'revue','Identité de la base de revue incorrecte')
    console.log('Revue Google Play : '+await provisionSyntheticReview(hash))
  }finally{await db.end()}
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) await main()
