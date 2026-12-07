export const palaceRoot='/jeu/ma-maison'
export const palaceTabs=[
  ['intendance','Intendance'],['conseil','Conseil'],['lignage','Lignage'],
  ['compagnons','Compagnons'],['domaines','Domaines'],['vassalite','Vassalité'],
] as const
export const councilRooms=[
  ['salle','Salle du Conseil'],['ordre','Ordre du jour'],['scrutins','Scrutins'],
  ['diplomatie','Diplomatie'],['guerre','Salle de guerre'],['actes','Registre des actes'],
] as const
export const councilHref=(id:string)=>'/jeu/politique?vue=conseil&salon='+id
export const palaceHref=(tab:string)=>tab==='conseil'?councilHref('salle'):palaceRoot+'?onglet='+tab
export function palaceContext(path:string, q:{get:(key:string)=>string|null}, house:string) {
  const view=q.get('vue'), label=q.get('onglet')
  if(path===palaceRoot || path===palaceRoot+'/lignage') {
    if(path.endsWith('/lignage')) return 'lignage'
    if(label==='conseil'||label==='diplomatie') return 'conseil'
    if(label==='gestion'||label==='membres') return 'compagnons'
    return palaceTabs.find(([key])=>key===label)?.[0] || 'intendance'
  }
  if(path==='/jeu/politique' && (view==='conseil'||!view)) return 'conseil'
  if(['/jeu/armees','/jeu/table-de-guerre','/jeu/flottilles','/jeu/alliances-militaires','/jeu/chroniques-militaires','/jeu/illustrations-militaires'].includes(path))return 'conseil'
  if(path==='/jeu/registre'||path==='/maisons/'+house+'/lignage'||path==='/bibliotheque/lignages/'+house)return 'lignage'
  if(path==='/recrutement')return 'compagnons'
  if(path==='/jeu/fiscalite'||path==='/jeu/convois'||path==='/jeu/intendance' && view!=='personnel')return 'intendance'
  if(path.startsWith('/personnages/') && ['compagnons','lignage','conseil'].includes(q.get('palais')||''))return q.get('palais')!
  if((path.startsWith('/atlas/')||path==='/carte') && q.get('palais')==='domaines')return 'domaines'
  return null
}
export function councilRoom(path:string,q:{get:(key:string)=>string|null}) {
  if(path.startsWith('/jeu/') && !['/jeu/politique',palaceRoot].includes(path))return 'guerre'
  return councilRooms.find(([id])=>id===q.get('salon'))?.[0] || (q.get('dossier')?'ordre':'salle')
}

