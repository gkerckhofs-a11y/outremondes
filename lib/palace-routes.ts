export const palaceRoot='/jeu/ma-maison'
export const palaceTabs=[
  ['intendance','Intendance'],['conseil','Conseil'],['guerre','Salle de guerre'],
  ['compagnons','Administration'],['domaines','Domaines'],['vassalite','Vassalité'],['archives','Archives'],
] as const
export const councilRooms=[
  ['salle','Salle du Conseil'],['ordre','Ordre du jour'],['scrutins','Scrutins'],
  ['diplomatie','Diplomatie'],['actes','Registre des actes'],
] as const
export const councilHref=(id:string)=>'/jeu/politique?vue=conseil&salon='+id
export const diplomaticActsPath=councilHref('diplomatie')+'&registre=preparation'
export const diplomaticCredentialsPath=councilHref('diplomatie')+'&registre=creances'
export const warRooms = [
  ['table','Table de guerre','/jeu/ma-maison?onglet=guerre'],
  ['recrutement','Recrutement','/jeu/ma-maison?onglet=guerre&salon=recrutement'],
  ['etat-major','État-major','/jeu/ma-maison?onglet=guerre&salon=etat-major'],
  ['logistique','Logistique','/jeu/ma-maison?onglet=guerre&salon=logistique'],
  ['renseignement','Renseignement','/jeu/chroniques-militaires'],
  ['ordres','Ordres du cycle','/jeu/ma-maison?onglet=guerre&salon=ordres'],
  ['rapports','Rapports militaires','/jeu/ma-maison?onglet=guerre&salon=rapports'],
] as const
export const warHref = (room = 'table') => warRooms.find(([id])=>id===room)?.[2] ?? warRooms[0][2]
export function warRoom(path:string,q:{get:(key:string)=>string|null}) {
  if(path==='/jeu/chroniques-militaires')return 'renseignement'
  if(path==='/jeu/flottilles'||path==='/jeu/alliances-militaires')return 'logistique'
  if(path==='/jeu/illustrations-militaires'||path==='/jeu/armees')return 'etat-major'
  return warRooms.find(([id])=>id===q.get('salon'))?.[0] ?? 'table'
}
export const palaceHref=(tab:string)=>tab==='accueil'?palaceRoot:tab==='conseil'?councilHref('salle'):palaceRoot+'?onglet='+tab
export const administrationRooms=[
 ['membres','Membres'],['gouvernement','Gouvernement'],['mandats','Nominations'],['recrutement','Recrutement'],['preferences','Préférences'],['journal','Journal des décisions']
] as const
export const administrationHref=(room:string)=>palaceHref('compagnons')+'&salon='+room
export const financeNominations=administrationHref('mandats')+'#finances-maison'
export const dutyNominations=administrationHref('mandats')+'#fonctions-service'
export const governmentHref=administrationHref('gouvernement')
export const nominationHref=({member,role,remove}:{member?:string;role?:string;remove?:boolean}={})=>
  administrationHref('mandats')+(member?'&membre='+encodeURIComponent(member):'')+
  (role?'&fonction='+encodeURIComponent(role):'')+(remove?'&decision=retirer':'')+'#nominations'
export const administrationRoom=(path:string,q:{get:(key:string)=>string|null})=>path==='/recrutement'||q.get('salon')==='casting'?'recrutement':administrationRooms.find(([id])=>id===q.get('salon'))?.[0]??'membres'
export const houseActsPath=palaceHref('intendance')+'&salon=actes'
export const stewardshipRooms=[
 ['synthese','Tableau de bord',palaceHref('intendance')],['tresorerie','Trésorerie',palaceHref('intendance')+'&salon=tresorerie'],
 ['actes','Actes à signer',houseActsPath],['depots','Dépôts et constructions','/jeu/intendance'],['fiscalite','Fiscalité','/jeu/fiscalite'],
 ['comptoirs','Bourse des matières','/jeu/comptoirs'],['convois','Convois','/jeu/convois'],['journal','Journal',palaceHref('intendance')+'&salon=journal']
] as const
export function stewardshipRoom(path:string,q:{get:(key:string)=>string|null}){
 if(path==='/jeu/intendance')return q.get('vue')==='argentier'?'tresorerie':'depots'
 if(path==='/jeu/fiscalite')return 'fiscalite'
 if(path==='/jeu/comptoirs')return 'comptoirs'
 if(path==='/jeu/convois')return 'convois'
 return q.get('cycle')||q.get('nature')||q.get('monde')?'journal':['tresorerie','journal','actes'].includes(q.get('salon')??'')?q.get('salon')!:'synthese'
}
export const domainRooms=[
 ['registre','Registre des domaines',palaceHref('domaines')],
 ['revendications','Revendications territoriales',palaceHref('domaines')+'&salon=revendications']
] as const
export const claimsPath=domainRooms[1][2]
export const domainRoom=(q:{get:(key:string)=>string|null})=>q.get('salon')==='revendications'?'revendications':'registre'
export const palaceDescriptions:Record<string,string>={intendance:'Budget, ressources et commerce collectif',conseil:'Délibérations, scrutins et diplomatie',guerre:'Formations, opérations et renseignement',lignage:'Dynastie, générations et unions',compagnons:'Membres, mandats et recrutement',domaines:'Fiefs, ressources et ambitions territoriales',vassalite:'Suzeraineté, rang et serments',archives:'Bibliothèque de la Maison, lignage et registres'}
export function palaceContext(path:string, q:{get:(key:string)=>string|null}, house:string) {
  const view=q.get('vue'), label=q.get('onglet')
  if(path===palaceRoot || path===palaceRoot+'/lignage') {
    if(path.endsWith('/lignage')||label==='lignage') return 'archives'
    if(label==='conseil'||label==='diplomatie') return 'conseil'
    if(label==='gestion'||label==='membres') return 'compagnons'
    if(label==='synthese')return 'intendance'
    return palaceTabs.find(([key])=>key===label)?.[0] || 'accueil'
  }
  if(path==='/jeu/politique' && (view==='conseil'||!view)) return q.get('salon')==='guerre'?'guerre':'conseil'
  if(['/jeu/armees','/jeu/table-de-guerre','/jeu/flottilles','/jeu/alliances-militaires','/jeu/chroniques-militaires','/jeu/illustrations-militaires'].includes(path))return 'guerre'
  if(path==='/jeu/registre'||path==='/jeu/lignages'||path==='/maisons/'+house+'/lignage'&&q.get('palais')==='lignage')return 'archives'
  if(path==='/recrutement')return 'compagnons'
  if(path==='/jeu/fiscalite'||path==='/jeu/convois'||path==='/jeu/comptoirs'||path==='/jeu/intendance' && view!=='personnel')return 'intendance'
  if(path.startsWith('/personnages/') && ['compagnons','lignage','conseil'].includes(q.get('palais')||''))return q.get('palais')==='lignage'?'archives':q.get('palais')!
  return null
}
export function councilRoom(path:string,q:{get:(key:string)=>string|null}) {
  return councilRooms.find(([id])=>id===q.get('salon'))?.[0] || (q.get('dossier')?'ordre':'salle')
}

export const archiveRooms=[['catalogue','Catalogue'],['fondation','Textes fondateurs'],['chroniques','Chroniques de Maison'],['lignage','Lignage'],['portraits','Portraits'],['oeuvres','Écrits et Complaintes'],['registres','Actes et registres']] as const
export const archiveHref=(room:string)=>palaceHref('archives')+(room==='catalogue'?'':'&salon='+room)
export function archiveRoom(q:{get:(key:string)=>string|null}){
 if(q.get('onglet')!=='archives')return 'lignage'
 return archiveRooms.find(([id])=>id===q.get('salon'))?.[0]??'catalogue'
}

export const commandHref=(formation:string,candidate?:string)=>
  warHref('etat-major')+'&formation='+encodeURIComponent(formation)+(candidate?'&candidat='+encodeURIComponent(candidate):'')+'#charge-'+encodeURIComponent(formation)
export const credentialHref=(person:string)=>diplomaticCredentialsPath+'&candidat='+encodeURIComponent(person)+'#nouvelle-creance'
