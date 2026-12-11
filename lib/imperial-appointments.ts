import { createHash } from 'node:crypto'
import { auraEnabled } from './aura'
import { APPROVED_COUNCIL_AURA_RULES, commitAuraBallot, configureAuraPoll, configureImperialAuraPoll } from './aura-votes'
import { allowed, audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { launchMode } from './feudal-v54'
import { accountLegalStatus } from './legal-access'
import { economyTest } from './economy-ledger'
import { chamberPolls, member, memberSql, settlePolitics, uuid } from './politics'

export const imperialOffices = {
  chancelier: { title: 'Chancelier impérial', articles: '36', confirmation: true },
  argentier: { title: 'Grand Argentier', articles: '37', confirmation: true },
  marechal: { title: 'Maréchal impérial', articles: '20 et 38', confirmation: false },
  heraut: { title: 'Grand Héraut', articles: '20 et 38', confirmation: false },
  passages: { title: 'Gardien des Passages', articles: '20 et 38', confirmation: false },
} as const

export const governmentPath = '/institutions/gouvernement'
type Office = keyof typeof imperialOffices
type Appointment = {
  document: string; office: Office; nominee: string; nominee_account: string; sovereign: string;
  state: string; author: string; decision: string; version: number
}

export async function imperialRecipe(db: Db) {
  return process.env.OUTRECIEL_GOUVERNEMENT_RECETTE === '1' && await economyTest(db)
}

export async function hasImperialOffice(db: Db, actor: Actor, office: Office) {
  if (!await imperialRecipe(db)) return false
  const holder = await member(db, actor.id)
  return Boolean(holder && await one(db, `SELECT 1 FROM imperial_appointments
    WHERE office=$1 AND nominee=$2 AND nominee_account=$3 AND state='en fonction'`, [office,holder.person,actor.id]))
}

function requireAppointment(condition: unknown, detail: string): asserts condition {
  requireThat(condition,'nomination',detail)
}

async function changeAppointment(db: Db, actor: Actor, id: string, state: string, decision: string, reason: string) {
  await db.query('UPDATE imperial_appointments SET state=$2,ended_at=now(),end_reason=$3 WHERE document=$1', [id,state,reason])
  await db.query('UPDATE political_texts SET state=$2,decision_at=now() WHERE id=$1', [id,decision])
  await audit(db,actor.id,'imperium.' + state,id,reason)
}

// The Régie acts under its own account, never by borrowing a player's identity.
// The historical sovereign may act through the Régie before public opening.
export async function administrativeSovereign(db:Db) {
  const active=await rows<{person:string;name:string;account:string}>(db,`SELECT m.person,m.name,m.account FROM mandates x
    JOIN (${memberSql}) m ON m.account=x.account
    WHERE x.role='souverain' AND x.scope=''
      AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=m.person)`)
  if(active.length===1)return active[0]
  if(active.length>1 || await launchMode(db)==='public')return
  // A stale or contested mandate is not silently replaced by the historical monarch.
  if(await one(db,"SELECT 1 FROM mandates WHERE role='souverain' AND scope=''"))return
  return one<{person:string;name:string;account:string|null}>(db,`SELECT p.id person,p.sheet->>'nom' name,p.account
    FROM dynasty_roles d JOIN dynasty_batches b ON b.version=d.version JOIN people p ON p.id=d.person
    WHERE d.ref='AE1' AND b.approved_at IS NOT NULL AND d.draft->>'vie'='vivant'
      AND p.state IN ('historique','distribution','actif')
      AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions death WHERE death.person=p.id)`)
}

export async function imperialAppointmentAction(db: Db, actor: Actor, f: Fields, asRegie=false) {
  requireAppointment(await imperialRecipe(db),'Le Gouvernement impérial est fermé.')
  const operation = field(f,'operation',40)
  if(asRegie) {
    await permit(db,actor,'régie')
    requireAppointment(['nommer','installer','retirer','ouvrir','clore'].includes(operation),'Cette action de Régie ne peut pas se substituer au consentement ou au vote d’un joueur.')
  }
  const id = field(f,'document',36)
  requireAppointment(uuid(id),'Référence de nomination invalide.')
  await settlePolitics(db)
  if(asRegie && operation==='clore') {
    const dossier=await one<Appointment>(db,`SELECT n.*,t.author,t.state AS decision,t.version
      FROM imperial_appointments n JOIN political_texts t ON t.id=n.document
      WHERE document=$1 FOR UPDATE OF n,t`,[id])
    requireAppointment(dossier && ['proposée','acceptée','en fonction'].includes(dossier.state),'Aucune charge ou nomination ouverte.')
    requireAppointment(dossier.decision!=='vote','Le scrutin est ouvert : attendez sa clôture pour préserver les mises d’Aura.')
    requireAppointment(f.confirmer==='oui','Confirmez cette décision administrative.')
    const reason=field(f,'motif',1000)
    if(dossier.state==='en fonction' && dossier.office==='chancelier')
      await db.query("DELETE FROM mandates WHERE role='chancelier' AND scope='' AND account=$1",[dossier.nominee_account])
    const active=dossier.state==='en fonction'
    await changeAppointment(db,actor,id,active?'terminée':'retirée',active?'publié':'retiré',reason)
    await audit(db,actor.id,'régie.imperium.clore',id,reason)
    await notify(db,dossier.nominee_account,'La Régie a clos votre nomination ou votre charge impériale : '+reason)
    return
  }
  const incumbent = asRegie ? await administrativeSovereign(db) : await member(db,actor.id)
  requireAppointment(incumbent,asRegie?'La Couronne doit d’abord être reconnue au registre.':'Un personnage actif est nécessaire.')
  const sovereign = asRegie || await allowed(db,actor,'souverain')
  if (operation === 'nommer' || operation==='installer') {
    requireAppointment(sovereign,'La nomination des ministres relève de l’Empereur.')
    const key = field(f,'office',20)
    requireAppointment(Object.hasOwn(imperialOffices,key),'Cette charge est indisponible.')
    const office = key as Office
    const account = field(f,'titulaire',36)
    requireAppointment(uuid(account) && (asRegie || account !== actor.id),'Choisissez un autre personnage actif.')
    const nominee = await member(db,account)
    requireAppointment(nominee && nominee.person!==incumbent.person,'Choisissez un personnage actif autre que le souverain.')
    if(asRegie)requireAppointment(await accountLegalStatus(db,account)==='admis' &&
      !await one(db,'SELECT 1 FROM aura_death_recognitions WHERE person=$1',[nominee.person]),'Ce personnage doit être disponible et admis.')
    const install=operation==='installer'
    let reason = field(f,'motif',1000)
    if(install) {
      requireAppointment(asRegie && f.confirmer==='oui' && f.accord==='oui','L’installation directe exige l’accord et le serment attestés, ainsi qu’une confirmation explicite de la Régie.')
      const source=field(f,'source',30)
      const reference=field(f,'reference',300)
      requireAppointment(source==='acte' || source==='fondatrice' && await launchMode(db)!=='public',
        'La désignation initiale de Régie est réservée à la phase de lancement.')
      if(source==='acte' && imperialOffices[office].confirmation)
        requireAppointment(f.confirmations==='oui','Attestez la confirmation des deux Chambres sur le même acte.')
      reason=(source==='fondatrice'?'Installation administrative fondatrice (sans scrutin simulé)':'Acte de nomination reconnu hors terminal')+
        ' · Référence : '+reference+' · Accord et serment attestés. '+(source==='acte'&&imperialOffices[office].confirmation?'Double confirmation attestée. ':'')+reason
    }
    const fingerprint = createHash('sha256').update(JSON.stringify([office,incumbent.person,nominee.person,reason])).digest('hex')
    const previous = await one(db,'SELECT author,fingerprint FROM political_texts WHERE id=$1',[id])
    if (previous) {
      requireAppointment(previous.author===actor.id && previous.fingerprint===fingerprint,'Cette référence est déjà utilisée.')
      return
    }
    const occupied = await one(db,`SELECT 1 FROM imperial_appointments WHERE office=$1 AND state IN ('proposée','acceptée','en fonction')`,[office])
    requireAppointment(!occupied,'Cette charge a déjà un titulaire ou une nomination en cours.')
    if (office==='chancelier') requireAppointment(!await one(db,
      "SELECT 1 FROM mandates WHERE role='chancelier' AND scope='' AND account<>$1",[account]),
      'Un mandat de chancellerie existant doit prendre fin avant une nouvelle nomination.')
    const counter = await one(db,`SELECT coalesce(max(t.version),0)+1 AS version FROM imperial_appointments a
      JOIN political_texts t ON t.id=a.document WHERE a.office=$1`,[office])
    await db.query(`INSERT INTO political_texts(id,kind,author,title,body,version,fingerprint,state)
      VALUES($1,'nomination',$2,$3,$4,$5,$6,$7)`,[id,actor.id,imperialOffices[office].title,reason,counter!.version,fingerprint,install?'publié':'contrôle'])
    await db.query(`INSERT INTO imperial_appointments(document,office,nominee,nominee_account,sovereign,state,accepted_at,started_at)
      VALUES($1,$2,$3,$4,$5,$6,CASE WHEN $7 THEN now() END,CASE WHEN $7 THEN now() END)`,
      [id,office,nominee.person,account,incumbent.person,install?'en fonction':'proposée',install])
    if(install) {
      await db.query('UPDATE political_texts SET decision_at=now() WHERE id=$1',[id])
      if(office==='chancelier')await db.query("INSERT INTO mandates(account,role) VALUES($1,'chancelier') ON CONFLICT DO NOTHING",[account])
    }
    await notify(db,account,install?'Votre nomination impériale est enregistrée : '+imperialOffices[office].title+'.':'Une nomination impériale attend votre réponse dans le registre des grandes charges.')
    await audit(db,actor.id,install?'régie.imperium.installer':asRegie?'régie.imperium.nommer':'imperium.nomination',id,install?reason:'')
    return
  }

  const dossier = await one<Appointment>(db,`SELECT n.*,t.author,t.state AS decision,t.version
    FROM imperial_appointments n JOIN political_texts t ON t.id=n.document
    WHERE document=$1 FOR UPDATE OF n,t`,[id])
  requireAppointment(dossier,'Nomination indisponible.')
  const own = dossier.nominee===incumbent.person && dossier.nominee_account===actor.id
  const author = sovereign && (asRegie || dossier.author===actor.id) && dossier.sovereign===incumbent.person
  const confirmation = imperialOffices[dossier.office].confirmation

  if (operation==='accepter') {
    requireAppointment(own && dossier.state==='proposée' && f.serment==='oui','Le personnage désigné doit accepter et prêter serment.')
    await db.query("UPDATE imperial_appointments SET state='acceptée',accepted_at=now() WHERE document=$1",[id])
  } else if (operation==='refuser') {
    requireAppointment(own && dossier.state==='proposée','Seul le personnage désigné peut refuser cette nomination.')
    return changeAppointment(db,actor,id,'refusée','retiré','Nomination refusée avant la prise de charge.')
  } else if (operation==='retirer') {
    requireAppointment(author && ['proposée','acceptée'].includes(dossier.state) && dossier.decision==='contrôle',
      'Seul l’auteur de la nomination peut la retirer avant les scrutins.')
    return changeAppointment(db,actor,id,'retirée','retiré',field(f,'motif',1000))
  } else if (operation==='ouvrir') {
    requireAppointment(author && confirmation && dossier.state==='acceptée' && dossier.decision==='contrôle',
      'L’Empereur peut soumettre aux Chambres une nomination acceptée et non encore examinée.')
    requireAppointment(await auraEnabled(db),'Les deux Chambres ne peuvent confirmer la nomination qu’après l’ouverture des scrutins à l’Aura.')
    const nominee = await member(db,dossier.nominee_account)
    requireAppointment(nominee?.person===dossier.nominee,'Le personnage nommé doit être actif.')
    await db.query("UPDATE political_texts SET state='vote' WHERE id=$1",[id])
    for (const poll of await chamberPolls(db,id,1)) {
      if(asRegie)await configureAuraPoll(db,actor,poll,APPROVED_COUNCIL_AURA_RULES)
      else await configureImperialAuraPoll(db,actor,poll)
    }
  } else if (operation==='voter') {
    requireAppointment(dossier.state==='acceptée' && dossier.decision==='vote','Cette nomination ne reçoit pas de vote.')
    const poll=field(f,'scrutin',36), reference=field(f,'mise_ref',36), choice=field(f,'choix',12)
    requireAppointment(uuid(poll) && (choice==='pour'||choice==='contre'||choice==='abstention'),'Bulletin indisponible.')
    await commitAuraBallot(db,actor,poll,id,choice,choice==='abstention' && !f.mise ? 0 : Number(f.mise),reference)
    return
  } else if (operation==='prendre-charge') {
    requireAppointment(own && dossier.state==='acceptée' && (confirmation ? dossier.decision==='ratifié' : dossier.decision==='contrôle'),
      'L’acceptation et les confirmations requises doivent être acquises.')
    if (dossier.office==='chancelier') {
      requireAppointment(!await one(db,"SELECT 1 FROM mandates WHERE role='chancelier' AND scope='' AND account<>$1",[actor.id]),
        'La chancellerie est déjà occupée.')
      await db.query("INSERT INTO mandates(account,role) VALUES($1,'chancelier') ON CONFLICT DO NOTHING",[actor.id])
    }
    await db.query("UPDATE imperial_appointments SET state='en fonction',started_at=now() WHERE document=$1",[id])
    await db.query("UPDATE political_texts SET state='publié',decision_at=now() WHERE id=$1",[id])
  } else if (operation==='demissionner') {
    requireAppointment(own && dossier.state==='en fonction','Seul le titulaire en fonction peut démissionner.')
    const reason=field(f,'motif',1000)
    if (dossier.office==='chancelier') await db.query("DELETE FROM mandates WHERE role='chancelier' AND scope='' AND account=$1",[actor.id])
    return changeAppointment(db,actor,id,'terminée','publié',reason)
  } else requireAppointment(false,'Opération de nomination inconnue.')

  await audit(db,actor.id,(asRegie?'régie.':'')+'imperium.' + operation,id)
}
