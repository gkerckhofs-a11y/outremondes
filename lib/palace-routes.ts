export const palaceRoot='/jeu/ma-maison'
export const palaceTabs=[
  ['intendance','Intendance'],['conseil','Conseil'],['guerre','Salle de guerre'],['lignage','Lignage'],
  ['compagnons','Compagnons'],['domaines','Domaines'],['vassalite','Vassalité'],
] as const
export const councilRooms=[
  ['salle','Salle du Conseil'],['ordre','Ordre du jour'],['scrutins','Scrutins'],
  ['diplomatie','Diplomatie'],['actes','Registre des actes'],
] as const
export const councilHref=(id:string)=>'/jeu/politique?vue=conseil&salon='+id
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
export const palaceHref=(tab:string)=>tab==='conseil'?councilHref('salle'):palaceRoot+'?onglet='+tab
export function palaceContext(path:string, q:{get:(key:string)=>string|null}, house:string) {
  const view=q.get('vue'), label=q.get('onglet')
  if(path===palaceRoot || path===palaceRoot+'/lignage') {
    if(path.endsWith('/lignage')) return 'lignage'
    if(label==='conseil'||label==='diplomatie') return 'conseil'
    if(label==='gestion'||label==='membres') return 'compagnons'
    return palaceTabs.find(([key])=>key===label)?.[0] || 'intendance'
  }
  if(path==='/jeu/politique' && (view==='conseil'||!view)) return q.get('salon')==='guerre'?'guerre':'conseil'
  if(['/jeu/armees','/jeu/table-de-guerre','/jeu/flottilles','/jeu/alliances-militaires','/jeu/chroniques-militaires','/jeu/illustrations-militaires'].includes(path))return 'guerre'
  if(path==='/jeu/registre'||path==='/maisons/'+house+'/lignage'||path==='/bibliotheque/lignages/'+house)return 'lignage'
  if(path==='/recrutement')return 'compagnons'
  if(path==='/jeu/fiscalite'||path==='/jeu/convois'||path==='/jeu/intendance' && view!=='personnel')return 'intendance'
  if(path.startsWith('/personnages/') && ['compagnons','lignage','conseil'].includes(q.get('palais')||''))return q.get('palais')!
  if((path.startsWith('/atlas/')||path==='/carte') && q.get('palais')==='domaines')return 'domaines'
  return null
}
export function councilRoom(path:string,q:{get:(key:string)=>string|null}) {
  return councilRooms.find(([id])=>id===q.get('salon'))?.[0] || (q.get('dossier')?'ordre':'salle')
}
