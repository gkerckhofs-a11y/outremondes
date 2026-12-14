// Live strength is privileged, regardless of what an observer has previously
// learned. Dated intelligence is never treated as a live count.
export type StrengthAccess={projection:boolean;registry?:boolean;command?:boolean;ownLord?:boolean}
export function mayReadStrength(a:StrengthAccess){
 return !a.projection&&Boolean(a.registry||a.command||a.ownLord)
}
export function visibleStrength(count:number,a:StrengthAccess):number|undefined{
 return mayReadStrength(a)?count:undefined
}
