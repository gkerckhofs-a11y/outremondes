import portraits from '../data/portraits-mondes.json'
import welcome from '../data/mondes-accueil.json'
import { worldSheet } from './world-sheet'
import { catalogue } from './catalogue'
import { economyTest } from './economy-ledger'
import { rows, type Db } from './db'
const historical = catalogue.planets.map((p) => p.id)
export type AtlasWorld = {
  id: string
  name: string
  system: string
  profile: string
  publishedImage?: string | null
  noticeOnly?: boolean
  biome: string
  banner: string
  status: string
  art: boolean
  record: Record<string, any>
  holder: string | null
  houseName: string | null
  houseImage: string | null
  liege: string | null
  liegeName: string | null
  controller: string | null
  recruiting: boolean
}
export async function publicWorlds(db: Db, id?: string): Promise<AtlasWorld[]> {
  const discoveriesVisible = process.env.OUTRECIEL_V51_COLLECTIVE === '1' && await economyTest(db)
  const result = await rows(
    db,
    `SELECT f.id,coalesce(nullif(e.name,''),f.name) name,f.system_name AS system,
 CASE WHEN discovery.public_notice IS NULL THEN coalesce(w.profile,eco.profile) ELSE charter.profile END AS profile,
 CASE WHEN discovery.public_notice IS NULL THEN w.banner END AS banner,CASE WHEN discovery.public_notice IS NULL THEN w.record
 ELSE jsonb_build_object('geography',discovery.public_notice) END AS record,
 discovery.public_notice IS NOT NULL AS "noticeOnly",
 CASE WHEN discovery.public_notice IS NULL THEN e.image END AS "publishedImage",
 CASE WHEN discovery.public_notice IS NULL THEN coalesce(w.record->>'biome','') ELSE '' END AS biome,
 discovery.public_notice IS NULL AND coalesce(ar.approved,false) art,h.id holder,h.name "houseName",h.image "houseImage",
 l.id liege,l.name "liegeName",h.open recruiting,c.name controller,
 CASE WHEN f.holder IS NOT NULL THEN 'Attribué' WHEN discovery.public_notice IS NOT NULL THEN 'Découverte publiée' WHEN NOT atlas_accueil_v51(f.id) THEN 'Zone d’expansion' WHEN w.fief IS NULL THEN 'Monde historique' WHEN r.id IS NOT NULL THEN 'Réservé' WHEN w.opening='ouvert' AND policy.viable AND f.kind='accueil' AND f.controller IS NULL AND (f.system_name=(SELECT home FROM jsonb_to_recordset($3::jsonb) AS b(id text,home text) WHERE b.id=w.banner) OR EXISTS(SELECT FROM reception_passages rp WHERE rp.suzerain=w.banner AND rp.destination=f.system_name AND rp.functional AND rp.permitted AND EXISTS(SELECT FROM jsonb_to_recordset($3::jsonb) AS b(id text,near jsonb) WHERE b.id=w.banner AND b.near ? f.system_name))) THEN 'Disponible' ELSE 'Indisponible' END status
 FROM fiefs f LEFT JOIN welcome_worlds w ON w.fief=f.id LEFT JOIN reception_policies policy ON policy.fief=f.id LEFT JOIN atlas_reviews ar ON ar.asset='p/'||f.id
 LEFT JOIN eco_world_records eco ON eco.fief=f.id AND eco.house=f.holder
 LEFT JOIN frontier_battle_charters_v51 charter ON charter.world=f.id AND charter.discovery IS NOT NULL
 LEFT JOIN world_editions e ON e.fief=f.id AND e.status='publié'
 LEFT JOIN LATERAL (SELECT d.public_notice FROM collective_discoveries_v51 d
   WHERE ($4::boolean OR charter.discovery=d.expedition) AND d.world=f.id AND d.published_at IS NOT NULL
   AND NOT (atlas_visible_v51(f.id) AND coalesce(
     f.id=ANY($1) OR (w.published AND ar.approved AND w.opening<>'réserve') OR (w.fief IS NULL AND e.id IS NOT NULL),false))
   ORDER BY d.published_at DESC,d.expedition LIMIT 1) discovery ON true
 LEFT JOIN houses h ON h.id=f.holder AND h.listed AND h.state IN ('historique','reconnu')
 LEFT JOIN houses l ON l.id=h.overlord AND l.listed AND l.state IN ('historique','reconnu')
 LEFT JOIN houses c ON c.id=f.controller AND c.listed AND c.state IN ('historique','reconnu')
 LEFT JOIN world_reservations r ON r.fief=f.id AND r.status IN ('active','héritée') AND coalesce(r.review_until,r.expires_at)>now()
 WHERE ($2::text IS NULL OR f.id=$2)
 AND (discovery.public_notice IS NOT NULL OR NOT EXISTS(
   SELECT FROM marches_places mp WHERE mp.world=f.id AND NOT mp.initial
     AND NOT EXISTS(SELECT FROM collective_discoveries_v51 d WHERE d.world=f.id AND d.published_at IS NOT NULL)))
 AND (discovery.public_notice IS NOT NULL OR (atlas_visible_v51(f.id) AND (f.id=ANY($1) OR (w.published AND ar.approved AND w.opening<>'réserve') OR (w.fief IS NULL AND e.id IS NOT NULL))))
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
      discoveriesVisible,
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
const worldPortraits = new Map<string,string>(Object.entries(portraits))
const referenceWorlds = new Map(welcome.map(w=>[w.id,w]))
const historicNotices = new Map(catalogue.planets.map(w=>[w.id,w]))
// The war map also charts open hospitality worlds before their editorial or recruitment dossier is published.
// Use only the catalogue notice for those entries. Reserve signals have no public world ID.
export async function chartedWorlds(db:Db,id?:string) {
  const [published,known]=await Promise.all([publicWorlds(db,id),rows<{id:string;name:string;system:string;accueil:boolean;titled:boolean;holder:string|null;houseName:string|null;houseImage:string|null;liege:string|null;liegeName:string|null;controller:string|null;recruiting:boolean}>(db,
    `SELECT f.id,f.name,f.system_name AS system,atlas_accueil_v51(f.id) AS accueil,
      f.holder IS NOT NULL AS titled,h.id holder,h.name "houseName",h.image "houseImage",l.id liege,l.name "liegeName",
      c.name controller,coalesce(h.open,false) recruiting
      FROM fiefs f JOIN welcome_worlds w ON w.fief=f.id
      LEFT JOIN houses h ON h.id=f.holder AND h.listed AND h.state IN ('historique','reconnu')
      LEFT JOIN houses l ON l.id=h.overlord AND l.listed AND l.state IN ('historique','reconnu')
      LEFT JOIN houses c ON c.id=f.controller AND c.listed AND c.state IN ('historique','reconnu')
      WHERE w.opening<>'réserve' AND atlas_visible_v51(f.id)
        AND NOT EXISTS(SELECT FROM marches_places mp WHERE mp.world=f.id AND NOT mp.initial)
        AND ($1::text IS NULL OR f.id=$1)`,[id??null])])
  const entries=new Map(published.map(w=>[w.id,w]))
  for(const item of known) {
    const source=referenceWorlds.get(item.id)
    if(!source || entries.has(item.id)) continue
    // A charted world without a published editorial dossier still uses the living
    // register for its public territorial facts, as does the military map.
    entries.set(item.id,{...item,profile:source.profile,biome:source.biome,banner:source.banner,status:item.titled?'Attribué':item.accueil?'Monde répertorié':'Zone d’expansion',art:false,
      record:item.system===source.system ? source : {...source,system:item.system,route:'Accès par la Porte du Ciel du système de '+item.system+'.'},holder:item.holder,houseName:item.houseName,houseImage:item.houseImage,liege:item.liege,liegeName:item.liegeName,controller:item.controller,recruiting:item.recruiting})
  }
  return [...entries.values()].map(w=>{
    const historical=historicNotices.get(w.id),note=referenceWorlds.get(w.id)
    const sheet=w.noticeOnly
      ? worldSheet(w.id,w.name,w.profile,'','')
      : worldSheet(w.id,w.name,w.profile,historical?.localResources??'',note?.geography??historical?.tag??'',w.record.viability)
    // Respecter les récits de découverte, les renommages et les notices locales révisées.
    const portrait=worldPortraits.get(w.id)
    const original=note?.geography??historical?.description
    if(!w.noticeOnly && portrait && w.name===(note?.name??historical?.name) && w.record.geography===original)
      return {...w,sheet,record:{...w.record,geography:portrait}}
    return {...w,sheet}
  }).sort((a,b)=>a.name.localeCompare(b.name,'fr'))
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
    'Les deux Chambres siègent à Solance. Tout près de la capitale, les délégations trouvent à Clairval des maisons où séjourner et travailler.',
  meros:
    'Sur les rives des fleuves de Meros, les Valdrenn ont appris l’art de recevoir. D’une escale à l’autre, les vergers d’Ilyne cèdent la place aux plateaux rouges de Ronce.',
  veyr:
    'Les écoles de Veyr forment ceux qui veillent sur les frontières. Des forges de Dravenn aux postes de veille d’Ostel, la mémoire des anciens conflits reste vive.',
  halys:
    'À Halys, les négociants lisent les contrats à voix haute devant témoins. À Névane, des familles entreposent et transforment les marchandises.',
  astrea:
    'Les pèlerins font halte dans les vallées de Luméa. Les jardins silencieux de Sépale accueillent ceux qui cherchent le recueillement, à l’écart des grands sanctuaires d’Astréa.',
  kareth:
    'Que disent les inscriptions de Tessyr ? Quelle est la richesse véritable des filons de Nacrel ? Dans les ateliers et les écoles de Kareth, savants et artisans se transmettent ce qu’ils ont appris.',
  orvane:
    'Les ports d’Orvane gardent le souvenir des pèlerins qui y trouvèrent refuge. Pour gagner les confins, les compagnies d’exploration comptent sur les cités de Vélune et l’hospitalité d’Asterne.',
  teras:
    'À Teras, les prétendants invoquent les actes de leurs ancêtres et les vieilles bornes de Marn. Reste à savoir ce que valent encore les promesses faites au temps des Portes closes.',
  neris:
    'Les communautés de Neris sont dispersées. Leur avenir dans l’Imperium fait débat, tout comme le sens des inscriptions découvertes sur le monde froid de Vespéra.',
}
