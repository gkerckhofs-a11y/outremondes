// Les fonctions donnent un objectif de jeu, sans intervenir dans les contrôles de mandats.
export const houseDuties=[
  ['accueil','Parrain ou marraine','Accueillir les nouvelles recrues et les présenter à la Maison.'],
  ['diplomatie','Attaché d’ambassade','Recueillir les demandes des autres Maisons et préparer les audiences du diplomate.'],
  ['camp','Aide de camp','Rassembler les besoins des légions et les transmettre au général.'],
  ['flotte','Officier de liaison','Coordonner les rendez-vous de la flotte avec les Passeurs.'],
  ['comptes','Secrétaire aux comptes','Recueillir les demandes de financement et les transmettre à l’Intendant.'],
  ['marche','Correspondant commercial','Relever les cours publics et signaler les occasions à l’Argentier.'],
  ['archives','Archiviste de Maison','Recueillir les récits des membres et proposer une chronique au Registre.'],
  ['protocole','Maître des cérémonies','Organiser les réceptions, les hommages et les présentations.'],
  ['expeditions','Coordinateur des expéditions','Réunir les volontaires et préparer les itinéraires d’exploration.'],
  ['secours','Coordinateur des secours','Recenser les besoins de secours et mettre les membres en relation avec les médecins.'],
] as const
export const houseDuty=(key:string|null)=>houseDuties.find(([id])=>id===key)
