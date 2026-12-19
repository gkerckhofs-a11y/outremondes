// Fictional role-play prompts. Never expose the private resolution in a public DTO.
const entries=[
['Fièvre des Sables','Désert','Une oasis se reflète dans chaque vitre.','Baume de rosée solaire','Sève d’ambre'],
['Givre intérieur','Glaces','Des arabesques argentées gagnent vos gants.','Essence de braise','Résine solaire'],
['Floraison écarlate','Tropiques','Des motifs de fleurs rouges apparaissent à vos poignets.','Sérum de liane blanche','Fleur d’argent'],
['Mal des Brumes','Marais','Deux souvenirs de votre dernière escale se contredisent.','Distillat de perle des marais','Perle des marais'],
['Chant des Abysses','Océan','Une chorale lointaine semble répondre à vos questions.','Élixir de silence','Pétale de nuit'],
['Souffle des Cendres','Volcans','Dans votre reflet, chaque parole libère une poussière noire.','Poudre de cristal lunaire','Écorce de lune'],
['Dormance verte','Forêt','À chaque pause, vous rêvez du même sous-bois.','Tonique de racine de veille','Racine de veille'],
['Résonance bleue','Cristaux','Les objets de verre vibrent au passage de votre ombre.','Solution de verre neutre','Graine de verre'],
['Vertige des Cimes','Altitude','Les plafonds vous semblent ouverts sur le ciel.','Baume des hauteurs','Lichen opalin'],
['Mélancolie du Vide','Orbite','Votre regard cherche sans cesse la dernière étoile quittée.','Parfum des jardins terrestres','Fleur d’argent'],
['Voile de sel','Océan','Une ligne blanche dessine une marée sur vos manches.','Lait des récifs','Perle des marais'],
['Écho des dunes','Désert','Votre pas semble suivi par une caravane invisible.','Huile du couchant','Résine solaire'],
['Rosée des verrières','Orbite','Les hublots se couvrent de buée quand vous prononcez un nom.','Brume claire','Lichen opalin'],
['Frisson des mousses','Forêt','Vous croyez sentir la pluie sous les toits.','Onguent sylvestre','Sève d’ambre'],
['Rouille des neiges','Glaces','Les surfaces blanches prennent une teinte de cuivre.','Neige d’opale','Lichen opalin'],
['Reflet ambré','Tropiques','Chaque visage semble éclairé par une bougie.','Lotion de pénombre','Pétale de nuit'],
['Pas des tourbières','Marais','Vos empreintes semblent persister sur le marbre.','Gel de rive','Fibre de soie stellaire'],
['Carillon des falaises','Altitude','Vous entendez une cloche au passage des portes.','Gouttes du vallon','Écorce de lune'],
['Poussière de rubis','Volcans','De minuscules points rouges dansent sur les pages.','Voile d’albâtre','Fleur d’argent'],
['Dédoublement du prisme','Cristaux','Les ombres se séparent en deux silhouettes.','Ambre limpide','Sève d’ambre'],
['Nacrose','Nacre','Votre reflet achève vos gestes avant vous.','Sérum de stabilisation nacrière','Graine de verre'],
['Nuit de midi','Désert','Le soleil vous paraît cerclé de nuit.','Aube captive','Résine solaire'],
['Glace des noms','Glaces','Les noms propres vous évoquent des couleurs.','Encre du dégel','Mycélium pourpre'],
['Couronne des profondeurs','Océan','Vous voyez une couronne de nacre sur le front des étrangers.','Sel de pleine mer','Perle des marais'],
['Heure des fougères','Forêt','Les feuilles semblent compter les heures à rebours.','Liqueur de la veille','Racine de veille'],
['Deuil des satellites','Orbite','Vous cherchez un satellite absent de toutes les cartes.','Perle du retour','Pétale de nuit'],
['Miroir des mangroves','Marais','Dans les reflets, vos compagnons portent des masques.','Eau des racines','Spores de brume'],
['Larmes de basalte','Volcans','Les statues semblent pleurer de fines perles noires.','Sceau de cendre','Écorce de lune'],
['Parole de cristal','Cristaux','Chaque phrase laisse dans l’air une silhouette géométrique.','Baume mat','Graine de verre'],
['Pluie ascendante','Tropiques','Les gouttes de pluie remontent vers le ciel.','Élixir de pesanteur','Fibre de soie stellaire'],
['Mal des Anciens','Ruines','Vous reconnaissez une demeure où vous n’avez jamais vécu.','',''],
['Treizième heure','Ruines','Une heure inconnue s’intercale entre deux battements de l’horloge.','',''],
['Songe des Portes','Ruines','Vous dessinez de mémoire une Porte qui ne figure dans aucun atlas.','','']
] as const

export const codex=entries.map(([label,climate,symptom,cure,material],i)=>({
  label,climate,symptom,cure,material,
  category:!cure?'Anciens':i<20?'Courante':'Rare',
  severity:!cure?'exceptionnelle':i<20?'légère':'marquée',
  duration:!cure?48:i<20?12:24,
  constraint_text:'Racontez ce signe à un témoin de votre choix. Demandez-lui ce qu’il a observé durant votre dernière escale.',
  adjustment:'Vous pouvez jouer la scène uniquement par missive ou la quitter sans justification.',
  finding:label+' · Milieu associé au récit — '+climate,
  remedy:cure?cure+' · Composant de jeu — '+material:'Remède inconnu. Ouvrir un dossier de recherche auprès du Collège et proposer une fin de scène au patient.'
}))

export function publicCodex(){
  return codex.filter(c=>c.category!=='Anciens').map(({label,climate,symptom,category})=>({label,climate,symptom,category}))
}
