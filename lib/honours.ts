import { randomUUID } from 'node:crypto'
import { audit, allowed, field, notify, one, permit, requireThat, type Actor, type Db, type Fields } from './db'
import { member, memberSql, uuid } from './politics'
import { administrativeSovereign } from './imperial-appointments'
import { awardAura } from './aura'
import { accountLegalStatus } from './legal-access'
import { normaliseHonour, orders, promotion, ranks } from './honours-rules'

export const candidatesSql = `SELECT m.person,m.name,m.account,h.name maison FROM (${memberSql}) m
 JOIN houses h ON h.id=m.house
 WHERE NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=m.person)`

async function nextGrade(db:Db, person:string, order:number) {
  const count=await one(db,"SELECT count(*)::int n FROM imperial_honours WHERE person=$1 AND decoration=$2 AND status='signed'",[person,order])
  const next=promotion(order,count!.n)
  requireThat(next,'honneur','Cette distinction est déjà acquise à son plus haut degré.')
  return next
}

// Called inside the campaign write transaction, including notification and Aura ledger.
export async function honoursAction(db:Db,a:Actor,f:Fields) {
  const op=field(f,'choix',20)
  if(op==='proposer'){
    const me=await member(db,a.id), person=field(f,'person',36).toLowerCase()
    const value=field(f,'decoration',2),order=Number(value)
    requireThat(me&&uuid(person)&&person!==me.person&&String(order)===value&&orders[order],'honneur','Choisissez un autre personnage et une distinction.')
    const target=await one(db,candidatesSql+' AND m.person=$1',[person])
    requireThat(target&&target.account!==a.id,'honneur','Ce personnage ne peut pas être proposé.')
    const citation=field(f,'citation',600), evidence=field(f,'reference',200)
    const fact=normaliseHonour(citation),source=normaliseHonour(evidence)
    requireThat(fact.length>=12&&source.length>=3,'honneur','Précisez le fait et sa référence.')
    await nextGrade(db,person,order)
    const id=randomUUID()
    const saved=await one(db,`INSERT INTO imperial_honours(id,person,proposer,decoration,citation,evidence,fact,source_key)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id`,[id,person,me.person,order,citation,evidence,fact,source])
    requireThat(saved,'honneur','Cette action est déjà citée ou une proposition est en cours pour cette distinction.')
    await audit(db,a.id,'honneurs.proposer',id)
    return
  }
  const id=field(f,'id',36)
  requireThat(uuid(id),'honneur','Dossier invalide.')
  const d=await one(db,'SELECT * FROM imperial_honours WHERE id=$1 FOR UPDATE',[id])
  requireThat(d,'honneur','Dossier introuvable.')
  if(op==='porter'||op==='retirer'){
    const me=await member(db,a.id)
    requireThat(me&&me.person===d.person&&d.status==='signed','honneur','Insigne indisponible.')
    if(op==='retirer')await db.query('UPDATE imperial_honours SET slot=NULL WHERE id=$1',[id])
    else if(!d.slot){
      const free=await one(db,`SELECT s FROM generate_series(1,3) s WHERE NOT EXISTS
        (SELECT 1 FROM imperial_honours WHERE person=$1 AND slot=s) ORDER BY s LIMIT 1`,[d.person])
      requireThat(free,'honneur','Retirez une décoration avant d’en arborer une quatrième.')
      requireThat(!await one(db,'SELECT 1 FROM imperial_honours WHERE person=$1 AND decoration=$2 AND grade>$3',[d.person,d.decoration,d.grade]),'honneur','Choisissez le dernier degré reçu.')
      await db.query('UPDATE imperial_honours SET slot=$2 WHERE id=$1',[id,free.s])
    }
    return
  }
  const staff=await allowed(db,a,'régie')
  const target=await one(db,candidatesSql+' AND m.person=$1',[d.person])
  requireThat(!target||target.account!==a.id,'honneur','Vous ne pouvez pas statuer sur vos propres honneurs.')
  if(op==='instruire'||op==='classer'){
    await permit(db,a,'régie')
    requireThat(d.status==='pending'||(op==='classer'&&d.status==='reviewed'),'honneur','Dossier déjà traité.')
    await db.query('UPDATE imperial_honours SET status=$2,reviewer=$3 WHERE id=$1',[id,op==='instruire'?'reviewed':'declined',a.id])
  }else{
    const crown=await administrativeSovereign(db)
    requireThat(crown&&((crown.account===a.id&&await allowed(db,a,'souverain'))||(!crown.account&&staff))&&
      d.status==='reviewed'&&['signer','refuser'].includes(op),'honneur','Décision réservée au souverain après instruction.')
    if(op==='refuser')await db.query("UPDATE imperial_honours SET status='declined' WHERE id=$1",[id])
    else{
      requireThat(f.confirmer==='oui'&&target&&await accountLegalStatus(db,target.account)==='admis','honneur','Confirmez la remise à un personnage actif.')
      const {rank,gain}=await nextGrade(db,d.person,d.decoration)
      const title=orders[d.decoration][0]+' · '+ranks[rank]
      const old=await one(db,'SELECT slot FROM imperial_honours WHERE person=$1 AND decoration=$2 AND slot IS NOT NULL',[d.person,d.decoration])
      if(old)await db.query('UPDATE imperial_honours SET slot=NULL WHERE person=$1 AND decoration=$2 AND slot IS NOT NULL',[d.person,d.decoration])
      if(gain)await awardAura(db,d.person,gain,'honneurs/'+id,title)
      await db.query(`UPDATE imperial_honours SET status='signed',signer=$2,sovereign=$3,sovereign_name=$4,
        signed_at=now(),grade=$5,gain=$6,slot=$7,recipient_name=$8 WHERE id=$1`,[id,a.id,crown.person,crown.name,rank,gain,old?.slot??null,target.name])
      await notify(db,target.account,'Par décret de '+crown.name+' : '+title+'. Retrouvez votre insigne dans Ma légende → Mes honneurs.')
    }
  }
  await audit(db,a.id,'honneurs.'+op,id)
}
