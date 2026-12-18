// The registry assigns a home system before the company can be hired.
export const captains=[
  ['veuves','Les Veuves du Silence','Ariane Vey','Un voile noir sur leurs hublots annonce la capture d’un dignitaire.','#41203c','M30 14Q6 35 30 55Q21 34 30 14M50 14Q74 35 50 55Q59 34 50 14',4,18,1,7],
  ['soleil','La Compagnie du Soleil Noir','Gaspard Nol','D’anciens commis de douane qui lisent un manifeste de fret au premier coup d’œil.','#6d3021','M40 11L45 26L62 21L52 35L62 49L45 44L40 59L35 44L18 49L28 35L18 21L35 26Z',5,17,3,3],
  ['chiens','Les Chiens de l’Éclipse','Zélie Barral','Leurs équipages répètent les abordages au son du tambour de marine.','#263e55','M17 16L36 27L40 20L44 27L63 16L54 43L40 56L26 43Z',4,16,2,4],
  ['porte','Les Frères de la Dernière Porte','Cyprien Lorn','Les balises oubliées des Marches leur servent de postes de guet.','#224442','M20 53V30A20 20 0 0 1 60 30V53H50V30A10 10 0 0 0 30 30V53Z',3,13,2,4],
  ['main','La Main de Velours','Sabine d’Orvel','Leurs officiers parlent la langue des salons et rendent les captifs en habit de cour.','#65203a','M37 55L29 37Q14 39 15 27Q25 23 32 31L40 10L48 31Q55 23 65 27Q66 39 51 37L43 55Z',6,21,1,9],
  ['naufrages','Les Naufragés de l’Aube','Basile Coran','Une flottille assemblée avec les débris d’un même convoi disparu.','#305267','M15 35H65L53 49H27ZM37 12V31H20ZM43 19L59 31H43Z',2,9,2,2],
  ['cendres','Le Pavillon des Cendres','Olympe Saël','Ils portent au col un éclat de verre de leur port incendié.','#502623','M40 57Q13 52 24 24L33 33L42 9L46 31L55 22Q68 48 40 57Z',5,20,2,5],
  ['loups','Les Loups du Septentrion','Viktor Alven','Leurs vigies reconnaissent les yachts de la noblesse à leur sillage.','#26324e','M40 9L45 30L65 35L45 40L40 59L35 40L15 35L35 30Z',4,15,2,6],
  ['lys','La Compagnie du Lys Brisé','Héloïse Vern','Les héritiers déchus de trois lignages ont cousu leurs rubans au même étendard.','#422957','M40 10Q58 27 40 41Q22 27 40 10M16 28Q33 24 36 42Q17 43 16 28M49 49L60 34L68 44ZM30 46H45L37 58Z',3,12,2,5],
  ['nacre','Les Écumeurs de Nacre','Émile Sorel','Leurs pilotes ont appris à suivre les transports de Nacre entre deux Portes.','#145058','M40 12Q18 32 21 43Q40 65 59 43Q62 32 40 12M40 25Q29 36 31 41Q40 50 49 41Q51 36 40 25',6,19,3,3],
  ['sentinelles','Les Sentinelles Déchues','Diane Lorac','Leur ancien régiment a disparu des registres, mais la relève se fait toujours à l’heure.','#394334','M17 22L40 12L63 22L57 43L40 57L23 43ZM40 21L30 35L40 48L50 35Z',5,16,3,4],
  ['pacte','Le Pacte des Sans-Monde','Naël Voss','Chaque bâtiment élit une voix au conseil qui choisit les prochaines prises.','#433837','M16 35L33 14H47L64 35L47 56H33ZM26 35L40 48L54 35L40 22Z',2,10,2,3]
] as const
const crossings={
  veuves:['Le Requiem','Une étoffe noire glisse sur le hublot du sas. À la réouverture des portes, Ariane Vey vous tend une plume. Sur le registre des prises, il ne manque que votre signature.'],
  soleil:['Le Droit de visite','Les douaniers ont contrôlé chaque caisse et salué votre pilote. Gaspard Nol revient sur ses pas. « Une dernière pièce à déclarer. » Son gant se pose sur votre épaule.'],
  chiens:['La Mordante','Trois coups sourds traversent la coque. Au quatrième, la cloison cède. Zélie Barral arrête ses fusiliers d’un geste et vous fait passer entre leurs rangs. Le tambour bat toujours.'],
  porte:['Le Dernier Fanal','Une balise réclame votre assistance dans un dialecte oublié. Votre pilote répond. La voix de Cyprien Lorn résonne alors derrière vous. « Cela fait des années que personne ne me répond dans cette langue. »'],
  main:['La Bienséance','Au salon, le quatuor joue encore. Sabine d’Orvel vous présente son bras. « Souriez, je vous prie. » Les deux hommes qui ferment la marche emportent déjà vos bagages.'],
  naufrages:['La Seconde Chance','Un canot de fortune heurte le sas. Les rescapés montent à bord, grelottants. Quand Basile Coran vous rend la couverture que vous lui avez offerte, ses hommes tiennent la passerelle.'],
  cendres:['La Braise','Les lampes s’éteignent une à une dans la coursive. Une lueur rouge danse sur le col d’Olympe Saël. Vous la suivez jusqu’au seul sas encore éclairé. Il donne sur son bâtiment.'],
  loups:['Le Boréal','Le yacht que vous deviez rejoindre dérive derrière la lune. Viktor Alven vous attend à sa coupée avec votre portrait miniature à la main. « La ressemblance est frappante. »'],
  lys:['La Part maudite','Héloïse Vern s’incline à la manière de l’ancienne cour. Elle prononce votre nom, puis celui de vos ancêtres. Au dernier, ses officiers vous désarment avec la même révérence.'],
  nacre:['Le Reflet','Un éclat nacré double chaque étoile derrière la verrière. Une seconde passerelle apparaît contre la vôtre. Émile Sorel, de l’autre côté du verre, vous fait signe de le rejoindre. Le sas s’ouvre.'],
  sentinelles:['La Relève','À l’heure exacte du changement de quart, une compagnie en uniforme prend position. Diane Lorac lit votre nom sur la feuille de service. Les gardes qui vous escortent portent tous la même marque de galon décousu.'],
  pacte:['La Voix commune','Autour de vous, les capitaines lèvent chacun un jeton de cuivre. Naël Voss compte les voix, puis vous ouvre la porte de la cabine de garde. « À une voix près, vous repartiez libre. »']
} as const
export const registry=captains.map(([id,name,captain,story,color,mark,price,chance,capacity,ransom])=>({id,name,captain,story,color,mark,price,chance,capacity,ransom,ship:crossings[id][0],boarding:crossings[id][1],portrait:`/art/course/capitaines/${id}.webp`}))
