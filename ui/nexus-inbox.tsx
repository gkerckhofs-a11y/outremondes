import {actionQueue} from '../lib/nexus-actions'
import {PendingActions} from './pending-actions'
import {channels,hub,news,target,topicLabel} from '../lib/nexus-inbox'
import {one,pool,rows,type Actor} from '../lib/db'
import {Btn,Form,Panel,Page,type R,type Search} from './shared'
import {notices,noticeLink} from '../lib/notification-links'
const date=new Intl.DateTimeFormat('fr-BE',{timeZone:'Europe/Brussels',dateStyle:'short',timeStyle:'short'})
const types={actions:'Actions en attente',tout:'Tout',lettres:'Missives',fils:'Discussions',alertes:'Notifications',actualite:'Imperium',archives:'Historique',reglages:'Mes abonnements'}
const url=(key:string)=>hub+'?filtre='+key
export function Follow({topic,mode,back}:{topic:string;mode:string;back:string}){
 return <Form className="inbox-tools" action="inbox" back={back} values={{topic}}>
   {mode!=='suivre'&&<Btn quiet choice="suivre">{mode==='silence'?'Réactiver':'Suivre cette discussion'}</Btn>}
   {mode==='suivre'&&<Btn quiet choice="silence">Mettre en sourdine</Btn>}
   {mode!=='retirer'&&<Btn quiet choice="retirer">Ne plus suivre</Btn>}
 </Form>
}
export async function FollowHere({a,topic,back}:{a:Actor;topic:string;back:string}){
 const c=(await channels(pool(),a.id)).find(x=>x.topic===topic)
 return c?<Follow topic={topic} mode={c.mode} back={back}/>:null
}
function Read({item,back}:{item:string;back:string}){
 return <Form className="inbox-tools" action="inbox" back={back} values={{item}}><Btn quiet choice="lire">Marquer comme lu</Btn></Form>
}
function Letter({x,back}:{x:R;back:string}){
 return <article className="inbox-entry inbox-letter" data-unread={x.unread}><small>{x.unread?'● Non lue · ':''}{date.format(x.stamp)}</small>
   <strong>{x.sender}</strong><a href={'/jeu/correspondances?onglet=recues#missive-'+x.id}>{x.title}</a>
   {x.unread&&<Read item={x.item} back={back}/>}</article>
}
function grouping(threads:R[]){
 const groups=new Map<string,R[]>()
 for(const x of threads){if(!groups.has(x.topic))groups.set(x.topic,[]);groups.get(x.topic)!.push(x)}
 return [...groups.values()]
}
function Discussion({items,back}:{items:R[];back:string}){
 const latest=items[0],first=items[items.length-1]
 return <article className="inbox-entry inbox-discussion" data-unread="true"><small>{date.format(latest.stamp)} · {items.length} non lu{items.length>1?'s':''}</small>
   <strong>{topicLabel(first.topic,first.label)}</strong>
   <a href={target(first.topic,first.id)}>Premier non lu · {first.headline}</a>
   <Form action="inbox" className="inbox-tools" back={back} values={{topic:first.topic}}><Btn choice="fil" quiet>Marquer le fil comme lu</Btn></Form>
 </article>
}
export function Highlights({feed,detained}:{feed:Awaited<ReturnType<typeof news>>;detained:boolean}){
 const letters=feed.mail.filter(x=>x.unread),groups=grouping(feed.threads.filter(x=>!x.topic.startsWith('imperium/')))
 return <>
  <Panel title={'Mes dernières missives'+(letters.length?' · '+letters.length+' non lue'+(letters.length>1?'s':''):'')}>
    {!feed.mail.length&&<p>Vous n’avez pas encore reçu de missive.</p>}
    {(letters.length?letters:feed.mail).slice(0,3).map(x=><Letter x={x} key={x.id} back="/jeu"/>)}
    <a href="/jeu/correspondances">Toutes mes correspondances</a>
  </Panel>
  {!detained&&<Panel title="Mes discussions suivies">
    {!groups.length&&<p>Aucun nouveau message dans vos espaces suivis.</p>}
    {groups.slice(0,4).map(g=><Discussion key={g[0].topic} items={g} back="/jeu"/>)}
    {groups.length>4&&<a href={url('fils')}>Voir les {groups.length} discussions</a>}
    <p><a href={url('reglages')}>Gérer mes abonnements</a></p>
  </Panel>}
 </>
}
export async function Inbox({a,p,q}:{a:Actor;p:R|undefined;q:Search}){
 const db=pool(),filter=Object.hasOwn(types,q.filtre||'')?q.filtre:'tout',back=url(filter)
 const history=filter==='archives',settings=filter==='reglages',onlyActions=filter==='actions'
 const pending=await actionQueue(a.id,a.elevated)
 const {mail,threads}=(settings||onlyActions)?{mail:[],threads:[]}:await news(db,a.id,history)
 const alerts=(settings||onlyActions)?[]:await notices(db,a.id,history)
 const prefs=settings?await channels(db,a.id):[]
 const digest=settings&&await one(db,'SELECT enabled FROM nexus_digest WHERE account=$1',[a.id])
 const unreadLetters=mail.filter(x=>x.unread).length,unreadAlerts=alerts.filter(x=>!x.seen).length
 const unreadThreads=threads.filter(x=>x.unread&&x.mode==='suivre')
 const unreadDispatches=unreadThreads.filter(x=>x.topic.startsWith('imperium/')).length
 const counts:Record<string,number>={actions:pending.length,tout:unreadLetters+unreadAlerts+unreadThreads.length,lettres:unreadLetters,fils:unreadThreads.length-unreadDispatches,alertes:unreadAlerts,actualite:unreadDispatches}
 const list:{stamp:Date;node:React.ReactNode}[]=[]
 const show=(k:string)=>history||filter==='tout'||filter===k
 if(show('lettres'))for(const x of mail)if(x.unread||history)list.push({stamp:x.stamp,node:<Letter key={x.item} x={x} back={back}/>})
 if(history)for(const x of threads)list.push({stamp:x.stamp,node:<article key={x.item} className="inbox-entry">
  <small>{date.format(x.stamp)} · {x.mode==='silence'?'En sourdine':x.unread?'Non lu':'Lu'}</small>
  <a href={target(x.topic,x.id)}>{topicLabel(x.topic,x.label)} · {x.headline}</a>{x.unread&&<Read item={x.item} back={back}/>}</article>})
 else if(show('fils')||filter==='actualite')for(const items of grouping(threads.filter(x=>filter==='tout'||(filter==='actualite')===x.topic.startsWith('imperium/'))))list.push({stamp:items[0].stamp,node:<Discussion key={items[0].topic} items={items} back={back}/>})
 if(show('alertes'))for(const x of alerts)list.push({stamp:x.stamp,node:<article className="inbox-entry inbox-alert" data-unread={!x.seen} id={'notice-'+x.id} key={x.id}>
    <small>{date.format(x.stamp)} · {x.seen?'Lue':'Nouvelle'}</small>
    <NoticeText x={x} p={p}/>
    {!x.seen&&<Form className="inbox-tools" action="lu" back={back} values={{id:x.id}}><Btn quiet>Marquer comme lue</Btn></Form>}
 </article>})
 list.sort((a,b)=>+b.stamp-+a.stamp)
 const page=Math.max(1,Math.min(Math.ceil(list.length/25),parseInt(q.page)||1))
 return <Page title="Mes notifications" intro={onlyActions?undefined:"Les éléments restent non lus jusqu’à ce que vous les marquiez comme lus."}>
  <nav className="subnav inbox-filters" aria-label="Filtrer les notifications">{Object.entries(types).map(([k,label])=><a key={k} href={url(k)} aria-current={filter===k?'page':undefined}>{label}{counts[k]>0&&<span className="inbox-filter-count" aria-label={counts[k]+(k==='actions'?' actions en attente':' non lus')}>{counts[k]}</span>}</a>)}</nav>
  {onlyActions?<PendingActions items={pending}/>:settings?<>{(p?.state==='actif'||digest&&digest.enabled)&&<Panel title="Récapitulatif par e-mail">
    <Form action="inbox" back={back}><label className="check"><input type="checkbox" name="digest" value="oui" defaultChecked={!!digest&&digest.enabled}/> Recevoir un résumé quotidien des nouveautés non lues, sans contenu privé.</label>
    <Btn choice="courriel">Enregistrer ma préférence</Btn></Form>
  </Panel>}<Panel title="Mes espaces"><p>Les fils en sourdine restent dans l’historique. En arrêtant le suivi, vous retirez le fil de votre Nexus.</p>
   {prefs.map(c=><article key={c.topic} className="inbox-entry"><strong>{topicLabel(c.topic,c.label)}</strong>
    <small>{c.mode==='suivre'?'Suivi':c.mode==='silence'?'En sourdine':'Non suivi'}</small>
    <Follow topic={c.topic} mode={c.mode} back={back}/></article>)}
  </Panel></>:<Panel id="inbox-list" title={history?'Historique':'À lire'}>
    {filter==='tout'&&list.length>0&&<Form action="inbox" back={back}><Btn choice="tout">Tout marquer comme lu</Btn></Form>}
    {!list.length&&<p>Aucun élément dans cette rubrique.</p>}
    {list.slice((page-1)*25,page*25).map(x=>x.node)}
    <nav className="actions">{page>1&&<a href={back+'&page='+(page-1)}>Plus récents</a>}{page*25<list.length&&<a href={back+'&page='+(page+1)}>Plus anciens</a>}</nav>
  </Panel>}
 </Page>
}

function NoticeText({x,p}:{x:R;p?:R}){
 const link=noticeLink(x,p)
 if(!link)return <p>{x.body}</p>
 return <a className="notice-link" href={link.href}>
   {x.body}{link.label&&<strong>{link.label}</strong>}
 </a>
}
