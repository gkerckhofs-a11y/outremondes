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
export const effectiveMandatesSql = `(
  WITH sources AS (
    SELECT account,role,scope FROM mandates
    UNION ALL
    SELECT titled.account,'administration-maison',h.id
    FROM houses h JOIN titles t ON t.house=h.id AND t.ended_at IS NULL
    JOIN people titled ON titled.id=t.person AND titled.house=h.id AND titled.account=h.founder
    WHERE h.state='reconnu' AND titled.state='actif'
      AND EXISTS(${activeHouseMemberSql.replace('$1','titled.account').replace('$2','titled.house')})
  )
  SELECT account,role,scope FROM sources
  UNION
  SELECT adm.account, inherited.role, adm.scope FROM sources adm
  CROSS JOIN unnest(ARRAY['${inheritedHouseMandates.join("','")}']) inherited(role)
  WHERE adm.role='administration-maison'
    AND (inherited.role<>'casting-maison' OR adm.scope IN ('${foundingHouses.join("','")}'))
    AND EXISTS(${activeHouseMemberSql.replace('$1','adm.account').replace('$2','adm.scope')})
)`
