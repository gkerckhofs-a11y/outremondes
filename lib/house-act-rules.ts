import { localFreight, materials, projectCosts } from './economy-rules'

export const houseActKinds=['construction','convoi','budget','vente','alliance'] as const
export const houseActGroups=['intendance','diplomatie'] as const
export type HouseActGroup=typeof houseActGroups[number]
export type HouseActKind=typeof houseActKinds[number]
export const houseActSkills:Record<HouseActKind,readonly string[]>={
 construction:['GESTION','INGENIERIE'],
 convoi:['LOGISTIQUE'],
 budget:['GESTION','COMPTES'],
 vente:['NEGOCE'],
 alliance:['CONTRATS','PROTOCOLE'],
}
export const houseActGroup=(kind:HouseActKind):HouseActGroup=>kind==='alliance'?'diplomatie':'intendance'
export const canPrepareHouseAct=(skills:readonly string[],kind:HouseActKind)=>houseActSkills[kind].some(s=>skills.includes(s))
export const houseActModels=[
 ['entrepôt/entrepôt','Construire un entrepôt'],
 ['fortification/fortification','Construire une fortification'],
 ['chantier naval/chantier naval','Construire un chantier naval'],
 ['réparer/entrepôt','Réparer un entrepôt'],
 ['réparer/fortification','Réparer une fortification'],
 ['réparer/exploitation','Réparer une exploitation'],
 ['réparer/chantier naval','Réparer un chantier naval'],
] as const
export function houseActModel(model:string){
 const entry=houseActModels.find(([id])=>id===model)
 if(!entry)return null
 const [task]=entry[0].split('/')
 const cost=projectCosts[task as keyof typeof projectCosts]
 return {id:entry[0],label:entry[1],cost}
}
export const houseActFreight=localFreight
export type ConstructionDraft={fief:string;modèle:string}
export type FreightDraft={origine:string;destination:string;v:string;a:string;n:string}
export const budgetFields=[
 ['fiefs','Recettes des fiefs','recette'],
 ['commerce','Recettes commerciales','recette'],
 ['autres_recettes','Autres recettes','recette'],
 ['administration','Administration et fiscalité','charge'],
 ['entretien','Entretien et ravitaillement','charge'],
 ['investissements','Investissements','charge'],
 ['autres_charges','Autres charges','charge'],
] as const
export type BudgetField=typeof budgetFields[number][0]
export type BudgetDraft={periode:string;titre:string}&Record<BudgetField,string>
export type SaleDraft={fief:string;matière:typeof materials[number];quantité:string;prix:string}
export type AllianceDraft={maison:string;titre:string;texte:string}
export type HouseActPayload=ConstructionDraft|FreightDraft|BudgetDraft|SaleDraft|AllianceDraft
export function budgetSummary(payload:BudgetDraft){
 const recettes=budgetFields.filter(([, ,side])=>side==='recette').reduce((n,[k])=>n+Number(payload[k]),0)
 const charges=budgetFields.filter(([, ,side])=>side==='charge').reduce((n,[k])=>n+Number(payload[k]),0)
 return {recettes,charges,solde:recettes-charges}
}
export const houseActTitles:Record<HouseActKind,string>={
 construction:'Préparer un ouvrage',convoi:'Préparer un convoi',budget:'Préparer un budget prévisionnel',
 vente:'Préparer une offre collective',alliance:'Préparer un projet d’alliance',
}
export const houseActStates=['brouillon','transmis','à corriger','refusé','signé','retiré'] as const
export type HouseActState=typeof houseActStates[number]
export function houseActCost(payload:HouseActPayload){
 if('modèle' in payload){
  const m=houseActModel(payload.modèle)
  return m?m.cost.C+' C et '+m.cost.A+' A à la clôture':'Modèle indisponible'
 }
 if('periode' in payload){
  const b=budgetSummary(payload)
  return 'Cycle '+payload.periode+' · '+b.recettes+' C de recettes estimées · '+b.charges+' C de charges estimées · solde '+b.solde+' C'
 }
 if('matière' in payload)return payload.quantité+' '+payload.matière+' · '+payload.prix+' C pour le lot entier'
 if('maison' in payload)return 'Projet de traité · aucune ratification ni obligation avant la procédure des Conseils.'
 return houseActFreight.cost+' C réservé à la signature ; '+[payload.v+' V',payload.a+' A',payload.n+' N'].join(' · ')
}
