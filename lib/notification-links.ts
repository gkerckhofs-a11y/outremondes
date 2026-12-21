import {houseActsPath,diplomaticActsPath,diplomaticCredentialsPath} from './palace-routes'
import {editableSheet,finalPath,reminderTitle,welcomeTitle} from './activation'
import {rows,type Db} from './db'
import {effectiveMandatesSql} from './house-mandates'
import {noticeFilter} from './nexus-inbox'
import {economyTest} from './economy-ledger'

export async function notices(db:Db,account:string,history=false,limit:number|null=null){
 return rows(db,`SELECT n.id,n.body,n.seen,n.created_at stamp,t.id dossier,
   CASE WHEN recruiter.allowed THEN app.id END application,
   recruiter.allowed recruiting, g.reception
 FROM notifications n
 LEFT JOIN political_texts t ON t.id=n.political_document AND EXISTS(SELECT FROM people p JOIN seats s ON s.account=p.account AND s.house=p.house
 WHERE p.account=$1 AND p.state='actif' AND s.state='actif' AND (p.house=t.sponsor_house OR t.dispatched_at IS NOT NULL AND p.house IN (t.first_house,t.second_house)))
 LEFT JOIN applications app ON app.id=n.application_ref AND app.state IN ('envoyée','précision','proposée')
 CROSS JOIN LATERAL (SELECT EXISTS(SELECT FROM ${effectiveMandatesSql} m
   WHERE m.account=$1 AND m.role='recruter' AND (n.application_ref IS NULL OR m.scope=app.house)) AS allowed) recruiter
 LEFT JOIN social_guests g ON g.reception=n.reception_ref AND g.guest=$1
   AND NOT EXISTS(SELECT FROM gn_events e WHERE e.event=g.reception AND (NOT $4 OR e.state='brouillon'))
   AND (NOT EXISTS(SELECT FROM rp_event_editions_v51 v WHERE v.event=g.reception)
     OR EXISTS(SELECT FROM rp_adult_attestations_v51 WHERE account=$1))
 WHERE n.account=$1 AND ${noticeFilter} AND ($2 OR NOT n.seen)
 ORDER BY n.created_at DESC,n.id LIMIT $3`,[account,history,limit,await economyTest(db)])
}

// Legacy notices carry prose only. Never treat a player-supplied URL as a destination.
const sections:[RegExp,string][]=[
 [/^Un projet de traité attend votre examen/,diplomaticActsPath],
 [/^Une lettre de créance vous a été délivrée/,diplomaticCredentialsPath],
 [/^(Un projet attend votre décision dans Ma Maison|Votre prévision budgétaire a été approuvée|Votre acte d’intendance a été signé)/,houseActsPath],
 [/^(Transfert Nexus (reçu|effectué) :|Une demande de paiement vous attend dans Mon Nexus\.|Une intervention de |Intervention Nexus confirmée|Une offre d’échange vous attend dans Mon Nexus\.|Dotation d’essai fondatrice|La Régie vous a attribué )/,'/personnage?onglet=nexus'],
 [/^(Achat enregistré :|Votre quote-part de prospection)/,'/jeu/possessions'],
 [/^Votre échange individuel a été accepté\./,'/jeu/possessions?vue=echanges'],
 [/^(Un signe étrange se manifeste|Une scène de santé fictionnelle|Une consultation vous attend|Une proposition de soin|Votre proposition de soin|Le convoi humanitaire|Votre Maison vous confie la coordination d’un convoi)/,'/jeu/sante'],
 [/^(Une commande commerciale|Votre contrat commercial)/,'/jeu/comptoirs-affaires?vue=contrats'],
 [/^Un dépôt-vente/,'/jeu/comptoirs-affaires?vue=depots'],
 [/^Une transmission de savoir/,'/jeu/comptoirs-affaires?vue=savoirs'],
 [/^Une proposition de compagnie commerciale/,'/jeu/comptoirs-affaires?vue=affaires'],
 [/^(Votre fiche est validée|Examen de votre fiche · |Votre personnage .+ est attribué et actif)/,'/personnage'],
 [/^(Votre Maison a (accordé|retiré) la distinction|Le Collège vous décerne)|^Par décret de .+Retrouvez votre insigne dans Ma légende → Mes honneurs\.$/,'/personnage?onglet=dignites#honneurs'],
 [/^Une mission vous attend dans Ma Maison/,'/jeu/ma-maison#registre-maison'],
 [/^(Votre mandat |Rang de votre Maison :|Votre hommage à la Maison ducale)/,'/jeu/ma-maison'],
 [/^Votre appartenance à la Maison a pris fin/,'/maisons'],
 [/^Une invitation de traversée/,'/jeu/voyages?vue=passeurs'],
 [/^Votre voyage civil est arrivé à destination\./,'/jeu/ma-planete'],
 [/^Message de .+ · Une rencontre corsaire vous attend/,'/jeu/voyages'],
 [/^Vous êtes détenu par la Maison /,'/jeu/correspondances'],
 [/^Une Maison vous confie une illustration/,'/jeu/illustrations-militaires'],
 [/^Un traité vous attend au Conseil des alliances/,'/jeu/alliances-militaires'],
 [/^(Une proposition confidentielle de transmission|Vous êtes invité à rejoindre un cercle de recherche)/,'/jeu/secrets'],
 [/^(Une préparation de cérémonie|L’hôte a (demandé une correction|validé votre feuille))/,'/jeu/politique?vue=saison&registre=ceremonials'],
 [/^(Un carton vous attend|La réception a changé|Réception annulée ·|Votre demande de place a reçu une réponse|Une feuille de cérémonie attend)/,'/jeu/politique?vue=saison'],
]
type Row=Record<string,any>
export function noticeLink(n:Row,p?:Row):{href:string;label?:string}|undefined{
 const body:string=n.body
 if(body.startsWith('Votre personnage est actif, Sans Maison.'))return {href:'/jeu',label:'Ouvrir mon Nexus'}
 if(body.endsWith('vous propose de la rejoindre. Répondez dans votre accueil sous sept jours.'))return {href:'/accueil',label:'Voir la proposition'}
 if(n.dossier)return {href:'/jeu/politique?vue=conseil&dossier='+n.dossier,label:'Consulter le dossier du Conseil'}
 if(n.application)return {href:'/recrutement#demande-'+n.application,label:'Examiner la candidature'}
 if(n.reception)return {href:'/jeu/politique?vue=saison#reception-'+n.reception,label:'Voir le carton'}
 if(n.recruiting&&(/ · (Nouvelle candidature à traiter dans Recrutement\.|Une candidature attend votre réponse depuis 48 heures\.)$/.test(body)||body.startsWith('Une candidature attend une réponse chez ')))return {href:'/recrutement'}
 if(body.startsWith(welcomeTitle)||body.startsWith(reminderTitle)){
   if(p?.house&&editableSheet(p.state))return {href:finalPath(p.sheet),label:'Finaliser mon personnage'}
   return {href:'/personnage'}
 }
 if(body.startsWith('Premiers pas à la tête de votre Maison ·'))return {href:'/jeu/ma-maison#guide-baron',label:'Ouvrir le guide du baron et de la baronne'}
 if(body==='Un carton vous attend dans la Saison mondaine.')return {href:'/jeu/politique?vue=saison',label:'Consulter mes invitations'}
 const match=sections.find(([pattern])=>pattern.test(body))
 if(match)return {href:match[1]}
}
