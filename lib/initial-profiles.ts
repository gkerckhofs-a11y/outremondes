// Editorial proposals for the published Atlas only. Unknown climates remain unclassified.
const historical:Record<string,[string,number]>={
 meros:['Plaine',1],ilyne:['Vergers',1],ronce:['Altitude',2],selas:['Océan',3],
 veyr:['Cités',1],dravenn:['Forges',2],ostel:['Glaces',3],halys:['Cités',1],
 nevane:['Plaine',2],caldris:['Désert',3],astrea:['Cités',1],lumea:['Vallée',1],
 sepale:['Vergers',1],kareth:['Ateliers',1],nacrel:['Nacre',3],tessyr:['Désert',3],
 orvane:['Cités',1],velune:['Océan',2],asterne:['Plaine',2],solance:['Cités',1],
 clairval:['Plaine',1],teras:['Plaine',2],marn:['Plaine',2],neris:['Plaine',2],vespera:['Glaces',3]
}
const terrain:Record<string,[string,number]>={
 Delta:['Delta',3],Forêt:['Forêt',2],Littoral:['Océan',2],Montagne:['Altitude',3],Prairie:['Plaine',1],
 Vallée:['Vallée',2],Lac:['Lac',2],Plaine:['Plaine',1],Plateau:['Altitude',2],Canyon:['Canyon',3],
 Marais:['Marais',4],Aride:['Désert',3],Polaire:['Glaces',4],Volcanique:['Volcans',4]
}
export const related:Record<string,string>={Delta:'Marais',Plaine:'Forêt',Vergers:'Forêt',Lac:'Océan',Vallée:'Altitude',Canyon:'Altitude',Forges:'Volcans',Ateliers:'Cristaux',Cités:'Orbite'}
export function initialProfile(w:{id:string;biome:string;noticeOnly?:boolean}){
 if(w.noticeOnly)return null
 const profile=Object.hasOwn(historical,w.id)?historical[w.id]:Object.hasOwn(terrain,w.biome)?terrain[w.biome]:null
 return profile?{climate:profile[0],grade:profile[1]}:null
}
