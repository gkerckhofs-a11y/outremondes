import { catalogue } from './catalogue'
import type { Banner, CampaignChapter, PublicPlace } from './campaign-replay'
import { battleVerdict, resolveLand, type Army, type Order, type Site } from './war-resolver'

export const exerciseTitle = 'La campagne de Ronce'
export const exerciseLegion = 'exercice-legion-des-verrieres'
const field = ['ilyne','ronce','selas']
const banners = new Map<string,Banner>(catalogue.houses.filter(h => ['valdrenn','ordan'].includes(h.id))
  .map(h => [h.id,{id:h.id,name:h.name,shield:'/art/'+h.id+'.png'}]))

// All positions, commands and participants belong to this in-memory exercise.
export function campaignExercise(approvedArt: ReadonlySet<string> = new Set()): CampaignChapter[] {
  const sites:Site[] = field.map(id => ({id,system:'Meros',holder:id==='ilyne'?'valdrenn':'ordan',
    controller:id==='ilyne'?'valdrenn':'ordan',ancestral:null,fort:false}))
  const personnel = [
    {id:exerciseLegion, house:'valdrenn', origin:'ilyne', name:'Légion des Verrières', commander:'Lady Isaline des Verrières', size:3},
    {id:'exercice-veilleurs',house:'ordan', origin:'ronce', name:'Veilleurs de Ronce', commander:'Lord Elian de Ronce', size:1},
    {id:'exercice-garde-de-selas',house:'ordan', origin:'selas', name:'Garde de Sélas', commander:null, size:3},
  ]
  let forces:Army[] = personnel.map(g => ({id:g.id,house:g.house,origin:g.origin,
    units:Array.from({length:g.size},(_,i) => ({id:g.id+'-'+i,paid:true}))}))
  function frame():PublicPlace[] {
    return sites.map(s => {
      const w=catalogue.planets.find(w => w.id===s.id)!
      const g=forces.find(g => g.origin===s.id), p=personnel.find(p => p.id===g?.id)
      return {id:w.id,name:w.name,system:w.system,orbital:false,art:approvedArt.has(w.id),
        holder:banners.get(s.holder)!,controller:banners.get(s.controller)!,fort:s.fort,blockade:false,
        force:p ? {id:p.id,name:p.name,commander:p.commander,house:banners.get(p.house)!} : null}
    })
  }
  const campaignOrders:Record<string,Order>[] = [
    {[exerciseLegion]:{action:'attaquer',target:'ronce'}},
    {[exerciseLegion]:{action:'attaquer',target:'selas'}},
    {[exerciseLegion]:{action:'tenir',retreats:['ilyne']}, 'exercice-garde-de-selas':{action:'attaquer',target:'ronce'}},
  ]
  return campaignOrders.map((orders,index) => {
    const start=frame()
    const result=resolveLand(sites,forces,orders)
    const dispatches=result.positions.map(p => {
      const battle=result.battles.find(b => b.defenders?.group===p.id || b.attackers.some(side => side.group===p.id))
      return {army:p.id,origin:p.origin,destination:p.place,site:battle?.site??null,retreat:!!p.retreat,
        verdict:battle ? battleVerdict(battle,p.id) : null}
    })
    for (const [site,house] of Object.entries(result.captures)) sites.find(s => s.id===site)!.controller=house
    const owners=new Map(forces.map(g => [g.id,g.house]))
    forces=result.positions.flatMap(p => p.place ? [{id:p.id,house:owners.get(p.id)!,origin:p.place,
      units:p.units.map(id => ({id,paid:true}))}] : [])
    return {cycle:index+1,partial:false,start,end:frame(),dispatches}
  })
}
