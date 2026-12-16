import {imperialShops} from './comptoirs-rules'
import type {GateNetwork} from './gate-network'

// Propositions éditoriales uniquement. L’adresse effective appartient à la campagne.
type Site = {world:string;reason:string}
const imperial:Record<string,Site>={
 'lame-et-laurier':{world:'veyr',reason:'Les écoles de service de Veyr forment les officiers qui viennent choisir ici les insignes de leur rang.'},
 'atelier-des-mondes':{world:'kareth',reason:'Entre écoles et ateliers, les savants de Kareth cherchent des instruments à la mesure de leurs recherches sur les Portes.'},
 'grand-grimoire':{world:'sepale',reason:'Les jardins de Sépale réunissent médecins et herboristes. Le pétale de nuit compte parmi les récoltes de ses sites protégés.'},
 'ecrin-de-la-concorde':{world:'halys',reason:'Dans les cités marchandes d’Halys, artistes et mécènes se rencontrent autour des commandes de prestige.'},
 'herbier-des-mondes':{world:'velune',reason:'Les cités riveraines approvisionnent les expéditions. La perle des marais de Vélune donne à l’Herbier une spécialité locale.'},
 'pierres-et-etoiles':{world:'ronce',reason:'Des hauts plateaux de Ronce descendent la silice, le cuivre astral et le minerai d’obsidienne destinés aux ateliers.'},
}
export const curiosities:Record<string,Site>={
 'Cabinet des Mondes perdus':{world:'vespera',reason:'Des inscriptions encore indéchiffrées attirent sur Vespéra les chercheurs et les gardiens des vestiges.'},
 'Échoppe des Mille Soleils':{world:'nevane',reason:'Les entrepôts de Névane rassemblent des lots venus de plusieurs mondes avant leur réexpédition.'},
 'Archives oubliées':{world:'clairval',reason:'Les anciens domaines de fondation ont laissé des droits que seuls les actes impériaux permettent de démêler.'},
 'Bazar des Confins':{world:'neris',reason:'Les haltes de Neris offrent un point de rencontre aux compagnies de passage et aux communautés dispersées.'},
 'Rose des Étoiles':{world:'orvane',reason:'Dans les ports d’Orvane, les capitaines et les Passeurs confrontent leurs récits de traversée.'},
 'Reliquaire du Souffle':{world:'astrea',reason:'Les sanctuaires des trois traditions font d’Astréa une étape naturelle pour les pèlerins.'},
 'Héritage des Cours':{world:'solance',reason:'Les délégations qui préparent leur audience à Solance y chercheraient parures anciennes et souvenirs de cour.'},
 'Vestiges du Voyageur':{world:'teras',reason:'Aux relais de Teras circulent encore les complaintes des voyageurs et la mémoire des serments anciens.'},
 'Comptoir des Naufragés':{world:'selas',reason:'Les équipages reconnaissent les côtes de Sélas à leurs anciennes stations de communication. Leur destinataire demeure inconnu.'},
 'Atelier des Énigmes':{world:'tessyr',reason:'À Tessyr, les cartographes rapprochent les inscriptions de sites éloignés pour retrouver des liaisons oubliées.'},
}

export function suggestedSite(shop:{id:string;name:string}):Site|undefined{
 if(imperialShops.some(s=>s.id===shop.id))return imperial[shop.id]
 return Object.hasOwn(curiosities,shop.name)?curiosities[shop.name]:undefined
}

// Le réseau de transport est déjà limité aux systèmes desservis depuis Solance.
// Un parcours en largeur évite d’énumérer toutes les routes de même longueur.
export function commercialRoutes(network:GateNetwork){
 const routes=new Map<string,string[]>()
 const start=network.systemByName.get('Solance')
 if(!start)return routes
 const queue=[start.id]
 routes.set(start.name,[start.name])
 for(const id of queue){
   const current=network.systemById.get(id)!
   for(const next of network.neighbours.get(id)??[]){
     const target=network.systemById.get(next)!
     if(routes.has(target.name))continue
     routes.set(target.name,[...routes.get(current.name)!,target.name])
     queue.push(next)
   }
 }
 return routes
}
