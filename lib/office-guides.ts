import type examples from '../data/jeu-metiers.json'

// Les clés désignent des cartes déjà filtrées par professionOffice.
type FirstSteps = [tool:string, start:string, collaborate:string, finish:string]
export const firstSteps = {
 INTENDANT:['actes-intendance','Choisissez une dépense à défendre.','Demandez à l’Argentier quels engagements restent à couvrir.','Préparez un budget et transmettez-le au signataire de la Maison.'],
 DIPLOMATE:['lettres-creance','Relisez les instructions de votre délégation.','Demandez à l’autre diplomate quelle concession rendrait l’accord possible.','Soumettez une clause précise à votre Conseil.'],
 HERAUT:['genealogie','Choisissez une filiation à éclaircir.','Demandez à la famille une pièce datée et comparez-la aux archives.','Transmettez au registre les preuves et les points encore incertains.'],
 COURTISAN:['rumeurs','Repérez un écho de cour que vous pouvez partager.','Recoupez-le auprès d’un autre invité.','Rédigez un feuillet sous pseudonyme et soumettez-le à la modération.'],
 OFFICIER:['guerre','Repérez une formation et son objectif.','Vérifiez avec l’Intendant comment la ravitailler.','Présentez votre manœuvre à la personne qui commande cette formation.'],
 NEGOCIANT:['encheres','Comparez les lots et leurs conditions de vente.','Fixez avec votre mandant un prix plafond.','Vérifiez votre mandat avant toute enchère pour autrui.'],
 BANQUIER_COURTIER:['argentier','Chiffrez le besoin de financement et sa durée.','Convenez avec l’emprunteur d’une échéance réaliste.','Faites confirmer les conditions par les titulaires des comptes concernés.'],
 CHERCHEUR_ARCHIVISTE:['sciences','Formulez une question à partir d’un vestige ou d’une source.','Cherchez un laboratoire actif et un mécène.','Réunissez leurs accords avant de lancer votre projet.'],
 INGENIEUR_ARTISAN:['atelier','Choisissez un plan que vous maîtrisez.','Confirmez la commande avec le client et demandez les composants manquants au Négociant.','Vérifiez les installations requises avant de lancer les travaux.'],
 MEDECIN:['medecine','Repérez une scène de santé à laquelle vous participez.','Convenez avec le patient des soins qu’il accepte en jeu.','Consignez l’intervention autorisée dans le dossier de la scène.'],
 NAVIGATEUR_PASSEUR:['bureau-passeurs','Consultez les avis de passage.','Demandez à l’Explorateur sa destination et ses contraintes.','Préparez la traversée et soumettez-la aux Passeurs pour homologation.'],
 EXPLORATEUR:['explorer','Repérez un site accessible depuis votre position.','Étudiez le trajet avec un Navigateur.','Rapportez vos observations en précisant ce qui reste à vérifier.'],
 MENESTREL_ARTISTE:['arts','Choisissez un événement à mettre en scène.','Recueillez le récit d’un témoin et discutez du projet avec un mécène.','Présentez une première version de votre œuvre.'],
 CHRONIQUEUR:['gazette','Choisissez un événement digne de la Gazette.','Comparez les récits de deux témoins.','Citez vos sources et soumettez votre article à la rédaction.'],
 ECLAIREUR_COURTIER:['renseignement','Définissez avec votre commanditaire une question précise.','Vérifiez que la cible et la mission sont autorisées.','Adressez vos conclusions aux seuls destinataires habilités en séparant faits et hypothèses.'],
 DESSERVANT:['souffle','Identifiez la tradition que vous souhaitez servir.','Demandez à un dignitaire quel rite préparer.','Réunissez les participants avec l’accord de la personne habilitée à officier.'],
 ECUYER:['chapitre','Consultez le parcours de votre ordre.','Demandez à un maître habilité de vous confier une épreuve.','Réunissez les témoignages de votre service pour le chapitre.'],
 GARDIEN_CEREMONIALS:['ceremonials','Choisissez une audience qui vous a été confiée.','Validez la préséance avec l’hôte et le Héraut.','Préparez le déroulé et faites relire toute nouvelle règle d’étiquette.'],
 LEGIONNAIRE:['plis','Identifiez une mission à laquelle vous êtes invité.','Confirmez votre poste et le lieu de rassemblement avec votre officier.','Rendez compte de votre service et demandez une attestation.'],
 GARDE:['plis','Identifiez la personne ou le bien à protéger.','Convenez du trajet et des limites de l’escorte avec les participants.','Faites constater la fin du service par votre mandant.'],
 DUELLISTE_COUR:['ballet-lames','Consultez les écoles et leurs grades.','Convenez d’un défi avec un partenaire volontaire et des témoins.','Faites constater l’issue de la rencontre selon les règles de votre école.'],
 LAME_LIBRE:['ballet-lames','Choisissez une botte à travailler.','Trouvez un partenaire volontaire pour une démonstration.','Rassemblez les preuves demandées pour votre prochain grade.'],
} satisfies Record<keyof typeof examples,FirstSteps>
