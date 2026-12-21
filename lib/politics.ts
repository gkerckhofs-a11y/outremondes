import { recordOfficialDuty } from './official-duty'
import { notifyCouncil, oathAuthority, proposeOath, signedOath } from './feudal-dossiers'
import { createHash } from 'node:crypto'
import { auraEnabled, decideAuraGift, offerAuraGift } from './aura'
import { attachCreditGift } from './possession-trade'
import type { MissiveContact } from './missive-directory'
import { recognizedHouseTitle } from './recognized-ranks'
import { auraPollOutcome, auraPollPolicy, commitAuraBallot } from './aura-votes'
import { allowed, audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'

export const memberSql = `SELECT p.account,p.id person,p.house,p.sheet->>'nom' name,
  t.person IS NOT NULL lord FROM people p JOIN seats s ON s.account=p.account AND s.house=p.house
  JOIN accounts a ON a.id=p.account JOIN houses h ON h.id=p.house
  LEFT JOIN titles t ON t.person=p.id AND t.house=p.house AND t.ended_at IS NULL
  WHERE p.state='actif' AND s.state='actif' AND h.state IN ('historique','reconnu')
  AND a.kind<>'npc' AND a.verified AND NOT a.suspended`

export const member = (db: Db, account: string) => one(db, memberSql + ' AND p.account=$1', [account])

export const independentSql = `SELECT p.account,p.id person,p.house,p.sheet->>'nom' name,false lord FROM independent_players p WHERE true`
export const activePlayer = async (db:Db,account:string) => await member(db,account) ?? await one(db,independentSql+' AND p.account=$1',[account])
// La publication de la biographie n'est pas une condition de correspondance.
 // Annuaire RP minimal réservé aux membres actifs : aucun e-mail, pseudo HRP,
 // extrait de fiche ou autre information privée.
const missiveEligibility = ` AND p.account<>$1 AND NOT EXISTS(
  SELECT 1 FROM social_blocks b WHERE
    (b.owner=$1 AND b.contact=p.account) OR (b.contact=$1 AND b.owner=p.account))`

export async function missiveContacts(db: Db, actor: Actor, _house?: string): Promise<MissiveContact[]> {
  if (!await activePlayer(db,actor.id)) return []
  const contacts=await rows<MissiveContact & {lord:boolean;titleAct:string|null;titleRank:string|null}>(db,
    `SELECT m.account,m.name,coalesce(h.name,'Sans Maison') AS "houseName",coalesce(m.house,'') house,m.lord,ta.kind AS "titleAct",
      CASE WHEN p.published AND h.listed THEN p.id END AS "profileId",
      CASE WHEN p.published AND h.listed THEN p.sheet->>'portrait' END AS portrait,
      CASE WHEN (SELECT mode FROM launch_v54 WHERE singleton)<>'legacy'
        THEN coalesce(fr.rank,ta.details->>'rang') ELSE ta.details->>'rang' END AS "titleRank"
      FROM (${memberSql}${missiveEligibility} UNION ALL ${independentSql}${missiveEligibility}) m LEFT JOIN houses h ON h.id=m.house
      JOIN people p ON p.id=m.person
      LEFT JOIN titles t ON t.person=m.person AND t.house=m.house AND t.ended_at IS NULL
      LEFT JOIN acts ta ON ta.id=t.act AND ta.house=t.house
      LEFT JOIN house_ranks_v54 fr ON fr.id=t.house
      ORDER BY m.name,h.name,m.account`,[actor.id])
  return contacts.map(c=>({account:c.account,name:c.name,house:c.house,houseName:c.houseName,
    title:c.lord?recognizedHouseTitle(c.house,c.titleAct,c.titleRank):null,
    profileId:c.profileId??null,portrait:c.profileId?c.portrait??null:null}))
}
export const totals = `SELECT count(*)::int registered,count(ballot)::int turnout,
  count(*) FILTER(WHERE ballot='pour')::int yes,count(*) FILTER(WHERE ballot='contre')::int no,
  count(*) FILTER(WHERE ballot='abstention')::int abstentions FROM political_voters WHERE poll=$1`
export const courtSeat = (db: Db, id: string) => one(db,'SELECT * FROM political_seats WHERE holder=$1',[id])
export const canConvene = async (db: Db, a: Actor, m: { house: string; lord?: boolean }) =>
  !!m.lord || await allowed(db,a,'conseiller',m.house)
export const uuid = (id: string) => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)
export function visibleText(doc: { kind: string; state: string; author: string; first_house: string; second_house: string; sponsor_house?: string; dispatched_at?: Date|null }, account: string, house?: string, staff=false) {
  if (doc.kind==='serment') return house===doc.sponsor_house || !!doc.dispatched_at && (house===doc.first_house || house===doc.second_house)
  return doc.kind === 'alliance' ? house === doc.first_house || house === doc.second_house :
    doc.state !== 'contrôle' || doc.author === account || staff
}
function need(condition: unknown, message: string): asserts condition {
  requireThat(condition,'politique',message)
}
function idField(f: Fields,key: string) {
  const id = field(f,key,36)
  need(uuid(id),'Identifiant de dossier invalide.')
  return id
}

export async function chamberPolls(db: Db, doc: string, round: number) {
  const ids: string[] = []
  for (const chamber of ['lords','guildes']) {
    const poll = await one(db,`INSERT INTO political_polls(document,constituency,round,closes_at)
      VALUES($1,$2,$3,now()+interval '3 days') RETURNING id`,[doc,chamber,round])
    await db.query(`INSERT INTO political_voters(poll,seat,account)
      SELECT $1,s.seat,m.account FROM political_seats s LEFT JOIN (${memberSql}) m ON m.account=s.holder
      WHERE s.chamber=$2`,[poll!.id,chamber])
    ids.push(poll!.id)
  }
  return ids
}

// Called inside the same serialized campaign transaction as voting. Only expired ballots close.
export async function settlePolitics(db: Db) {
  const due = await rows(db,`SELECT p.*,t.kind FROM political_polls p JOIN political_texts t ON t.id=p.document
    WHERE p.result IS NULL AND p.closes_at<=now() AND t.state IN ('vote','débat') ORDER BY p.document,p.constituency`)
  for (const p of due) {
    const count = (await one(db,totals,[p.id]))!
    const policy = await auraPollPolicy(db,p.id)
    if (p.kind==='nomination' && !policy) continue
    const accepted = policy ? (await auraPollOutcome(db,p.id)).accepted :
      p.kind === 'loi' ? count.yes > count.registered / 2 :
        count.registered > 0 && count.turnout >= Math.ceil(count.registered/2) && count.yes > count.no
    await db.query('UPDATE political_polls SET result=$2 WHERE id=$1',[p.id,accepted?'adopté':'rejeté'])
    await audit(db,null,'politique.clôture',p.id,accepted?'adopté':'rejeté')
  }
  for (const doc of new Set(due.map(p=>p.document))) {
    const text = (await one(db,'SELECT * FROM political_texts WHERE id=$1',[doc]))!
    const polls = await rows(db,'SELECT * FROM political_polls WHERE document=$1 AND round=$2',[doc,text.reexamined?2:1])
    if (polls.some(p=>p.result==='rejeté')) {
      await db.query("UPDATE political_texts SET state='rejeté',decision_at=now() WHERE id=$1",[doc])
      await db.query("UPDATE political_polls SET result='caduc' WHERE document=$1 AND result IS NULL",[doc])
      if (text.kind==='nomination') await db.query(`UPDATE imperial_appointments
        SET state='rejetée',ended_at=now(),end_reason='Confirmation refusée par une Chambre.'
        WHERE document=$1 AND state='acceptée'`,[doc])
    } else if (text.kind==='nomination' && polls.length===2 && polls.every(p=>p.result==='adopté')) {
      await db.query("UPDATE political_texts SET state='ratifié',decision_at=now() WHERE id=$1",[doc])
    } else if (text.kind==='loi' && polls.length===2 && polls.every(p=>p.result==='adopté')) {
      await db.query(`UPDATE political_texts SET state=CASE WHEN reexamined THEN 'publié' ELSE 'ratifié' END,
        decision_at=now(),review_until=now()+interval '3 days' WHERE id=$1`,[doc])
    }
  }
  await db.query("UPDATE political_texts SET state='publié',decision_at=now() WHERE state='ratifié' AND review_until<=now()")
}

export async function politicalAction(db: Db,a: Actor,f: Fields) {
  await settlePolitics(db)
  const op = field(f,'operation',40)
  const m = await member(db,a.id) ?? ((op==='aura-don'||op==='message' && ['lettre','sans-maison'].includes(f.canal)) ? await activePlayer(db,a.id):null)
  const staff = await allowed(db,a,'régie')
  if (op==='siège' || op==='charge') {
    await permit(db,a,'régie')
    const who = f.personne ? idField(f,'personne') : null
    const target = who ? await member(db,who) : undefined
    need(!who || target,'Le titulaire doit être un personnage joueur actif.')
    const scope = field(f,'siege',60)
    if (op==='siège') {
      const seat = await one(db,'SELECT * FROM political_seats WHERE seat=$1',[scope])
      need(seat,'Siège inconnu.')
      need(!who || seat!.chamber!=='lords' || target!.house===scope,'Le représentant doit appartenir à la Maison du siège.')
      need(!who || !(await one(db,'SELECT 1 FROM political_seats WHERE holder=$1 AND seat<>$2',[who,scope])),'Ce personnage représente déjà un siège.')
      await db.query('UPDATE political_seats SET holder=$1,appointed_at=now() WHERE seat=$2',[who,scope])
    } else {
      need(['souverain','chancelier','conseiller'].includes(scope),'Charge inconnue.')
      need(f.choix!=='retirer' || scope==='conseiller','Pour une charge impériale, choisissez « Laisser vacant ».')
      if (scope==='conseiller') {
        need(who && target,'Choisissez un membre actif.')
        if (f.choix==='retirer') await db.query("DELETE FROM mandates WHERE account=$1 AND role='conseiller' AND scope=$2",[who,target!.house])
        else await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'conseiller',$2) ON CONFLICT DO NOTHING",[who,target!.house])
      } else {
        if (scope==='chancelier') need(!await one(db,"SELECT 1 FROM imperial_appointments WHERE office='chancelier' AND state='en fonction'"),
          'La chancellerie en exercice est attachée à un acte du registre impérial.')
        await db.query("DELETE FROM mandates WHERE role=$1 AND scope=''",[scope])
        if (who) await db.query('INSERT INTO mandates(account,role) VALUES($1,$2)',[who,scope])
      }
    }
    await audit(db,a.id,'politique.mandat',scope,field(f,'motif',500))
    return '/regie/politique'
  }
  const docId = idField(f,'document')
  const doc = await one(db,'SELECT * FROM political_texts WHERE id=$1',[docId])
  need(doc?.kind!=='nomination','Ce dossier relève du registre des grandes charges.')
  if (op==='examiner') {
    await permit(db,a,'régie')
    need(doc?.kind==='loi' && doc.state==='contrôle','Aucun texte en attente de contrôle.')
    need(f.choix==='recevoir' || f.choix==='refuser','Décision de contrôle inconnue.')
    const ok = f.choix==='recevoir'
    await db.query(`UPDATE political_texts SET state=$2,reason=$3,debate_until=CASE WHEN $4 THEN now()+interval '7 days' END WHERE id=$1`,
      [docId,ok?'débat':'rejeté',field(f,'motif',1000),ok])
    await audit(db,a.id,'politique.contrôle',docId)
    return '/regie/politique'
  }
  need(m,'Un personnage actif est nécessaire.')
  const home='/jeu/politique'
  if (op==='aura-don') {
    need(['accepted','refused','cancelled'].includes(f.choix),'Décision de don inconnue.')
    await decideAuraGift(db,a,docId,f.choix as 'accepted'|'refused'|'cancelled')
    return '/jeu/correspondances?onglet='+ (f.choix==='cancelled'?'envoyees':'recues') +'#missive-'+docId
  }
  if (op==='message') {
    const mode=field(f,'canal',20)
    const recipient=mode==='lettre'?idField(f,'destinataire'):null
    const target = recipient ? await one(db,memberSql+missiveEligibility+' AND p.account=$2 UNION ALL '+independentSql+missiveEligibility+' AND p.account=$2',[a.id,recipient]) : null
    if (recipient) need(target,'Destinataire indisponible.')
    const thread=mode==='débat'?idField(f,'sujet'):null
    if (thread) {
      const subject=await one(db,'SELECT * FROM political_texts WHERE id=$1',[thread])
      need(subject && subject.state==='débat' && visibleText(subject as Parameters<typeof visibleText>[0],a.id,m.house),'Débat indisponible.')
    }
    need(['lettre','débat','agora','conseil','hrp','sans-maison'].includes(mode),'Espace inconnu.')
    const forum=mode==='conseil'?m.house:mode==='agora'||mode==='hrp'||mode==='sans-maison'?mode:null
    const auraText = (f.aura || '').trim()
    const auraUnits = auraText ? Number(auraText) : 0
    need(!auraText || mode==='lettre' && recipient && await auraEnabled(db), 'Un don d’Aura accompagne uniquement une missive privée lorsque le Nexus est ouvert.')
    need(!auraText || /^\d+$/.test(auraText) && Number.isSafeInteger(auraUnits) && auraUnits>0,
      'Indiquez un montant entier positif pour le don.')
    const creditText = (f.credits || '').trim(), creditUnits = creditText ? Number(creditText) : 0
    need(!creditText || mode==='lettre' && recipient && /^\d+$/.test(creditText) &&
      Number.isSafeInteger(creditUnits) && creditUnits>0 && creditUnits<=2_147_483_647,
      'Indiquez un montant entier positif de crédits pour une missive privée.')
    need(!auraUnits || f.confirmation_aura==='oui' || f.confirmation_dons==='oui',
      'Confirmez la réservation du montant d’Aura indiqué avant d’envoyer la missive.')
    need(!creditUnits || f.confirmation_dons==='oui',
      'Confirmez la réservation des crédits avant d’envoyer la missive.')
    const title=field(f,'titre',140), body=field(f,'texte',5000)
    const added=await one(db,`INSERT INTO political_messages(id,author,recipient,document,forum,title,body)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING RETURNING id`,
      [docId,a.id,recipient,thread,forum,title,body])
    if (recipient && !added) {
      // A repeated submit is harmless. It may not add or alter an attachment
      // or reuse a reference belonging to another sender or another message.
      const prior=await one(db,`SELECT msg.author,msg.recipient,msg.title,msg.body,msg.hidden,
        coalesce(g.amount,0) aura,coalesce(t.credits,0) credits,t.mode
        FROM political_messages msg LEFT JOIN aura_gifts g ON g.message=msg.id
        LEFT JOIN possession_trades t ON t.message=msg.id WHERE msg.id=$1`,[docId])
      need(prior && !prior.hidden && prior.author===a.id && prior.recipient===recipient &&
        prior.title===title && prior.body===body && Number(prior.aura)===auraUnits &&
        Number(prior.credits)===creditUnits && (!prior.mode || prior.mode==='cadeau-crédits'),
        'Cette référence appartient à une autre missive. Aucun nouveau don ne peut y être joint.')
      return '/jeu/correspondances?onglet=envoyees#missive-'+docId
    }
    if (auraUnits && target) await offerAuraGift(db,a,m.person,target.person,docId,auraUnits)
    if (creditUnits && target) await attachCreditGift(db,a,docId,target.person,creditUnits)
    if (recipient && added) await notify(db,recipient,'Une missive vous attend dans les Correspondances.')
    if (recipient) return '/jeu/correspondances?onglet=envoyees#missive-'+docId
    return thread?home+'?dossier='+thread:home+'?vue='+mode
  }
  if(op==='pétition') {
    await db.query('INSERT INTO political_petitions(id,author,title,body) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO NOTHING',
      [docId,a.id,field(f,'titre',140),field(f,'texte',5000)])
    return home+'?vue=lois'
  }
  if (op==='serment') return proposeOath(db,a,m.house,m.lord,f,docId)
  const rep=await courtSeat(db,a.id)
  const sovereign=await allowed(db,a,'souverain')
  if (op==='proposer' || op==='amender') {
    const kind=field(f,'type',12)
    need(['loi','alliance'].includes(kind),'Type de texte inconnu.')
    need(kind!=='loi' || rep || sovereign,'La proposition d’une loi exige un siège ou la Couronne.')
    const previous=op==='amender'?await one(db,'SELECT * FROM political_texts WHERE id=$1',[idField(f,'precedent')]):null
    if (op==='amender') {
      need(previous && previous.kind===kind && ['contrôle','débat','vote','rejeté'].includes(previous.state),'Cette version ne peut plus être amendée.')
      need(kind==='loi' ? (previous.state!=='contrôle' || previous.author===a.id) :
        (m.house===previous.first_house || m.house===previous.second_house) &&
        (a.id===previous.author || await canConvene(db,a,{house:m.house,lord:m.lord})), 'Amendement indisponible.')
    }
    const first=kind==='alliance'?(previous?.first_house||m.house):null
    const second=kind==='alliance'?(previous?.second_house||field(f,'maison',90)):null
    if(second) need(second!==first && await one(db,"SELECT 1 FROM houses WHERE id=$1 AND listed AND state IN ('historique','reconnu')",[second]),'Choisissez une autre Maison reconnue.')
    const title = field(f,'titre',140)
    const body = field(f,'texte',10000)
    const fingerprint = createHash('sha256').update(JSON.stringify([kind,first,second,title,body])).digest('hex')
    const created=await one(db,`INSERT INTO political_texts(id,kind,author,title,body,first_house,second_house,state,previous,version,fingerprint)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(id) DO NOTHING RETURNING id`,
      [docId,kind,a.id,title,body,first,second,kind==='loi'?'contrôle':'débat',previous?.id||null,(previous?.version||0)+1,fingerprint])
    need(created || doc?.author===a.id && doc?.fingerprint===fingerprint,'Ce formulaire a déjà servi pour un autre texte.')
    if(created && f.petition) {
      need(kind==='loi' && !previous,'Une pétition doit introduire une nouvelle proposition de loi.')
      const promoted=await one(db,'UPDATE political_petitions SET document=$1 WHERE id=$2 AND document IS NULL RETURNING id',[docId,idField(f,'petition')])
      need(promoted,'La pétition est indisponible ou a déjà été reprise.')
    }
    if(created && previous) {
      await db.query("UPDATE political_texts SET state='remplacé' WHERE id=$1",[previous.id])
      await db.query("UPDATE political_polls SET result='caduc' WHERE document=$1 AND result IS NULL",[previous.id])
    }
    if(created) await audit(db,a.id,'politique.proposition',docId)
    return home+'?dossier='+docId
  }
  need(doc && visibleText(doc as Parameters<typeof visibleText>[0],a.id,m.house,staff),'Dossier indisponible.')
  if (op==='ouvrir') {
    need(doc.state==='débat','Le texte doit être en délibération.')
    if(doc.kind!=='loi') {
      need(await canConvene(db,a,{house:m.house,lord:m.lord}),'La présidence ou un conseiller doit convoquer le Conseil.')
      const delegate=idField(f,'diplomate')
      need((await member(db,delegate))?.house===m.house,'Choisissez un mandataire de votre Maison.')
      const days=Number(field(f,'jours',3))
      need(Number.isInteger(days)&&days>=1&&days<=365,'Choisissez une durée de mandat entre 1 et 365 jours.')
      const poll=await one(db,`INSERT INTO political_polls(document,constituency,closes_at,delegate,mandate_until)
        VALUES($1,$2,now()+interval '3 days',$3,now()+interval '3 days'+make_interval(days=>$4)) ON CONFLICT DO NOTHING RETURNING id`,[docId,m.house,delegate,days])
      if(poll) {
        await db.query(`INSERT INTO political_voters(poll,seat,account) SELECT $1,account::text,account FROM (${memberSql}) m WHERE house=$2`,[poll.id,m.house])
        await recordOfficialDuty(db,m.person,m.lord,'convocation du Conseil de Maison',poll.id)
      }
    } else {
      need(rep || sovereign,'Un représentant habilité doit ouvrir le vote.')
      need(await one(db,'SELECT 1 FROM political_texts WHERE id=$1 AND debate_until<=now()',[docId]),'Le débat dure au moins sept jours.')
      await chamberPolls(db,docId,1)
      await db.query("UPDATE political_texts SET state='vote' WHERE id=$1",[docId])
      await recordOfficialDuty(db,m.person,Boolean(rep?.chamber==='lords' && m.lord),'ouverture des scrutins des Chambres',docId)
    }
  } else if(op==='voter') {
    const choice=field(f,'choix',12)
    need(['pour','contre','abstention'].includes(choice) && ['vote','débat'].includes(doc.state),'Vote indisponible.')
    const pollId=idField(f,'scrutin')
    if(await auraPollPolicy(db,pollId)) {
      const units=choice==='abstention' && !f.mise ? 0 : Number(f.mise)
      await commitAuraBallot(db,a,pollId,docId,choice as 'pour'|'contre'|'abstention',units,idField(f,'mise_ref'))
      return home+'?dossier='+docId
    }
    const vote=await one(db,`UPDATE political_voters v SET ballot=$1 FROM political_polls p
      WHERE p.id=$2 AND p.document=$3 AND v.poll=p.id AND v.account=$4 AND p.result IS NULL AND p.closes_at>now()
      AND ((p.constituency=$5 AND $6 IN ('alliance','serment')) OR ($6='loi' AND EXISTS(
        SELECT 1 FROM political_seats s WHERE s.seat=v.seat AND s.holder=v.account AND (s.chamber<>'lords' OR s.seat=$5))))
      RETURNING v.seat`,[choice,pollId,docId,a.id,m.house,doc.kind])
    need(vote,'Vous ne disposez pas de voix dans ce scrutin ouvert.')
    return home+'?dossier='+docId
  } else if(op==='signer') {
    need(doc.kind!=='loi' && ['débat','signé'].includes(doc.state),'La signature est indisponible.')
    const existing = await one(db,'SELECT signer FROM political_polls WHERE document=$1 AND constituency=$2 AND signed_at IS NOT NULL',[docId,m.house])
    if (existing?.signer===a.id) return home+'?dossier='+docId
    const sign=await one(db,`UPDATE political_polls SET signed_at=now(),signer=$1
      WHERE document=$2 AND constituency=$3 AND delegate=$1 AND result='adopté'
      AND signed_at IS NULL AND mandate_until>now() RETURNING id`,[a.id,docId,m.house])
    need(sign,'Seul le mandataire désigné par ce Conseil peut signer pendant son mandat.')
    const n=await one(db,'SELECT count(*)::int n FROM political_polls WHERE document=$1 AND signed_at IS NOT NULL',[docId])
    if(doc.kind==='serment') await signedOath(db,doc,m.house)
    else if(n?.n===2) await db.query("UPDATE political_texts SET state='signé',decision_at=coalesce(decision_at,now()) WHERE id=$1",[docId])
    await recordOfficialDuty(db,m.person,m.lord,'signature d’un mandat du Conseil',sign.id)
  } else if(op==='clore-serment') {
    need(doc.kind==='serment' && doc.state==='débat' && await oathAuthority(db,a,m.house,m.lord),'Décision indisponible.')
    const withdrawal=doc.sponsor_house===m.house
    const reason=field(f,'motif',1000)
    await db.query('UPDATE political_texts SET state=$2,reason=$3,decision_at=now() WHERE id=$1',[docId,withdrawal?'retiré':'rejeté',reason])
    await db.query("UPDATE political_polls SET result='caduc' WHERE document=$1 AND result IS NULL",[docId])
    await notifyCouncil(db,doc.sponsor_house,docId)
    if(doc.dispatched_at) await notifyCouncil(db,doc.sponsor_house===doc.first_house?doc.second_house:doc.first_house,docId)
  } else if(op==='réexaminer') {
    need(sovereign && doc.kind==='loi' && doc.state==='ratifié' && !doc.reexamined,'Réexamen indisponible.')
    await db.query("UPDATE political_texts SET reexamined=true,state='vote',reason=$2 WHERE id=$1",[docId,field(f,'motif',1000)])
    await chamberPolls(db,docId,2)
  } else if(op==='promulguer') {
    need(doc.kind==='loi' && doc.state==='ratifié' && sovereign,'La promulgation anticipée exige la double ratification et le souverain.')
    await db.query("UPDATE political_texts SET state='publié',decision_at=now() WHERE id=$1",[docId])
    await recordOfficialDuty(db,m.person,false,'promulgation d’une loi',docId)
  } else need(false,'Opération inconnue.')
  await audit(db,a.id,'politique.'+op,docId)
  return home+'?dossier='+docId
}
