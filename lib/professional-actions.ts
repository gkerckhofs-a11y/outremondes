import { militaryAction } from './military-career'
import { missionAction } from './mission-board'
import { fencingAction,fencingStaff } from './escrime'
import { collectiveClaimAction, expansionOfferStaff } from './collective-claims'
import { souffleTreasuryAction } from './souffle-treasuries'
import { souffleOrdinationAction } from './souffle-ordinations'
import { promulgateSouffleAct, souffleActStaff } from './souffle-acts'
import { soufflePollAction, soufflePollStaff } from './souffle-polls'
import { souffleOfficeAction, souffleOfficeStaff } from './souffle-offices'
import { collectiveDiscoveryStaff } from './collective-discoveries'
import { salonStaff, salon, sealAnalyses, settleAnalyses } from './professional-salons'
import { proposeAward, recordAward, agenda } from './professional-awards'
import { sealChapters, giftChapter, chapterStaff, novitiate, custody, communion, champion } from './professional-chapters'
import { sealedStaff, sealedPlayer } from './professional-secrets'
import { gift, facility, research, scientificModel, sealResearch, settleResearch } from './professional-sciences'
import { catalogue, skills } from './catalogue'
import { missingInitialSkills } from './profession-rights'
import { audit, field, one, requireThat, type Actor, type Db, type Fields } from './db'
import { affiliation, grantMandate, listing, visitor } from './professional'
import { commission, sealContracts, settleContracts } from './professional-contracts'
import { evidence, grade, lesson } from './professional-learning'
import { administerLead, dossierSale, sealStudies, settleStudies, study } from './professional-exploration'
import { arts, sealArts, settleArts } from './professional-arts'
import { collectiveAction } from './collective-expeditions'
import { authorizeCollectiveMission } from './collective-missions'
export async function professionalAction(db: Db, a: Actor, f: Fields) {
  if(f.operation?.startsWith('escrime-'))return fencingAction(db,a,f)
  if(f.operation?.startsWith('militaire-'))return militaryAction(db,a,await visitor(db,a),f)
  if(f.operation?.startsWith('bourse-'))return missionAction(db,a,await visitor(db,a,true),f)
  const personal=['annonce','retirer-annonce','commander','signer-commande','livrer','recevoir','annuler-commande'].includes(f.operation)
  const p = await visitor(db, a, personal)
  if(!p.house&&f.operation==='annonce')requireThat(f.type==='service','maison','Seules les annonces de service sont ouvertes aux Sans Maison.')
  switch (f.operation) {
    case 'souffle-proposer-pacte':
    case 'souffle-signer-pacte':
    case 'souffle-retirer-pacte':
    case 'souffle-ouvrir-trésor':
    case 'souffle-don-diocèse':
    case 'souffle-payer-synode': return souffleTreasuryAction(db,a,p,f)
    case 'souffle-promulguer-acte': return promulgateSouffleAct(db,a,f,p)
    case 'souffle-préparer-synode':
    case 'souffle-ouvrir-synode':
    case 'souffle-clore-synode':
      return soufflePollStaff(db,a,{...f,operation:f.operation.replace('synode','scrutin')},p)
    case 'souffle-candidature':
    case 'souffle-voter':
    case 'souffle-assentiment': return soufflePollAction(db,a,p,f)
    case 'souffle-demander-ordination':
    case 'souffle-retirer-ordination':
    case 'souffle-juger-ordination': return souffleOrdinationAction(db,a,p,f)
    case 'souffle-répondre':
    case 'souffle-quitter': return souffleOfficeAction(db,a,p,f)
    case 'collectif-revendiquer':
    case 'collectif-renouveler-revendication':
    case 'collectif-retirer-revendication': return collectiveClaimAction(db,a,p,f)
    case 'collectif-créer':
    case 'collectif-inviter':
    case 'collectif-répondre':
    case 'collectif-relève':
    case 'collectif-accepter-relève':
    case 'collectif-partage':
    case 'collectif-signer-partage':
    case 'collectif-financer':
    case 'collectif-retirer-fonds':
    case 'collectif-demander-publication':
    case 'collectif-départ':
    case 'collectif-contribuer-phase':
    case 'collectif-confirmer-phase':
    case 'collectif-retour':
    case 'collectif-proposer-remplacement':
    case 'collectif-signer-remplacement':
    case 'collectif-refuser-remplacement':
    case 'collectif-appliquer-remplacement':
    case 'collectif-pause':
    case 'collectif-prêt':
    case 'collectif-annuler': return collectiveAction(db, a, f)
    case 'lire-invitation':
    case 'quitter-cellule':
    case 'répondre-mission':
    case 'remettre-mission': return sealedPlayer(db, p, f)
    case 'doter-chapitre': return giftChapter(db, a, p, f)
    case 'demander-noviciat':
    case 'accepter-noviciat':
    case 'retirer-noviciat':
    case 'demander-adoubement':
    case 'avis-adoubement': return novitiate(db, p, f)
    case 'confier-relique':
    case 'accepter-relique':
    case 'restituer-relique': return custody(db, p, f)
    case 'demander-communion':
    case 'autoriser-communion':
    case 'financer-communion': return communion(db, a, p, f)
    case 'désigner-champion':
    case 'consentir-champion': return champion(db, p, f)
    case 'ordre-du-jour': return agenda(db, a, p, f)
    case 'proposer-distinction': return proposeAward(db, p, f)
    case 'créer-salon':
    case 'ouvrir-modèle':
    case 'inviter-salon':
    case 'retirer-invité':
    case 'analyse-support':
    case 'retirer-analyse': return salon(db, p, f)
    case 'annonce':
    case 'retirer-annonce': return listing(db, p, f)
    case 'candidater':
    case 'admission':
    case 'retirer-affiliation':
    case 'confirmer-affiliation': return affiliation(db, p, f)
    case 'commander':
    case 'signer-commande':
    case 'livrer':
    case 'recevoir':
    case 'annuler-commande': return commission(db, a, p, f)
    case 'déposer-preuve':
    case 'examiner-preuve':
    case 'recours': return evidence(db, a, p, f)
    case 'solliciter':
    case 'accepter-formation':
    case 'attester-formation':
    case 'confirmer-formation':
    case 'acquérir':
    case 'annuler-formation': return lesson(db, p, f)
    case 'demander-grade':
    case 'retirer-grade':
    case 'avis-grade': return grade(db, p, f)
    case 'proposer-étude':
    case 'accepter-étude':
    case 'annuler-étude': return study(db, a, p, f)
    case 'offrir-dossier':
    case 'acheter-dossier':
    case 'retirer-cession': return dossierSale(db, a, p, f)
    case 'présenter-œuvre':
    case 'retirer-œuvre':
    case 'reconnaître-œuvre':
    case 'retirer-avis':
    case 'avis-culturel-guilde':
    case 'retirer-avis-guilde': return arts(db, p, f)
    case 'verser-guilde': return gift(db, a, p, f)
    case 'proposer-établissement':
    case 'financer-établissement':
    case 'accord-local':
    case 'accès-laboratoire': return facility(db, a, p, f)
    case 'proposer-recherche':
    case 'financer-recherche':
    case 'reprendre-recherche':
    case 'annuler-recherche': return research(db, a, p, f)
    case 'métier': {
      // Verrouiller la fiche puis recontrôler les compétences réelles avant d'ouvrir
      // les droits liés au nouveau métier. Un ancien métier reste exercé sans migration.
      const current=await one<{profession:string|null;skills:string[]}>(db,"SELECT profession,skills FROM people WHERE id=$1 AND account=$2 AND state='actif' FOR UPDATE",[p.id,a.id])
      requireThat(current,'personnage','Votre personnage actif est nécessaire.')
      const missing=missingInitialSkills(f.metier,current.skills)
      requireThat(missing!==null,'métier','Choisissez un métier du catalogue.')
      if(current.profession===f.metier)return
      requireThat(f.metier!=='GARDE','spécialisation','La Garde exige une nomination et un serment depuis le livret militaire.')
      requireThat(missing.length===0,'reconversion','Compétences initiales à acquérir : '+missing.map(id=>skills.get(id)?.name??id).join(', ')+'.')
      if(current.profession==='GARDE'||current.profession==='LEGIONNAIRE'){
        await db.query('UPDATE military_oaths SET ended_at=now() WHERE person=$1 AND ended_at IS NULL',[p.id])
      }
      await db.query(`UPDATE people SET sheet=CASE WHEN NOT(sheet?'métier') AND profession IS NOT NULL THEN jsonb_set(sheet,'{métier}',to_jsonb(profession)) ELSE sheet END,
        profession=$2,revision=revision+1 WHERE id=$1 AND profession IS DISTINCT FROM $2`, [p.id, f.metier])
      await audit(db,a.id,'profession.reconversion',p.id,(current.profession??'')+' → '+f.metier)
      return
    }
    default: requireThat(false, 'opération', 'Action professionnelle inconnue.')
  }
}
export async function professionalStaff(db: Db, a: Actor, f: Fields) {
  const op = field(f, 'operation', 40)
  if(op.startsWith('escrime-'))return fencingStaff(db,a,f)
  if (['souffle-tour-suivant','souffle-installer-élu','souffle-clore-installation','souffle-promulguer-acte'].includes(op)) return souffleActStaff(db,a,f)
  if (['souffle-préparer-scrutin','souffle-ouvrir-scrutin','souffle-clore-scrutin'].includes(op)) return soufflePollStaff(db,a,f)
  if (['souffle-proposer-charge','souffle-clore-charge'].includes(op)) return souffleOfficeStaff(db,a,f)
  if (op==='collectif-ouverture-expansion') return expansionOfferStaff(db,a,f)
  if (['collectif-reconnaître-découverte', 'collectif-publier-découverte'].includes(op)) return collectiveDiscoveryStaff(db,a,f)
  if(op==='collectif-autoriser-mission') return authorizeCollectiveMission(db,a,f)
  if (['fonder-cellule', 'inviter-cellule', 'retirer-invitation', 'proposer-mission', 'clore-mission', 'retirer-mission'].includes(op))
    return sealedStaff(db, a, f)
  if (['constater-honneur', 'adoubement', 'investiture-attestée', 'inscrire-relique'].includes(op)) {
    await chapterStaff(db, a, f)
    await audit(db, a.id, 'profession.' + op, f.id || f.personne, 'Acte de chapitre')
    return
  }
  if (op === 'modèle-scientifique')
    return scientificModel(db, a, f)
  if (['vérifier-distinction', 'proclamer-distinction'].includes(op))
    return recordAward(db, a, f)
  if (['modèle-salon', 'confier-modèle'].includes(op))
    return salonStaff(db, a, f)
  if (op === 'mandat')
    return grantMandate(db, a, f)
  if (op === 'examiner-preuve')
    return evidence(db, a, undefined, f, true)
  if (['préparer-piste', 'confier-piste', 'reconnaître-piste'].includes(op)) {
    await administerLead(db, a, f)
    await audit(db, a.id, 'profession.' + op, f.id, 'Campagne d’essai')
    return
  }
  requireThat(false, 'opération', 'Action de régie inconnue.')
}
export async function freezeProfessions(db: Db, n: number) {
  await sealContracts(db, n)
  await sealStudies(db, n)
  await sealArts(db, n)
  await sealResearch(db, n)
  await sealChapters(db, n)
  await sealAnalyses(db, n)
}
export async function closeProfessions(db: Db, n: number) {
  const commandes = await settleContracts(db, n), études = await settleStudies(db, n), œuvres = await settleArts(db, n), recherches = await settleResearch(db, n)
  const analyses = await settleAnalyses(db, n)
  return { commandes, études, œuvres, recherches, analyses }
}
