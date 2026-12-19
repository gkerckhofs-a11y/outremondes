import {publicCodex} from './medical-codex'

// Suggestions de jeu, sans effet sur la résolution de la consultation.
export const observations:Record<string,[string,string]>={
 'Fièvre des Sables':['À la vitre du salon, cherchez le puits que vous longiez la veille. Décrivez à un compagnon la personne qui y attend encore.','L’oasis change-t-elle quand vous passez devant une autre vitre ?'],
 'Givre intérieur':['Confiez un gant à votre hôte. Demandez-lui de suivre du doigt la branche argentée qui rejoint la couture.','Le dessin s’interrompt-il au bord du gant ou se poursuit-il sur la manche ?'],
 'Floraison écarlate':['Dessinez les fleurs de vos poignets sur le revers d’un billet. Comparez-les aux armoiries des invités.','La première fleur est-elle apparue avant ou après la réception ?'],
 'Mal des Brumes':['Racontez votre arrivée au port à deux témoins. Dans une version, le quai était désert. Dans l’autre, une foule vous acclamait.','Quel détail demeure identique dans les deux récits ?'],
 'Chant des Abysses':['Au milieu d’une conversation, laissez passer un silence. Rapportez à voix basse la réponse que vous seul avez entendue.','La réponse vient-elle avant que vous ayez terminé votre question ?'],
 'Souffle des Cendres':['Retournez le miroir de votre cabine et dictez une lettre. À la dernière phrase, demandez au secrétaire de regarder dans la glace.','La poussière apparaît-elle aussi quand vous murmurez ?'],
 'Dormance verte':['À votre réveil, reprenez le croquis du sous-bois là où vous l’aviez laissé. Ajoutez un sentier que vous aimeriez suivre.','À chaque rêve, revenez-vous au même endroit du sentier ?'],
 'Résonance bleue':['Déplacez un verre vide hors de votre ombre. Demandez à votre voisin de vous indiquer à quel instant le bourdonnement cesse.','Entendez-vous le verre ou sentez-vous vibrer la table ?'],
 'Vertige des Cimes':['En entrant dans une salle couverte, demandez que l’on mette les cartes à l’abri des intempéries.','Que voyez-vous au-dessus des lustres lorsque la nuit tombe ?'],
 'Mélancolie du Vide':['Sur une carte du ciel, entourez votre étoile de départ. Cherchez une place à table depuis laquelle vous pourriez la voir.','Qu’espériez-vous encore apercevoir au moment de quitter l’orbite ?'],
 'Voile de sel':['Marquez au crayon le niveau de la marée sur un dessin de votre manche. Revenez le comparer à la fin de l’entretien.','La trace suit-elle les marées de votre dernière escale ?'],
 'Écho des dunes':['Arrêtez-vous à l’entrée du salon et tenez la porte à la caravane qui vous suit. Comptez à voix basse les derniers pas.','Combien de pas entendez-vous encore une fois immobile ?'],
 'Rosée des verrières':['Écrivez le nom qui embue le hublot et glissez-le sous enveloppe. Laissez votre interlocuteur choisir un autre nom à prononcer.','Le nom écrit produit-il le même effet que le nom prononcé ?'],
 'Frisson des mousses':['À couvert, proposez votre parapluie au visiteur suivant. Demandez-lui s’il reconnaît l’odeur de la forêt après la pluie.','Est-ce le bruit, l’odeur ou le contact de la pluie qui vous revient en premier ?'],
 'Rouille des neiges':['Faites apporter deux feuilles blanches et désignez celle qui vous paraît la plus ancienne. Expliquez où le cuivre a pris.','Le reflet cuivré se déplace-t-il avec la lumière ?'],
 'Reflet ambré':['Cherchez la bougie qui éclaire le visage de votre voisin. Demandez-lui de tourner la tête pour retrouver la flamme.','Cette lumière paraît-elle aussi sur les portraits ?'],
 'Pas des tourbières':['Reconstituez votre parcours sur le plan du palais en suivant les empreintes que vous distinguez encore.','Les pas les plus anciens sont-ils aussi nets que les derniers ?'],
 'Carillon des falaises':['Au seuil de chaque pièce, notez le nombre de coups. Au retour, comparez votre relevé avec celui de l’aller.','Le carillon sonne-t-il pour vous ou pour toute personne qui passe ?'],
 'Poussière de rubis':['Placez un signet devant le mot où les points rouges se rassemblent et demandez à votre secrétaire de le recopier.','Les points suivent-ils le mot sur la copie ?'],
 'Dédoublement du prisme':['Demandez à un ami de vous aider à tracer les deux contours d’une même ombre sur du papier.','Laquelle des deux silhouettes suit le mouvement de votre main ?'],
 'Nacrose':['Devant une glace, hésitez entre deux saluts de cour. Racontez lequel votre reflet a choisi.','Vous souvenez-vous d’avoir voulu faire ce geste avant de le voir ?'],
 'Nuit de midi':['Faites consigner une éclipse à l’heure du déjeuner. Comparez ce témoignage avec le journal de bord.','Les ombres au sol ont-elles changé pendant cette nuit ?'],
 'Glace des noms':['Classez quelques cartes de visite par couleur. Expliquez pourquoi deux Maisons rivales se retrouvent côte à côte.','Un titre et un prénom évoquent-ils la même nuance ?'],
 'Couronne des profondeurs':['Saluez cérémonieusement un inconnu. À un proche, décrivez les ornements que vous avez vus sur son front.','Que devient la couronne après les présentations ?'],
 'Heure des fougères':['Sur une feuille de papier, barrez une nervure à chaque sonnerie de la pendule. Dites ce que vous redoutez à la dernière.','Quel événement marque pour vous la fin du décompte ?'],
 'Deuil des satellites':['Laissez un cercle vide sur votre carte orbitale et demandez au navigateur quand la lune a disparu.','Où devrait tomber son ombre à cette heure ?'],
 'Miroir des mangroves':['Dessinez le masque que porte un ami dans le reflet de l’eau. Demandez-lui à quelle fête il vous aurait accompagné.','Reconnaissez-vous votre compagnon à sa voix ou à son masque ?'],
 'Larmes de basalte':['Choisissez une statue et confiez à un témoin la raison supposée de son chagrin.','Les perles apparaissent-elles aussi sur les visages sculptés que vous ne connaissez pas ?'],
 'Parole de cristal':['Dessinez la forme laissée par un serment. Invitez un autre convive à répéter les mêmes paroles.','La figure change-t-elle avec la voix ou avec les mots ?'],
 'Pluie ascendante':['Indiquez sur une carte le toit depuis lequel vous avez vu les gouttes repartir vers le ciel.','Les flaques étaient-elles encore visibles après le passage de l’averse ?']
}
const fold=(s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[’']/g,'\'').trim()
export function notices(term:string){
 const key=fold(term)
 return publicCodex().filter(c=>fold(Object.values(c).join(' ')).includes(key))
}
export function searchMedicine(term:string){
 const base='/bibliotheque/medecine'
 if(!fold(term))return []
 if(fold('Codex médical Collège impérial de médecine pharmacopée maladies remèdes').includes(fold(term)))
   return [{title:'Codex médical',href:base,detail:'Collège impérial de médecine'}]
 return notices(term).map(c=>({title:c.label,detail:c.climate+' · '+c.symptom,href:base+'?q='+encodeURIComponent(c.label)+'#registre'}))
}
