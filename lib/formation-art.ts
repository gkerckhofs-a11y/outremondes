export type FormationKind = 'legion' | 'flotte'
export type FormationImage = { src: string; alt: string; signature?: string }
export const formationArt: Record<FormationKind, FormationImage> = {
  legion: { src: '/art/fresques/legion-en-marche.webp', alt: 'Une légion en marche sous ses étendards' },
  flotte: { src: '/art/fresques/bataille-des-clefs.webp', alt: 'Vaisseaux de ligne et escorte devant une Porte du Ciel' },
}
export const artStudio = '/jeu/illustrations-militaires'
export const commissionLink = (id: string) => artStudio + '?formation=' + encodeURIComponent(id) + '#maison'
