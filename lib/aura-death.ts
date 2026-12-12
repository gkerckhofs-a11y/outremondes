import { cancelAuraSalesAtDeath } from './aura-sales'
import { cancelFencingDuelsAtDeath } from './escrime-aura'
import { audit, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { auraEnabled, ownAura } from './aura'
import { personalAccount, post } from './economy-ledger'
import { releaseWarAuraAtDeath } from './war-aura'

const uuid=(value:string)=>/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)
const active=async(db:Db)=>requireThat(await auraEnabled(db),'aura_inactive','L’Aura n’est pas encore ouverte.')

export async function ownDeathRequest(db:Db,actor:Actor,person:string) {
  return one(db,`SELECT r.id,r.note,r.state,r.requested_at,r.decided_at,r.reason FROM aura_death_requests r
    JOIN people p ON p.id=r.person WHERE r.person=$1 AND p.account=$2
    ORDER BY r.requested_at DESC,r.id DESC LIMIT 1`,[person,actor.id])
}

export async function pendingDeathRequests(db:Db,actor:Actor) {
  await permit(db,actor,'régie')
  if (!await auraEnabled(db)) return []
  return rows(db,`SELECT r.id,r.person,r.note,r.requested_at,p.sheet->>'nom' name,h.name house,
    coalesce(b.total,0)::text AS aura FROM aura_death_requests r JOIN people p ON p.id=r.person
    JOIN houses h ON h.id=p.house LEFT JOIN eco_balances b ON b.owner='personne:'||p.id::text
      AND b.resource='I' AND b.fief IS NULL
    WHERE r.state='requested' AND p.state='actif' ORDER BY r.requested_at,r.id`)
}

export async function requestDeath(db:Db,actor:Actor,person:string,note:string,confirmation:string) {
  await active(db)
  requireThat(confirmation==='oui','aura_consentement','Confirmez votre demande de reconnaissance du décès.')
  requireThat(note.length<=1000,'aura_note','Votre note doit contenir au plus 1 000 caractères.')
  await ownAura(db,actor,person)
  const pending=await one(db,"SELECT id FROM aura_death_requests WHERE person=$1 AND state='requested'",[person])
  if (pending) return pending.id as string
  const request=await one(db,`INSERT INTO aura_death_requests(person,requester,note)
    VALUES($1,$2,$3) RETURNING id`,[person,actor.id,note.trim()])
  await audit(db,actor.id,'aura-décès-demandé',person,request!.id)
  return request!.id as string
}

export async function withdrawDeath(db:Db,actor:Actor,person:string) {
  await active(db)
  await ownAura(db,actor,person)
  const request=await one(db,`UPDATE aura_death_requests SET state='withdrawn',decided_at=now()
    WHERE person=$1 AND requester=$2 AND state='requested' RETURNING id`,[person,actor.id])
  requireThat(request,'aura_demande','Aucune demande en attente ne peut être retirée.')
  await audit(db,actor.id,'aura-décès-retiré',person,request.id)
}

export async function decideDeath(db:Db,actor:Actor,requestId:string,
  decision:'recognized'|'rejected',reason:string) {
  await permit(db,actor,'régie')
  await active(db)
  requireThat(uuid(requestId),'aura_demande','Demande de décès incorrecte.')
  reason=reason.trim()
  requireThat(reason.length>=10&&reason.length<=1000,'aura_motif','Indiquez un motif de 10 à 1 000 caractères.')
  const request=await one(db,`SELECT r.*,p.account,p.state AS person_state FROM aura_death_requests r
    JOIN people p ON p.id=r.person WHERE r.id=$1 FOR UPDATE OF r,p`,[requestId])
  requireThat(request,'aura_demande','Demande de décès introuvable.')
  const existing=await one(db,'SELECT request FROM aura_death_recognitions WHERE person=$1',[request.person])
  if(existing) {
    requireThat(decision==='recognized'&&existing.request===requestId,'aura_décès','Ce décès est déjà reconnu.')
    return
  }
  requireThat(request.state==='requested'&&request.account===request.requester&&request.person_state==='actif',
    'aura_demande','Cette demande n’est plus en attente pour ce personnage.')
  if(decision==='rejected') {
    await db.query(`UPDATE aura_death_requests SET state='rejected',decided_at=now(),decided_by=$2,reason=$3
      WHERE id=$1`,[requestId,actor.id,reason])
    await audit(db,actor.id,'aura-décès-refusé',request.person,reason)
    await notify(db,request.account,'La Régie a refusé la reconnaissance du décès de votre personnage. Motif : '+reason)
    return
  }
  const offers=await rows(db,`SELECT g.message,g.sender,g.recipient,g.amount FROM aura_gifts g
    WHERE g.state='offered' AND (g.sender=$1 OR g.recipient=$1) ORDER BY g.message`,[request.person])
  for(const gift of offers) {
    const ref='missive/'+gift.message
    const held=await one(db,"SELECT person,amount,state FROM aura_reservations WHERE reference=$1 FOR UPDATE",[ref])
    requireThat(held?.state==='reserved'&&held.person===gift.sender&&held.amount===gift.amount,
      'aura_réservation','Une offre de don doit être résolue avant de reconnaître le décès.')
    await db.query("UPDATE aura_reservations SET state='released',resolved_at=now() WHERE reference=$1",[ref])
    await db.query(`UPDATE aura_gifts SET state=$2,decided_at=now() WHERE message=$1`,
      [gift.message,gift.sender===request.person?'cancelled':'refused'])
    const other=gift.sender===request.person?gift.recipient:gift.sender
    const contact=await one(db,'SELECT account FROM people WHERE id=$1',[other])
    if(contact?.account)await notify(db,contact.account,'Une offre d’Aura en attente a été annulée après un décès reconnu.')
  }
  await cancelAuraSalesAtDeath(db,request.person)
  await cancelFencingDuelsAtDeath(db,request.person)
  await releaseWarAuraAtDeath(db,request.person,request.account)
  const released=await db.query(`UPDATE aura_reservations SET state='released',resolved_at=now()
    WHERE person=$1 AND state='reserved'`,[request.person])
  const position=await one(db,`SELECT total,reserved FROM eco_positions WHERE owner=$1 AND resource='I'
    AND fief IS NULL`,[personalAccount(request.person)])
  const total=Number(position?.total??0)
  requireThat(Number.isSafeInteger(total)&&total>=0&&Number(position?.reserved??0)===0,
    'aura_solde','Le solde et les réservations doivent être cohérents avant le retour au Souffle.')
  if(total) {
    const moves=[]
    for(let left=total;left>0;) {
      const units=Math.min(left,2_000_000_000)
      moves.push({asset:'I' as const,units,from:personalAccount(request.person),to:'puits:aura'})
      left-=units
    }
    await post(db,{id:'aura/décès/'+requestId,cycle:null,kind:'aura-décès',
      label:'Retour au Souffle',actor:actor.id,
      detail:{person:request.person,request:requestId,units:total,rules:'V5.1-recette'}},moves)
  }
  await db.query('INSERT INTO aura_wallets(person) VALUES($1) ON CONFLICT DO NOTHING',[request.person])
  await db.query(`UPDATE aura_wallets SET closed_at=now(),close_reference=$2 WHERE person=$1`,
    [request.person,'décès/'+requestId])
  const character=await one(db,`UPDATE people SET state='historique',
    sheet=jsonb_set(sheet,'{vie}','"décédé"'::jsonb,true),revision=revision+1
    WHERE id=$1 AND state='actif' RETURNING revision,sheet`,[request.person])
  requireThat(character,'aura_personnage','Ce personnage n’est plus actif.')
  await db.query(`INSERT INTO sheet_versions(person,revision,sheet,state) VALUES($1,$2,$3,'historique')`,
    [request.person,character.revision,character.sheet])
  await db.query(`UPDATE aura_death_requests SET state='recognized',decided_at=now(),decided_by=$2,reason=$3
    WHERE id=$1`,[requestId,actor.id,reason])
  await db.query(`INSERT INTO aura_death_recognitions(person,request,recognized_by,reason,burned)
    VALUES($1,$2,$3,$4,$5)`,[request.person,requestId,actor.id,reason,total])
  await audit(db,actor.id,'aura-décès-reconnu',request.person,
    `demande ${requestId} · ${total} Aura retournée au Souffle · ${released.rowCount} réserves libérées`)
  await notify(db,request.account,'Le décès de votre personnage a été reconnu. Son Aura est retournée au Souffle ; ses actes restent consignés.')
}

export async function deathAction(db:Db,actor:Actor,f:Fields) {
  const choice=f.operation||f.choix
  if(choice==='demander') return requestDeath(db,actor,f.personne||'',f.note||'',f.confirmation||'')
  if(choice==='retirer') return withdrawDeath(db,actor,f.personne||'')
  if(choice==='reconnaitre'||choice==='refuser')
    return decideDeath(db,actor,f.demande||'',choice==='reconnaitre'?'recognized':'rejected',f.motif||'')
  requireThat(false,'aura_action','Action de décès inconnue.')
}
