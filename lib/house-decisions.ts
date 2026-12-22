import {rows,type Db,type Actor} from './db'
import {houseAdministrator,houseLeader} from './feudal-v54'
import {mandateTitle} from './house-mandates'
import {houseDuty} from './house-duties'

const topics=['v54.mandat','v54.fonction','v54.exclure','fiscalité.mandat','guerres.commandement',
  'régie.inscrits.accorder-mandat','régie.inscrits.revoquer-mandat','distribution.déléguer','distribution.révoquer',
  'diplomatie.créance.délivrer','diplomatie.créance.révoquer']

// Journal existant. Les motifs de Régie, plafonds, instructions et ordres n'en sortent pas.
export async function houseDecisions(db:Db,a:Actor,home:string,nominations:boolean){
  const leader=await houseLeader(db,a,home)
  if(!leader&&!await houseAdministrator(db,a,home))return []
  const events=await rows(db,`WITH recent AS (
    SELECT e.seq,e.created_at,e.actor,e.action,e.target,
      CASE WHEN e.action LIKE 'régie.%' THEN split_part(e.reason,' · ',2)
           WHEN e.action LIKE 'distribution.%' THEN ''
           ELSE e.reason END detail,
      c.holder_name,g.display_name,g.orbital
    FROM events e
    LEFT JOIN diplomatic_credentials_v64 c ON e.action IN ('diplomatie.créance.délivrer','diplomatie.créance.révoquer') AND c.id::text=e.target AND c.house=$1
    LEFT JOIN war_groups g ON e.action='guerres.commandement' AND g.id=e.target AND g.house=$1
    WHERE (NOT $2 OR e.action=ANY($3::text[])) AND (
      (e.target=$1 AND (e.action LIKE 'v54.%' OR e.action='fiscalité.mandat'))
      OR (e.action IN ('régie.inscrits.accorder-mandat','régie.inscrits.revoquer-mandat','distribution.déléguer','distribution.révoquer') AND split_part(e.reason,' · ',1)=$1)
      OR c.id IS NOT NULL OR ($4 AND g.id IS NOT NULL))
    ORDER BY e.seq DESC LIMIT 60
  )
  SELECT r.*,author.sheet->>'nom' issuer,coalesce(r.holder_name,subject.sheet->>'nom') recipient
  FROM recent r LEFT JOIN people author ON author.account=r.actor AND author.house=$1
  LEFT JOIN people subject ON (CASE WHEN r.action IN ('v54.fonction','v54.réadmission','v54.rappel-activation') OR r.action LIKE 'distribution.%'
      THEN subject.id ELSE subject.account END)::text=
    CASE WHEN r.action LIKE 'régie.%' OR r.action LIKE 'distribution.%' THEN r.target ELSE split_part(r.detail,' · ',1) END
    AND (subject.house=$1 OR subject.house IS NULL)
  ORDER BY seq DESC`,[home,nominations,topics,Boolean(leader)])
  return events.map(e=>{
    const staff=e.action.startsWith('régie.')
    const parts=String(e.detail||'').split(' · ')
    const [,role,mode]=parts
    const name=e.recipient||'Ancien membre'
    const decision=()=>{
      switch(e.action){
        case 'régie.inscrits.accorder-mandat':return 'Mandat accordé · '+mandateTitle(e.detail)+' · '+name
        case 'régie.inscrits.revoquer-mandat':return 'Mandat direct retiré · '+mandateTitle(e.detail)+' · '+name
        case 'v54.mandat':return (mode==='retirer'?'Mandat direct retiré':'Mandat accordé')+' · '+mandateTitle(role)+' · '+name
        case 'v54.fonction':return (mode==='annulé'?'Fonction retirée':mode==='accompli'?'Fonction terminée':'Fonction confiée')+' · '+(houseDuty(role)?.[1]||role)+' · '+name
        case 'v54.honneur':return (parts.at(-1)==='retirer'?'Distinction retirée':'Distinction accordée')+' · '+parts.slice(1,-1).join(' · ')+' · '+name
        case 'v54.réadmission':return 'Rattachement à la Maison · '+name
        case 'v54.rappel-activation':return 'Rappel d’activation · '+name
        case 'v54.exclure':return 'Exclusion · '+name+' · '+parts.slice(1).join(' · ')
        case 'v54.accueil':return e.detail==='oui'?'Recrutement ouvert':'Recrutement fermé'
        case 'v54.renier':return 'Rupture d’allégeance · '+e.detail
        case 'v54.rang':return 'Rang de la Maison · '+e.detail
        case 'fiscalité.mandat':return ((role||parts[0])==='retirer'?'Mandat fiscal retiré':'Mandat fiscal accordé')+(role?' · '+name:'')
        case 'distribution.déléguer':return 'Délégation de versement enregistrée · '+name
        case 'distribution.révoquer':return 'Délégation de versement retirée · '+name
        case 'diplomatie.créance.délivrer':return 'Lettre de créance délivrée · '+name
        case 'diplomatie.créance.révoquer':return 'Lettre de créance révoquée · '+name
        case 'guerres.commandement':return 'Commandement modifié · '+(e.display_name||(e.orbital?'Flottille':'Légion'))+' · '+e.detail
        default:return 'Décision de Maison · '+e.detail
      }
    }
    return {seq:e.seq,date:e.created_at,issuer:staff?'Régie':e.issuer||'Autorité de la Maison',title:decision()}
  })
}
