import {FollowHere} from './nexus-inbox'
import {institutionArmsPath} from './institution-arms'
import {admission} from '../lib/house-membership'
import {activePlayer} from '../lib/politics'
import { MyRegisters } from './institution-register'
import { InstitutionDirectory } from './institutions'
import { HouseActs } from './house-acts'
import { DiplomaticCredentials } from './diplomatic-credentials'
import { diplomaticCredentialsPath } from '../lib/palace-routes'
import { oracleMissiveAttachments } from '../lib/oracle-revelations'
import { oracleOwnedVerse } from '../lib/oracle-recipe'
import { OracleVerse } from './oracle-verse'
import type { OracleAnswer } from '../lib/oracle-corpus'
import { letterMessages } from '../lib/war-intelligence'
import { OathForm } from './feudal-register'
import { Companions } from './house-palace'
import { oathNames, oathAuthority } from '../lib/feudal-dossiers'
import { councilRooms, councilHref, palaceHref } from '../lib/palace-routes'
import { HouseCommissioner } from './imperial-commissions'
import { GuardAuthorizationOffice } from './imperial-delegations'
import { WarRoom } from './war'
import { warEnabled } from '../lib/war-command'
import { houseRoom, rooms, societies } from '../lib/court'
import { SocietyDirectory } from './societies'
import { SocialCalendar } from './social-calendar'
import { Ceremonials } from './ceremonials'
import { randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { notFound, redirect } from 'next/navigation'
import { allowed, one, pool, rows, transaction, type Actor } from '../lib/db'
import { canConvene, courtSeat, member, memberSql, missiveContacts, settlePolitics, totals, uuid } from '../lib/politics'
import { Area, Btn, Empty, Form, Input, LinkBtn, Page, Panel, Select, type R, type Search } from './shared'
import { catalogue } from '../lib/catalogue'
import { individualModule } from '../lib/individual-modules'
import { exchangeHref, exchangesPath } from './possession-trades'
import { available, economyTest, latestCycle, personalAccount } from '../lib/economy-ledger'
import { MissiveComposer, RecipientPicker } from './missive-composer'
import { MissiveAvatar } from './missive-avatar'
import { missiveProfileHref } from '../lib/missive-directory'
import { recognizedHouseTitle } from '../lib/recognized-ranks'
import { auraPollOutcome, auraPollPolicy, ownAuraBallot, ownAuraMises } from '../lib/aura-votes'
import { auraBalance } from '../lib/aura'

const home = '/jeu/politique'
const sections = {
  conseil: 'Conseil de Maison',
  lettre: 'Correspondances',
  agora: 'Agora',
  saison: 'Saison mondaine',
  lois: 'Imperium',
  hrp: 'Échanges entre membres',
}
const label = (id: string) => catalogue.houses.find(h=>h.id===id)?.name ||
  ({lords:'Chambre des Lords',guildes:'Chambre des Guildes',commerce:'Commerce',sciences:'Sciences',arts:'Arts'} as Record<string,string>)[id] || id
const when = (date: Date) => new Date(date).toLocaleString('fr-BE',{timeZone:'Europe/Brussels',dateStyle:'medium',timeStyle:'short'})
const records = (items:R[], key:string, title:string):[string,string][] => items.map(x=>[x[key],x[title]])
function Command({op,id,values={},back=home,children}:{op:string;id?:string;values?:Record<string,string>;back?:string;children:ReactNode}) {
  return <Form action="politique" back={back} values={{operation:op,document:id||randomUUID(),...values}}>{children}</Form>
}
function TextForm({kind,houses=[],previous}:{kind:'alliance'|'loi';houses?:R[];previous?:R}) {
  return <Command op={previous?'amender':'proposer'} values={{type:kind,...(previous?{precedent:previous.id}:{})}}>
    {kind==='alliance'&&!previous&&<Select name="maison" label="Maison partenaire" items={records(houses,'id','name')} required/>}
    <Input name="titre" label="Titre du texte" max={140} value={previous?.title} required/>
    <Area name="texte" label={kind==='loi'?'Dispositions du projet de loi':'Engagements des deux Maisons'} value={previous?.body} rows={5} required/>
    <Btn>{previous?'Soumettre la nouvelle version':kind==='alliance'?'Proposer le traité':'Soumettre le projet pour examen'}</Btn>
  </Command>
}
export function MissiveMessageHeader({message:x,account}:{message:R;account:string}) {
  const sent=x.author===account, concealed=!sent && x.masked
  const name=sent?x.to_name||'Destinataire':x.sender||'Correspondant'
  // Defense in depth: no real identity or route from a masked incoming letter,
  // even if its projection were accidentally widened in a future change.
  const href=concealed?null:missiveProfileHref(x.correspondent_profile)
  const title=!concealed && x.correspondent_title_house
    ? recognizedHouseTitle(x.correspondent_title_house,x.correspondent_title_act,x.correspondent_title_rank):null
  const identity=<><MissiveAvatar portrait={href?x.correspondent_portrait:null}/><span className="missive-contact-text">
    <strong>{name}</strong>
    {!concealed && (title||x.correspondent_house) && <small>{[title,x.correspondent_house].filter(Boolean).join(' · ')}</small>}
    {href && <small className="missive-profile-hint">Consulter la fiche publique</small>}
    {concealed && <small>Identité sous couverture</small>}
  </span></>
  return <header className="missive-identity">
    <div>
      <small className="missive-direction">{sent?'À':'De'} · {when(x.created_at)}</small>
      {href?<a href={href} className="missive-contact-identity" aria-label={'Consulter la fiche publique de '+name}>{identity}</a>
        :<div className="missive-contact-identity">{identity}</div>}
    </div>
    {!sent && !concealed && x.reply_account && <LinkBtn quiet href={'/jeu/correspondances?onglet=rediger&destinataire='+encodeURIComponent(x.reply_account)}>
      <span aria-hidden="true">↩ </span> Répondre
    </LinkBtn>}
  </header>
}
function Messages({items,view,account,attachments,creditCycle,letterBack='/jeu/correspondances?onglet=recues'}:{items:R[];view:string;account:string;attachments?:Map<string,OracleAnswer>;creditCycle?:number;letterBack?:string}) {
  return items.length ? <ol className={'political-ledger'+(view==='lettre'?' missive-ledger':'')} id={view==='lettre'?'liste-missives':undefined}>{items.map(x=>{
    const content=<>
    {view==='lettre'&&<a className="missive-return" href="#liste-missives">← Retour aux missives</a>}
    {view==='lettre'?<MissiveMessageHeader message={x} account={account}/>:<small>{when(x.created_at)} · {x.sender}{x.to_name?' → '+x.to_name:''}</small>}
    <h3>{x.title}</h3>
    {view==='lettre'&&x.recipient===account&&x.unread&&<Form action="inbox" back={letterBack+'#missive-'+x.id} className="inbox-tools" values={{item:'lettre/'+x.id}}><Btn quiet choice="lire">Marquer comme lu</Btn></Form>}
    <p className="political-prose">{x.body}</p>
    {attachments?.has(x.id) && <OracleVerse {...attachments.get(x.id)!}/>}
    {view === 'lettre' && x.possession_trade && !x.credit_gift && <p><a href={exchangeHref(x.possession_trade)}>Consulter la proposition jointe</a></p>}
    {view === 'lettre' && x.credit_gift && <div className="missive-received-gift">
      <strong>Don de crédits · {x.credit_gift} C</strong>
      <p>{x.credit_gift_state==='ouverte' ? x.credit_gift_expired?'Échéance dépassée · restitution au traitement du don':'En attente de réponse' :
        x.credit_gift_state==='acceptée'?'Accepté':x.credit_gift_state==='refusée'?'Refusé':x.credit_gift_state==='retirée'?'Retiré':'Expiré'}</p>
      {x.credit_gift_state==='ouverte' && creditCycle && <div className="actions">
        {x.recipient===account && <>
          {!x.credit_gift_expired && x.credit_gift_contact && <Form action="echange-possessions" back={letterBack+'#missive-'+x.id} values={{operation:'accepter',id:x.possession_trade,cycle:creditCycle}}><Btn>Accepter les crédits</Btn></Form>}
          <Form action="echange-possessions" back={letterBack+'#missive-'+x.id} values={{operation:'refuser',id:x.possession_trade,cycle:creditCycle}}><Btn quiet>Refuser les crédits</Btn></Form>
        </>}
        {x.author===account && <Form action="echange-possessions" back={letterBack+'#missive-'+x.id} values={{operation:'retirer',id:x.possession_trade,cycle:creditCycle}}><Btn quiet>Retirer le don de crédits</Btn></Form>}
      </div>}
      {x.credit_gift_state==='ouverte' && !creditCycle && <small>Le don pourra être traité à la réouverture des échanges.</small>}
      <p><a href={exchangeHref(x.possession_trade)}>Voir le registre de l’échange</a></p>
    </div>}
    {view === 'lettre' && x.aura_gift && <div className="missive-received-gift">Don d’Aura · {x.aura_gift} {x.aura_gift === 1 ? 'point' : 'points'} · {x.aura_gift_state==='offered'?'en attente de réponse':x.aura_gift_state==='accepted'?'accepté':x.aura_gift_state==='refused'?'refusé':'annulé'}.
      {x.aura_gift_state==='offered' && <>
        {x.recipient===account && <><Form action="politique" back={letterBack+'#missive-'+x.id} values={{operation:'aura-don',document:x.id,choix:'accepted'}}><Btn>Accepter le don</Btn></Form>
          <Form action="politique" back={letterBack+'#missive-'+x.id} values={{operation:'aura-don',document:x.id,choix:'refused'}}><Btn quiet>Refuser</Btn></Form></>}
        {x.author===account && <Form action="politique" back={letterBack+'#missive-'+x.id} values={{operation:'aura-don',document:x.id,choix:'cancelled'}}><Btn quiet>Annuler le don</Btn></Form>}
      </>}
    </div>}
    {x.author!==account&&<details><summary>Signaler ce message</summary><Form action="social" back={home} values={{operation:'signaler',id:x.id,vue:view}}>
      <Area name="motif" label="Motif du signalement à la régie" required/><Btn>Transmettre à la régie</Btn></Form>
      {x.recipient===account&&<Form action="social" back={home} values={{operation:x.masked?(x.cover_blocked?'réadmettre-correspondant':'bloquer-correspondant'):'bloquer',id:x.masked?x.id:x.author}}><Btn quiet>{x.cover_blocked?'Réadmettre ce correspondant':'Bloquer ce contact'}</Btn></Form>}</details>}
    </>
    return <li key={x.id} id={view === 'lettre' ? 'missive-' + x.id : 'message-'+x.id}>
    {view==='lettre'&&<a className="missive-preview" href={'#missive-'+x.id}>
      <span className={'missive-preview-dot'+(x.recipient===account&&x.unread?' unread':'')} aria-hidden="true"/>
      <span className="missive-preview-copy"><span><strong>{x.author===account?'À '+(x.to_name||'Destinataire'):x.sender||'Correspondant'}</strong><time>{when(x.created_at)}</time></span>
        <span className="missive-preview-subject">{x.title}</span>
        <small>{[x.recipient===account&&x.unread?'Non lue':'',x.possession_trade||x.aura_gift||attachments?.has(x.id)?'Pièce jointe':''].filter(Boolean).join(' · ')}</small>
      </span>
    </a>}
    {view==='lettre'?<div className="missive-reading">{content}</div>:content}
  </li>})}</ol> : <Empty>Aucun échange dans cet espace.</Empty>
}

const messages = `SELECT msg.*,coalesce(nullif(btrim(p.sheet->>'nom'),''),'Nouveau membre '||left(p.id::text,6)) sender,t.sheet->>'nom' to_name FROM (SELECT * FROM political_messages WHERE NOT hidden) msg
  JOIN people p ON p.account=msg.author LEFT JOIN people t ON t.account=msg.recipient`

function MessageForm({mode,thread,back=home}:{mode:string;thread?:string;back?:string}) {
  return <Command op="message" back={back} values={{canal:mode,...(thread?{sujet:thread}:{})}}>
    <Input name="titre" max={140} label="Objet" required/><Area name="texte" label={mode==='hrp'?'Votre message aux membres':'Votre intervention'} required/>
    <Btn>{mode==='hrp'?'Publier le message':'Ajouter au débat'}</Btn>
  </Command>
}
function Dossiers({items,room}:{items:R[];room?:string}) {
  return items.length?<ul className="political-ledger">{items.map(x=><li key={x.id}>
    <a href={room?councilHref(room)+'&dossier='+x.id:home+'?dossier='+x.id}>{x.title}</a><small> Version {x.version} · {x.state}{x.decision_at && ' · '+when(x.decision_at)}</small>
  </li>)}</ul>:<Empty>Aucun dossier pour le moment.</Empty>
}
async function Correspondence({a,house,person,q}:{a:Actor;house:string;person:string;q:Search}) {
  const db=pool(), path='/jeu/correspondances', tab=q.onglet || 'recues'
  const tabs=[['rediger','Écrire une missive'],['recues','Reçues'],['envoyees','Envoyées'],['bloques','Contacts bloqués']]
  if (tab!=='historique' && !tabs.some(([id])=>id===tab)) notFound()
  const items = ['recues','envoyees','historique'].includes(tab) ? await rows(db,`SELECT m.*,NOT EXISTS(SELECT FROM nexus_reads WHERE account=$1 AND item='lettre/'||m.id) unread FROM (${letterMessages}) m ORDER BY m.created_at DESC`,[a.id]) : []
  const shown=items.filter(x=>tab==='historique'||(tab==='recues'?x.recipient===a.id:x.author===a.id))
  const unread=shown.filter(x=>x.recipient===a.id&&x.unread)
  const onlyUnread=tab==='recues'&&q.lecture==='non-lues'
  const letterBack=path+'?onglet='+tab
  const contacts = tab==='rediger' ? await missiveContacts(db,a,house) : []
  const current = await economyTest(db) ? await latestCycle(db) : null
  const creditCycle = current?.trading ? Number(current.number) : undefined
  const creditOpen = tab==='rediger' && creditCycle!==undefined && Boolean(await individualModule(db,'possessions',creditCycle))
  const creditsAvailable = tab==='rediger' ? await available(db,personalAccount(person),'C') : 0
  const wallet = tab==='rediger' && !await one(db,'SELECT 1 FROM aura_wallets WHERE person=$1 AND closed_at IS NOT NULL',[person])
    ? await auraBalance(db,a,person) : null
  const attachments = await oracleMissiveAttachments(db,a,items.map(message=>message.id))
  const verse = tab==='rediger' && q.verset ? await oracleOwnedVerse(db,a,q.verset) : undefined
  const blocks = tab==='bloques' ? await rows(db,"SELECT b.contact,p.sheet->>'nom' name FROM social_blocks b JOIN people p ON p.account=b.contact WHERE b.owner=$1",[a.id]) : []
  const notices = tab==='recues' ? await rows(db,'SELECT n.journey,n.chapter,n.company,n.body FROM corsair_notices n JOIN people p ON p.id=n.person WHERE p.account=$1 ORDER BY n.sent_at DESC',[a.id]) : []
  return <Page title="Correspondances" room={rooms.lettre} hideBanner>
    <span className="missive-page-marker" hidden/>
    {tab!=='rediger' && <div className="missive-new"><LinkBtn href={path+'?onglet=rediger'}><span aria-hidden="true">✉ </span> Écrire une missive</LinkBtn></div>}
    {tab==='rediger' && <Panel title="Rédiger une missive">{q.verset ? verse ? <>
      <OracleVerse {...verse}/>
      <Form action="oracle-missive" back={path+'?onglet=rediger&verset='+q.verset} values={{id:randomUUID(),verset:q.verset}}>
        <RecipientPicker contacts={contacts} initial={q.destinataire}/>
        <Input name="titre" label="Objet" value={verse.title} max={140} required/>
        <Area name="texte" label="Mot d’accompagnement (facultatif)" max={5000}/>
        <label><input name="accord" type="checkbox" value="oui" required/> Je confirme l’envoi de ce verset au destinataire choisi.</label>
        <Btn>Envoyer le verset par missive</Btn>
      </Form>
    </> : <p>Ce verset est indisponible. <a href="/jeu/oracle?vue=versets">Retour à Mes versets</a></p> : <>
      <MissiveComposer document={randomUUID()} contacts={contacts} initial={q.destinataire}
        creditsAvailable={creditsAvailable} creditsOpen={creditOpen} auraAvailable={wallet?.available??null}/>
      {creditOpen && <p><a href={exchangesPath}>Joindre une possession ou proposer un échange</a></p>}
    </>}</Panel>}
    {tab==='bloques' && <Panel title="Contacts bloqués">{blocks.length?blocks.map(b=><Form key={b.contact} action="social" back={path+'?onglet=bloques'} values={{operation:'débloquer',id:b.contact}}><Btn quiet>Débloquer {b.name}</Btn></Form>):<Empty>Aucun contact bloqué.</Empty>}</Panel>}
    {(tab==='recues'||tab==='envoyees'||tab==='historique') && <Panel title={tab==='historique'?'Missives envoyées et reçues':tab==='recues'?'Missives reçues':'Missives envoyées'}>{tab==='recues'&&<nav className="missive-filters" aria-label="Filtrer les missives"><a href={path+'?onglet=recues'} aria-current={!onlyUnread?'page':undefined}>Toutes ({shown.length})</a><a href={path+'?onglet=recues&lecture=non-lues'} aria-current={onlyUnread?'page':undefined}>Non lues ({unread.length})</a></nav>}<Messages items={onlyUnread?unread:shown} account={a.id} view="lettre" attachments={attachments} creditCycle={creditCycle} letterBack={letterBack}/></Panel>}
    {notices.length>0 && <Panel title="Plis des compagnies corsaires">{notices.map(n=><article key={n.journey+n.chapter}><strong>{n.company}</strong><p>{n.body}</p><a href="/jeu/corsaires">Retrouver les corsaires</a></article>)}</Panel>}
  </Page>
}
// A single optional introduction, shared by active and newly admitted members.
function CouncilIntro({pending=false}:{pending?:boolean}){
  const sections=[
    ['salle','Salle du Conseil','Échanger avec les autres membres.'],
    ['ordre','Ordre du jour','Suivre les affaires en discussion.'],
    ['scrutins','Scrutins','Participer aux décisions pour lesquelles vous disposez d’un droit de vote.'],
    ['diplomatie','Diplomatie','Suivre les alliances, traités et serments.'],
    ['actes','Registre des actes','Consulter les décisions officielles.'],
  ]
  return <details className="record council-intro" id="comprendre-conseil">
    <summary>Comprendre le rôle du Conseil</summary>
    <div className="council-intro-body">
      <img className="editorial-image council-intro-art" src="/art/regence/conseil-des-compagnons.webp" alt="Des membres d’une Maison délibèrent autour d’une table, dans un palais ouvert sur les étoiles." width={900} height={600} loading="lazy" decoding="async"/>
      <div>
        <h3>Bienvenue au Conseil de votre Maison</h3>
        <p>Le Conseil est le cœur de la vie politique de votre Maison. C’est ici que ses membres échangent, proposent des initiatives, débattent de leur avenir commun et participent aux grandes orientations.</p>
        <p>Vous n’avez pas besoin de détenir un mandat pour prendre la parole ou contribuer à la vie de votre Maison. Chaque personnage peut y apporter ses idées, ses connaissances et ses compétences.</p>
        <p>Le titulaire de la Maison et ses mandataires coordonnent les affaires collectives. Certaines décisions nécessitent un scrutin, un mandat ou une signature officielle.</p>
      </div>
    </div>
    <h3>Comment utiliser le Conseil ?</h3>
    <ul className="council-intro-links">{sections.map(([key,label,description])=><li key={key}>
      {pending||key==='salle'?<strong>{label}</strong>:<a href={councilHref(key)}>{label}</a>} — {description}
    </li>)}</ul>
    {pending&&<p>Vous pouvez déjà échanger et proposer des initiatives. Les dossiers, scrutins et actions spécialisées deviennent accessibles selon vos droits après activation du personnage.</p>}
    <LinkBtn href={palaceHref('accueil')+'#registre-maison'}>Proposer une initiative au registre de la Maison</LinkBtn>
  </details>
}
export async function Politics({a,q}:{a:Actor;q:Search}) {
  const db=pool(),m=await member(db,a.id)
  const player=m??await activePlayer(db,a.id)
  if(q.vue==='sans-maison' && player){
    const items=await rows(db,messages+" WHERE msg.forum='sans-maison' ORDER BY msg.created_at DESC LIMIT 100")
    return <Page title="Salon des Sans Maison" intro="Un espace pour poser vos questions, échanger avec les joueurs et les recruteurs, et trouver votre place dans l’Imperium.">
      <div className="actions"><LinkBtn href="/maisons">Découvrir les Maisons et postuler</LinkBtn><a href="/accueil">Mes candidatures</a></div>
      <Panel title="Poser une question ou se présenter"><FollowHere a={a} topic="forum/sans-maison" back={home+'?vue=sans-maison'}/><MessageForm mode="sans-maison" back={home+'?vue=sans-maison'}/></Panel>
      <Panel title="Discussions"><Messages items={items} view="sans-maison" account={a.id}/></Panel>
    </Page>
  }
  if(q.vue==='lettre'&&!q.dossier&&player)return <Correspondence a={a} house={player.house??''} person={player.person} q={q}/>
  if(!m&&player&&q.vue==='saison'&&!q.registre)return <Page title="Saison mondaine" room={rooms.saison}><SocialCalendar a={a} house={null}/></Page>
  if(!m && !q.dossier && ['conseil','hrp'].includes(q.vue)){
    const joined=await admission(db,a.id)
    if(joined){
      const forum=q.vue==='hrp'?'hrp':joined.house
      const items=await rows(db,messages+' WHERE msg.forum=$1 ORDER BY msg.created_at DESC LIMIT 100',[forum])
      return <Page title={q.vue==='hrp'?'Échanges entre membres':'Discussion de la Maison'}><p><a href="/jeu/ma-maison">Retour à ma Maison</a></p>{q.vue==='conseil'&&<CouncilIntro pending/>}
      <Panel title="Prendre la parole"><MessageForm mode={q.vue} back={home+'?vue='+q.vue}/></Panel><Panel title="Discussions"><Messages items={items} view={q.vue} account={a.id}/></Panel></Page>
    }
  }
  if(!m) return <Page title="Vie politique"><Panel><p>Vous pourrez prendre part aux délibérations dès que votre personnage sera actif au sein d’une Maison.</p><a href="/accueil">Reprendre mon parcours</a></Panel></Page>
  if (q.vue==='lettre' && !q.dossier) return <Correspondence a={a} house={m.house} person={m.person} q={q}/>
  await transaction(settlePolitics)
  const staff=await allowed(db,a,'régie'), rep=await courtSeat(db,a.id), sovereign=await allowed(db,a,'souverain')
  const houses=await rows(db,"SELECT id,name FROM houses WHERE listed AND state IN ('reconnu','historique') AND id<>$1 ORDER BY name",[m.house])
  const documents=await rows(db,`SELECT t.*,h.name first_name,z.name second_name FROM political_texts t
    LEFT JOIN houses h ON h.id=t.first_house LEFT JOIN houses z ON z.id=t.second_house
    WHERE (t.kind='loi' AND (t.state<>'contrôle' OR author=$1 OR $3)) OR ($2 IN (first_house,second_house) AND (kind<>'serment' OR sponsor_house=$2 OR dispatched_at IS NOT NULL))
    ORDER BY created_at DESC`,[a.id,m.house,staff])
  const current=q.dossier?documents.find(x=>x.id===q.dossier):undefined
  if(q.dossier&&!current)notFound()
  const view=current?(current.kind==='loi'?'lois':'conseil'):(q.vue||'conseil')
  if (current && q.vue!==view) {
    const params=new URLSearchParams({...q,vue:view})
    redirect(home+'?'+params)
  }
  if(!Object.hasOwn(sections,view))notFound()
  const houseMembers=await rows(db,memberSql+' AND p.house=$1 ORDER BY name',[m.house])
  const chamber = view === 'lois' && (q.chambre === 'lords' || q.chambre === 'guildes') ? q.chambre : undefined
  const house = view === 'conseil' ? await houseRoom(db, m.house) : undefined
  const room = house || (chamber ? rooms[chamber] : view === 'lois' ? rooms.imperial :
    view === 'saison' || view === 'agora' || view === 'lettre' ? rooms[view] : undefined)
  if(q.salon==='guerre') redirect('/jeu/ma-maison?onglet=guerre')
  const salon=q.salon||'salle'
  if(view==='conseil' && !councilRooms.some(([key])=>key===salon))notFound()
  const layout=(children:ReactNode)=><Page title={current?.title || (view==='conseil' ? councilRooms.find(([key])=>key===salon)?.[1] : chamber ? label(chamber) : sections[view as keyof typeof sections])}
    kicker={house ? 'Maison ' + house.name : chamber ? 'Imperium' : 'Vie sociale et pouvoir'}
    room={room} intro={house?.motto ? '« ' + house.motto + ' »' : undefined}>
    {children}
  </Page>
  if(current) {
    const d=current, href=view==='conseil'?councilHref(q.salon||'ordre')+'&dossier='+d.id:home+'?dossier='+d.id
    const polls=await rows(db,`SELECT p.*,m.sheet->>'nom' diplomat,s.sheet->>'nom' signed_name,
      v.seat my_seat,v.ballot my_vote FROM political_polls p LEFT JOIN people m ON m.account=p.delegate
      LEFT JOIN people s ON s.account=p.signer LEFT JOIN political_voters v ON v.poll=p.id AND v.account=$2
      WHERE p.document=$1 AND ($3='loi' OR p.constituency=$4 OR p.signed_at IS NOT NULL)
      ORDER BY p.round DESC,p.constituency`,[d.id,a.id,d.kind,m.house])
    const authority=await canConvene(db,a,{house:m.house,lord:m.lord})
    const debate=await rows(db,messages+' WHERE msg.document=$1 ORDER BY msg.created_at',[d.id])
    return layout(<>
      <a href={view==='conseil'?councilHref(q.salon||'ordre'):home+'?vue='+view}>← Revenir aux dossiers</a>
      <article className="panel book palace-political-dossier"><p className="eyebrow">{d.kind==='loi'?'Loi impériale':d.first_name+' et '+(d.second_name||'l’Imperium')} · Version {d.version} · {d.state}</p>
        <p className="political-prose">{d.body}</p>
        <details><summary>Empreinte du texte</summary><p className="political-prose">{d.fingerprint}</p></details>
        {d.previous&&<a href={home+'?dossier='+d.previous}>Lire la version précédente</a>}
        {d.kind==='serment' && <p>{oathNames[d.oath_action as keyof typeof oathNames]} · {d.effective_at?'Serment en vigueur depuis le '+when(d.effective_at):d.state==='signé'?'Le mandat est signé. Selon le cas, il reste à faire reconnaître la libération du serment, le rang ou le régime impérial applicable.':d.dispatched_at?'Transmis au second Conseil.':'Délibération du Conseil initiateur.'}</p>}
      {d.reason&&<p>Motif enregistré · {d.reason}</p>}
        {view==='conseil'&&<p className="palace-dossier-next">{d.effective_at?'Acte effectif':d.state==='débat'?'Délibération · consulter le texte et les interventions.':d.state==='vote'?'Scrutin · vérifier votre droit de vote et l’échéance.':d.state==='signé'?'Signature enregistrée · consulter les conditions de prise d’effet.':'Consulter la décision et les actes associés.'}</p>}
        {d.debate_until&&d.state==='débat'&&<p>Ouverture possible du vote à partir du {when(d.debate_until)} (Bruxelles).</p>}
        {d.state==='ratifié'&&<p>Promulgation à l’issue du délai de réexamen du {when(d.review_until)} (Bruxelles).</p>}
      </article>
      {d.kind!=='loi'&&d.state==='débat'&&authority&&!polls.some(p=>p.constituency===m.house)&&<Panel title="Convoquer mon Conseil">
        <p>Les membres du Conseil auront trois jours pour se prononcer sur le texte et le mandat de signature.</p>
        <Command op="ouvrir" id={d.id} back={href}><Select name="diplomate" label="Mandataire proposé" items={records(houseMembers,'account','name')} required/>
          <Input name="jours" type="number" label="Durée du mandat après clôture, en jours" value="30" required/><Btn>Ouvrir le vote du Conseil</Btn>
        </Command></Panel>}
      {d.kind==='loi'&&d.state==='débat'&&(rep||sovereign)&&new Date(d.debate_until)<=new Date()&&<Panel title="Ouvrir le scrutin impérial"><Command op="ouvrir" id={d.id} back={href}><Btn>Soumettre cette version aux deux Chambres</Btn></Command></Panel>}
      {await Promise.all(polls.map(async p=>{
        const tally=(await one(db,totals,[p.id]))!
        const weighted=await auraPollPolicy(db,p.id)
        const own=weighted ? await ownAuraBallot(db,a,p.id) : null
        const mises=weighted ? await ownAuraMises(db,a,p.id) : []
        const wallet=weighted ? await auraBalance(db,a,m.person) : null
        const outcome=weighted&&p.result&&p.result!=='caduc' ? await auraPollOutcome(db,p.id) : null
        const myPoll=d.kind==='loi' ? rep?.seat===p.my_seat : p.constituency===m.house
        return <Panel key={p.id} title={d.kind==='loi'?label(p.constituency)+(p.round===2?' · Réexamen':''):'Conseil de '+(p.constituency===d.first_house?d.first_name:d.second_name)}>
          <p>{tally.registered} inscrits · {weighted ? `Quorum d’au moins ${weighted.quorum_numerator}/${weighted.quorum_denominator} des inscrits · Pour l’adoption, ${weighted.strict_majority ? 'plus de' : 'au moins'} ${weighted.majority_numerator}/${weighted.majority_denominator} de l’Aura engagée` : d.kind==='loi'?'Majorité requise '+(Math.floor(tally.registered/2)+1):'Quorum '+Math.ceil(tally.registered/2)} · Clôture le {when(p.closes_at)} (Bruxelles).</p>
          {p.diplomat&&<p>Mandat de signature proposé à {p.diplomat}, valable jusqu’au {when(p.mandate_until)}.</p>}
          {p.result ? <><p><strong>{p.result}</strong>{weighted ?
            outcome?.showTotals && outcome.yesPeople>=2 && outcome.noPeople>=2 ? ` · ${outcome.yes} points d’Aura pour · ${outcome.no} contre` : ' · mises individuelles privées' :
            ` · ${tally.yes} pour · ${tally.no} contre · ${tally.abstentions} abstention${tally.abstentions>1?'s':''}`}.</p>
            {weighted&&own&&<details><summary>Mon bulletin privé · {own.units} {own.units === 1 ? 'point d’Aura engagé' : 'points d’Aura engagés'}</summary><p>{own.choice}</p><ul>{mises.map((x,i)=><li key={i}>{x.choice} · {x.amount} points · {when(x.created_at)}</li>)}</ul></details>}
            {!weighted&&d.kind==='loi'&&p.result!=='caduc'&&<details><summary>Votes par siège</summary><ul>{(await rows(db,'SELECT seat,ballot FROM political_voters WHERE poll=$1 ORDER BY seat',[p.id])).map(v=><li key={v.seat}>{label(v.seat)} · {v.ballot||'aucun bulletin'}</li>)}</ul></details>}</> :
            myPoll&&p.my_seat&&(weighted ? <Command op="voter" id={d.id} values={{scrutin:p.id,mise_ref:randomUUID()}} back={href}>
              <p>{own ? `Votre choix · ${own.choice} · ${own.units} ${own.units === 1 ? 'point d’Aura engagé' : 'points d’Aura engagés'}.` : 'Vous pouvez voter.'} Solde disponible · {wallet?.available ?? 0} {wallet?.available === 1 ? 'point' : 'points'} d’Aura. Une fois votre mise engagée, vous ne pouvez plus la retirer ni changer de camp. Vous pouvez l’augmenter jusqu’à la clôture.</p>
              {mises.length>0&&<details><summary>Mes mises précédentes</summary><ul>{mises.map((x,i)=><li key={i}>{x.choice} · {x.amount} points d’Aura · {when(x.created_at)}</li>)}</ul></details>}
              {(wallet?.available??0)>0&&<label>Mise additionnelle en points d’Aura {own&&own.units>0?'':'(vide pour s’abstenir)'}<input name="mise" type="number" min="1" step="1" max={wallet?.available} required={Boolean(own&&own.units>0)}/></label>}
              {own&&own.units>0&&<p className="notice">Votre camp est scellé. Seule une mise supplémentaire dans ce camp est possible.</p>}
              <div className="actions palace-ballot">{(own&&own.units>0?[own.choice]:['pour','contre','abstention']).filter(v=>v==='abstention'||(wallet?.available??0)>0).map(v=><Btn key={v} choice={v}>{own&&own.units>0?'Renforcer mon vote '+v:v}</Btn>)}</div>
              {own&&own.units>0&&!((wallet?.available??0)>0)&&<p>Aucune Aura disponible pour renforcer cette mise.</p>}
            </Command> : <Command op="voter" id={d.id} values={{scrutin:p.id}} back={href}>
              <p>{p.my_vote?'Votre bulletin actuel · '+p.my_vote:'Vous pouvez voter.'} Vous pouvez encore changer d’avis jusqu’à la clôture.</p>
              <div className="actions">{['pour','contre','abstention'].map(v=><Btn key={v} choice={v}>{v}</Btn>)}</div></Command>)}
          {p.signed_at?<p>Signé par {p.signed_name} le {when(p.signed_at)}.</p>:
            ['débat','signé'].includes(d.state)&&p.result==='adopté'&&p.delegate===a.id&&new Date(p.mandate_until)>new Date()&&
              <Command op="signer" id={d.id} back={href}><Btn>Signer cette version au nom de ma Maison</Btn></Command>}
        </Panel>
      }))}
      {d.state==='ratifié'&&sovereign&&<Panel title="Décision de la Couronne"><Command op="promulguer" id={d.id} back={href}><Btn>Promulguer la loi</Btn></Command>
        {!d.reexamined&&<Command op="réexaminer" id={d.id} back={href}><Area name="motif" label="Motif du réexamen" required/><Btn>Demander le réexamen</Btn></Command>}</Panel>}
      <Panel title="Délibérations"><FollowHere a={a} topic={'debat/'+d.id} back={href}/><Messages items={debate} view={view} account={a.id}/>{d.state==='débat'&&<MessageForm mode="débat" thread={d.id} back={href}/>}</Panel>
      {d.kind==='serment' && d.state==='débat' && await oathAuthority(db,a,m.house,m.lord) && <>
        <details className="panel"><summary>Proposer une autre version</summary><OathForm action={d.oath_action} previous={d}/></details>
        <details className="panel"><summary>{d.sponsor_house===m.house?'Retirer la proposition':'Refuser les conditions'}</summary><Command op="clore-serment" id={d.id} back={href}>
          <Area name="motif" label="Motif de la décision" required/><Btn>Confirmer la décision</Btn></Command></details></>}
      {d.kind!=='serment' && ['contrôle','débat','vote','rejeté'].includes(d.state)&&((d.kind==='alliance'?(d.author===a.id||authority):((rep||sovereign)&&(d.state!=='contrôle'||d.author===a.id))))&&
        <details className="panel"><summary>Proposer une nouvelle version</summary><p>Le texte amendé sera soumis à un nouveau vote. Les signatures déjà recueillies restent attachées au texte d’origine.</p><TextForm kind={d.kind} previous={d}/></details>}
    </>)
  }
  if(view==='lois'){
    const selected=chamber
    const petitions=await rows(db,"SELECT p.id,p.title,p.body,p.document,g.chamber,g.cycle FROM political_petitions p LEFT JOIN pro_agenda g ON g.petition=p.id ORDER BY p.created_at DESC")
    const seats=await rows(db,`SELECT s.*,CASE WHEN p.published OR p.account=$1 THEN p.sheet->>'nom' END name
      FROM political_seats s LEFT JOIN people p ON p.account=s.holder
      WHERE ($2::text IS NULL OR s.chamber=$2) ORDER BY s.chamber,s.seat`,[a.id,selected||null])
    return layout(<>

      <Panel title="Dossiers législatifs"><Dossiers items={documents.filter(d=>d.kind==='loi')}/></Panel>
      <Panel title="Sièges reconnus"><ul>{seats.map(s=><li key={s.seat}>{s.chamber === 'guildes' && societies[s.seat] ? <a href={'/institutions/' + s.seat}>{societies[s.seat].name}</a> : <a href={'/maisons/' + s.seat}>{label(s.seat)}</a>} · {s.name||(s.holder?'mandat reconnu':'vacant')}</li>)}</ul></Panel>
      <Panel title="Pétitions publiques">{petitions.length===0&&<Empty>Aucune pétition déposée.</Empty>}
        {petitions.map(p=><article key={p.id}><h3>{p.title}</h3>{p.chamber&&<p>Demande d’ordre du jour · {p.chamber==='lords'?'Chambre des Lords':'Chambre des Guildes'} · cycle {p.cycle}</p>}<p className="political-prose">{p.body}</p>
          {p.document?<span>Un texte a été transmis au contrôle législatif.</span>:(rep||sovereign)&&
            <Command op="proposer" values={{type:'loi',petition:p.id,titre:p.title,texte:p.body}}><Btn>Porter cette pétition devant les Chambres</Btn></Command>}</article>)}
        <details><summary>Déposer une pétition</summary><Command op="pétition"><Input name="titre" label="Objet de la pétition publique" max={140} required/>
          <Area name="texte" label="Texte à adresser aux Chambres" required/><Btn>Déposer la pétition</Btn></Command></details>
      </Panel>
      {(rep||sovereign)&&<Panel title="Nouveau projet de loi"><TextForm kind="loi"/></Panel>}
    </>)
  }
  if(view==='saison'&&q.registre==='ceremonials')return layout(<Ceremonials a={a}/>)
  if(view==='saison') return layout(<SocialCalendar a={a} house={m.house}/>)
  if(view==='agora'||view==='hrp'){
    const items=await rows(db,messages+' WHERE msg.forum=$1 ORDER BY msg.created_at DESC',[view])
    return layout(<>{view==='agora'&&<p><a className="button" href="/jeu/corsaires#rancons">Chambre des Rançons</a></p>}<Panel title="Prendre la parole">{view==='hrp'&&<p><LinkBtn href={home+'?vue=sans-maison'}>Salon des Sans Maison</LinkBtn></p>}<FollowHere a={a} topic={'forum/'+view} back={home+'?vue='+view}/><MessageForm mode={view}/></Panel><Panel title={view==='hrp'?'Messages des membres':'Place publique'}><Messages items={items} view={view} account={a.id}/></Panel></>)
  }
  const cases=documents.filter(d=>d.kind!=='loi'), open=cases.filter(d=>d.state==='débat')
  const h=(await one(db,'SELECT id,listed,state FROM houses WHERE id=$1',[m.house]))!
  if(salon==='actes') return layout(<Panel title="Décisions et versions closes"><Dossiers room="actes" items={cases.filter(d=>!['débat','vote'].includes(d.state))}/><a href="/jeu/registre">Consulter mes actes de lignage</a></Panel>)
  if(salon==='scrutins') {
    const polls=await rows(db,`SELECT p.id,p.document,p.result,p.closes_at,t.title,t.version,v.account IS NOT NULL eligible,v.ballot,EXISTS(SELECT 1 FROM aura_ballots b WHERE b.poll=p.id AND b.person=$3) aura_voted FROM political_polls p JOIN political_texts t ON t.id=p.document
      LEFT JOIN political_voters v ON v.poll=p.id AND v.account=$1 WHERE p.constituency=$2 AND $2 IN(t.first_house,t.second_house)
      AND (t.kind<>'serment' OR t.sponsor_house=$2 OR t.dispatched_at IS NOT NULL) ORDER BY (p.result IS NULL AND p.closes_at>now()) DESC,p.closes_at DESC`,[a.id,m.house,m.person])
    return layout(<Panel title="Scrutins de la Maison"><p>Les scrutins ouverts figurent en premier. Votre bulletin et vos mises restent privés.</p>{polls.length?<ul className="palace-task-list">{polls.map(p=><li key={p.id}><a href={councilHref('scrutins')+'&dossier='+p.document}>{p.title}</a><small>v{p.version} · {p.result||(new Date(p.closes_at)>new Date()?'Ouvert':'Échéance atteinte')} · {when(p.closes_at)}{!p.result&&p.eligible?(p.ballot||p.aura_voted?' · Participation enregistrée':' · Vous disposez d’une voix'):''}</small></li>)}</ul>:<Empty>Aucun scrutin enregistré.</Empty>}</Panel>)
  }
  if(salon==='ordre')return layout(<><Panel title="Dossiers en délibération"><form action={home} method="get" className="actions"><input type="hidden" name="vue" value="conseil"/><input type="hidden" name="salon" value="ordre"/><label>Type de proposition <select name="type" defaultValue={q.type||''}><option value="">Tous les dossiers</option><option value="alliance">Alliances</option><option value="serment">Serments</option></select></label><button>Filtrer les dossiers</button></form><Dossiers room="ordre" items={['alliance','serment'].includes(q.type)?open.filter(d=>d.kind===q.type):open}/></Panel><Panel title="Débats internes"><Messages view={view} account={a.id} items={await rows(db,messages+' WHERE msg.forum=$1 ORDER BY msg.created_at DESC',[m.house])}/><MessageForm mode="conseil" back={councilHref('ordre')}/></Panel></>)
  const diplomacy=<Panel title="Traités entre Maisons"><Dossiers room="diplomatie" items={cases.filter(d=>d.kind==='alliance' && (salon==='diplomatie'||d.state!=='débat'))}/>
    <details className="treaty-proposal"><summary>Proposer une alliance</summary><TextForm kind="alliance" houses={houses}/></details></Panel>
  if(salon==='diplomatie'&&q.registre==='creances')return layout(<DiplomaticCredentials a={a} candidate={q.candidat}/>)
  if(salon==='diplomatie'&&q.registre==='preparation')return layout(<HouseActs a={a} group="diplomatie"/>)
  if(salon==='diplomatie')return layout(<><Panel title="Cabinet des traités"><p>Préparez vos propositions en privé et soumettez-les à l’autorité du Conseil avant leur transmission aux Maisons concernées.</p><a className="button" href={councilHref('diplomatie')+'&registre=preparation'}>Ouvrir les projets de traités</a> <a className="button secondary" href={diplomaticCredentialsPath}>Lettres de créance et missions</a></Panel>{diplomacy}<Panel title="Affaires féodales"><Dossiers room="diplomatie" items={cases.filter(d=>d.kind==='serment')}/><a href={palaceHref('vassalite')}>Consulter les serments et ouvrir une demande</a></Panel></>)
  const council=await rows(db,messages+' WHERE msg.forum=$1 ORDER BY msg.created_at DESC',[m.house])
  return layout(<><CouncilIntro/><Panel title="Ordre du jour"><Dossiers room="ordre" items={open}/><div className="actions"><a href={councilHref('ordre')}>Ouvrir les délibérations</a><a href={councilHref('scrutins')}>Consulter les scrutins</a><a href={councilHref('diplomatie')}>Négocier un traité</a></div></Panel>
    <Panel title="Discussion du Conseil"><FollowHere a={a} topic={'conseil/'+m.house} back={home+'?vue=conseil'}/>
      <MessageForm mode="conseil" back={home+'?vue=conseil'}/><Messages items={council} view="conseil" account={a.id}/></Panel>
    <HouseCommissioner a={a} house={m.house}/>
    <Companions a={a} h={h} context="conseil"/>{diplomacy}</>)

}
export async function PoliticalOffice({a}:{a:Actor}) {
  const db=pool()
  if(!await allowed(db,a,'régie'))notFound()
  await transaction(settlePolitics)
  const people=records(await rows(db,memberSql+' ORDER BY name'),'account','name')
  const seats=await rows(db,"SELECT s.*,p.sheet->>'nom' name FROM political_seats s LEFT JOIN people p ON p.account=s.holder ORDER BY s.chamber,s.seat")
  const back='/regie/politique'
  return <Page title="Régie politique" kicker="Mandats et contrôle technique"><p><a href="/regie">← Régie de l’Imperium</a> · <a href="/regie/empereur">Administration de l’Empereur</a></p>
    <GuardAuthorizationOffice a={a}/>
    <Panel title="Signalements à examiner">{(await rows(db,`SELECT r.id,r.reason,m.title,m.body FROM social_reports r JOIN political_messages m ON m.id=r.message WHERE r.decision IS NULL ORDER BY r.created_at`)).map(r=><article key={r.id}><h3>{r.title}</h3><p>{r.body}</p><p>Motif · {r.reason}</p><Form action="social" back={back} values={{operation:'modérer',id:r.id}}><Area name="motif" label="Motif de la décision" required/><div className="actions"><Btn choice="masquer">Masquer le message</Btn><Btn quiet choice="classer">Classer le signalement</Btn></div></Form></article>)}</Panel>
    <Panel title="Textes soumis au contrôle">{(await rows(db,"SELECT * FROM political_texts WHERE state='contrôle' AND kind<>'nomination' ORDER BY created_at")).map(d=><article key={d.id}>
      <h3>{d.title} · v{d.version}</h3><p className="political-prose">{d.body}</p><Command op="examiner" id={d.id} back={back}><Area name="motif" label="Motif de la décision technique" required/><div className="actions"><Btn choice="recevoir">Ouvrir les sept jours de débat</Btn><Btn choice="refuser" quiet>Renvoyer le texte</Btn></div></Command></article>)}</Panel>
    <Panel title="Représentation des chambres"><ul>{seats.map(s=><li key={s.seat}>{label(s.chamber)} · {label(s.seat)} · {s.name||'vacant'}</li>)}</ul>
      <Command op="siège" back={back}><Select name="siege" label="Siège" items={seats.map(s=>[s.seat,label(s.chamber)+' · '+label(s.seat)])} required/>
        <Select name="personne" label="Titulaire" items={people} empty="Laisser vacant"/><Input name="motif" label="Acte justifiant le mandat" required/><Btn>Enregistrer le siège</Btn></Command></Panel>
    <Panel title="Charges reconnues"><p><a href="/regie/inscrits">Nommer ou révoquer un Conseiller de Maison</a></p><Command op="charge" back={back}><Select name="siege" label="Charge" items={['souverain','chancelier']} required/>
      <Select name="personne" label="Titulaire" items={people} empty="Laisser une charge impériale vacante"/>
      <Input name="motif" label="Référence de l’acte d’investiture ou de révocation" required/><div className="actions"><Btn>Reconnaître le mandat</Btn></div>
    </Command></Panel></Page>
}

export async function PublicInstitutions({a=null}:{a?:Actor|null}={}) {
  await transaction(settlePolitics)
  const db = pool()
  const laws = await rows(db, "SELECT id,title,body,version,decision_at FROM political_texts WHERE kind='loi' AND state='publié' ORDER BY decision_at DESC")
  const seats = await rows(db, `SELECT s.chamber,s.seat,p.sheet->>'nom' name FROM political_seats s
    LEFT JOIN people p ON p.account=s.holder AND p.published AND p.state='actif' ORDER BY s.chamber,s.seat`)
  return <Page title="Institutions impériales" kicker="Imperium" room={rooms.imperial}>
    <nav className="actions" aria-label="Dans le répertoire des institutions">
      <a href={institutionArmsPath}>Armorial des institutions</a>
      <a className="navigation-fallback" href="/institutions/couronne">La Couronne</a><a href="#autorites">Pouvoirs et institutions</a><a href="#chambres">Chambres impériales</a><a href="#guildes">Guildes</a><a href="#ordres">Ordres de chevalerie</a><a href="#lois">Lois promulguées</a><a className="navigation-fallback" href="/jeu/politique?vue=lois">Prendre part aux débats</a>
    </nav>
    <MyRegisters a={a}/>
    <div id="autorites"><InstitutionDirectory/></div>
    <h2 id="chambres">Chambres impériales</h2>
    <div className="cols">{['lords','guildes'].map(chamber=><Panel key={chamber} title={label(chamber)}>
      <ul>{seats.filter(s=>s.chamber===chamber).map(s=><li key={s.seat}><a href={chamber === 'guildes' ? '/institutions/' + s.seat : '/maisons/' + s.seat}>{label(s.seat)}</a>{s.name?' · '+s.name:''}</li>)}</ul>
    </Panel>)}</div>
    <div id="guildes"><SocietyDirectory guilds /><InstitutionDirectory autonomous/></div>
    <div id="ordres"><SocietyDirectory guilds={false} /></div>
    <section id="lois"><h2>Lois promulguées</h2>{laws.length?laws.map(d=><article className="panel" key={d.id} id={'loi-'+d.id}>
      <h3>{d.title}</h3><small>Version {d.version} · {when(d.decision_at)} (Bruxelles)</small>
      <p className="political-prose">{d.body}</p></article>):<Empty>Aucune loi promulguée.</Empty>}</section>
  </Page>
}
