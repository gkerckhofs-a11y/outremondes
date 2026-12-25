import {reportHref} from '../lib/content-safety'
import {FollowHere} from './nexus-inbox'
import {chartedWorlds} from '../lib/atlas'
import {comptoirPath} from '../lib/comptoirs-rules'
import {pool,transaction,type Actor} from '../lib/db'
import {hasLandscape} from '../lib/observatoire'
import {planetLife,planetPath,innPath} from '../lib/planet-life'
import {Area,Btn,Form,Input,LinkBtn,Page,Panel,type Search} from './shared'

const date=new Intl.DateTimeFormat('fr-BE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Brussels'})
function Code(){
 return <Input label="Mot de passe de l’auberge (12 à 200 caractères)" name="code" type="password" auto="new-password" max={200} required/>
}
export async function PlanetLife({a,q}:{a:Actor;q:Search}){
 const inn=q.auberge||''
 const {local:v,enRoute}=await transaction(db=>planetLife(db,a,inn,q.avant,q.message))
 if(!v)return <Page title="Ma planète"><Panel title={enRoute?'Entre deux mondes':'Votre première escale'}>
   <p>{enRoute?'Le registre et les auberges vous attendent de l’autre côté de la Porte.':'Un personnage actif et une position sont nécessaires pour rencontrer les voyageurs.'}</p>
   <LinkBtn href="/jeu/voyages">{enRoute?'Suivre mon voyage':'Voir mes voyages'}</LinkBtn>
 </Panel></Page>
 const [w]=await chartedWorlds(pool(),v.world)
 const {room,stamp}=v,back=innPath(inn),world=encodeURIComponent(v.world)
 const form={action:'vie-locale',back}
 const common={stamp,auberge:inn}
 return <Page title="Ma planète" kicker={'Système de '+v.system}>
 <div className="escale">
  <section className="escale-banner">
   {w&&hasLandscape(w)&&<img src={w.sheet.landscape} alt={w.sheet.alt}/>}
   <div><h2>{w?.name||v.name}</h2>
   {w?.sheet.resources&&<p>Ressources · {w.sheet.resources}</p>}
   <nav className="actions" aria-label="Autour de moi">
    {w&&<a href={w.sheet.href}>Lire l’Atlas</a>}
    <a href={comptoirPath+'?monde='+world}>Boutiques locales</a>
    <a href="/jeu/voyages">Préparer un voyage</a>
   </nav></div>
  </section>
  <div className="escale-grid">
   <div>
    <Panel title={'Sur place · '+v.present.length}>
     <p>Le registre recense aussi les voyageurs hors ligne.</p>
     <ul>{v.present.map((p,i)=><li key={i}>{p.profile?<a href={'/personnages/'+p.profile}>{p.label}</a>:p.label}{p.self&&' · vous'}</li>)}</ul>
     <details><summary>{v.active?'Incognito · '+v.alias:'Voyager incognito'}</summary>
      <p>La couverture masque votre nom dans le registre local et signe vos prochains messages en auberge. Ailleurs, votre identité reste inchangée. Vos anciens messages gardent leur signature.</p>
      {!v.cycle||v.taken?<p>Couverture indisponible pour le moment.</p>:<>
       <p>Cycle {v.cycle} · {v.alias?'Vous pouvez reprendre ce nom sans nouveau paiement.':v.spy?'Gratuit pour les Espions formés au renseignement.':'Un point d’Aura pour le cycle en cours. Un seul nom par cycle.'}</p>
       {v.alias||v.spy||v.aura?<Form {...form} values={{stamp,operation:v.active?'retirer':'activer'}}>
         {!v.alias&&<Input name="alias" label="Nom de couverture (3 à 48 caractères)" max={48} required/>}
         <Btn>{v.active?'Retirer ma couverture':v.alias?'Redevenir '+v.alias:v.spy?'Prendre ce nom gratuitement':'Prendre ce nom pour 1 point d’Aura'}</Btn>
       </Form>:<p>Le registre d’Aura est fermé.</p>}
      </>}
     </details>
    </Panel>
    <Panel title="Auberges">
     <a className="escale-door" href={planetPath} aria-current={!inn?'page':undefined}>Auberge publique</a>
     {v.rooms.map(r=><a key={r.id} className="escale-door" href={innPath(r.id)} aria-current={r.id===inn?'page':undefined}>
       <strong>{r.title}</strong><small>{r.host?'Votre établissement':r.admitted?'Accès accordé':'Mot de passe requis'}</small>{r.description}
     </a>)}
     {v.hospitality?<details><summary>Ouvrir une auberge privée</summary>
      <p>Votre enseigne et sa description seront visibles ici. Envoyez le mot de passe à vos invités par missive. Choisissez un code différent de celui de votre compte.</p>
      <Form {...form} values={{stamp,operation:'ouvrir'}}>
       <Input name="nom" label="Enseigne" max={70} required/>
       <Area name="description" label="Description" max={350} required/>
       <Code/><Btn>Ouvrir sur {w?.name||v.name}</Btn>
      </Form></details>:<p>Pour ouvrir une salle privée, apprenez la compétence Hospitalité.</p>}
    </Panel>
   </div>
   <Panel title={room?.title||(inn?'Auberge inaccessible':'Auberge publique')}>
    {inn&&!room?<LinkBtn href={planetPath}>Revenir à la salle publique</LinkBtn>:<>
     <p>{room?room.description:'À la table commune, les récits restent après le départ des voyageurs. Tous ceux qui séjournent ici peuvent les lire et y répondre.'}</p>
     {!v.open?<Form {...form} values={{...common,operation:'entrer'}}>
      <p>Demandez le mot de passe à votre hôte. Il vous sera demandé à chaque nouvelle escale.</p>
      <Code/><Btn>Entrer dans l’auberge</Btn>
     </Form>:<>
      {room?.host&&<details><summary>Changer le mot de passe</summary>
       <Form {...form} values={{...common,operation:'changer'}}><p>Tous les invités devront saisir le nouveau mot de passe.</p><Code/><Btn>Changer le mot de passe</Btn></Form>
      </details>}
      <FollowHere a={a} topic={inn?'auberge/'+inn:'place/'+v.world} back={back}/>
      <Form {...form} values={{...common,operation:'ecrire'}}>
       <Area name="message" label={'Prendre la parole sous le nom de '+v.signature} rows={3} max={1800} required/>
       <Btn>Publier dans cette salle</Btn>
      </Form>
      <div className="actions"><a href={back}>{q.avant?'Revenir aux derniers messages':'Actualiser les échanges'}</a></div>
      {!v.posts.length&&<p>La salle est silencieuse.</p>}
      {v.posts.map(m=><article id={'message-'+m.id} key={m.id}>
        <strong>{m.signature}</strong> · <time dateTime={m.written.toISOString()}>{date.format(m.written)}</time>
        <p>{m.body}</p>
        {!m.mine&&<details><summary>Signalement et protection</summary><a href={reportHref(back+'#message-'+m.id)}>Signaler ce message</a><Form {...form} values={{...common,operation:'bloquer',message:m.id}}><Btn quiet>Masquer cette signature dans les auberges</Btn></Form></details>}
        {(m.mine||room?.host)&&<details><summary>{m.mine?'Retirer mon message':'Modérer ce message'}</summary>
         <Form {...form} values={{...common,operation:'effacer',message:m.id}}><Btn quiet>Confirmer la suppression</Btn></Form>
        </details>}
      </article>)}
      {v.more&&<a href={back+(inn?'&':'?')+'avant='+v.posts[29].id}>Lire les messages précédents</a>}
     </>}
    </>}
   </Panel>
  </div>
 </div>
 </Page>
}
