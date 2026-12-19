export const orders = [
['Grand Cordon de l’Imperium','Un service exceptionnel qui a changé le cours de l’histoire impériale.'],
['Étoile des Six Soleils','La sauvegarde de l’Imperium ou de l’unité des six Maisons ducales.'],
['Croix de la Couronne','Un acte de dévouement extraordinaire envers la personne de l’Empereur.'],
['Croix de la Vaillance','Un acte de bravoure au combat, quel que soit le rang du combattant.'],
['Aigle des Légions','Un commandement terrestre décisif pour le sort d’une campagne.'],
['Étoile des Amiraux','Une victoire orbitale ou une manœuvre navale remarquable.'],
['Médaille des Routes Sûres','La protection d’un convoi ou la réouverture d’une route menacée.'],
['Étoile du Secours impérial','Un sauvetage, une mission humanitaire ou un secours apporté en pleine épidémie.'],
['Rose des Confins','La découverte et la reconnaissance d’un monde inconnu.'],
['Clé des Anciens','Une découverte archéologique ou une avancée scientifique majeure.'],
['Balance d’Or','Une initiative commerciale dont la prospérité profite à plusieurs mondes.'],
['Plume impériale','Une œuvre artistique, littéraire ou historique qui enrichit la mémoire de l’Imperium.'],
['Lys de la Concorde','Une médiation qui rétablit la paix ou dénoue une crise.'],
['Médaille du Premier Serment','Une contribution personnelle aux premiers jours de l’Imperium.'],
['Laurier du Mérite impérial','Un service remarquable qui ne relève d’aucune autre distinction.']
] as const

export const ranks = ['Unique','Bronze','Argent','Or']
export const uniqueOrder = (order:number) => [0,1,2,13].includes(order)
export const normaliseHonour = (s:string) => s.normalize('NFD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,' ').trim()
export function reservedHonour(label:string) {
  const value=' '+normaliseHonour(label)+' '
  return orders.some(([title])=>value.includes(' '+normaliseHonour(title)+' '))
}
export function promotion(order:number, previous:number) {
  if(!Number.isInteger(order)||!orders[order]||!Number.isInteger(previous)||previous<0) return null
  if(uniqueOrder(order)) return previous===0 ? {rank:0,gain:0} : null
  return previous<3 ? {rank:previous+1,gain:[3,2,3][previous]} : null
}
