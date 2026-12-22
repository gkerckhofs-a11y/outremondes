export const foundingHouses = ['aelys','varkhan','sereim','valdrenn','kryos','ordan'] as const
export const foundingRefs = ['AE2','VA1','SE1','VL1','KR1','OR1'] as const
export const foundingHouse = (id:string) => (foundingHouses as readonly string[]).includes(id)
export const localMandates = ['recruter','hommage','conseiller','intendance','héraut'] as const
export const houseAdministrationMandate = 'administration-maison'
export const activeHouseMemberSql = `SELECT 1 FROM accounts a JOIN seats s ON s.account=a.id
  JOIN people p ON p.account=a.id AND p.house=s.house JOIN houses h ON h.id=s.house
  WHERE a.id=$1 AND s.house=$2 AND a.verified AND NOT a.suspended AND a.kind<>'npc'
  AND s.state='actif' AND p.state='actif' AND h.state IN ('historique','reconnu')
  AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=p.id)`

export const houseCastingMandate = 'casting-maison'

export const inheritedHouseMandates = [...localMandates,'fiscalité','lettre-de-course',houseCastingMandate] as const

// Les mandats hérités ne sont jamais enregistrés. La révocation prend effet à la prochaine lecture.
export const founderMandatesSql = `SELECT titled.account,'administration-maison' AS role,h.id AS scope
    FROM houses h JOIN titles t ON t.house=h.id AND t.ended_at IS NULL
    JOIN people titled ON titled.id=t.person AND titled.house=h.id AND titled.account=h.founder
    WHERE h.state='reconnu' AND titled.state='actif'
      AND EXISTS(${activeHouseMemberSql.replace('$1','titled.account').replace('$2','titled.house')})`

export const effectiveMandatesSql = `(
  WITH sources AS (
    SELECT account,role,scope FROM mandates
    UNION ALL
    ${founderMandatesSql}
  )
  SELECT account,role,scope FROM sources
  UNION
  SELECT adm.account, inherited.role, adm.scope FROM sources adm
  CROSS JOIN unnest(ARRAY['${inheritedHouseMandates.join("','")}']) inherited(role)
  WHERE adm.role='administration-maison'
    AND (inherited.role<>'casting-maison' OR adm.scope IN ('${foundingHouses.join("','")}'))
    AND EXISTS(${activeHouseMemberSql.replace('$1','adm.account').replace('$2','adm.scope')})
)`

export type LocalMandate = typeof localMandates[number]
export const localFunctions = {
  recruter: {title:'Recruteur', task:'Traiter les candidatures et inviter des joueurs.'},
  héraut: {title:'Héraut', task:'Tenir les registres de noblesse et de lignage.'},
  conseiller: {title:'Conseiller', task:'Convoquer le Conseil, délivrer des lettres de créance et consulter les comptes.'},
  hommage: {title:'Mandataire des hommages', task:'Instruire les hommages et proposer des serments.'},
  intendance: {title:'Intendant', task:'Gérer les achats, les stocks et les projets. Vendre exige Négoce. Les versements aux membres restent séparés.'},
} satisfies Record<LocalMandate,{title:string;task:string}>

// Regroupements de présentation uniquement. Chaque pouvoir reste indépendant.
export const mandateGroups = [
  {title:'Accueil et lignage', roles:['recruter','héraut']},
  {title:'Conseil et hommages', roles:['conseiller','hommage']},
  {title:'Finances', roles:['intendance']},
] as const satisfies readonly {title:string;roles:readonly LocalMandate[]}[]

export const isLocalMandate = (role:string):role is LocalMandate =>
  localMandates.some(id=>id===role)

export function mandateTitle(role:string) {
  if(isLocalMandate(role))return localFunctions[role].title
  switch(role){
    case houseAdministrationMandate:return 'Administration de la Maison'
    case houseCastingMandate:return 'Casting de la Maison'
    case 'fiscalité':return 'Mandat fiscal'
    case 'lettre-de-course':return 'Signature des lettres de course'
    default:return role
  }
}
