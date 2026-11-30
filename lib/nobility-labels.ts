export const situationNames = {
  LINEAGE: 'Membre du lignage d’accueil',
  RETINUE: 'Membre de la suite',
  EXTERNAL_NOBLE: 'Noble extérieur',
}
export const kindNames: Record<string, string> = {
  LINEAGE: 'Noblesse de lignage',
  TITLE: 'Noblesse titrée',
  MERIT: 'Noblesse de mérite',
}
export const basisNames: Record<string, string> = {
  ADMISSION: 'Admission explicite',
  FILIATION: 'Filiation reconnue',
  ADOPTION: 'Adoption reconnue',
}
export const claimStates: Record<string, string> = {
  PENDING: 'En attente de reconnaissance',
  NONE: 'Suite déclarée',
  ACCEPTED: 'Demande acceptée',
  DECLINED: 'Demande refusée',
  SUPERSEDED: 'Déclaration à renouveler',
  LEGACY_REVIEW: 'Ancienne prétention à réexaminer',
}
