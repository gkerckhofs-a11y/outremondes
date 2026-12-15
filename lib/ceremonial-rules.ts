// Navigation and labels; server actions still verify the actual permissions.
export const ceremonialsPath='/jeu/politique?vue=saison&registre=ceremonials'
type SkillHolder={skills:readonly string[];profession:string|null}
export const canPrepareCeremony=(p:Pick<SkillHolder,'skills'>)=>p.skills.includes('PROTOCOLE')||p.skills.includes('CEREMONIAL')
export const canDraftEtiquette=(p:SkillHolder)=>p.profession==='GARDIEN_CEREMONIALS'&&p.skills.includes('PROTOCOLE')
export type CeremonyPayload={deroule:string;ordreA:string;ordreB:string;carton:string}
export const chosenOrder=(p:CeremonyPayload,choice:'A'|'B')=>choice==='A'?p.ordreA:p.ordreB
