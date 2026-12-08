import catalogue from '../data/catalogue.json'
export const jobNotes: Record<string, [string, string]> = {
  INTENDANT: [
    'Intendant',
    'Vous préparez le budget de la Maison et aidez le Conseil à choisir ce qu’il peut financer.',
  ],
  DIPLOMATE: [
    'Diplomate',
    'Vous portez les propositions de votre Maison et cherchez un accord que vos mandataires pourront signer.',
  ],
  HERAUT: [
    'Héraut et généalogiste',
    'Vous comparez les sources dans l’Atelier des lignages, préparez des notices et soumettez les actes aux personnes habilitées.',
  ],
  COURTISAN: [
    'Courtisan et conseiller',
    'Vous réunissez les bons interlocuteurs à la cour et préparez les audiences de votre Maison.',
  ],
  OFFICIER: [
    'Officier de Maison',
    'Vous préparez les ordres et les besoins des forces que la Maison vous confie.',
  ],
  NEGOCIANT: [
    'Négociant',
    'Vous trouvez un acheteur ou un fournisseur et convenez du prix, de la livraison et des garanties.',
  ],
  BANQUIER_COURTIER: [
    'Argentier',
    'Vous rapprochez un projet de ses financeurs. Un mandat de Maison peut aussi vous charger de répartir une partie de son revenu.',
  ],
  CHERCHEUR_ARCHIVISTE: [
    'Chercheur et archiviste des Anciens',
    'Vous partez d’un indice reconnu, formulez une hypothèse et réunissez les moyens de l’étudier.',
  ],
  INGENIEUR_ARTISAN: [
    'Ingénieur et artisan',
    'Vous chiffrez un projet technique et organisez les matériaux, les mandats et les travaux nécessaires.',
  ],
  MEDECIN: [
    'Médecin',
    'Vous interprétez les états de santé fictifs décrits sur les fiches et proposez les soins prévus par le scénario.',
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
    'Vous cherchez ou vérifiez des renseignements de jeu sous une identité de couverture.',
  ],
  DESSERVANT: [
    'Desservant et maître spirituel',
    'Vous commencez comme Novice auprès d’un Desservant. Vous apprenez les rites du Souffle et pouvez mener votre première veillée.',
  ],
  ECUYER: [
    'Écuyer',
    'Vous servez auprès d’un maître et préparez les services et les épreuves de votre parcours chevaleresque.',
  ],
  GARDIEN_CEREMONIALS: [
    'Gardien des Cérémonials',
    'Vous composez le programme d’une réception, présentez les invités et veillez aux usages des cours.',
  ],
}
export const skillExample: Record<string, string> = {
  GESTION:
    'Préparez deux budgets pour le prochain Conseil et détaillez ce que chacun permet de financer.',
  COMPTES: 'Comparez le solde de la Maison aux échéances d’un emprunt.',
  CONTRATS:
    'Mettez par écrit la quantité de vivres promise, son prix et la date de livraison pour les signataires.',
  PROTOCOLE: 'Lors d’une audience, présentez les délégations et organisez les prises de parole.',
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
  ANALYSE: 'Choisissez un indice déjà reconnu et demandez le résultat prévu par sa fiche.',
  INGENIERIE: 'Préparez le devis de restauration d’une infrastructure.',
  ATELIER: 'Vérifiez les matériaux disponibles avant d’accepter une commande de réparation.',
  NAVIGATION:
    'Pour un convoi, identifiez les portes à franchir et les services de passage à réserver.',
  CARTOGRAPHIE: 'Consignez une piste et présentez votre relevé à la Guilde des Explorateurs.',
  RENSEIGNEMENTS: 'Demandez un rapport daté sur les forces approximatives d’un fief.',
  COMMANDEMENT:
    'Sur mandat de votre Lord ou Lady, préparez un ordre de défense pour le prochain cycle.',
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
