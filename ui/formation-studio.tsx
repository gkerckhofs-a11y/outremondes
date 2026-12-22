import { randomUUID } from 'node:crypto'
import { pool, type Actor } from '../lib/db'
import { artStudio, formationVisual, type FormationKind, type FormationImage } from '../lib/formation-art'
import { publishedFormationImages, commissionDesk, type Commission } from '../lib/formation-commissions'
import { Btn, Empty, Form, Page, Panel, Select } from './shared'

export function StudioPrint({kind,picture,house}:{kind:FormationKind;house:string;picture?:FormationImage}) {
  const visual=formationVisual(kind,house,picture)
  return <figure className="studio-print"><img data-scene={visual.panel} src={visual.src} alt={visual.alt} loading="lazy"/>
    <figcaption>{visual.signature?'Œuvre signée par '+visual.signature:visual.banner?'Maison '+visual.banner:'Illustration par défaut'}</figcaption></figure>
}
function Choice({order,op,label}:{order:Commission;op:string;label:string}) {
  return <Form action="illustration-militaire" back={artStudio} values={{id:order.id,operation:op}}><Btn>{label}</Btn></Form>
}
export async function FormationStudio({a,selected}:{a:Actor;selected?:string}) {
  const data=await commissionDesk(pool(),a)
  if(!data) return <Page title="Illustrations militaires"><Panel>Pour commander une illustration ou répondre à une commande en tant qu’Artiste, vous devez avoir un personnage actif dans une Maison.</Panel></Page>
  const {p,groups,artists,orders,lord}=data
  const pictures=await publishedFormationImages(pool(),groups.map(g=>g.id))
  const queue=orders.filter(o=>['commandée','proposée'].includes(o.state) && (o.artist===p.id || !o.artist && p.artist))
  const own=groups.slice().sort((x,y)=>Number(y.id===selected)-Number(x.id===selected))
  return <Page title="Illustrations militaires" kicker="Atelier des Arts">
    <nav className="subnav"><a href="#maison">Formations de ma Maison</a>{p.artist && <a href="#chevalet">Mon chevalet</a>}<a href="/jeu/table-de-guerre">Table de guerre</a></nav>
    <section id="maison"><Panel title="Formations de ma Maison">
      {!own.length && <Empty>Les légions et les flottes apparaîtront ici dès leur mise en service.</Empty>}
      {own.map(g=>{
        const current=orders.find(o=>o.formation===g.id && o.state==='publiée')
        const request=orders.find(o=>o.formation===g.id && o.state!=='publiée')
        const manage=(o:Commission)=>o.client===p.id || lord
        return <article className="article" key={g.id}><small>{g.kind==='legion'?'Légion':'Flotte'}</small><h3>{g.name}</h3>
          <StudioPrint house={p.house} kind={g.kind} picture={pictures.get(g.id)}/>
          {current && (manage(current)||current.artist===p.id) && <Choice order={current} op="retirer" label="Rétablir l’illustration par défaut"/>}
          {request?<div className="studio-order"><h4>{request.state==='proposée'?'Proposition de '+request.signature:'Commande en cours'}</h4>
            <p>{request.brief}</p>{request.state==='commandée' && <p>{request.artist_name?'Artiste · '+request.artist_name:'Un Artiste peut prendre cette commande.'}</p>}
            {request.image && <StudioPrint house={p.house} kind={g.kind} picture={{src:'/media/'+request.image,alt:request.alt!,signature:request.signature!}}/>}
            {manage(request) && <div className="actions">{request.state==='proposée' && <Choice order={request} op="publier" label="Publier sur la carte"/>}
              <Choice order={request} op="annuler" label={request.image?'Décliner la proposition':'Annuler la commande'}/></div>}
          </div>:<details className="record" open={g.id===selected}><summary>Commander une illustration</summary>
            <Form action="illustration-militaire" back={artStudio} values={{id:randomUUID(),formation:g.id,operation:'commander'}}>
              <label>Que doit représenter l’Artiste ?<textarea name="demande" rows={3} maxLength={1200} required placeholder={g.kind==='legion'?'Tenues, étendard, lieu de rassemblement…':'Silhouette des vaisseaux, couleurs, port d’attache…'}/></label>
              <Select name="artiste" label="Confier la commande à" empty="Un Artiste volontaire" items={artists.map(t=>[t.id,t.name])}/>
              <p>Vous pourrez voir et valider sa proposition avant qu’elle apparaisse sur la carte.</p><Btn>Passer commande</Btn>
            </Form></details>}
        </article>})}
    </Panel></section>
    {(p.artist||queue.length>0) && <section id="chevalet"><Panel title="Mon chevalet">
      {!queue.length && <Empty>Les invitations et les commandes ouvertes des Maisons apparaîtront ici.</Empty>}
      {queue.map(o=><article className="article" key={o.id}><h3>{o.name}</h3><p>{o.brief}</p>
        {!o.artist?<Choice order={o} op="prendre" label="Prendre cette commande"/>:<>
          {o.state==='commandée'?<Form action="illustration-militaire" back={artStudio+'#chevalet'} multipart values={{id:o.id,operation:'proposer'}}>
            <label>Votre illustration<input name="image" type="file" accept="image/png,image/webp,image/jpeg" required/></label>
            <small>JPEG, PNG ou WebP · 5 Mo et 20 mégapixels maximum.</small>
            <label>Description de l’image<textarea name="description" rows={2} maxLength={400} required/></label>
            <label><input type="checkbox" name="accord" value="oui" required/> J’autorise la Maison à publier cette illustration sous le nom de {p.name}.</label>
            <Btn>Remettre ma proposition</Btn></Form>:<p>Votre proposition attend la décision de la Maison.</p>}
          <Choice order={o} op="annuler" label="Retirer ma participation"/></>}
      </article>)}
    </Panel></section>}
  </Page>
}
