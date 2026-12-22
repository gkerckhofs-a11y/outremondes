import { field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { mayContact, uuid, type Professional } from './professional'
import { isLord } from './war-command'
import {recruitmentArt,type FormationImage,type FormationKind} from './formation-art'

const artistQualification = `(p.profession='MENESTREL_ARTISTE' OR EXISTS (
  SELECT FROM mandates m WHERE m.account=p.account AND m.role='illustrer' AND m.scope='arts'))`
const activeGroup = `(g.place IS NOT NULL OR g.orbit IS NOT NULL) AND EXISTS (
  SELECT FROM war_units u WHERE u.army=g.id AND u.retired IS NULL)`
const formationName = `coalesce(g.display_name, (CASE WHEN g.orbital THEN 'Flottille de ' ELSE 'Légion de ' END)||h.name)`
const contactAllowed = `NOT EXISTS (SELECT FROM social_blocks b WHERE
  (b.owner=$1 AND b.contact=p.account) OR (b.contact=$1 AND b.owner=p.account))`
type Artist = {id:string; name:string; account:string}
export type Commission = {id:string; formation:string; house:string; client:string; artist:string|null; name:string;
  kind:FormationKind; brief:string; state:string; image:string|null; alt:string|null; signature:string|null; artist_name:string|null}
export async function publishedFormationImages(db:Db, formations:string[]) {
  const values = formations.length ? await rows<{formation:string; image:string; alt:string; signature:string}>(db,
    `SELECT i.formation,i.image,i.alt,i.signature FROM war_illustrations i JOIN war_groups g ON g.id=i.formation AND g.house=i.house
     WHERE i.formation=ANY($1::text[]) AND i.state='publiée'`,[formations]) : []
  const pictures=new Map<string, FormationImage>(values.map(i=>[i.formation,{src:'/media/'+i.image,alt:i.alt,signature:i.signature}]))
  if(formations.length)for(const r of await rows(db,`SELECT g.id,g.orbital,r.gallery FROM war_recruitments r
    JOIN eco_projects p ON p.id=r.project JOIN war_groups g ON g.id=r.formation AND g.house=p.house
    WHERE g.id=ANY($1::text[])`,[formations])){
    const art=recruitmentArt[r.orbital?'flotte':'legion']
    if(!pictures.has(r.id)&&Object.hasOwn(art,r.gallery))pictures.set(r.id,art[r.gallery])
  }
  return pictures
}
async function candidates(db:Db, account:string, house:string, id:string|null=null) {
  return rows<Artist>(db,`SELECT p.id,p.name,p.account FROM pro_players p JOIN houses h ON h.id=p.house
    WHERE ${artistQualification} AND (p.house=$2 OR (p.published AND h.listed))
    AND ($3::uuid IS NULL OR p.id=$3) AND ${contactAllowed} ORDER BY p.name,p.id`,[account,house,id])
}
async function member(db:Db,a:Actor) {
  return one<Professional & {artist:boolean}>(db,`SELECT p.*, ${artistQualification} AS artist FROM pro_players p WHERE p.account=$1`,[a.id])
}
export async function commissionDesk(db:Db,a:Actor) {
  const p=await member(db,a)
  if (!p) return null
  const [lord,artists,groups,orders]=await Promise.all([
    isLord(db,p),candidates(db,a.id,p.house),
    rows<{id:string;name:string;kind:FormationKind}>(db,`SELECT g.id,${formationName} AS name,
      CASE WHEN g.orbital THEN 'flotte' ELSE 'legion' END AS kind FROM war_groups g JOIN houses h ON h.id=g.house
      WHERE g.house=$1 AND ${activeGroup} ORDER BY kind,name,g.id`,[p.house]),
    rows<Commission>(db,`SELECT i.*, ${formationName} AS name,CASE WHEN g.orbital THEN 'flotte' ELSE 'legion' END AS kind,
      coalesce(i.signature,artist.name) AS artist_name FROM war_illustrations i
      JOIN war_groups g ON g.id=i.formation AND g.house=i.house JOIN houses h ON h.id=g.house
      LEFT JOIN pro_players artist ON artist.id=i.artist JOIN people client ON client.id=i.client
      WHERE ${activeGroup} AND i.state IN ('commandée','proposée','publiée') AND
      (i.house=$2 OR i.artist=$3 OR ($4 AND i.artist IS NULL AND i.state='commandée' AND NOT EXISTS
       (SELECT FROM social_blocks b WHERE (b.owner=$1 AND b.contact=client.account) OR (b.contact=$1 AND b.owner=client.account))))
      ORDER BY i.created_at DESC,i.id`,[a.id,p.house,p.id,p.artist])
  ])
  return {p,lord,artists,groups,orders}
}
export async function formationCommission(db:Db,a:Actor,f:Fields,decode?:()=>Promise<Buffer>) {
  const p=await member(db,a)
  requireThat(p,'personnage','Un personnage actif est nécessaire pour passer ou recevoir une commande.')
  const id=uuid(f.id)
  const order=await one<Commission>(db,'SELECT * FROM war_illustrations WHERE id=$1 FOR UPDATE',[id])
  const formation=await one<{id:string;house:string}>(db,`SELECT g.id,g.house FROM war_groups g
    WHERE g.id=$1 AND ${activeGroup} FOR UPDATE`,[order?.formation??field(f,'formation',220)])
  requireThat(formation && (!order || order.house===formation.house),'formation','Cette formation est indisponible.')
  if(f.operation==='commander') {
    const brief=field(f,'demande',1200), artist=f.artiste?uuid(f.artiste):null
    requireThat(formation.house===p.house,'maison','Choisissez une formation de votre Maison.')
    if(order){
      requireThat(order.client===p.id && order.formation===f.formation && order.brief===brief,'commande','Référence déjà utilisée.')
      return
    }
    const recipient=artist?(await candidates(db,a.id,p.house,artist))[0]:null
    requireThat(!artist||recipient,'artiste','Cet Artiste est indisponible.')
    requireThat(!await one(db,"SELECT 1 FROM war_illustrations WHERE formation=$1 AND state IN ('commandée','proposée')",[formation.id]),'commande','Une illustration est déjà en commande pour cette formation.')
    await db.query('INSERT INTO war_illustrations(id,formation,house,client,artist,brief) VALUES($1,$2,$3,$4,$5,$6)',[id,formation.id,p.house,p.id,artist,brief])
    if(recipient && recipient.account!==a.id) await notify(db,recipient.account,'Une Maison vous confie une illustration. Ouvrez les Illustrations militaires dans votre atelier.')
    return
  }
  requireThat(order,'commande','Cette commande est indisponible.')
  const assigned=order.artist===p.id, owner=formation.house===p.house && (order.client===p.id || await isLord(db,p))
  if(f.operation==='prendre') {
    requireThat(p.artist && order.state==='commandée' && (assigned || !order.artist) && await mayContact(db,order.client,p.id),'artiste','Cette commande n’est plus disponible.')
    if(!assigned) await db.query('UPDATE war_illustrations SET artist=$2 WHERE id=$1',[id,p.id])
    return
  }
  if(f.operation==='proposer') {
    requireThat(p.artist && assigned && ['commandée','proposée'].includes(order.state),'artiste','Seul l’Artiste chargé de la commande peut proposer cette illustration.')
    if(order.state==='proposée') return
    requireThat(decode && f.accord==='oui','image','Choisissez votre œuvre et autorisez sa publication avec votre signature.')
    const alt=field(f,'description',400),bytes=await decode()
    const media=await one<{id:string}>(db,'INSERT INTO media(owner,bytes) VALUES($1,$2) RETURNING id',[a.id,bytes])
    await db.query("UPDATE war_illustrations SET state='proposée',image=$2,alt=$3,signature=$4 WHERE id=$1",[id,media!.id,alt,p.name])
    const client=await one(db,'SELECT account FROM people WHERE id=$1',[order.client])
    if(client?.account && client.account!==a.id) await notify(db,client.account,'Votre illustration militaire est prête. Vous pouvez la voir et la publier dans les Illustrations militaires.')
    return
  }
  if(f.operation==='publier') {
    requireThat(owner && ['proposée','publiée'].includes(order.state),'maison','Le commanditaire ou le titulaire de la Maison peut publier une proposition.')
    if(order.state==='publiée') return
    await db.query("UPDATE war_illustrations SET state='classée' WHERE formation=$1 AND state='publiée'",[formation.id])
    await db.query("UPDATE war_illustrations SET state='publiée' WHERE id=$1",[id])
    return
  }
  if(f.operation==='retirer') {
    requireThat((owner||assigned) && ['publiée','classée'].includes(order.state),'œuvre','Cette illustration ne peut pas être retirée.')
    await db.query("UPDATE war_illustrations SET state='classée' WHERE id=$1 AND state='publiée'",[id])
    return
  }
  requireThat(f.operation==='annuler' && (owner||assigned) && ['commandée','proposée','annulée'].includes(order.state),'commande','Cette commande ne peut pas être annulée.')
  await db.query("UPDATE war_illustrations SET state='annulée' WHERE id=$1 AND state<>'annulée'",[id])
}
