import {randomUUID} from 'node:crypto'
import type {privateDesk} from '../lib/private-deals'
import {materials,names} from '../lib/economy-rules'
import {Btn,Form,Select} from './shared'
import {Sale} from './galactic-market'

type Desk=NonNullable<Awaited<ReturnType<typeof privateDesk>>>
type Deal=Desk['deals'][number]
type Depot={id:string;name:string;system:string}
const back='/jeu/comptoirs#contrats',action='contrat-maisons'

function Conditions({depots,deal}:{depots:Depot[];deal?:Deal}){
  return <>
    <Select name="matière" label="Matière du contrat" required value={deal?.resource} items={materials.map(k=>[k,names[k]])}/>
    <Select name="fief" label="Dépôt convenu" required value={deal?.fief} items={depots.map(w=>[w.id,w.name+' · '+w.system])}/>
    <Sale max={2147483647} proposed={{quantity:deal?.quantity,price:deal?.price}}/>
    <label>Message privé (facultatif)<textarea name="note" maxLength={800} rows={3} defaultValue={deal?.note}/></label>
    <small>Seuls la matière, le dépôt, la quantité et le prix seront appliqués automatiquement.</small>
  </>
}

export function PrivateDeals({desk,depots,starts,cycle}:{desk:Desk;depots:Depot[];starts:Set<string>;cycle?:number}){
  const places=new Map(depots.map(w=>[w.id,w.name]))
  const terms=(d:Pick<Deal,'resource'|'quantity'|'price'|'fief'>)=>
    names[d.resource]+' · '+d.quantity+' u. · '+d.price+' C le lot · '+(places.get(d.fief)??'Dépôt indisponible')
  return <section className="panel" id="contrats">
    <h2>Contrats privés entre Maisons</h2>
    <p>Les négociants et les responsables de l’intendance des deux Maisons peuvent consulter et discuter les conditions. Les prix restent hors de la cote publique.</p>
    <details className="record"><summary>Comment engager ma Maison ?</summary>
      <p>La proposition ne bloque rien. La première signature réserve les crédits de l’acheteur ou les matières du vendeur. La seconde règle la vente au dépôt, sans livraison. Pour vendre, le signataire doit aussi posséder Négoce.</p>
      <p>Une contre-proposition annule la signature et libère la réserve. Le refus, le retrait ou la fin du cycle libèrent aussi les engagements en attente.</p>
    </details>
    {cycle&&desk.partners.length>0&&<details className="record"><summary>Proposer un contrat privé</summary>
      <Form action={action} back={back} values={{id:randomUUID(),operation:'proposer',cycle}}>
        <Select name="partenaire" label="Maison partenaire" required items={desk.partners.map(h=>[h.id,h.name])}/>
        <Select name="sens" label="Notre Maison souhaite" required items={[[ 'achat','Acheter'],['vente','Vendre']]}/>
        <Conditions depots={depots}/>
        <Btn>Transmettre la proposition</Btn>
      </Form>
    </details>}
    {!desk.deals.length&&<p>Aucun contrat privé pour votre Maison.</p>}
    {desk.deals.map(d=>{
      const selling=d.seller===desk.house,ours=d.proposer===desk.house
      const signed=selling?d.seller_signature:d.buyer_signature,other=selling?d.buyer_signature:d.seller_signature
      const active=cycle===d.cycle&&d.state==='discussion'
      const ref={id:d.id,cycle:d.cycle,version:d.version}
      return <article className="gx-deal" key={d.id}>
        <small>Cycle {d.cycle} · Version {d.version} · {d.state==='discussion'?(active?'En négociation':'Cycle clos'):d.state}</small>
        <h3>{selling?'Vente à ':'Achat auprès de '}{d.partner}</h3>
        <b>{terms(d)}</b>
        {d.note&&<blockquote>{d.note}</blockquote>}
        {active&&<>
          <p>{ours?'Votre proposition':'Proposition de l’autre Maison'} · {signed?'Vous avez signé. Votre part est réservée.':other?'Le partenaire a signé. Votre signature réglera la vente.':'En attente des deux signatures.'}</p>
          {!selling&&!starts.has(d.fief)&&<p className="notice">Aucun départ local possible pour votre Maison depuis ce dépôt.</p>}
          {!signed&&(desk.manage&&(!selling||desk.trade)&&places.has(d.fief)?
            <Form action={action} back={back} values={{...ref,operation:'signer'}}>
              <label className="check"><input type="checkbox" name="confirmer" value="oui" required/> Je confirme la version {d.version} et la remise au dépôt, sans transport.</label>
              <Btn>{other?'Signer et régler la vente':selling?'Signer et réserver le lot':'Signer et réserver les crédits'}</Btn>
            </Form>:<p>{selling?'La vente exige un mandataire d’intendance avec Négoce.':'La signature exige les droits d’intendance.'}</p>)}
          {!ours&&(!signed||desk.manage)&&<details className="record"><summary>Faire une contre-proposition</summary>
            <Form action={action} back={back} values={{...ref,operation:'contrer'}}>
              <Conditions depots={depots} deal={d}/>
              <p>Cette version remplacera la précédente et libérera sa réserve.</p>
              <Btn>Transmettre la contre-proposition</Btn>
            </Form>
          </details>}
          {(!signed||desk.manage)&&<Form action={action} back={back} values={{...ref,operation:'clore'}}>
            <Btn quiet>{ours?'Retirer la proposition':'Refuser la proposition'}</Btn>
          </Form>}
        </>}
        <details><summary>Historique des échanges</summary>{d.history.map(({event,record:r},i)=>
          <p key={i}>V{r.version} · {event} · {r.proposer===desk.house?'Votre offre':'Offre partenaire'} · {terms(r)}{r.note&&<> · {r.note}</>}</p>)}</details>
      </article>
    })}
  </section>
}
