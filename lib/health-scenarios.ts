import { audit,field,one,permit,requireThat,rows,type Actor,type Db,type Fields } from './db'
import { uuid } from './professional'

export async function writeHealthScenario(db:Db,a:Actor,f:Fields) {
  await permit(db,a,'régie')
  const id=uuid(f.id),edition=Number(f.edition)
  requireThat(Number.isSafeInteger(edition)&&edition>0&&edition<=10000,'édition','Indiquez un numéro d’édition.')
  const previous=await one(db,'SELECT * FROM health_scenarios WHERE id=$1 AND edition=$2 FOR UPDATE',[id,edition])
  if(f.operation==='brouillon'){
    const latest=await one(db,'SELECT coalesce(max(edition),0)::int n FROM health_scenarios WHERE id=$1',[id])
    requireThat(previous?previous.state==='brouillon'&&latest?.n===edition:edition===latest!.n+1,'édition','Une édition publiée reste attachée aux scènes déjà proposées. Créez l’édition suivante.')
    const duration=Number(f.heures)
    requireThat(Number.isInteger(duration)&&duration>=1&&duration<=48&&['légère','marquée','exceptionnelle'].includes(f.gravite),'scène','Choisissez une durée de 1 à 48 heures et une intensité narrative.')
    await db.query(`INSERT INTO health_scenarios(id,edition,label,symptom,severity,duration,constraint_text,adjustment,finding,remedy,author)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(id,edition) DO UPDATE SET label=excluded.label,symptom=excluded.symptom,
      severity=excluded.severity,duration=excluded.duration,constraint_text=excluded.constraint_text,adjustment=excluded.adjustment,
      finding=excluded.finding,remedy=excluded.remedy,author=excluded.author`,[id,edition,field(f,'nom',140),field(f,'symptome',200),f.gravite,duration,
      field(f,'jeu',500),field(f,'adaptation',400),field(f,'cause',300),field(f,'issue',300),a.id])
  }else if(f.operation==='publier-modèle'){
    requireThat(previous&&previous.state!=='retiré','édition','Le brouillon doit être relu avant publication.')
    if(previous.state==='publié')return
    const raw=field(f,'date',40,false),start=raw?new Date(raw):null
    requireThat(!raw||(/Z$|[+-]\d\d:\d\d$/.test(raw)&&Number.isFinite(start!.getTime())),'date','Indiquez un horodatage avec son fuseau.')
    await db.query("UPDATE health_scenarios SET state='publié',starts_at=coalesce($3,statement_timestamp()) WHERE id=$1 AND edition=$2",[id,edition,start])
  }else {
    requireThat(f.operation==='retirer-modèle'&&previous,'édition','Édition indisponible.')
    if(previous.state==='retiré')return
    await db.query("UPDATE health_scenarios SET state='retiré' WHERE id=$1 AND edition=$2",[id,edition])
  }
  await audit(db,a.id,'santé.'+f.operation,id,String(edition))
}
export async function publishedScenarios(db:Db){
  return rows(db,`SELECT * FROM (SELECT DISTINCT ON(id) id,edition,label,symptom,severity,duration,constraint_text,adjustment,finding,remedy,state
    FROM health_scenarios WHERE state<>'brouillon' AND starts_at<=statement_timestamp() ORDER BY id,edition DESC) current
    WHERE state='publié' ORDER BY label,id`)
}
