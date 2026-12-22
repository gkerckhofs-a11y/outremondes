export type FormationKind = 'legion' | 'flotte'
export type FormationImage = { src: string; alt: string; signature?: string }
export const formationArt: Record<FormationKind, FormationImage> = {
  legion: { src: '/art/fresques/legion-en-marche.webp', alt: 'Une légion en marche sous ses étendards' },
  flotte: { src: '/art/fresques/bataille-des-clefs.webp', alt: 'Vaisseaux de ligne et escorte devant une Porte du Ciel' },
}
export const artStudio = '/jeu/illustrations-militaires'
export const commissionLink = (id: string) => artStudio + '?formation=' + encodeURIComponent(id) + '#maison'

// Chaque planche regroupe deux panoramas, affichés séparément dans la fiche.
const ducalArt:Record<string,[string,string,string]>={
  varkhan:['Varkhan','Citadelle de fer en orbite au-dessus de Veyr','Les légionnaires de Veyr sous la bannière à la tour d’argent'],
  valdrenn:['Valdrenn','Les serres de la flotte au-dessus des plaines de Meros','Défilé sous le cerf couronné dans les blés de Meros'],
  sereim:['Sereïm','La double proue aux clefs d’or dans le ciel de Halys','Les manteaux bleus sur les marches du port de Halys'],
  aelys:['Aelys','Un croissant d’argent autour d’un cristal au-dessus d’Astréa','La garde en blanc et violet sur les passerelles d’Astréa'],
  kryos:['Kryos','Les anneaux de la flotte dans les glaces de Kareth','La colonne de Kareth sous la neige des fonderies'],
  ordan:['Ordan','Les voiles solaires au-dessus des océans d’Orvane','Débarquement sous l’étoile d’or sur les falaises d’Orvane'],
}
export function formationVisual(kind:FormationKind,house:string,picture?:FormationImage):FormationImage & {panel?:FormationKind;banner?:string}{
  if(picture)return picture
  if(!Object.hasOwn(ducalArt,house))return formationArt[kind]
  const [banner,fleet,legion]=ducalArt[house]
  return {src:'/art/formations/'+house+'.webp',alt:(kind==='flotte'?fleet:legion)+' · Maison '+banner,panel:kind,banner}
}

export const recruitmentArt:Record<FormationKind,Record<string,FormationImage>>={
  legion:{
    defile:{src:'/art/fresques/defile-imperial.webp',alt:'Défilé impérial'},
    armes:{src:'/art/fresques/presentation-des-armes.webp',alt:'Présentation des armes'},
  },
  flotte:{
    portes:{src:'/art/fresques/guerre-des-trois-portes.webp',alt:'Guerre des Trois Portes'},
    port:{src:'/art/fresques/port-du-ciel.webp',alt:'Port du Ciel'},
  },
}
