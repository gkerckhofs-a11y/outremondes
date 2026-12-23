import {blockPublication} from './content-safety'
import {admission} from './house-membership'
import { allowed, audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activePlayer, member, memberSql, independentSql, uuid } from './politics'
import {randomUUID} from 'node:crypto'
import {encounterAction} from './encounter-actions'

export const receptionKinds = ['Conseil de Maison','Bal','Mariage','Funérailles','Banquet diplomatique',
  'Salon littéraire','Audience seigneuriale','Visite de courtoisie','Investiture','Réception des débutants']
export const blocked = async (db:Db,a:string,b:string) => !!await one(db,
  'SELECT 1 FROM social_blocks WHERE (owner=$1 AND contact=$2) OR (owner=$2 AND contact=$1)',[a,b])
export async function socialAction(db:Db,a:Actor,f:Fields) {
  const operation=field(f,'operation',40)
  const id=field(f,'id',36)
  requireThat(uuid(id),'social','Identifiant invalide.')
  if(operation==='modérer') {
    await permit(db,a,'régie')
    requireThat(['masquer','classer'].includes(f.choix),'social','Décision inconnue.')
    const report=await one(db,`UPDATE social_reports SET decision=$2,reviewer=$3 WHERE id=$1 AND decision IS NULL RETURNING message`,[id,field(f,'motif',1000),a.id])
    requireThat(report,'social','Signalement déjà traité ou introuvable.')
    if(f.choix==='masquer')await db.query('UPDATE political_messages SET hidden=true WHERE id=$1',[report.message])
    await audit(db,a.id,'modération.signalement',id,f.choix)
    return '/regie/politique'
  }
  // Safety controls are separate from political authority; admitted members
  // can protect themselves in the collective spaces they already have.
  if(operation==='débloquer'){
    requireThat(id!==a.id,'social','Choisissez un autre contact.')
    await db.query('DELETE FROM social_blocks WHERE owner=$1 AND contact=$2',[a.id,id])
    return f.retour==='/compte'?'/compte':'/jeu/politique?vue=lettre'
  }
  if(['bloquer-article','bloquer-revelation','bloquer-commentaire','débloquer-publication'].includes(operation)){
    await blockPublication(db,a,f)
    return '/compte'
  }
  if(operation==='bloquer-annonce'||operation==='bloquer-curiosite'){
    const {businessPerson}=await import('./comptoirs-business')
    await businessPerson(db,a)
    const table=operation==='bloquer-curiosite'?'secrets_gazette':'comptoir_gazette'
    if(operation==='bloquer-curiosite'){const {secretsOpen}=await import('./secrets');requireThat(await secretsOpen(db),'social','Annonce indisponible.')}
    const target=await one(db,'SELECT p.account FROM '+table+' g JOIN pro_players p ON p.id=g.author WHERE g.id=$1 AND NOT g.withdrawn AND p.published AND p.account<>$2',[id,a.id])
    requireThat(target,'social','Annonce indisponible.')
    await db.query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2) ON CONFLICT DO NOTHING',[a.id,target.account])
    return operation==='bloquer-curiosite'?'/jeu/secrets?vue=gazette':'/jeu/comptoirs-affaires?vue=gazette'
  }
  if(operation==='bloquer-reception'){
    const player=await activePlayer(db,a.id)
    requireThat(player,'social','Réception indisponible.')
    const target=await one(db,`SELECT r.host FROM social_receptions r JOIN social_guests g ON g.reception=r.id
      WHERE r.id=$1 AND g.guest=$2 AND r.host<>$2 AND NOT EXISTS(SELECT 1 FROM gn_events e WHERE e.event=r.id)`,[id,a.id])
    requireThat(target,'social','Réception indisponible.')
    await db.query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2) ON CONFLICT DO NOTHING',[a.id,target.host])
    return '/jeu/politique?vue=saison'
  }
  if(operation==='bloquer-registre'){
    const joined=await admission(db,a.id)
    requireThat(joined,'social','Registre indisponible.')
    const entry=await one(db,`SELECT p.account FROM house_board b JOIN people p ON p.id=b.author
      WHERE b.id=$1 AND b.house=$2 AND NOT b.hidden AND b.kind IN ('proposition','contribution','chronique') AND p.account<>$3`,[id,joined.house,a.id])
    requireThat(entry,'social','Contribution indisponible.')
    await db.query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2) ON CONFLICT DO NOTHING',[a.id,entry.account])
    return '/jeu/ma-maison#registre-maison'
  }
  if(operation==='bloquer-profil'){
    // Resolve only the account behind a currently public, assigned profile.
    // The form sends the person ID, never the underlying account ID.
    const target=await publicBlockTarget(db,a.id,id)
    requireThat(target,'social','Profil indisponible.')
    await db.query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2) ON CONFLICT DO NOTHING',[a.id,target.account])
    return '/compte'
  }
  if(operation==='signaler'||operation==='bloquer-message'){
    const player=await activePlayer(db,a.id)
    const joined=player?.house?player:await admission(db,a.id)
    const staff=Boolean(player?.house&&await allowed(db,a,'régie'))
    const msg=await one(db,`SELECT msg.id,msg.author,msg.document,msg.forum,
      EXISTS(SELECT 1 FROM war_dispatches x WHERE x.message=msg.id AND x.signature IS NOT NULL) masked
      FROM political_messages msg LEFT JOIN political_texts t ON t.id=msg.document
      WHERE msg.id=$1 AND NOT msg.hidden AND msg.author<>$2 AND (
        ($4 AND msg.recipient=$2)
        OR ($4 AND msg.forum='sans-maison')
        OR ($3::text IS NOT NULL AND msg.forum IN ('hrp',$3))
        OR ($5 AND msg.forum='agora')
        OR ($5 AND t.kind='loi' AND (t.state<>'contrôle' OR t.author=$2 OR $6))
        OR ($5 AND $3 IN (t.first_house,t.second_house)
          AND (t.kind<>'serment' OR t.sponsor_house=$3 OR t.dispatched_at IS NOT NULL)))`,
      [id,a.id,joined?.house??null,Boolean(player),Boolean(player?.house),staff])
    requireThat(msg,'social','Message indisponible.')
    if(operation==='signaler'){
      await db.query('INSERT INTO social_reports(message,reporter,reason) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,a.id,field(f,'motif',1000)])
    }else{
      requireThat(!msg.masked,'social','Utilisez le blocage du correspondant masqué.')
      await db.query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2) ON CONFLICT DO NOTHING',[a.id,msg.author])
    }
    return msg.document?'/jeu/politique?dossier='+msg.document:
      '/jeu/politique?vue='+(['agora','hrp','conseil','lettre','sans-maison'].includes(f.vue)?f.vue:'lettre')
  }
  const m=await (['bloquer','répondre','bloquer-correspondant','réadmettre-correspondant'].includes(operation)?activePlayer:member)(db,a.id)
  requireThat(m,'social','Un personnage actif est nécessaire.')
  if(operation==='bloquer-correspondant'||operation==='réadmettre-correspondant'){
    const delivery=await one(db,`SELECT x.recipient,i.agent FROM war_dispatches x JOIN war_intelligence i ON i.id=x.mission
      JOIN political_messages m ON m.id=x.message WHERE x.message=$1 AND x.signature IS NOT NULL AND m.recipient=$2`,[id,a.id])
    requireThat(delivery,'social','Correspondance indisponible.')
    if(operation==='bloquer-correspondant')await db.query('INSERT INTO war_dispatch_blocks VALUES($1,$2) ON CONFLICT DO NOTHING',[delivery.recipient,delivery.agent])
    else await db.query('DELETE FROM war_dispatch_blocks WHERE recipient=$1 AND agent=$2',[delivery.recipient,delivery.agent])
    return '/jeu/politique?vue=lettre'
  }
  if(operation==='bloquer'){
    requireThat(id!==a.id,'social','Choisissez un autre contact.')
    requireThat(await one(db,`SELECT 1 FROM political_messages msg WHERE author=$1 AND recipient=$2
      AND NOT EXISTS(SELECT 1 FROM war_dispatches x WHERE x.message=msg.id AND x.signature IS NOT NULL)`,[id,a.id]),'social','Correspondant inconnu.')
    await db.query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2) ON CONFLICT DO NOTHING',[a.id,id])
    return '/jeu/politique?vue=lettre'
  }
  if(operation==='recevoir'){
    requireThat(receptionKinds.includes(f.format),'social','Format inconnu.')
    // The form explicitly uses Brussels local time; PostgreSQL handles daylight-saving offsets.
    const raw=field(f,'debut',16)
    requireThat(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw),'social','Date invalide.')
    const time=await one(db,"SELECT ($1::timestamp AT TIME ZONE 'Europe/Brussels') instant, ($1::timestamp AT TIME ZONE 'Europe/Brussels')>now() future",[raw])
    requireThat(time?.future,'social','Choisissez une date à venir.')
    await db.query(`INSERT INTO social_receptions(id,host,kind,title,invitation,starts_at,practical)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING`,[id,a.id,f.format,field(f,'titre',140),field(f,'texte',2500),time.instant,field(f,'pratique',1200,false)])
  } else {
    const extension=await one(db,'SELECT revision FROM gn_events WHERE event=$1',[id])
    if(extension)return encounterAction(db,a,{...f,rencontre:id,version:f.version||String(extension.revision),requete:f.requete||randomUUID()})
    const event=await one(db,'SELECT *,starts_at>now() upcoming FROM social_receptions WHERE id=$1',[id])
    requireThat(event && !event.cancelled && event.upcoming,'social','Cette réception est close.')
    if(operation==='inviter'){
      const guest=field(f,'destinataire',36)
      requireThat(uuid(guest)&&guest!==a.id&&event.host===a.id,'social','Invitation indisponible.')
      requireThat(!await blocked(db,a.id,guest)&&await one(db,memberSql+' AND p.account=$1 AND (p.published OR p.house=$2) UNION ALL '+independentSql+' AND p.account=$1 AND p.published',[guest,m.house]),'social','Destinataire indisponible.')
      const added=await one(db,'INSERT INTO social_guests(reception,guest) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING guest',[id,guest])
      if(added)await notify(db,guest,'Un carton vous attend dans la Saison mondaine.',{reception:id})
    } else if(operation==='annuler'){
      requireThat(event.host===a.id,'social','Seul l’hôte peut annuler.')
      await db.query('UPDATE social_receptions SET cancelled=true WHERE id=$1',[id])
      await db.query(`INSERT INTO notifications(account,body) SELECT guest,$2 FROM social_guests
        WHERE reception=$1 AND reply<>'décliné'`,[id,'Réception annulée · '+event.title])
    } else {
      requireThat(operation==='répondre' && ['accepté','décliné'].includes(f.choix),'social','Réponse inconnue.')
      requireThat(await one(db,'UPDATE social_guests SET reply=$3 WHERE reception=$1 AND guest=$2 RETURNING guest',[id,a.id,f.choix]),'social','Une invitation est nécessaire.')
    }
  }
  return '/jeu/politique?vue=saison'
}

/** Projection des discussions dont l'accès est déjà vérifié par la page.
 * Les actes, scrutins et archives ne sont pas modifiés par un blocage personnel. */
export function collectiveMessages(db:Db,viewer:string,scope:{forum:string}|{document:string},limit=0) {
  const forum='forum' in scope
  return rows(db,`SELECT msg.*,coalesce(nullif(btrim(p.sheet->>'nom'),''),'Nouveau membre '||left(p.id::text,6)) sender,
    t.sheet->>'nom' to_name FROM political_messages msg JOIN people p ON p.account=msg.author
    LEFT JOIN people t ON t.account=msg.recipient
    WHERE NOT msg.hidden AND msg.${forum?'forum':'document'}=$2
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.owner=$1 AND b.contact=msg.author)
    ORDER BY msg.created_at ${forum?'DESC':'ASC'}${limit===100?' LIMIT 100':''}`,
    [viewer,forum?scope.forum:scope.document])
}

export const publicBlockTarget=(db:Db,viewer:string,person:string)=>one(db,`SELECT p.account,
  EXISTS(SELECT 1 FROM social_blocks b WHERE b.owner=$1 AND b.contact=p.account) blocked
  FROM people p JOIN houses h ON h.id=p.house JOIN accounts a ON a.id=p.account
  WHERE p.id=$2 AND p.account<>$1 AND p.state IN ('actif','historique','distribution')
  AND h.state IN ('historique','reconnu') AND p.published AND h.listed AND a.kind<>'npc'`,[viewer,person])
