/** Les paramètres du guide ne contiennent ni le dossier lu ni les données du joueur. */
const contexts:Record<string,[string,string,string]>={
 archives:['Les Archives','Le catalogue réunit les ouvrages de votre Maison. Les confidences de votre personnage se lisent séparément dans ses chroniques.','Maison'],
 guerre:['La Salle de guerre','Sélectionnez un monde ou une formation sur la carte. Un ordre exige une autorisation de commandement valide.','Maison'],
 intendance:['L’Intendance','Les comptes de la Maison sont distincts de votre bourse. Préparer un acte ne suffit pas pour le signer.','Maison'],
 conseil:['Le Conseil','Ouvrez un dossier pour suivre les débats. Les scrutins qui attendent votre voix figurent aussi dans Aujourd’hui.','Maison'],
 house:['Ma Maison','Consultez les chroniques et les décisions du Conseil. Les mandats déterminent les actes que vous pouvez signer.','Maison'],
 person:['Mon personnage','Dans Carrière, votre bureau indique vos services et les compétences requises. Vos confidences restent dans Chroniques.','Métier'],
 mail:['Correspondances','Pour nouer un premier contact, écrivez à un personnage de votre Maison en le recherchant dans l’annuaire.','Relations'],
 court:['Vie impériale','Retrouvez les rendez-vous de la cour et les rencontres. Consultez chaque invitation pour connaître ses conditions.','Relations'],
 atlas:['L’Atlas','Parcourir les mondes ne déplace pas votre personnage. Préparez votre passage dans les voyages civils.','Voyages'],
 books:['La Bibliothèque impériale','La recherche globale retrouve les règles et les personnes. Les chroniques de votre Maison sont dans ses Archives.','Tout'],
}
export const contextFor=(key:string)=>Object.hasOwn(contexts,key)?contexts[key]:undefined
export function helpPath(path:string,section:string,palace:string|null|undefined){
 const key=path.startsWith('/atlas')||path==='/jeu/voyages'?'atlas':palace&&contextFor(palace)?palace:section
 return '/jeu?vue=guide'+(contextFor(key)?'&origine='+key:'')
}
