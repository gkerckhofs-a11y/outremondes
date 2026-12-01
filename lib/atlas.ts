import { catalogue } from './catalogue'
import { rows, type Db } from './db'
const historical = catalogue.planets.map((p) => p.id)
export type AtlasWorld = {
  id: string
  name: string
  system: string
  profile: string
  biome: string
  banner: string
  status: string
  art: boolean
  record: Record<string, any>
  holder: string | null
  houseName: string | null
  houseImage: string | null
  liege: string | null
  controller: string | null
  recruiting: boolean
}
export async function publicWorlds(db: Db, id?: string): Promise<AtlasWorld[]> {
  const result = await rows(
    db,
    `SELECT f.id,coalesce(nullif(e.name,''),f.name) name,f.system_name AS system,w.profile,w.banner,w.record,
 coalesce(w.record->>'biome','') biome,coalesce(ar.approved,false) art,h.id holder,h.name "houseName",h.image "houseImage", h.overlord liege,h.open recruiting,c.name controller,
 CASE WHEN f.holder IS NOT NULL THEN 'Attribué' WHEN w.fief IS NULL THEN 'Monde historique' WHEN r.id IS NOT NULL THEN 'Réservé' WHEN w.opening='ouvert' AND policy.viable AND f.kind='accueil' AND f.controller IS NULL AND (f.system_name=(SELECT home FROM jsonb_to_recordset($3::jsonb) AS b(id text,home text) WHERE b.id=w.banner) OR EXISTS(SELECT FROM reception_passages rp WHERE rp.suzerain=w.banner AND rp.destination=f.system_name AND rp.functional AND rp.permitted AND EXISTS(SELECT FROM jsonb_to_recordset($3::jsonb) AS b(id text,near jsonb) WHERE b.id=w.banner AND b.near ? f.system_name))) THEN 'Disponible' ELSE 'Indisponible' END status
 FROM fiefs f LEFT JOIN welcome_worlds w ON w.fief=f.id LEFT JOIN reception_policies policy ON policy.fief=f.id LEFT JOIN atlas_reviews ar ON ar.asset='p/'||f.id
 LEFT JOIN world_editions e ON e.fief=f.id AND e.status='publié'
 LEFT JOIN houses h ON h.id=f.holder AND h.listed AND h.state IN ('historique','reconnu')
 LEFT JOIN houses c ON c.id=f.controller AND c.listed AND c.state IN ('historique','reconnu')
 LEFT JOIN world_reservations r ON r.fief=f.id AND r.status IN ('active','héritée') AND coalesce(r.review_until,r.expires_at)>now()
 WHERE ($2::text IS NULL OR f.id=$2) AND (f.id=ANY($1) OR (w.published AND ar.approved AND w.opening<>'réserve') OR (w.fief IS NULL AND e.id IS NOT NULL))
 ORDER BY f.name`,
    [
      historical,
      id ?? null,
      JSON.stringify(
        catalogue.houses.map(({ id, home }) => ({
          id,
          home,
          near: catalogue.systems.find((s) => s.name === home)?.links || [],
        })),
      ),
    ],
  )
  return result.map((r) => {
    const p = catalogue.planets.find((p) => p.id === r.id)
    return {
      ...r,
      record: r.record ?? {
        geography: p?.description ?? '',
        alt: p?.tag ?? 'Illustration de ce monde',
      },
      biome: r.biome || p?.tag || '',
      banner: r.banner || '',
      profile: r.profile || '',
    } as AtlasWorld
  })
}
export async function approvedSystems(db: Db) {
  return (
    await rows(
      db,
      "SELECT substr(asset,3) id FROM atlas_reviews WHERE asset LIKE 's/%' AND approved",
    )
  ).map((r) => r.id as string)
}
export const systemStories: Record<string, string> = {
  solance:
    'Les Chambres siègent à Solance. Les délégations installées à Clairval témoignent du rôle de ce système dans la vie impériale.',
  meros:
    'Les communautés fluviales de Meros nourrissent la tradition d’hospitalité des Valdrenn. Les vergers d’Ilyne et les plateaux de Ronce donnent des visages très différents au système.',
  veyr: 'Les écoles de service de Veyr, les forges de Dravenn et les veilles d’Ostel entretiennent la mémoire des frontières.',
  halys:
    'Les cités de marché d’Halys accueillent des délégations et des créanciers. Les entrepôts de Névane prolongent le travail des cours de commerce.',
  astrea:
    'Les sanctuaires d’Astréa inscrivent les engagements spirituels dans le paysage. Les jardins de Sépale comptent parmi les lieux de mémoire du système.',
  kareth:
    'Les ateliers de Kareth entretiennent une tradition de transmission. Les relevés de Tessyr et les filons de Nacrel intéressent les savants comme les artisans.',
  orvane:
    'Les ports d’Orvane gardent le souvenir des voyages et des refuges. Des compagnies trouvent sur Vélune et Asterne des relais de ravitaillement.',
  teras:
    'Les actes conservés à Teras et les anciennes bornes de Marn nourrissent des revendications. Leur présence ne tranche pas la légitimité d’un titre.',
  neris:
    'Les premiers relevés publics de Neris décrivent des communautés dispersées. Sur Vespéra, la lecture des anciennes inscriptions reste discutée.',
}
