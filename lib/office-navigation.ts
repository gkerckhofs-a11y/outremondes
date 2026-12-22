import {careerServices, professionHref, type CareerFacts} from './career-actions'

// L’origine change le retour, pas le dossier. Conserver les filtres et les ancres métier.
export function officeDestination(href:string){
  const url=new URL(href,'https://outreciel.invalid')
  url.searchParams.delete('origine')
  url.searchParams.sort()
  return url.pathname+url.search+url.hash
}

export function remainingServices(f:CareerFacts,shown:readonly {href:string}[]){
  if(!f.pilot)return []
  const seen=new Set([...careerServices,...shown].map(a=>officeDestination(a.href)))
  const services:{href:string;title:string}[]=[]
  function add(href:string,title:string){
    const key=officeDestination(href)
    if(seen.has(key))return
    seen.add(key)
    services.push({href,title})
  }
  add(professionHref('salons'),'Salons et lectures')
  if(f.lineage)add('/jeu/lignages?vue=recherches','Recherches généalogiques')
  add(professionHref('arts'),'Jardins des Arts')
  add(professionHref('sciences'),'Établissements, sciences et mécénat')
  add(professionHref('expeditions'),'Pistes et études cartographiques')
  add(professionHref('chapitres'),'Ordres de chevalerie')
  add(professionHref('plis'),'Mes plis personnels')
  add('/jeu/ateliers?origine=personnage','Plans et travaux d’atelier')
  add('/jeu/exploration?origine=personnage','Carnets d’exploration')
  add('/jeu/sante?origine=personnage','Santé de mon personnage')
  add('/jeu/voyages?origine=personnage','Voyages civils')
  if(f.souffle)add(professionHref('souffle'),'Institutions du Souffle')
  return services
}
