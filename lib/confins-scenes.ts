import {figures} from './confins'

const scenes={
  veuves:['Un registre et une plume. Laissez toujours votre interlocuteur écrire son nom.','Obtenez deux témoignages contradictoires sur un même disparu.','Je vous demande son nom. Pour sa mort, nous verrons ensuite.'],
  soleil:['Une balance de poche. Soupesez les cadeaux avant de remercier.','Faites garantir une cargaison par quelqu’un qui refuse de la décrire.','Que pèse votre parole, au juste ?'],
  chiens:['Trois coups sur la table. Attendez que quelqu’un donne le quatrième.','Recrutez un officier capable de vous désobéir au bon moment.','Que faites-vous si je donne le mauvais ordre ?'],
  porte:['Un diapason. Tendez l’oreille au milieu d’une phrase.','Trouvez qui reconnaît le signal d’une station abandonnée.','Je ne vous ai pas encore dit sur quelle fréquence.'],
  main:['Deux cartons de placement. Parlez bas pour obliger les curieux à approcher.','Faites inviter à la même table deux adversaires sans leur mentir.','Vous me devez encore la fin de cette valse.'],
  naufrages:['Une couverture rapiécée. Offrez la meilleure chaise à la personne la moins titrée.','Obtenez des vivres pour un équipage dont personne ne veut reconnaître la perte.','Combien de survivants votre trésor peut-il se permettre ?'],
  cendres:['Un morceau de verre en résine. Tournez-le vers la lumière quand on vous ment.','Amenez un témoin à dessiner de mémoire les anciens docks.','Où étiez-vous lorsque le premier vitrage a cédé ?'],
  loups:['Un petit carnet de partitions. Fredonnez la même mesure devant chaque pilote.','Identifiez la personne qui connaît la suite de la mélodie.','Vos machines chantent faux depuis la dernière escale.'],
  lys:['Trois rubans dépareillés. Employez scrupuleusement les anciens titres.','Faites reconnaître un droit de préséance devant deux témoins.','Vous avez pris la place de mon père. Puis-je savoir à quel titre ?'],
  nacre:['Une lentille de verre. Examinez les reflets des objets que l’on vous présente.','Convainquez un navigateur de décrire un passage avant de lui montrer vos relevés.','À quelle heure avez-vous vu le second navire ?'],
  sentinelles:['Un gant plié sur une liste de garde. Consultez votre montre à chaque promesse.','Trouvez un volontaire pour un quart dont vous refusez de préciser la durée.','La relève devait venir il y a onze ans.'],
  pacte:['Une poignée de jetons. Donnez la parole en premier au dernier arrivé.','Faites voter une question de passage en accordant une voix à chaque équipage.','Qui, dans cette salle, représente les absents ?']
} as const

export function roleSheet(c:typeof figures[number]){
  const [gesture,goal,line]=scenes[c.id]
  return ['OUTRECIEL · Fiche d’incarnation ponctuelle',c.captain+' · '+c.name,c.ship,'',c.life,'','Bruit de quai à laisser planer',c.rumour,'','Indication de jeu',gesture,'','Objectif de la scène',goal,'','Réplique possible','« '+line+' »','','Rôle de rencontre uniquement. Toute décision de jeu relève des personnes habilitées sur la plateforme.'].join('\n')
}
