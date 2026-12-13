import {one,requireThat,notify,type Db} from './db'
import {authority} from './economy-ledger'
import {profile,mayContact} from './professional'
import {accountLegalStatus} from './legal-access'
import {reservePossession,transferPossession} from './possessions'
import {businessEnabled} from './comptoirs-business-rules'
import {harvestSplit} from './comptoirs-concession-rules'
// Split the existing harvested lot, never mint extra quantities. The legacy
// expedition retains its net lot; the identified mandate holder gets the share.
export async function settleConcessionHarvest(db:Db,e:{id:string;site:string;person:string},item:string,gross:number){
 if(!businessEnabled())return gross
 const c=await one(db,`SELECT c.* FROM comptoir_concessions c JOIN exploration_sites s ON s.id=c.site JOIN fiefs w ON w.id=s.fief
 JOIN LATERAL(SELECT protected FROM exploration_site_versions WHERE site=s.id AND published_at IS NOT NULL ORDER BY version DESC LIMIT 1)v ON true
 WHERE c.site=$1 AND c.explorer=$2 AND c.state='active' AND c.valid_until>statement_timestamp() AND c.house=w.controller AND c.house=w.holder AND v.protected`,[e.site,e.person])
 if(!c)return gross
 const {levy,net}=harvestSplit(gross,c.harvest_percent)
 let share:string|null=null
 if(levy){
  const grantor=await profile(db,c.grantor)
  requireThat(grantor&&grantor.house===c.house&&await accountLegalStatus(db,grantor.account)==='admis'&&await mayContact(db,e.person,grantor.id)&&(await authority(db,{id:grantor.account,elevated:false},grantor.house)).manage,'concession-mandat','Le bénéficiaire de la quote-part n’est plus habilité. La Régie doit résoudre la concession avant récolte.')
  // e.id is already a canonical unique operation reference; mint and transfer
  // are distinct movement kinds and a choice is processed only once.
  await reservePossession(db,{ref:e.id,item,owner:e.person,quantity:levy})
  share=await transferPossession(db,{ref:e.id,item,owner:e.person,quantity:levy,recipient:c.grantor})
  await notify(db,grantor.account,'Votre quote-part de prospection ('+levy+' unité(s)) a été inscrite dans vos possessions pour le compte de la Maison.')
 }
 await db.query('INSERT INTO comptoir_concession_harvests(expedition,concession,item,share_item,beneficiary,gross,levy,net) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[e.id,c.id,item,share,c.grantor,gross,levy,net])
 return net
}
