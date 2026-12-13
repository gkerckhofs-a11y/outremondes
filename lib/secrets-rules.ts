export const secretsPath='/jeu/secrets'
export const secretsOfficePath='/regie/secrets'
export const secretsFlag=()=>process.env.OUTRECIEL_SECRETS_V61==='1'
export const families=['astronomie','cryptographie','héraldique','généalogie','religion','mathématiques','arts','archéologie','technologie','histoire'] as const
export const difficulties=['accessible','intermédiaire','complexe','grand mystère'] as const
export const ATTEMPT_LIMIT=12
export const ATTEMPT_WINDOW=10*60*1000
export type Coordinates={sector:string;bearing:string;resonance:string;orbit:string}
export function normalizeCoordinates(value:Coordinates):Coordinates|null{
 const raw=[value.sector,value.bearing,value.resonance]
 if(!raw.every(x=>typeof x==='string'&&/^[A-Za-z0-9]{4}$/.test(x.trim())))return null
 const sector=value.sector.trim().toUpperCase(),bearing=value.bearing.trim().toUpperCase(),resonance=value.resonance.trim().toUpperCase(),orbit=value.orbit?.trim()
 if(![sector,bearing,resonance].every(x=>typeof x==='string'&&/^[A-Z0-9]{4}$/.test(x))||typeof orbit!=='string'||!/^\d{2}$/.test(orbit)||orbit==='00')return null
 return {sector,bearing,resonance,orbit}
}
export const coordinateString=(c:Coordinates)=>[c.sector,c.bearing,c.resonance,c.orbit].join('-')
export function remainingCopies(cap:number,allocated:number,granted:number){
 if(![cap,allocated,granted].every(n=>Number.isSafeInteger(n)&&n>=0)||allocated+granted>cap)throw Error('Plafond d’exemplaires incohérent.')
 return cap-allocated-granted
}
