import {earlyDraft} from './early-draft'
import {circles} from './activation'
import { houseLeader, launchEnabled, localMandates, refreshFeudalRanks } from './feudal-v54'
import { fictionalYear } from './genealogy'
import { identityChanges } from './identity'
import { declareStatus, latestDeclaration, rejectDirectGrant } from './nobility'
import { startingJobs, catalogue } from './catalogue'
import { grantOpenActivityPoints } from './individual-pa'
import { auraEnabled, awardInitialAura } from './aura'
import { grantFoundingTestPlayer } from './founding-test-grants'
import {
  audit,
  field,
  notify,
  one,
  permit,
  requireThat,
  version,
  type Actor,
  type Db,
  type Fields,
} from './db'
import { house, publicStates, recalc, seat } from './recruit'

export const getPerson = (db: Db, id: string) =>
  one(db, 'SELECT *,public_rp_identity(sheet) public_identity FROM people WHERE account=$1', [id])
export const banRoles = [
  'Fantassin',
  'Éclaireur',
  'Officier',
  'Secouriste de campagne',
  'Estafette',
  'Champion',
  'Non-combattant',
]
export {circles} from './activation'
// Les anciennes fiches conservent leur valeur de diffusion dans le registre.
export const circleLabel = (value: string) => value === 'Public RP' ? 'Public' : value
export const beliefs = [
  'Naëra',
  'Éren',
  'Ilyr',
  'Traditions ancestrales',
  'Autre',
  'Aucune',
  'Indéterminée',
]
export async function activate(db: Db, account: string, houseId: string, source: string) {
  const p = await getPerson(db, account)
  if (p?.state === 'actif' && p.house === houseId) return
  requireThat(
    await one(db, 'SELECT 1 FROM accounts WHERE id=$1 AND verified AND NOT suspended', [account]),
    'compte_indisponible',
    'L’activation nécessite un compte vérifié et disponible.',
  )
  const s = await seat(db, account)
  const played=Boolean(p?.state==='actif'&&!p.house&&p.active_at&&s?.state==='préparatoire'&&s.house===houseId&&await launchEnabled(db))
  requireThat(
    p && (played||p.state === 'approuvé' && p?.house === houseId) && s?.house === houseId && publicStates.includes((await house(db,houseId)).state),
    'fiche_attendue',
    'La place et la fiche approuvée sont nécessaires.',
  )
  await db.query("UPDATE seats SET state='actif' WHERE account=$1", [account])
  const job=played?catalogue.jobs.find(j=>j.id===p.profession):await activatePersonal(db,p,account,source)
  if(played)await db.query('UPDATE people SET house=$2,seeking_house=false,revision=revision+1 WHERE id=$1',[p.id,houseId])
  else await grantFoundingTestPlayer(db,account)
  if(await launchEnabled(db)) {
    if(s.proposed_mandate && (localMandates as readonly string[]).includes(s.proposed_mandate) &&
      s.proposed_issuer && await houseLeader(db,{id:s.proposed_issuer,elevated:false},houseId)) {
      const accepted=await one(db,'SELECT proposed_job FROM invitations WHERE used_by=$1 AND house=$2 AND issuer=$3 AND proposed_mandate=$4 ORDER BY expires DESC LIMIT 1',[account,houseId,s.proposed_issuer,s.proposed_mandate])
      if(accepted&&(!accepted.proposed_job||accepted.proposed_job===job?.id))
        await db.query('INSERT INTO mandates(account,role,scope) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[account,s.proposed_mandate,houseId])
    }
    await db.query('UPDATE seats SET proposed_mandate=NULL,proposed_issuer=NULL WHERE account=$1',[account])
    await refreshFeudalRanks(db,account)
  }
  await notify(db, account, played?'Votre Maison est reconnue ! Votre personnage conserve son identité, ses compétences et son patrimoine.':await auraEnabled(db)
    ? 'Votre personnage est actif. Votre Nexus est ouvert.'
    : 'Votre personnage est actif. Votre terminal est ouvert.')
}

async function activatePersonal(db:Db,p:Record<string,any>,account:string,source:string) {
  const job = (p.state==='approuvé'?catalogue.jobs:startingJobs).find(j=>j.id===p.sheet.métier)
  requireThat(
    job && job.options.includes(p.sheet.complément),
    'métier',
    'Cette compétence complémentaire ne correspond pas au métier choisi.',
  )
  await db.query(
    "UPDATE people SET state='actif',profession=$2,skills=$3,rules=(SELECT reference_rules FROM campaign),active_at=now(),revision=revision+1 WHERE id=$1",
    [p.id, job.id, [...job.initial, p.sheet.complément]],
  )
  await db.query(
    `INSERT INTO grants(kind,beneficiary,goods,source) VALUES('personnage',$1,$2,$3) ON CONFLICT(kind,beneficiary) DO NOTHING`,
    [p.id, { crédits: 3, 'sceaux rouges': 3, prestige: 3 }, source],
  )
  await grantOpenActivityPoints(db, p.id)
  await awardInitialAura(db, p.id)
  return job
}

function updateChronology(sheet: Record<string, string>, f: Fields) {
  for (const key of ['naissance', 'décès'] as const) {
    if (key in f) {
      const value = fictionalYear(f[key])
      sheet[key] = value === null ? '' : String(value)
    }
  }
  if ('vie' in f) {
    requireThat(
      ['', 'vivant', 'décédé'].includes(f.vie || ''),
      'statut_vie',
      'Indiquez si votre personnage est vivant ou décédé.',
    )
    sheet.vie = f.vie || ''
  }
  const birth = fictionalYear(sheet.naissance)
  const death = fictionalYear(sheet.décès)
  requireThat(birth === null || death === null || birth <= death, 'chronologie', 'Le décès précède la naissance.')
  requireThat(
    !(death !== null && sheet.vie === 'vivant'),
    'chronologie',
    'Un personnage déclaré vivant ne peut avoir une année de décès.',
  )
  if (death !== null && !sheet.vie) sheet.vie = 'décédé'
}
export async function saveSheet(db: Db, a: Actor, f: Fields) {
  await one(db,"SELECT id FROM accounts WHERE id=$1 FOR UPDATE",[a.id])
  const s = await seat(db, a.id),
    p = await one(db, "SELECT * FROM people WHERE account=$1 FOR UPDATE", [a.id]) ?? (!s ? await earlyDraft(db,a.id,true) : undefined)
  requireThat(
    p && (s || p.early || (p.state==='actif' && !p.house && await launchEnabled(db))) && p.revision === version(f),
    'revision_obsolète',
    'Rechargez votre fiche pour reprendre sa dernière version.',
  )
  rejectDirectGrant(f)
  const modern=await launchEnabled(db)
  const canonical=modern && await one(db,'SELECT 1 FROM dynasty_roles d JOIN dynasty_batches b ON b.version=d.version AND b.approved_at IS NOT NULL WHERE d.person=$1',[p.id])
  function protectCanonical(sheet:Record<string,string>) {
    if(canonical) for(const key of ['nom','naissance','décès','vie'])
      requireThat(String(sheet[key]??'')===String(p!.sheet[key]??''),'canon','L’identité et la chronologie du personnage sont canoniques.')
  }
  const identity = identityChanges(p.sheet, f)
  const publish = f.choix === 'soumettre'
  if (p.state === 'actif') {
    const revised = { ...p.sheet, ...identity }
    if ('nom' in f) revised.nom = field(f, 'nom', 80)
    updateChronology(revised, f)
    if ('présentation' in f) revised.présentation = field(f, 'présentation', 1400, false)
    if (f.portrait && ['duc', 'chevalier', 'emissaires', ''].includes(f.portrait))
      revised.portrait = f.portrait
    protectCanonical(revised)
    const saved = await db.query('UPDATE people SET sheet=$2,published=$3,revision=revision+1 WHERE id=$1 AND revision=$4', [
      p.id,
      revised,
      f.modifierPublication === 'oui' || 'publication' in f ? f.publication === 'oui' : p.published,
      p.revision,
    ])
    requireThat(saved.rowCount === 1, 'revision_obsolète', 'Votre fiche a changé. Rechargez-la avant de réessayer.')
    if(s?.state==='préparatoire')await recalc(db,s.house)
    await audit(db, a.id, 'fiche.présentation', p.id)
    return
  }
  if(p.early)requireThat(!f.situation && (publish ? modern : ['autosave','enregistrer','suivant'].includes(f.choix)),'place','Cette validation indépendante n’est pas disponible dans cette campagne.')
  requireThat(s || p.early,'place','Votre place dans une Maison doit être confirmée.')
  requireThat(
    ['brouillon', 'correction', 'refusé'].includes(p.state),
    'fiche_verrouillée',
    'Cette version est en cours d’examen.',
  )
  if (f.choix==='autosave') {
    requireThat(!f.situation,'declaration','Confirmez votre déclaration séparément.')
  }
  if (!p.early && f.situation) await declareStatus(db, a, p.id, f)
  else if (!p.early && publish && !(await latestDeclaration(db, p.id)))
    await declareStatus(db, a, p.id, { situation: 'RETINUE' })
  const sheet: Record<string, string> = { ...p.sheet, ...identity }
  updateChronology(sheet, f)
  const limits: Record<string, number> = {
    nom: 80,
    origine: 120,
    présentation: 1400,
    croyance: 100,
    histoire: 3500,
    ambition: 1200,
    prétention: 1000,
    métier: 60,
    complément: 60,
    ban: 120,
    portrait: 120,
  }
  for (let i = 1; i <= 3; i++) {
    limits['rumeur' + i] = 600
    limits['cercle' + i] = 40
  }
  for (const [key, max] of Object.entries(limits))
    if (key in f) sheet[key] = field(f, key, max, false)
  protectCanonical(sheet)
  requireThat(
    !sheet.ban || banRoles.includes(sheet.ban),
    'fonction_de_ban',
    'Choisissez une fonction de ban du Livre des Règles.',
  )
  if (publish) {
    requireThat(
      sheet.nom && sheet.origine && sheet.présentation && sheet.histoire && sheet.ambition,
      'fiche_incomplète',
      'Complétez l’identité, l’origine, la présentation, l’histoire et l’ambition.',
    )
    const j = startingJobs.find((j) => j.id === sheet.métier)
    requireThat(
      j && j.options.includes(sheet.complément),
      'compétence',
      'Choisissez un métier et l’une de ses trois compétences complémentaires.',
    )
    for (let i = 1; i <= 3; i++)
      requireThat(
        sheet['rumeur' + i] && circles.includes(sheet['cercle' + i]),
        'rumeurs',
        'Renseignez les trois rumeurs et leurs destinataires.',
      )
  }
  if (sheet.portrait && !['duc', 'chevalier', 'emissaires'].includes(sheet.portrait)) {
    requireThat(
      /^[a-f0-9-]{36}$/.test(sheet.portrait) &&
        (await one(db, 'SELECT 1 FROM media WHERE id=$1 AND owner=$2', [sheet.portrait, a.id])),
      'portrait',
      'Choisissez un portrait autorisé.',
    )
  }
  if(p.early){
    if(publish){
      const person=await one(db,`INSERT INTO people(account,sheet,state,revision,published,seeking_house)
        VALUES($1,$2,'approuvé',$3,$4,$5) RETURNING *`,[a.id,sheet,p.revision+1,f.publication==='oui',Boolean(p.seeking)])
      requireThat(person,'personnage','Création impossible.')
      await db.query("INSERT INTO sheet_versions(person,revision,sheet,state) VALUES($1,$2,$3,'approuvé')",[person.id,person.revision,sheet])
      await activatePersonal(db,person,a.id,person.id)
      await db.query('DELETE FROM player_drafts WHERE account=$1',[a.id])
      await audit(db,a.id,'fiche.sans-maison',person.id)
      await notify(db,a.id,'Votre personnage est actif, Sans Maison. Votre aventure commence !')
      return
    }
    await db.query(`INSERT INTO player_drafts(account,sheet,revision) VALUES($1,$2,2)
      ON CONFLICT(account) DO UPDATE SET sheet=excluded.sheet,revision=player_drafts.revision+1`,[a.id,sheet])
    return
  }
  await db.query(
    'UPDATE people SET sheet=$2,state=$3,revision=revision+1,published=CASE WHEN $4 THEN $5 ELSE published END WHERE id=$1',
    [p.id, sheet, publish ? 'soumis' : 'brouillon', publish, f.publication === 'oui'],
  )
  if (publish) {
    const declaration = await latestDeclaration(db, p.id)
    await db.query(
      "INSERT INTO sheet_versions(person,revision,sheet,state) VALUES($1,$2,$3,'soumis')",
      [
        p.id,
        p.revision + 1,
        { ...sheet, déclarationRevision: declaration?.revision, référentiel: 'V0.5' },
      ],
    )
  }
  if(!publish) await audit(db,a.id,'fiche.brouillon',p.id)
  requireThat(s,'place','Votre place doit être confirmée.')
  await recalc(db, s.house)
  if (publish) {
    await audit(db, a.id, 'fiche.soumettre', p.id)
    if(modern) {
      await db.query("UPDATE people SET state='approuvé',revision=revision+1 WHERE id=$1",[p.id])
      await db.query("UPDATE sheet_versions SET state='approuvé' WHERE person=$1 AND revision=$2",[p.id,p.revision+1])
      await audit(db,a.id,'v54.fiche-auto',p.id)
      const h=await house(db,s.house)
      if(publicStates.includes(h.state)) await activate(db,a.id,h.id,p.id)
      else await notify(db,a.id,'Votre fiche est validée. Votre personnage sera activé à la reconnaissance de la Maison.')
    }
  }
}
export async function reviewSheet(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  const p = await one(db, 'SELECT * FROM people WHERE id=$1', [f.id])
  requireThat(
    p && p.state === 'soumis' && p.revision === version(f),
    'revision_obsolète',
    'Cette version a déjà été traitée ou modifiée.',
  )
  requireThat(
    ['approuvé', 'correction', 'refusé'].includes(f.choix),
    'décision',
    'Choisissez une décision.',
  )
  const reason = field(f, 'motif', 1000, f.choix !== 'approuvé')
  await db.query('UPDATE people SET state=$2,review=$3,revision=revision+1 WHERE id=$1', [
    p.id,
    f.choix,
    reason,
  ])
  const h = await house(db, p.house)
  if (f.choix === 'approuvé' && publicStates.includes(h.state))
    await activate(db, p.account, h.id, p.id)
  else await recalc(db, h.id)
  await notify(db, p.account, `Examen de votre fiche · ${f.choix}. ${reason}`)
  await audit(db, a.id, 'fiche.' + f.choix, p.id, reason)
}

export async function resumePendingSheet(db:Db,a:Actor) {
  requireThat(await launchEnabled(db),'campagne','Le parcours automatique est fermé.')
  const p=await getPerson(db,a.id)
  requireThat(p?.state==='soumis','fiche','Aucune fiche en attente.')
  // Reuse all normal server-side checks; the transaction rolls back on any failure.
  await db.query("UPDATE people SET state='brouillon' WHERE id=$1",[p.id])
  await saveSheet(db,a,{revision:String(p.revision),choix:'soumettre',publication:p.published?'oui':''})
}
