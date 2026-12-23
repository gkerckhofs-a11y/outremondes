import type {DailyItem} from './daily-agenda'
export type ActionSection='mail'|'house'|'person'|'court'
export type PendingAction=DailyItem & {section:ActionSection}
export type ActionSummary={total:number;mail:number;house:number;person:number;court:number}
export const emptyActions:ActionSummary={total:0,mail:0,house:0,person:0,court:0}
export const actionPath='/jeu/notifications?filtre=actions'
export function summarizeActions(items:PendingAction[]):ActionSummary{
 const counts={...emptyActions}
 for(const item of items){counts[item.section]++;counts.total++}
 return counts
}
