import { launchEnabled, refreshFeudalRanks } from './feudal-v54'
import { createHash } from 'node:crypto'
import { allowed, audit, field, one, requireThat, type Actor, type Db, type Fields } from './db'
import { catalogue } from './catalogue'

export const oathNames = { demander: 'Demander une vassalité', inféoder: 'Inféoder une Maison', rompre: 'Renier ma vassalité' } as const
export const isDucal = (id: string) => catalogue.houses.some(h => h.id===id)
export const docketUrl = (id: string) => '/jeu/politique?vue=conseil&dossier='+encodeURIComponent(id)
export async function oathAuthority(db: Db, a: Actor, house: string, lord: boolean) {
  return lord || await allowed(db,a,'hommage',house) || await allowed(db,a,'conseiller',house)
}
async function checkPair(db: Db, vassal: string, liege: string|null, breaking: boolean) {
  const v=await one(db,"SELECT overlord FROM houses WHERE id=$1 AND state IN ('reconnu','historique')",[vassal])
  requireThat(v && (breaking || !isDucal(vassal)), 'serment','Une Maison ducale relève directement de l’Imperium.')
  if(breaking) {
    requireThat(isDucal(vassal) ? liege===null : liege && v.overlord===liege,'serment','Aucun serment correspondant à cette rupture.')
  } else {
    requireThat(liege && liege!==vassal && liege!==v.overlord,'serment','Choisissez un nouveau suzerain distinct de la Maison.')
    const cycle=await one(db,`WITH RECURSIVE ascendants(id,overlord) AS (
      SELECT id,overlord FROM houses WHERE id=$1 UNION ALL SELECT h.id,h.overlord FROM houses h JOIN ascendants a ON h.id=a.overlord
    ) CYCLE id SET repeated USING chain SELECT 1 FROM ascendants WHERE id=$2 OR repeated`,[liege,vassal])
    requireThat(!cycle,'serment','Cette allégeance formerait une boucle.')
  }
  return v.overlord as string|null
}
export async function notifyCouncil(db:Db, house:string|null, id:string) {
  if(!house) return
  await db.query(`INSERT INTO notifications(account,body,political_document)
    SELECT s.account,'Un dossier féodal attend votre Conseil.', $2 FROM seats s JOIN people p ON p.account=s.account AND p.house=s.house
    JOIN accounts a ON a.id=s.account WHERE s.house=$1 AND s.state='actif' AND p.state='actif' AND a.verified AND NOT a.suspended`,[house,id])
}
export async function proposeOath(db:Db, a:Actor, house:string, lord:boolean, f:Fields, id:string) {
  requireThat(await oathAuthority(db,a,house,lord),'serment','Un mandat de votre Maison est nécessaire.')
  const previous=f.precedent ? await one(db,"SELECT * FROM political_texts WHERE id::text=$1 AND kind='serment' ",[f.precedent]) : undefined
  requireThat(!f.precedent || previous && (previous.sponsor_house===house || previous.dispatched_at && [previous.first_house,previous.second_house].includes(house)), 'serment','Dossier indisponible.')
  const action=previous?.oath_action || field(f,'nature',20)
  requireThat(Object.hasOwn(oathNames,action),'serment','Nature de dossier inconnue.')
  const own=await one(db,'SELECT overlord FROM houses WHERE id=$1',[house])
  const partner=previous ? (previous.first_house===house ? previous.second_house : previous.first_house) :
    action==='rompre' ? (isDucal(house)?null:own?.overlord) : field(f,'maison',90)
  requireThat(!partner || await one(db,"SELECT 1 FROM houses WHERE id=$1 AND state IN ('reconnu','historique') AND (listed OR $2)",[partner,Boolean(previous)||action==='rompre']),'serment','Maison partenaire indisponible.')
  const first=previous?.first_house ?? house, second=previous ? previous.second_house : partner
  const vassal=action==='inféoder' ? second : first
  const liege=action==='inféoder' ? first : second
  const body=field(f,'texte',10000), title=field(f,'titre',140)
  const fingerprint=createHash('sha256').update(JSON.stringify([action,first,second,previous?.id??null,title,body])).digest('hex')
  const existing=await one(db,'SELECT author,fingerprint FROM political_texts WHERE id=$1',[id])
  if(existing) {
    requireThat(existing.author===a.id && existing.fingerprint===fingerprint,'serment','Ce formulaire a déjà servi.')
    return docketUrl(id)
  }
  requireThat(!previous || previous.state==='débat','serment','Cette version est déjà close.')
  const prior=await checkPair(db,vassal,liege,action==='rompre')
  if(await launchEnabled(db) && action!=='rompre') requireThat(!prior,'serment','La Maison doit d’abord rompre son ancienne allégeance.')
  if(previous) {
    await db.query("UPDATE political_texts SET state='remplacé',decision_at=now() WHERE id=$1",[previous.id])
    await db.query("UPDATE political_polls SET result='caduc' WHERE document=$1 AND result IS NULL",[previous.id])
  }
  const duplicate=await one(db,`SELECT 1 FROM political_texts WHERE kind='serment' AND (state='débat' OR (state='signé' AND effective_at IS NULL))
    AND (CASE WHEN oath_action='inféoder' THEN second_house ELSE first_house END)=$1
    AND (CASE WHEN oath_action='inféoder' THEN first_house ELSE second_house END) IS NOT DISTINCT FROM $2
    AND (oath_action='rompre')=$3`,[vassal,liege,action==='rompre'])
  requireThat(!duplicate,'serment','Un dossier existe déjà pour ce serment.')
  await db.query(`INSERT INTO political_texts(id,kind,state,author,title,body,first_house,second_house,previous,version,fingerprint,oath_action,sponsor_house,prior_liege)
    VALUES($1,'serment','débat',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,[id,a.id,title,body,first,second,previous?.id??null,(previous?.version??0)+1,fingerprint,action,house,prior])
  await audit(db,a.id,'serment.proposé',id)
  await notifyCouncil(db,house,id)
  return docketUrl(id)
}

// The court keeps jurisdiction over a release, a disputed rank or an imperial oath.
export async function signedOath(db:Db, doc:Record<string,any>, house:string) {
  const partner=doc.first_house===house?doc.second_house:doc.first_house
  if(!doc.dispatched_at) {
    requireThat(house===doc.sponsor_house,'serment','Le Conseil initiateur doit d’abord mandater la proposition.')
    await db.query('UPDATE political_texts SET dispatched_at=now() WHERE id=$1',[doc.id])
    await notifyCouncil(db,partner,doc.id)
    if(doc.oath_action!=='rompre') return
  }
  await db.query("UPDATE political_texts SET state='signé',decision_at=now() WHERE id=$1",[doc.id])
  if(doc.oath_action!=='rompre') {
    const vassal=doc.oath_action==='inféoder'?doc.second_house:doc.first_house
    const liege=doc.oath_action==='inféoder'?doc.first_house:doc.second_house
    const prior=await checkPair(db,vassal,liege,false)
    // Only the unencumbered, ordinary House joining a ducal liege has an unambiguous rank here.
    if(!prior && !doc.prior_liege && (isDucal(liege)||await launchEnabled(db))) {
      const changed=await one(db,'UPDATE houses SET overlord=$2 WHERE id=$1 AND overlord IS NULL RETURNING id',[vassal,liege])
      requireThat(changed,'serment','L’allégeance a changé depuis la proposition.')
      await db.query(`INSERT INTO homages(house,version,overlord,clauses,decision,signer)
        SELECT $1,coalesce(max(version),0)+1,$2,$3,'accepté',(SELECT signer FROM political_polls WHERE document=$4 AND constituency=$2)
        FROM homages WHERE house=$1`,[vassal,liege,doc.body,doc.id])
      await db.query('UPDATE political_texts SET effective_at=now() WHERE id=$1',[doc.id])
      await audit(db,null,'serment.effectif',doc.id)
      await refreshFeudalRanks(db,null)
    }
  }
  await notifyCouncil(db,doc.first_house,doc.id)
  if(doc.second_house && doc.oath_action!=='rompre') await notifyCouncil(db,doc.second_house,doc.id)
}
