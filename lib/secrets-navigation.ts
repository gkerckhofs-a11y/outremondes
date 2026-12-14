import { secretsPath } from './secrets-rules'

// Private dossiers are part of Mon Nexus. Keep every legacy URL and all server guards.
export const researchTabs=[
 ['recherches','Mes recherches','Retrouvez les fragments de vérité confiés à votre personnage.'],
 ['curiosites','Mes curiosités','Examinez les inscriptions des objets en votre possession.'],
 ['carnet','Mon carnet de recherches','Conservez vos notes et les inscriptions recueillies.'],
 ['localisations','Mes localisations','Retrouvez les concordances stellaires obtenues.'],
 ['transmissions','Mes transmissions','Échangez des copies de documents avec vos contacts.'],
 ['cercles','Mes cercles de recherche','Partagez certains documents avec vos compagnons de recherche.'],
] as const
export type ResearchView=typeof researchTabs[number][0]
export function isResearchView(view?:string|null):view is ResearchView {
 return researchTabs.some(([id])=>id===view)
}
export const secretHref=(view:string)=>secretsPath+'?vue='+encodeURIComponent(view)
export const researchHome=secretHref('recherches')
export function researchTitle(view:ResearchView){return researchTabs.find(([id])=>id===view)![1]}
export const researchIntro='Certains collectionnent les richesses, d’autres les fragments de vérité. Retrouvez ici les curiosités acquises au fil de vos voyages, les inscriptions recueillies et les secrets que vous avez arrachés au silence des étoiles.'
export const atlasSecretTabs=[['astrolabe','Interroger'],['gazette','Gazette des curiosités']] as const
