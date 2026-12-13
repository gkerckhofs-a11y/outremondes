// Initial barème: activation only after the staging acceptance checks.
export const NEXUS = Object.freeze({ hp:3, armour:1, freeMinutes:5, maxMinutes:10,
  minute:60_000, shieldActive:300_000, shieldCycle:600_000,
  firstAid:60_000, healPerHp:120_000, repair:120_000, requestLifetime:86_400_000 })
export function damage(hp:number,armour:number,hits:number) {
  if (![hp,armour,hits].every(Number.isSafeInteger) || hp<0 || hp>NEXUS.hp || armour<0 || armour>NEXUS.armour || hits<1 || hits>4) throw Error('Dégâts invalides')
  return {hp:Math.max(0,hp-Math.max(0,hits-armour)),armour:Math.max(0,armour-hits)}
}
export function stasisMinute(minute:number,available:number) {
  if (minute>=NEXUS.maxMinutes) return 'expire' as const
  if (available>=1) return 'burn' as const
  return minute<NEXUS.freeMinutes?'free' as const:'expire' as const
}
export function shieldWindow(start:number) {
  return {activeUntil:start+NEXUS.shieldActive,cooldownUntil:start+NEXUS.shieldCycle}
}
export const nexusEnabled=()=>process.env.OUTRECIEL_NEXUS_V1==='1'

// Ordinary injury and medical care can be opened without authorizing lethal missions or shields.
export const nexusHealthEnabled=()=>nexusEnabled()||process.env.OUTRECIEL_NEXUS_HEALTH==='1'
