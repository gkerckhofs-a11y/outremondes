import catalogue from '../data/catalogue.json'
export const jobNotes: Record<string, [string, string]> = {
  DUELLISTE_COUR: ['Duelliste de cour','Défend son honneur, représente une école et cultive les usages du Ballet des Lames.'],
  LAME_LIBRE: ['Lame libre','Met sa maîtrise de la lame au service de missions, sans être tenue à une cour particulière.'],
  INTENDANT: [
    'Intendant',
    'Vous préparez le budget de la Maison et aidez le Conseil à choisir ce qu’il peut financer.',
  ],
  DIPLOMATE: [
    'Diplomate',
    'Vous parlez au nom de votre Maison et cherchez un accord que ses représentants pourront signer.',
  ],
  HERAUT: [
    'Héraut et généalogiste',
    'Vous comparez les sources dans l’Atelier des lignages, préparez des notices et soumettez les actes aux personnes habilitées.',
  ],
  COURTISAN: [
    'Courtisan et conseiller',
    'Vous réunissez les bons interlocuteurs à la cour et préparez les audiences de votre Maison.',
  ],
  LEGIONNAIRE: [
    'Légionnaire',
    'Vous servez une Maison, une colonie ou une expédition et rendez compte des services que vous avez accomplis.',
  ],
  GARDE: [
    'Garde · spécialisation du Légionnaire',
    'Vous veillez sur une personne, une délégation ou un bien confié selon les termes convenus.',
  ],
  OFFICIER: [
    'Officier de Maison',
    'Vous rédigez les ordres et veillez à l’approvisionnement des forces que la Maison vous confie.',
  ],
  NEGOCIANT: [
    'Négociant',
    'Vous trouvez un acheteur ou un fournisseur et convenez du prix, de la livraison et des garanties.',
  ],
  BANQUIER_COURTIER: [
    'Argentier',
    'Vous réunissez les fonds nécessaires à un projet. Votre Maison peut aussi vous confier la répartition d’une part de ses revenus.',
  ],
  CHERCHEUR_ARCHIVISTE: [
    'Chercheur et archiviste des Anciens',
    'Vous partez d’un indice reconnu, formulez une hypothèse et réunissez les moyens de l’étudier.',
  ],
  INGENIEUR_ARTISAN: [
    'Ingénieur et artisan',
    'Vous estimez le coût des travaux, rassemblez les matériaux et veillez à obtenir les mandats nécessaires.',
  ],
  MEDECIN: [
    'Médecin',
    'À la demande d’un patient, vous étudiez les symptômes fictifs qu’il vous confie. Chaque soin proposé exige son accord.',
  ],
  NAVIGATEUR_PASSEUR: [
    'Navigateur et passeur',
    'Vous préparez la traversée d’un convoi et vérifiez la liaison, le service et les autorisations.',
  ],
  EXPLORATEUR: [
    'Explorateur',
    'Vous suivez une piste, faites reconnaître un relevé et négociez la transmission de votre découverte.',
  ],
  MENESTREL_ARTISTE: [
    'Ménestrel et artiste',
    'Vous composez, cherchez un mécène et présentez vos œuvres dans les cours et les Jardins des Arts.',
  ],
  CHRONIQUEUR: [
    'Chroniqueur',
    'Vous recueillez les témoignages et distinguez dans vos récits les faits attestés des rumeurs.',
  ],
  ECLAIREUR_COURTIER: [
    'Espion / Contre-espion',
    'Sous une identité de couverture, vous recueillez des confidences et vérifiez les renseignements qui parviennent à votre Maison.',
  ],
  DESSERVANT: [
    'Desservant et maître spirituel',
    'Vous commencez comme Novice auprès d’un Desservant. Vous apprenez les rites du Souffle et pouvez mener votre première veillée.',
  ],
  ECUYER: [
    'Écuyer',
    'Au service d’un maître, vous vous préparez aux épreuves qui mènent à l’adoubement.',
  ],
  GARDIEN_CEREMONIALS: [
    'Gardien des Cérémonials',
    'Vous composez le programme d’une réception, présentez les invités et veillez aux usages des cours.',
  ],
}
export const skillExample: Record<string, string> = {
  ESCRIME: 'S’entraîner auprès d’un maître et faire reconnaître sa progression dans une école.',
  BOTTES_ESCRIME: 'Choisissez une botte reconnue de votre école, selon votre grade et votre compétence. Annoncez-la une seule fois dans un duel consenti et arbitré, sans coût d’Aura ni geste supplémentaire.',
  BALLET_DES_LAMES: 'Préparer une représentation chorégraphiée avec des partenaires consentants.',
  GESTION:
    'Préparez deux budgets pour le prochain Conseil et détaillez ce que chacun permet de financer.',
  COMPTES: 'Comparez le solde de la Maison aux échéances d’un emprunt.',
  CONTRATS:
    'Mettez par écrit la quantité de vivres promise, son prix et la date de livraison pour les signataires.',
  PROTOCOLE: 'Lors d’une audience, présentez les délégations et organisez les prises de parole.',
  HOSPITALITE: 'Sur Ma planète, ouvrez une auberge privée et transmettez le mot de passe à vos invités par missive.',
  NEGOCE: 'Proposez quatre unités d’alliages à une Maison et discutez des conditions de vente.',
  LOGISTIQUE:
    'Regroupez plusieurs commandes dans un convoi et vérifiez sa capacité avant le départ.',
  HERALDIQUE: 'Comparez deux signatures de blason, puis présentez au registre une filiation consentie.',
  ARCHIVES: 'Comparez une chronique datée et un acte de famille. Indiquez la provenance de chaque pièce et le degré de certitude de votre conclusion.',
  ARTS: 'Composez une complainte à présenter au prochain Jardin des Arts.',
  CHRONIQUE:
    'Réunissez deux témoignages sur un banquet et indiquez les points sur lesquels ils divergent.',
  MECENAT:
    'Proposez à un artiste une commande qui précise son budget et les conditions de diffusion.',
  RECHERCHE:
    'Réunissez un responsable, un laboratoire et un financement pour étudier une inscription.',
  ANALYSE: 'Examinez un indice reconnu et consignez les conclusions de votre analyse.',
  INGENIERIE: 'Préparez le devis de restauration d’une infrastructure.',
  ATELIER: 'Vérifiez les matériaux disponibles avant d’accepter une commande de réparation.',
  NAVIGATION:
    'Pour un convoi, identifiez les portes à franchir et les services de passage à réserver.',
  CARTOGRAPHIE: 'Consignez une piste et présentez votre relevé à la Guilde des Explorateurs.',
  RENSEIGNEMENTS: 'Demandez un rapport daté sur les forces approximatives d’un fief.',
  COMBAT_CONVENTIONNEL:
    'Préparez une affectation et consignez un service attesté dans le cadre prévu par la mission.',
  PROTECTION:
    'Convenez avec votre mandant de la personne ou du bien à protéger et préparez le compte rendu de l’escorte.',
  COMMANDEMENT:
    'Sur mandat de votre chef de Maison, préparez un ordre de défense pour le prochain cycle.',
  PREMIERS_SOINS:
    'Au cours d’une mission, jouez la stabilisation prévue sur la fiche d’un personnage blessé.',
  MEDECINE:
    'Consultez la fiche d’un état fictif et jouez le traitement autorisé avec l’accord du personnage concerné et de son interprète.',
  THEOLOGIE: 'Consultez les livres des rites. Préparez une proposition de rite ou confrontez une interprétation des Écritures à un indice reconnu.',
  CEREMONIAL: 'Préparez les rôles du suzerain, du vassal et des témoins pour un hommage.',
  LAME_ENERGETIQUE:
    'Consultez les règles de votre dignité et de la rencontre avant un duel reconnu.',
  CHAMP_CHEVALERESQUE:
    'Vérifiez vos droits de garde, la lame, l’armure et la communion avant de demander l’activation du champ.',
}
const professionSlugs = new Map([
  ['BANQUIER_COURTIER', 'argentier'],
  ['ECLAIREUR_COURTIER', 'espion-contre-espion'],
])
export const legacyProfessionIds = new Map([
  ['banquier-courtier', 'BANQUIER_COURTIER'],
  ['eclaireur-courtier', 'ECLAIREUR_COURTIER'],
])
export function entryUrl(group: 'metiers' | 'competences', id: string) {
  const slug = (group === 'metiers' ? professionSlugs.get(id) : undefined)
    ?? id.toLowerCase().replaceAll('_', '-')
  return '/regles/' + group + '/' + slug
}
export const jobLinks = catalogue.jobs
  .map((j) => ({ href: entryUrl('metiers', j.id), label: j.name }))
  .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
export const skillLinks = catalogue.skills
  .map((s) => ({ href: entryUrl('competences', s.id), label: s.name }))
  .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
