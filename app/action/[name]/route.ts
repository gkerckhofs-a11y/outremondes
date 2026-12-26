import { sendReviewExample, reviewPath } from '../../../lib/review-mail'
import {inboxAction} from '../../../lib/nexus-inbox'
import {after} from 'next/server'
import {recruitmentTick} from '../../../lib/recruitment-mail'
import {earlyDraft} from '../../../lib/early-draft'
import {availability,proposeSeat} from '../../../lib/recruit'
import {markNexusVisit} from '../../../lib/nexus-return'
import {addressLetter} from '../../../lib/institution-life'
import {confirmation} from '../../../lib/activation'
import { registerAction } from '../../../lib/institution-register'
import { storyAction } from '../../../lib/destinees'
import { honoursAction } from '../../../lib/honours'
import { guardCaptivity } from '../../../lib/ransoms'
import { markGuide } from '../../../lib/player-guide'
import { houseAdminAction, launchAction } from '../../../lib/house-admin-v54'
import { registeredAccountAction } from '../../../lib/registered-accounts'
import { imperialRegieAction, imperialRegiePath } from '../../../lib/imperial-regie'
import { resumePendingSheet } from '../../../lib/characters'
import { frontierAction } from '../../../lib/frontier-groups'
import { characterContext, characterHref } from '../../../lib/character-routes'
import { oracleBudgetPath } from '../../../lib/oracle-budget'
import { revelationAction, sendOracleMissive } from '../../../lib/oracle-revelations'
import { completeOracleGeneration, oracleAction, oracleBudgetAction, type OracleGeneration } from '../../../lib/oracle-recipe'
import { lineageResearch, registerLineageTrail } from '../../../lib/lineage-research'
import { qualifyMajorAchievement } from '../../../lib/major-achievements'
import { qualifyMilitaryReward, warRewardPlanAction } from '../../../lib/war-rewards'
import { auraSaleAction } from '../../../lib/aura-sales'
import { nexusAction,nexusBeforeAction,nexusPath,nexusOffice } from '../../../lib/nexus'
import { comptoirAction } from '../../../lib/comptoirs'
import { businessAction } from '../../../lib/comptoirs-business'
import { contractsAction } from '../../../lib/comptoirs-contracts'
import { patrimoineAction } from '../../../lib/comptoirs-patrimoine'
import { exceptionalAction } from '../../../lib/comptoirs-exceptionnels'
import { collectiveAction } from '../../../lib/comptoirs-collective'
import {secretsAction} from '../../../lib/secrets'
import {secretsPath,secretsOfficePath} from '../../../lib/secrets-rules'
import { creationsAction } from '../../../lib/comptoirs-creations'
import { companyFinanceAction } from '../../../lib/comptoirs-financement'
import { disputeAction } from '../../../lib/comptoirs-arbitrages'
import { businessPath } from '../../../lib/comptoirs-business-rules'
import { comptoirPath,comptoirOfficePath } from '../../../lib/comptoirs-rules'
import { warAuraAction } from '../../../lib/war-aura'
import { frontierDefenceAction } from '../../../lib/frontier-defence'
import { registerFrontierCharter } from '../../../lib/frontier-colony'
import { sendPortalContact } from '../../../lib/portal-contact'
import { portalOrigin } from '../../../lib/auth'
import { googleStaffLogin } from '../../../lib/google-staff'
import {castingAction} from '../../../lib/dynasty-casting'
import { canonicalInvitationAction, chooseCanonicalProfession } from '../../../lib/dynasty-assignment'
import { editorialSettings } from '../../../lib/complaintes'
import { auctionAction } from '../../../lib/auctions'
import { configurePremium } from '../../../lib/premium'
import { rumorAction } from '../../../lib/rumors'
import { assistanceAction } from '../../../lib/house-assistance'
import { intelligenceAction } from '../../../lib/war-intelligence'
import { fiscalAction } from '../../../lib/feudal-tax'
import {pilotAction} from '../../../lib/pilot-observation'
import { corsairAction } from '../../../lib/corsairs'
import { formationCommission } from '../../../lib/formation-commissions'
import { workshopAction } from '../../../lib/workshops'
import { healthAction } from '../../../lib/fictional-health'
import { attestPassage } from '../../../lib/marches'
import { navalAction } from '../../../lib/war-orbit'
import {commerce,commercialStaff} from '../../../lib/pass-actions'
import {encounterAction} from '../../../lib/encounter-actions'
import { professionalAction, professionalStaff } from '../../../lib/professional-actions'
import { staffWar, warAction } from '../../../lib/war-command'
import { freightOrder } from '../../../lib/economy-freight'
import { privateDealAction } from '../../../lib/private-deals'
import { marketOrder, supplyOrProject } from '../../../lib/economy-orders'
import { houseActAction } from '../../../lib/house-acts'
import { credentialAction } from '../../../lib/diplomatic-credentials'
import { ceremonyAction } from '../../../lib/ceremony-plans'
import { courtCustomAction } from '../../../lib/court-customs'
import { ceremonialsPath } from '../../../lib/ceremonial-rules'
import { passageNoticeAction, passageOfficePath } from '../../../lib/passage-notices'
import { diplomaticCredentialsPath } from '../../../lib/palace-routes'
import { diplomaticActsPath, houseActsPath } from '../../../lib/palace-routes'
import { staffEconomy } from '../../../lib/economy-cycle'
import { importSixSeals, maxSixSealsBytes, sixSealsAction, sixSealsPath } from '../../../lib/six-seals'
import { foundingTrainingAction } from '../../../lib/founding-training-action'
import { creditLetterAction } from '../../../lib/individual-credit'
import { distributionAction } from '../../../lib/individual-distribution'
import { configureIndividualModule } from '../../../lib/individual-modules'
import { possessionAction } from '../../../lib/possessions'
import { possessionTradeAction } from '../../../lib/possession-trade'
import { possessionQrAction } from '../../../lib/possession-qr'
import { civilTravelAction } from '../../../lib/civil-travel'
import {planetAction} from '../../../lib/planet-life'
import { explorationAction } from '../../../lib/exploration'
import { explorationSiteAction } from '../../../lib/exploration-sites'
import { socialAction } from '../../../lib/social'
import { politicalAction } from '../../../lib/politics'
import { governmentPath, imperialAppointmentAction } from '../../../lib/imperial-appointments'
import { commissionPath, houseCommissionPath, imperialCommissionAction } from '../../../lib/imperial-commissions'
import { imperialDelegationAction } from '../../../lib/imperial-delegations'
import { manageReception, worldEdition } from '../../../lib/reception'
import { NextRequest, NextResponse } from 'next/server'
import {
  attestLegacyLineage,
  proposeHistorical,
  declareStatus,
  reviewDeclaration,
  revokeRecognition,
} from '../../../lib/nobility'
import sharp from 'sharp'
import { askLink, consume, digest, identitySession, login, origin, register, session } from '../../../lib/auth'
import { acceptLegalTerms, accountLegalStatus, legalResume, reviewAccountAge } from '../../../lib/legal-access'
import {
  checkCampaign,
  audit,
  field,
  one,
  player,
  permit,
  pool,
  Refus,
  requireThat,
  safePath,
  transaction,
  type Fields,
} from '../../../lib/db'
import {
  agree,
  directorySettings,
  apply,
  application,
  foundation,
  house,
  invite,
  leave,
  redeem,
} from '../../../lib/recruit'
import { reviewSheet, saveSheet } from '../../../lib/characters'
import { journalAction } from '../../../lib/character-chronicles'
import { chooseWorld } from '../../../lib/reservations'
import { fiefAdmin, homage, recognize, submitHouse } from '../../../lib/founding'
import { publicHelp } from '../../../lib/help'
import {moderateReport,safetyAction} from '../../../lib/content-safety'
import {erasureSubject,requestErasure,erasureAction,erasurePath} from '../../../lib/account-erasure'
import { canonEdit } from '../../../lib/publication'
import { editWork, familyAction, staffAction } from '../../../lib/community'
import { wikiEditorialAction } from '../../../lib/wiki-editorial'
import { deathAction } from '../../../lib/aura-death'
import { rpPlayerAction, rpReview } from '../../../lib/rp-events'
import { rpGrantAction } from '../../../lib/rp-aura'

async function militaryImage(form:FormData){
  try { return await imageBytes(form.get('image'),1600) }
  catch(error) {
    if(error instanceof Refus) throw error
    throw new Refus('image','Image illisible. Choisissez un JPEG, PNG ou WebP de 20 mégapixels maximum.')
  }
}

async function imageBytes(file: FormDataEntryValue | null, edge = 850) {
  requireThat(
    file instanceof File && file.size > 0 && file.size <= 5_000_000,
    'image',
    'Choisissez une image JPEG, PNG ou WebP de 5 Mo maximum.',
  )
  const source = sharp(Buffer.from(await file.arrayBuffer()), {
    limitInputPixels: 20_000_000,
  })
  const meta = await source.metadata()
  requireThat(
    ['jpeg', 'png', 'webp'].includes(meta.format || ''),
    'format',
    'Format d’image non reconnu.',
  )
  return source
    .rotate()
    .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer()
}

export const runtime = 'nodejs'
const authPaths = [
  '/connexion',
  '/inscription',
  '/confirmer-compte',
  '/mot-de-passe-oublie',
  '/nouveau-mot-de-passe',
]
function localReturn(raw: string | undefined) {
  if (raw==='/contact' || authPaths.includes(raw || '')) return raw!
  return safePath(raw)
}
function withCharacterOrigin(path: string, referer: string | null, base: string) {
  if (!referer) return path
  try {
    const source = new URL(referer)
    const target = new URL(path, base)
    if (source.origin !== base || target.origin !== base ||
      source.searchParams.get('origine') !== 'personnage' ||
      !characterContext(source.pathname, source.searchParams.get('vue'), 'personnage') ||
      !characterContext(target.pathname, target.searchParams.get('vue'), 'personnage')) return path
    target.searchParams.set('origine', 'personnage')
    return target.pathname + target.search + target.hash
  } catch {
    return path
  }
}
export async function POST(req: NextRequest, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params
  const requestOrigin=req.headers.get('origin')
  const responseOrigin=requestOrigin&&portalOrigin(requestOrigin)?requestOrigin:origin()
  const wantsJson = req.headers.get('accept') === 'application/json'
  let back = '/accueil',
    dest = '/accueil',
    msg = 'Modification enregistrée.',
    newSession = '',
    clear = false,
    secret = '',
    resume = ''
  try {
    requireThat(
      portalOrigin(requestOrigin),
      'origine',
      'Rechargez la page depuis le portail pour envoyer le formulaire.',
    )
    requireThat(
      Number(req.headers.get('content-length') || 0) <= (
        name === 'édition' ? 21_000_000 : name === 'connexion-google' ? 24_000 : name === 'contact' ? 64_000 : 6_000_000
      ),
      'taille',
      'Le fichier est trop volumineux.',
    )
    await checkCampaign()
    const form = await req.formData(),
      f: Fields = {}
    for (const [key, value] of form) if (typeof value === 'string') f[key] = value
    for (const key of ['membres', 'nobles', 'maisons']) if (form.has(key)) f[key] = form.getAll(key).join(',')
    if (['connexion','connexion-google','inscrire'].includes(name) && f.suite) resume = safePath(f.suite)
    back = withCharacterOrigin(localReturn(f.retour), req.headers.get('referer'), responseOrigin)
    dest = back
    switch (name) {
      case 'contact':
        await sendPortalContact(req.headers, f)
        msg='Votre message a été accepté par le serveur de messagerie.'
        break
      case 'aide-publique':
        await publicHelp(f)
        dest = ['/aide?vue=donnees','/aide?vue=signalement'].includes(back) ? back : '/aide'
        msg = 'Votre demande a été enregistrée. Consultez votre messagerie pour la suivre.'
        break
      case 'inscrire':
        await register(f)
        dest = '/confirmer-compte'
        msg = 'Consultez votre messagerie pour confirmer votre adresse.'
        break
      case 'renvoyer':
      case 'récupérer':
        await askLink(f, name === 'renvoyer' ? 'verification' : 'reset')
        msg = 'Si votre compte correspond, vous recevrez un lien dans votre messagerie.'
        break
      case 'confirmer':
      case 'réinitialiser': {
        const next = await consume(f, name === 'confirmer' ? 'verification' : 'reset')
        dest = '/connexion?suite=' + encodeURIComponent(safePath(next))
        msg =
          name === 'confirmer'
            ? 'Adresse confirmée. Vous pouvez vous connecter.'
            : 'Votre mot de passe a été modifié.'
        break
      }
      case 'connexion': {
        const s = await login(f)
        newSession = s.raw
        dest = s.dest
        msg = 'Connexion établie.'
        break
      }
      case 'connexion-google': {
        const s = await googleStaffLogin(f)
        newSession = s.raw
        dest = s.dest
        msg = 'Connexion établie.'
        break
      }
      case 'déconnexion':
        await pool().query('DELETE FROM sessions WHERE digest=$1', [
          digest(req.cookies.get('om_session')?.value || ''),
        ])
        clear = true
        dest = '/'
        msg = 'Vous êtes déconnecté.'
        break
      case 'conditions-v51': {
        const raw = req.cookies.get('om_session')?.value
        const account = await identitySession(raw)
        requireThat(account, 'session', 'Connectez-vous pour continuer.')
        await transaction(async db => {
          await player(db, account)
          requireThat(await one(db,'SELECT 1 FROM sessions WHERE digest=$1 AND account=$2 AND expires>now()',
            [digest(raw!),account.id]),'session','Votre session a expiré.')
          await acceptLegalTerms(db,account.id,f,'reprise')
        })
        dest=legalResume(f.suite || '')
        msg='Votre acceptation a été enregistrée.'
        break
      }
      default: {
        const a = await session(req.cookies.get('om_session')?.value)
        requireThat(a, 'session', 'Connectez-vous pour continuer.')
        let generation:OracleGeneration|undefined
        await transaction(async (db) => {
          await player(db, a)
          requireThat(await accountLegalStatus(db,a.id)==='admis','conditions','Consultez les conditions en vigueur avant de reprendre le jeu.')
          // Recheck revocation after entering the transaction, including a session revoked by password recovery.
          requireThat(
            await one(
              db,
              'SELECT 1 FROM sessions WHERE digest=$1 AND account=$2 AND expires>now()',
              [digest(req.cookies.get('om_session')!.value), a.id],
            ),
            'session',
            'Votre session a expiré.',
          )
          if(!safetyAction(name,f.operation)){
            await guardCaptivity(db,a,name,f)
            await nexusBeforeAction(db,a,name)
          }
          switch (name) {
            case 'revue-courrier':
              await sendReviewExample(db,a)
              dest=reviewPath
              msg='Courriel fictif généré.'
              break
            case 'secrets-v61': {
              if(f.operation==='importer'){
                await permit(db,a,'régie')
                const archive=form.get('archive')
                if(archive && typeof archive!=='string' && archive.size>0){
                  requireThat(archive.size<=500000&&!f.dossier?.trim(),'secrets-import','Choisissez un seul dossier, de 500 Ko maximum.')
                  f.dossier=await archive.text()
                }
              }
              msg=await secretsAction(db,a,f); dest=back.startsWith(secretsOfficePath)?back:back.startsWith(secretsPath)?back:secretsPath; break
            }
            case 'comptoirs-creations': await creationsAction(db,a,f); dest=back.startsWith('/regie/comptoirs-creations')?back:back.startsWith(businessPath)?back:businessPath+'?vue=creations'; break
            case 'comptoirs-litiges': await disputeAction(db,a,f); dest=back.startsWith('/regie/comptoirs-litiges')?'/regie/comptoirs-litiges':businessPath+'?vue=litiges'; break
            case 'comptoirs-financement': await companyFinanceAction(db,a,f); dest=businessPath+'?vue=financement-collectif'; break
            case 'comptoirs-collectif': await collectiveAction(db,a,f); dest=back.startsWith(businessPath)?back:businessPath+'?vue=collectif'; break
            case 'comptoirs-affaires': await businessAction(db,a,f); dest=back.startsWith(businessPath)?back:businessPath; break
            case 'comptoirs-exceptionnels': await exceptionalAction(db,a,f); dest=back.startsWith(comptoirOfficePath)?back:comptoirPath; break
            case 'comptoirs-patrimoine': await patrimoineAction(db,a,f); dest=back.startsWith('/regie/comptoirs-affaires')?back:back.startsWith(businessPath)?back:businessPath+'?vue=patrimoine'; break
            case 'comptoirs-contrats': await contractsAction(db,a,f); dest=back.startsWith(businessPath)?back:businessPath; break
            case 'comptoirs-v60': await comptoirAction(db,a,f); dest=back.startsWith(comptoirOfficePath)?back:back.startsWith(comptoirPath)||back.startsWith(nexusPath)?back:comptoirPath; break
            case 'precepteur': await markGuide(db,a,f); dest=f.repere==='bienvenue-v1'?'/jeu#mon-nexus':back.startsWith('/jeu?vue=guide')?'/jeu?vue=guide#precepteur':'/jeu#precepteur'; msg='Progression enregistrée.'; break
            case 'nexus-v1': await nexusAction(db,a,f); dest=back.startsWith(nexusOffice)?nexusOffice:back.startsWith(nexusPath)?back:nexusPath; break
            case 'institution':
              dest=await registerAction(db,a,f)
              msg=f.choix==='postuler'?'Candidature déposée.':f.choix==='retirer-demande'?'Candidature retirée.':f.choix==='publier'?'Texte publié dans les archives.':'Registre mis à jour.'
              break
            case 'destinees': {
              const file=form.get('image')
              const image=file instanceof File && file.size && ['preparer','corriger'].includes(f.operation)
                ? (await imageBytes(file,1000)).toString('base64') : undefined
              dest=await storyAction(db,a,f,image)
              if(f.operation==='lire')msg='Indice conservé dans votre carnet de recherches.'
              break
            }
            case 'honneurs': await honoursAction(db,a,f); break
            case 'regie-empereur': await imperialRegieAction(db,a,f); dest=imperialRegiePath+(f.operation.startsWith('commission-')?'#commissariats':f.operation.includes('dignite')?'#dignitaires':'#ministeres'); break
            case 'regie-six-sceaux': {
              await permit(db,a,'régie')
              if(f.operation==='importer') {
                const archive=form.get('archive')
                requireThat(f.confirmer==='oui'&&archive&&typeof archive!=='string'&&archive.size>0&&archive.size<=maxSixSealsBytes,'six-sceaux','Sélectionnez le fichier JSON privé et confirmez son import.')
                const edition=await importSixSeals(db,a,await archive.text())
                dest=sixSealsPath+'?edition='+edition
                msg='Édition privée importée. Aucun dossier n’a été diffusé.'
              } else {
                const result=await sixSealsAction(db,a,f)
                msg=f.operation==='retirer'?'Diffusion retirée. Le dossier reste conservé en Régie.':result.released+' dossier(s) diffusé(s) · '+result.skipped+' à vérifier.'
              }
              break
            }
            case 'regie-v54': await launchAction(db,a,f); break
            case 'maison-v54':
              await houseAdminAction(db,a,f)
              if(f.operation==='mandat')msg='Décision enregistrée. Les mandats du membre sont à jour.'
              if(f.operation==='rappel-activation')msg='Rappel envoyé dans les notifications du joueur.'
              break
            case 'fiche-reprendre-v54':
              await resumePendingSheet(db,a)
              dest='/personnage'
              msg=await confirmation(db,a.id)
              break
            case 'oracle-missive':
              dest = await sendOracleMissive(db,a,f)
              msg = 'Verset transmis par missive.'
              break
            case 'révélation-oracle':
              dest = await revelationAction(db,a,f)
              msg = 'Dossier du Livre des Révélations mis à jour.'
              break
            case 'régie-oracle':
              await oracleBudgetAction(db,a,f)
              dest = oracleBudgetPath
              msg = 'Registre de recette de l’Oracle mis à jour.'
              break
            case 'oracle':
              dest = await oracleAction(db,a,f,task=>{generation=task})
              msg = ''
              break
            case 'recherche-lignages': await lineageResearch(db,a,f); break
            case 'régie-recherche-lignages': await lineageResearch(db,a,f,true); break
            case 'régie-piste-lignages': await registerLineageTrail(db,a,f); break
            case 'régie-majorité':
              await reviewAccountAge(db,a,f)
              break
            case 'aura-vente':
              await auraSaleAction(db,a,f)
              msg = 'Votre décision sur l’offre est enregistrée.'
              break
            case 'journal-personnage': {
              const sent = await journalAction(db, a, f)
              dest = sent || (back.startsWith(characterHref('chroniques','journal')) ? back : characterHref('chroniques','journal') + '#journal')
              msg = sent ? 'Souvenir envoyé par missive privée.' : f.operation === 'supprimer' ? 'Souvenir supprimé.' : 'Souvenir enregistré.'
              break
            }
            case 'aura-deces':
              await deathAction(db,a,f)
              msg = f.operation==='demander' ? 'Votre demande a été transmise à la Régie.' :
                f.operation==='retirer' ? 'Votre demande a été retirée.' : 'La décision motivée a été enregistrée.'
              break
            case 'rendez-vous-rp':
              dest=await rpPlayerAction(db,a,f,async () => {
                const file=form.get('image')
                return file instanceof File && file.size ? imageBytes(file,1200) : null
              })
              if (f.operation==='soumettre') msg='La Régie a reçu votre proposition. Si la rencontre est ouverte à tous, elle figurera au calendrier après validation.'
              break
            case 'régie-rendez-vous':
              dest=await rpReview(db,a,f)
              break
            case 'aura-attribution-régie':
              dest=await rpGrantAction(db,a,f)
              break
            case 'commerce':
              dest=await commerce(db,a,f);break
            case 'suivi-pilote':
              dest=await pilotAction(db,a,f)
              break
            case 'régie-commerce':
              dest=await commercialStaff(db,a,f);break
            case 'social':
              dest=await socialAction(db,a,f)
              break
            case 'profession':
              await professionalAction(db,a,f)
              msg = 'Votre acte professionnel a été enregistré.'
              break
            case 'rencontre':
            case 'régie-rencontre':
              dest=await encounterAction(db,a,f,name==='régie-rencontre')
              break
            case 'régie-confins':
              await frontierAction(db,a,f)
              msg = 'Le dossier des confins a été enregistré.'
              break
            case 'régie-professions':
              await professionalStaff(db,a,f)
              msg = 'Le registre professionnel a été mis à jour.'
              break
            case 'renseignement':
              await intelligenceAction(db,a,f)
              break
            case 'fiscalité':
              await fiscalAction(db, a, f)
              if(f.operation==='mandat')msg='Mandat fiscal mis à jour.'
              break
            case 'assistance':
              await assistanceAction(db,a,f); break
            case 'corsaires':
              await corsairAction(db,a,f); break
            case 'illustration-militaire':
              await formationCommission(db,a,f,()=>militaryImage(form))
              break
            case 'régie-premium': await configurePremium(db,a,f); break
            case 'édition-612': await editorialSettings(db,a,f); break
            case 'enchères': await auctionAction(db,a,f); break
            case 'casting': await castingAction(db,a,f); break
            case 'casting-invitation':
              secret = await canonicalInvitationAction(db,a,f) ?? ''
              if (secret) dest = '/invitation-creee'
              else if(f.operation==='accepter'){
                const assigned=await one(db,'SELECT 1 FROM invitations WHERE id=$1 AND used_by=$2',[f.invitation,a.id])
                dest=assigned?'/jeu':'/accueil'
                msg=assigned?'Ton personnage et ta Maison sont maintenant actifs.':'Ton accord est enregistré. Le casting doit confirmer ton attribution.'
              } else if(f.operation==='attribuer') msg='Le personnage et sa Maison sont maintenant rattachés au compte invité.'
              else if(f.operation==='prevalider') msg='Le personnage sera activé dès l’accord du joueur.'
              break
            case 'canon-premier-metier':
              await chooseCanonicalProfession(db,a,f)
              dest=characterHref('carriere')
              msg='Votre premier métier a été enregistré.'
              break
            case 'rumeurs': await rumorAction(db,a,f); break
            case 'ateliers':
              await workshopAction(db,a,f); break
            case 'santé':
              await healthAction(db,a,f); break
            case 'homologuer-porte':
              await attestPassage(db,a,f)
              msg='La correspondance a été inscrite au registre des Portes.'
              break
            case 'orbite':
              await navalAction(db, a, f)
              msg = "Opération orbitale enregistrée."
              break
            case 'guerre':
              await warAction(db,a,f)
              msg = f.operation === 'officiers' ? 'Les charges ont été enregistrées.' : 'Votre ordre est scellé.'
              break
            case 'aura-ordre':
              await warAuraAction(db,a,f)
              msg = f.operation==='retirer' ? 'Votre part d’Aura a été libérée.' : 'Votre part d’Aura est réservée.'
              break
            case 'prime-militaire':
              await warRewardPlanAction(db,a,f)
              msg = 'La répartition a été signée.'
              break
            case 'régie-prime-réalisation':
              await qualifyMajorAchievement(db,a,f)
              msg = 'La réalisation a été qualifiée et sa prime versée.'
              break
            case 'régie-prime-militaire':
              await qualifyMilitaryReward(db,a,f)
              msg = 'La prime a été qualifiée et les parts éligibles ont été versées.'
              break
            case 'regie-manoeuvres':
              msg=await foundingTrainingAction(db,a,f)
              break
            case 'régie-guerres':
              await staffWar(db,a,f)
              msg = 'Le registre de campagne a été mis à jour.'
              break
            case 'régie-frontière':
              await frontierDefenceAction(db,a,f)
              msg = 'La résistance du monde a été enregistrée.'
              break
            case 'régie-charte-frontière':
              await registerFrontierCharter(db,a,f.monde,f.source)
              msg = 'La charte d’expansion a été enregistrée.'
              break
            case 'cérémonial':
              dest=await ceremonyAction(db,a,f)
              msg='Le dossier de cérémonie a été mis à jour.'
              break
            case 'étiquette':
              await courtCustomAction(db,a,f)
              dest=ceremonialsPath
              msg='Le registre des règles d’étiquette a été mis à jour.'
              break
            case 'créance':
              await credentialAction(db,a,f)
              dest=diplomaticCredentialsPath
              msg='Le registre des lettres de créance a été mis à jour.'
              break
            case 'avis-passage':
              await passageNoticeAction(db,a,f)
              dest=passageOfficePath
              msg='Le registre des traversées a été mis à jour.'
              break
            case 'acte-intendance':
              dest=await houseActAction(db,a,f)==='diplomatie'?diplomaticActsPath:houseActsPath
              msg='Le registre des actes a été mis à jour.'
              break
            case 'économie':
              await supplyOrProject(db, a, f,()=>militaryImage(form))
              msg = f.operation === 'secours' ? 'Le secours a été versé au dépôt.' : f.operation === 'projet' ? 'Projet inscrit pour la clôture du cycle.' : 'Projet retiré.'
              break
            case 'convoi':
              await freightOrder(db, a, f)
              msg = f.operation === 'retirer' ? 'Convoi retiré et crédit libéré.' : 'Convoi inscrit pour la clôture du cycle.'
              break
            case 'contrat-maisons':
              msg=await privateDealAction(db,a,f)
              dest='/jeu/comptoirs#contrats'
              break
            case 'comptoir':
              await marketOrder(db, a, f)
              msg = f.operation === 'ordre-ouvrir' ? 'Ordre publié et crédits réservés.' :
                f.operation === 'ordre-retirer' ? 'Ordre retiré et crédits libérés.' :
                f.operation === 'ordre-servir' ? 'Lot remis au dépôt et vente réglée.' :
                f.operation === 'acheter' ? 'Vente réglée et matières remises au dépôt.' : f.operation === 'offrir' ? 'Offre publiée et lot réservé.' : 'Offre retirée et stock libéré.'
              break
            case 'régie-économie':
              await staffEconomy(db, a, f)
              break
            case 'distribution':
              await distributionAction(db, a, f)
              msg = ['déléguer','révoquer'].includes(f.operation)?'Mandat de redistribution mis à jour.':'Distribution de Maison enregistrée.'
              break
            case 'lettre-credit':
              await creditLetterAction(db, a, f)
              msg = 'Registre des lettres de crédit mis à jour.'
              break
            case 'régie-économie-individuelle':
              await configureIndividualModule(db, a, f)
              msg = 'Réglage enregistré pour le prochain cycle.'
              break
            case 'possession':
              await possessionAction(db, a, f)
              msg = 'Registre des possessions mis à jour.'
              break
            case 'echange-possessions': {
              const status = await possessionTradeAction(db, a, f)
              msg = status === 'acceptée' ? 'Échange réglé.' : 'Offre ' + status + '.'
              break
            }
            case 'possession-qr':
              await possessionQrAction(db, a, f)
              msg = 'Étiquette de consultation mise à jour.'
              break
            case 'vie-locale':
              dest=await planetAction(db,a,f)
              msg='Registre local mis à jour.'
              break
            case 'voyage-civil':
              await civilTravelAction(db, a, f)
              msg = 'Carnet de voyage mis à jour.'
              break
            case 'exploration':
              dest = safePath(await explorationAction(db, a, f))
              msg = 'Carnet d’exploration mis à jour.'
              break
            case 'exploration-site':
              await explorationSiteAction(db, a, f)
              msg = 'Registre des sites mis à jour.'
              break
            case 'délégation-impériale':
              await imperialDelegationAction(db, a, f)
              dest = f.operation==='autoriser-garde' ? '/regie/politique#autorisation-garde' : commissionPath
              break
            case 'commissaire-impérial':
              await imperialCommissionAction(db, a, f)
              dest = f.operation==='demander-réexamen' ? houseCommissionPath : commissionPath
              break
            case 'nomination-impériale':
              await imperialAppointmentAction(db, a, f)
              dest = governmentPath
              break
            case 'politique':
              if(f.institution && f.operation==='message'){
                dest=await addressLetter(db,a,f)
                msg='Missive remise à l’administration de l’institution.'
              }else dest=await politicalAction(db, a, f)
              break
            case 'déclaration-lignage': {
              const p = await one(db, 'SELECT id FROM people WHERE account=$1', [a.id])
              requireThat(p, 'personnage', 'Votre personnage est nécessaire.')
              await declareStatus(db, a, p.id, f)
              break
            }
            case 'examiner-lignage':
              await reviewDeclaration(db, a, f)
              break
            case 'révoquer-noblesse':
              await revokeRecognition(db, a, f)
              break
            case 'sourcer-archive':
              await proposeHistorical(db, a, f)
              break
            case 'attester-lignage':
              await attestLegacyLineage(db, a, f)
              break
            case 'canon':
              await canonEdit(db, a, f)
              break
            case 'annuaire':
              await directorySettings(db, a, f)
              break
            case 'reconfirmer':
              await agree(db, a, f)
              break
            case 'disponibilite':
              await availability(db,a,f)
              msg=f.choix==='oui'?'Votre profil est visible des recruteurs.':'Votre profil a été retiré.'
              break
            case 'proposer-maison':
              await proposeSeat(db,a,f)
              msg='Proposition envoyée. Le joueur dispose de sept jours pour répondre.'
              break
            case 'candidater':
              await apply(db, a, f)
              dest = '/accueil'
              break
            case 'candidature':
              await application(db, a, f)
              if (f.choix === 'confirmer') dest = '/personnage'
              break
            case 'quitter':
              await leave(db, a)
              dest = '/accueil'
              break
            case 'étape-fondation': {
              const h = await house(db, f.maison)
              requireThat(
                h.founder === a.id &&
                  ['projet', 'correction', 'refusé'].includes(h.state) &&
                  ['1', '3', '4'].includes(f.étape),
                'projet',
                'Le projet doit être modifiable.',
              )
              const existing = {
                nom: h.name,
                devise: h.motto,
                présentation: h.description,
                armes: h.arms,
                couleurs: h.colors,
                suzerain: h.overlord,
              }
              const keys =
                f.étape === '3'
                  ? ['nom', 'devise', 'présentation', 'armes', 'couleurs', 'composition']
                  : f.étape === '1'
                    ? ['suzerain']
                    : ['origines', 'branche', 'lignage', 'capitale', 'palais']
              const changes = Object.fromEntries(keys.filter((k) => k in f).map((k) => [k, f[k]]))
              await foundation(db, a, {
                ...existing,
                ...changes,
                étape: f.étape,
                maison: h.id,
                revision: f.revision,
              })
              dest = '/fondation/' + h.id + '?etape=' + (Number(f.étape) + 1)
              break
            }
            case 'monde-fondateur':
              await chooseWorld(db, a, f)
              dest =
                '/fondation/' +
                f.maison +
                '?etape=' +
                (['réserver', 'protégé'].includes(f.choix) ? 3 : 2)
              break
            case 'fondation':
              dest =
                '/fondation/' + (await foundation(db, a, { suzerain: f.suzerain })) + '?etape=2'
              break
            case 'inviter':
              secret = await invite(db, a, f)
              if (secret) dest = '/invitation-creee'
              break
            case 'rejoindre':
              await redeem(db, a, f)
              dest = '/accueil'
              break
            case 'hommage':
              await homage(db, a, f)
              break
            case 'soumettre-maison':
              await submitHouse(db, a, f)
              break
            case 'reconnaître':
              await recognize(db, a, f)
              break
            case 'fief':
              await fiefAdmin(db, a, f)
              break
            case 'fiche':
              await saveSheet(db, a, f)
              if(f.choix==='soumettre'){
                dest=await one(db,'SELECT 1 FROM independent_players WHERE account=$1',[a.id])?'/jeu':'/personnage'
                msg=await confirmation(db,a.id)
                break
              }
              if(f.étape)msg='Brouillon enregistré. Vous pourrez reprendre cette fiche à tout moment.'
              dest = f.étape ?
                '/personnage?etape=' + Math.max(1, Math.min(4, (Number(f.étape) || 1) + (f.choix === 'suivant' ? 1 : 0))) :
                back.startsWith('/personnage?etape=') ? back : characterHref('identite','modifier')
              break
            case 'examiner':
              await reviewSheet(db, a, f)
              break
            case 'famille':
              await familyAction(db, a, f)
              break
            case 'édition': {
              const images = Array.from(form.entries()).flatMap(([key,file]) => {
                if (typeof file === 'string' || (!file.size && !file.name)) return []
                const match = /^illustration_([0-3])$/.exec(key)
                requireThat(match && f.choix === 'déposer-fresques', 'image', 'Déposez les fresques depuis l’invitation d’illustrateur.')
                return [{slot:Number(match[1]), decode:async () => {
                  try { return await imageBytes(file,1800) }
                  catch (error) {
                    if (error instanceof Refus) throw error
                    throw new Refus('image','Image illisible ou trop grande. Choisissez un JPEG, PNG ou WebP de 20 mégapixels maximum.')
                  }
                }}]
              })
              if (await wikiEditorialAction(db, a, f, images)) break
              const draft = await editWork(db, a, f, images)
              if (draft)
                dest = `/bibliotheque/contribuer?ouvrage=${draft.work}&edition=${draft.version}#edition-${draft.work}-${draft.version}`
              break
            }
            case 'régie':
              await staffAction(db, a, f)
              break
            case 'régie-signalement':
              await moderateReport(db,a,f)
              dest='/regie?vue=support#aide'
              msg='Contenu retiré après examen.'
              break
            case 'régie-effacement':
              await erasureAction(db,a,f)
              dest=erasurePath+'?dossier='+f.id
              msg='Étape enregistrée.'
              break
            case 'régie-inscrits':
              await registeredAccountAction(db, a, f)
              msg = 'La décision a été enregistrée.'
              break
            case 'aider': {
              const perso=f.source==='nexus'?await db.query("SELECT id FROM people WHERE account=$1",[a.id]):null
              await db.query('INSERT INTO support(account,subject,message) VALUES($1,$2,$3)', [
                a.id,
                field(f, 'objet', 100),
                (perso?'Mon Nexus · /personnage?onglet=nexus · personnage '+(perso.rows[0]?.id??'non créé')+'\n':'')+field(f, 'message', 2000),
              ])
              await audit(db, a.id, 'aide.demande', a.id)
              if(f.objet===erasureSubject){const receipt=await requestErasure(db,a.id);dest='/aide?vue=donnees&suivi='+receipt+'#retour';msg='Demande enregistrée. Conservez le lien de suivi privé.'}
              break
            }
            case 'visite-nexus':
              await markNexusVisit(db,a.id)
              dest='/jeu'
              break
            case 'inbox':
              await inboxAction(db,a,f)
              break
            case 'lu':
              await db.query('UPDATE notifications SET seen=true WHERE id=$1 AND account=$2', [
                f.id,
                a.id,
              ])
              break
            case 'accueil-fief':
              await manageReception(db, a, f)
              break
            case 'édition-monde': {
              const file = form.get('illustration')
              let image: string | undefined
              if (f.choix === 'proposer' && file instanceof File && file.size) {
                const m = await one(
                  db,
                  'INSERT INTO media(owner,bytes) VALUES($1,$2) RETURNING id',
                  [a.id, await imageBytes(file)],
                )
                image = m!.id
              }
              await worldEdition(db, a, f, image)
              break
            }
            case 'examiner-blason': {
              await permit(db, a, 'régie')
              const d = await one(
                db,
                'SELECT d.pending_image FROM founding_designs d JOIN houses h ON d.house=h.id WHERE house=$1 AND pending_image=$2 AND h.founder<>$3',
                [f.maison, f.image, a.id],
              )
              requireThat(
                d && ['approuver', 'refuser'].includes(f.choix),
                'blason',
                'Proposition indisponible.',
              )
              if (f.choix === 'approuver')
                await db.query('UPDATE houses SET image=$2 WHERE id=$1', [f.maison, f.image])
              await db.query('UPDATE founding_designs SET pending_image=NULL WHERE house=$1', [
                f.maison,
              ])
              await audit(db, a.id, 'blason.' + f.choix, f.maison, field(f, 'motif', 800))
              break
            }
            case 'image': {
              const bytes = await imageBytes(form.get('image'))
              if (f.maison) {
                const h = await house(db, f.maison)
                requireThat(
                  h.founder === a.id && ['projet', 'correction', 'refusé'].includes(h.state),
                  'accès',
                  'Ce blason ne peut pas être modifié.',
                )
                const m = await one(
                  db,
                  'INSERT INTO media(owner,bytes) VALUES($1,$2) RETURNING id',
                  [a.id, bytes],
                )
                requireThat(
                  f.droits === 'oui',
                  'droits',
                  'Confirmez vos droits de diffusion et l’originalité du blason.',
                )
                await db.query('UPDATE houses SET revision=revision+1 WHERE id=$1', [h.id])
                await db.query(
                  'INSERT INTO founding_designs(house,pending_image) VALUES($1,$2) ON CONFLICT(house) DO UPDATE SET pending_image=excluded.pending_image',
                  [h.id, m!.id],
                )
              } else {
                const p = await one(
                  db,
                  "SELECT * FROM people WHERE account=$1 AND state IN ('brouillon','correction','refusé','actif') AND (house IS NOT NULL OR EXISTS(SELECT 1 FROM independent_players i WHERE i.account=people.account))",
                  [a.id],
                )
                const draft=!p && await earlyDraft(db,a.id,true)
                requireThat(p || draft, 'fiche', 'Votre fiche ne peut pas être modifiée.')
                const m = await one(
                  db,
                  'INSERT INTO media(owner,bytes) VALUES($1,$2) RETURNING id',
                  [a.id, bytes],
                )
                if(!p)await db.query(`INSERT INTO player_drafts(account,sheet,revision) VALUES($1,jsonb_build_object('portrait',$2::text),2)
                  ON CONFLICT(account) DO UPDATE SET sheet=player_drafts.sheet||excluded.sheet,revision=player_drafts.revision+1`,[a.id,m!.id])
                else await db.query(
                  "UPDATE people SET sheet=jsonb_set(sheet,'{portrait}',to_jsonb($2::text)),revision=revision+1 WHERE id=$1",
                  [p.id, m!.id],
                )
              }
              break
            }
            default:
              throw new Refus('action_inconnue', 'Cette action est inconnue.')
          }
        })
        if (generation) await completeOracleGeneration(generation)
      }
    }
    if(['candidater','candidature','proposer-maison','connexion'].includes(name))after(()=>recruitmentTick(true))
    dest = withCharacterOrigin(dest, req.headers.get('referer'), responseOrigin)
    const url = new URL(dest, responseOrigin)
    url.searchParams.set('info', msg)
    const response = wantsJson
      ? NextResponse.json({
          ok: true,
          destination: dest,
          ...(secret ? { invitation: '/invitation/' + secret } : {}),
        })
      : NextResponse.redirect(url, 303)
    response.headers.set('Cache-Control', 'no-store')
    const flags = {
      httpOnly: true,
      secure: responseOrigin.startsWith('https:'),
      sameSite: 'lax' as const,
      path: '/',
    }
    if (newSession) response.cookies.set('om_session', newSession, { ...flags, maxAge: 604800 })
    if (clear) response.cookies.delete('om_session')
    if (secret)
      response.cookies.set('om_invite', secret, {
        ...flags,
        path: '/invitation-creee',
        maxAge: 300,
      })
    return response
  } catch (err) {
    const pgerr = err as { code?: string }
    const known = err instanceof Refus,
      conflict = pgerr.code === '23505',
      invalid = ['22P02', '23503', '22001'].includes(pgerr.code || '')
    const message = known
      ? err.message
      : conflict
        ? 'Cette opération a déjà eu lieu ou ce nom est déjà utilisé.'
        : invalid
          ? 'Ce dossier ou cette valeur est invalide.'
          : 'L’opération a échoué. Vous pouvez réessayer.'
    if (!known && !conflict && !invalid)
      console.error('Action refusée', name, pgerr.code || 'service')
    const needsConfirmation = known && (err.code === 'non_vérifié' || (err.code === 'courrier' && name === 'inscrire'))
    const url = new URL(needsConfirmation ? '/confirmer-compte' : back, responseOrigin)
    if (resume) url.searchParams.set('suite',resume)
    url.searchParams.set('erreur', message)
    return wantsJson
      ? NextResponse.json(
          { ok: false, code: known ? err.code : conflict ? 'conflit' : 'échec', message },
          {
            status:
              known && err.code === 'session'
                ? 401
                : known && ['origine', 'mandat_absent', 'accès'].includes(err.code)
                  ? 403
                  : conflict
                    ? 409
                    : known || invalid
                      ? 400
                      : 500,
          },
        )
      : NextResponse.redirect(url, 303)
  }
}
