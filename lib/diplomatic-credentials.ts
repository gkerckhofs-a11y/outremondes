import { audit, field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { canConvene, uuid } from './politics'
import { canNegotiate, representative, representatives } from './representation'
type Credential={
 id:string;house:string;partner:string;holder:string;holder_account:string;holder_name:string;
 issuer:string;issuer_name:string;subject:string;issued_at:Date;until_at:Date;revoked_at:Date|null;
 instructions:string|null;house_name:string;partner_name:string;holder_current:boolean;expired:boolean
}
export async function credentialAction(db:Db,a:Actor,f:Fields){
 const actor=await representative(db,a.id)
 requireThat(actor&&await canConvene(db,a,actor),'créance-autorité','Le titulaire ou un conseiller en exercice doit délivrer ou révoquer cette lettre.')
 const id=(f.id||'').toLowerCase()
 requireThat(uuid(id),'créance-référence','Rechargez le registre des lettres de créance.')
 if(f.operation==='révoquer'){
  const found=await one(db,'SELECT id,revoked_at FROM diplomatic_credentials_v64 WHERE id=$1 AND house=$2 FOR UPDATE',[id,actor.house])
  requireThat(found&&f.confirmer==='oui','créance-indisponible','Cette lettre ne peut pas être révoquée.')
  if(found.revoked_at)return
  await db.query('UPDATE diplomatic_credentials_v64 SET revoked_at=statement_timestamp(),revoked_by=$2 WHERE id=$1',[id,a.id])
  await audit(db,a.id,'diplomatie.créance.révoquer',id)
  return
 }
 requireThat(f.operation==='délivrer'&&f.confirmer==='oui','créance-confirmation','Confirmez la publication de la lettre de créance.')
 requireThat(uuid(f.destinataire||''),'créance-destinataire','Choisissez un représentant de votre Maison.')
 const holder=(await representatives(db,{house:actor.house,person:f.destinataire})).find(canNegotiate)
 requireThat(holder,'créance-destinataire','Le représentant doit être actif dans votre Maison et posséder Contrats ou Protocole.')
 const partner=await one(db,"SELECT id FROM houses WHERE id=$1 AND id<>$2 AND listed AND state IN ('reconnu','historique')",[f.maison,actor.house])
 requireThat(partner,'créance-partenaire','Choisissez une autre Maison reconnue et publique.')
 const issuer=await one(db,"SELECT 1 FROM houses WHERE id=$1 AND listed AND state IN ('reconnu','historique')",[actor.house])
 requireThat(issuer,'créance-autorité','La Maison émettrice doit être reconnue et publique.')
 const jours=Number(f.jours)
 requireThat(/^[0-9]+$/.test(f.jours||'')&&Number.isInteger(jours)&&jours>=1&&jours<=365,'créance-durée','Indiquez une durée de 1 à 365 jours.')
 const subject=field(f,'objet',140),instructions=field(f,'instructions',4000)
 const inserted=await one(db,`INSERT INTO diplomatic_credentials_v64(id,house,partner,holder,holder_account,holder_name,issuer,issuer_account,issuer_name,subject,instructions,until_at)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,statement_timestamp()+make_interval(days=>$12::integer))
  ON CONFLICT(id) DO NOTHING RETURNING id`,[id,actor.house,partner.id,holder.person,holder.account,holder.name,actor.person,a.id,actor.name,subject,instructions,jours])
 requireThat(inserted,'créance-référence','Cette référence existe déjà. Consultez le registre.')
 await audit(db,a.id,'diplomatie.créance.délivrer',id)
 if(holder.account!==a.id)await notify(db,holder.account,'Une lettre de créance vous a été délivrée. Consultez Carrière ou le Conseil de votre Maison.')
}
export function credentialStatus(c:Pick<Credential,'revoked_at'|'expired'|'holder_current'>){
 return c.revoked_at?'révoquée':c.expired?'expirée':c.holder_current?'en vigueur':'suspendue'
}
export async function credentialsDesk(db:Db,a:Actor){
 const actor=await representative(db,a.id)
 if(!actor)return null
 const manage=await canConvene(db,a,actor)
 const [members,partners,letters]=await Promise.all([
  manage?representatives(db,{house:actor.house}).then(list=>list.filter(canNegotiate).map(p=>({id:p.person,name:p.name}))):[],
  manage?rows<{id:string;name:string}>(db,"SELECT id,name FROM houses WHERE id<>$1 AND listed AND state IN ('reconnu','historique') ORDER BY name,id",[actor.house]):[],
  rows<Credential>(db,`SELECT c.id,c.house,c.partner,c.holder,c.holder_account,c.holder_name,c.issuer,c.issuer_name,c.subject,
    c.issued_at,c.until_at,c.revoked_at,h.name house_name,z.name partner_name,
    c.until_at<=statement_timestamp() expired,
    EXISTS(SELECT 1 FROM people p JOIN accounts a ON a.id=p.account
      JOIN seats s ON s.account=p.account AND s.house=p.house
      WHERE p.id=c.holder AND p.account=c.holder_account AND p.house=c.house AND p.state='actif'
      AND a.verified AND NOT a.suspended AND a.kind<>'npc' AND s.state='actif'
      AND p.skills && ARRAY['CONTRATS','PROTOCOLE']::text[]
      AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=p.id))
      AND h.state IN ('reconnu','historique') AND h.listed
      AND z.state IN ('reconnu','historique') AND z.listed AS holder_current,
    CASE WHEN c.house=$1 AND ($4 OR c.holder=$2 AND c.holder_account=$3) THEN c.instructions END instructions
    FROM diplomatic_credentials_v64 c JOIN houses h ON h.id=c.house JOIN houses z ON z.id=c.partner
    WHERE (h.listed AND z.listed AND h.state IN ('reconnu','historique') AND z.state IN ('reconnu','historique'))
      OR (c.house=$1 AND ($4 OR c.holder=$2 AND c.holder_account=$3))
    ORDER BY (c.house=$1) DESC,c.issued_at DESC,c.id`,[actor.house,actor.person,a.id,manage]),
 ])
 return {manage,members,partners,house:actor.house,letters:letters.map(({holder_account,holder,issuer,...c})=>({
  ...c,status:credentialStatus(c),own:holder===actor.person&&holder_account===a.id&&c.house===actor.house,
  mayRevoke:manage&&c.house===actor.house&&!c.revoked_at&&!c.expired
 }))}
}
