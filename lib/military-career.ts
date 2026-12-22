import { allowed, audit, field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { houseLeader } from './feudal-v54'
import { latestCycle, openForOrders } from './economy-ledger'
import { imperialRecipe, administrativeSovereign } from './imperial-appointments'
import { mayContact, uuid, type Professional } from './professional'
import { evidence } from './professional-learning'
import { commandRight } from './war-command'

export const ranks=[
  [0,'Soldat'],[1,'Caporal'],[3,'Sergent'],[6,'Sergent-major'],[10,'Adjudant']
] as const
export const militaryRank=(count:number)=>[...ranks].reverse().find(([n])=>count>=n)![1]
export const duties=['Entraînement','Patrouille','Reconnaissance','Fortification','Recrutement','Expédition','Secours','Escorte'] as const
type Soldier={id:string;house:string;account:string;name:string;services:number;skills:string[];guard:boolean;profession:string}
export function readyForGuard(s:Pick<Soldier,'skills'|'services'>){
  return s.services>=3&&['COMBAT_CONVENTIONNEL','PROTECTION','PROTOCOLE'].every(k=>s.skills.includes(k))
}
async function sovereign(db:Db,a:Actor){
  return await imperialRecipe(db)&&await allowed(db,a,'souverain')&&(await administrativeSovereign(db))?.account===a.id
}
const formations=`SELECT g.id,coalesce(nullif(g.display_name,''),g.id) name,f.name world
 FROM war_groups g JOIN fiefs f ON f.id=g.place WHERE g.house=$1 AND NOT g.orbital
 AND EXISTS(SELECT FROM war_units u WHERE u.army=g.id AND u.retired IS NULL)`
const roster='SELECT * FROM military_roster'
async function canAssign(db:Db,a:Actor,house:string,army:string,cycle:number){
  return Boolean(await houseLeader(db,a,house)||await commandRight(db,a.id,army,cycle))
}
async function canAppoint(db:Db,a:Actor,house:string,imperial:boolean){
  return imperial?sovereign(db,a):Boolean(await houseLeader(db,a,house))
}
export async function militaryAction(db:Db,a:Actor,p:Professional,f:Fields){
  const op=f.operation.slice('militaire-'.length),id=uuid(f.id)
  requireThat(p.house&&!await one(db,'SELECT FROM aura_death_recognitions WHERE person=$1',[p.id]),'maison','Une Maison active est nécessaire.')
  if(op==='nommer'||op==='imperial'){
    const imperial=op==='imperial'
    requireThat(await canAppoint(db,a,p.house,imperial),'nomination','Nomination réservée au titulaire.')
    const s=await one<Soldier>(db,roster+' WHERE id=$1',[uuid(f.personne)])
    requireThat(s&&s.account!==a.id&&(imperial?s.guard:s.house===p.house&&!s.guard&&readyForGuard(s))
      &&await mayContact(db,p.id,s.id),'garde','Ce personnage ne peut pas recevoir cette nomination.')
    requireThat(await one(db,`INSERT INTO military_oaths(id,person,house,issuer,imperial) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT DO NOTHING RETURNING id`,[id,s.id,s.house,p.id,imperial]),'garde','Une nomination existe déjà.')
    await notify(db,s.account,'Une nomination à la Garde vous attend dans Carrière → Livret militaire.')
  }else if(op==='serment'||op==='clore'){
    const o=await one(db,'SELECT o.*,p.account FROM military_oaths o JOIN people p ON p.id=o.issuer WHERE o.id=$1 AND ended_at IS NULL FOR UPDATE OF o',[id])
    requireThat(o,'garde','Cette nomination est close.')
    const self=o.person===p.id
    if(op==='serment'){
      const s=await one<Soldier>(db,roster+' WHERE id=$1 AND house=$2',[p.id,o.house])
      requireThat(self&&s&&!o.accepted_at&&f.accord==='oui'&&(o.imperial?s.guard:readyForGuard(s))
        &&o.account&&await canAppoint(db,{id:o.account,elevated:false},o.house,o.imperial),'serment','Nomination ou serment invalide.')
      await db.query('UPDATE military_oaths SET accepted_at=now() WHERE id=$1',[id])
      await notify(db,o.account,'Un serment a été prêté. Consultez le registre militaire.')
    }else{
      requireThat(self||await canAppoint(db,a,o.house,o.imperial),'garde','Décision non autorisée.')
      await db.query('UPDATE military_oaths SET ended_at=now() WHERE id=$1',[id])
    }
  }else{
    const cycle=await openForOrders(db,Number(f.cycle))
    if(op==='demander'){
      const soldier=await one(db,roster+' WHERE id=$1',[p.id])
      requireThat(soldier&&duties.some(d=>d===f.service)&&await one(db,formations+' AND g.id=$2',[p.house,f.armee]),
        'service','Sélectionnez un service et une formation terrestre active de votre Maison.')
      requireThat(await one(db,`INSERT INTO military_duties(id,person,house,cycle,army,duty)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,[id,p.id,p.house,cycle,f.armee,f.service]),
        'service','Vous avez déjà un engagement pour ce cycle.')
    }else{
      const d=await one(db,`SELECT d.*,p.account FROM military_duties d JOIN military_roster p ON p.id=d.person AND p.house=d.house
        WHERE d.id=$1 AND d.cycle=$2 AND d.house=$3 AND d.evidence IS NULL FOR UPDATE OF d`,[id,cycle,p.house])
      requireThat(d,'service','Ce dossier est indisponible.')
      if(op==='rapport'){
        requireThat(d.person===p.id&&d.approved_by,'service','Une affectation confirmée est nécessaire.')
        const skill=d.duty==='Escorte'&&p.skills.includes('PROTECTION')?'PROTECTION':'COMBAT_CONVENTIONNEL'
        await evidence(db,a,p,{operation:'déposer-preuve',id,cycle:String(cycle),competence:skill,objet:d.duty+' · cycle '+cycle,
          preuve:field(f,'preuve',1600),reference:'service/'+id})
        await db.query('UPDATE military_duties SET evidence=$1 WHERE id=$2',['pièce/'+id,id])
      }else{
        const authorized=d.person!==p.id&&await canAssign(db,a,p.house,d.army,cycle)
        if(op==='retirer'){
          requireThat(!d.approved_by&&(d.person===p.id||authorized),'service','Vous ne pouvez retirer cette demande.')
          await db.query('DELETE FROM military_duties WHERE id=$1',[id])
        }else{
          requireThat(op==='admettre'&&authorized&&!d.approved_by&&await one(db,formations+' AND g.id=$2',[p.house,d.army]),
            'service','Affectation réservée au chef de Maison ou au commandement habilité.')
          await db.query('UPDATE military_duties SET approved_by=$1 WHERE id=$2',[p.id,id])
          await notify(db,d.account,'Votre affectation est confirmée. Ouvrez votre livret militaire dans Carrière.')
        }
      }
    }
  }
  await audit(db,a.id,'militaire.'+op,id)
}

export async function militaryDesk(db:Db,a:Actor,p:Professional){
  const soldier=await one<Soldier>(db,roster+' WHERE id=$1',[p.id])
  const leader=await houseLeader(db,a,p.house),emperor=await sovereign(db,a)
  const cycle=await latestCycle(db)
  const groups=cycle?.trading&&(soldier||leader||p.skills.includes('COMMANDEMENT'))?await rows(db,formations+' ORDER BY g.id',[p.house]):[]
  const managed=new Set<string>()
  for(const g of groups)if(leader||p.skills.includes('COMMANDEMENT')&&await commandRight(db,a.id,g.id,cycle!.number))managed.add(g.id)
  const nominations=await rows(db,`SELECT o.*,s.name FROM military_oaths o JOIN military_roster s ON s.id=o.person AND o.house=s.house
    WHERE o.ended_at IS NULL AND (o.person=$1 OR ($2 AND NOT o.imperial AND o.house=$3) OR ($4 AND o.imperial))`,[p.id,!!leader,p.house,emperor])
  const candidates=leader||emperor?await rows<Soldier>(db,roster+' WHERE id<>$1 AND (($2 AND house=$3) OR ($4 AND guard)) ORDER BY name',[p.id,!!leader,p.house,emperor]):[]
  const records=await rows(db,`SELECT d.*,s.name,e.state,coalesce(nullif(g.display_name,''),g.id) formation FROM military_duties d
    JOIN military_roster s ON s.id=d.person AND s.house=d.house JOIN war_groups g ON g.id=d.army
    LEFT JOIN pro_evidence e ON e.id=d.evidence WHERE d.house=$1 AND
    (d.person=$2 OR (d.cycle=$3 AND d.army=ANY($4::text[]))) ORDER BY d.cycle DESC,s.name`,
    [p.house,p.id,cycle?.trading?cycle.number:null,[...managed]])
  return {soldier,leader,emperor,cycle,groups,records,nominations,candidates,managed}
}
