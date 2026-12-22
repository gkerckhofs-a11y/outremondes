import {DeliveryFields} from './delivery-fields'
import {freightPlans} from '../lib/course-rules'
import {randomUUID} from 'node:crypto'
import type {privateDesk} from '../lib/private-deals'
import {materials,names} from '../lib/economy-rules'
import {Btn,Form,Select} from './shared'
import {Sale} from './galactic-market'

type Desk=NonNullable<Awaited<ReturnType<typeof privateDesk>>>
type Deal=Desk['deals'][number]
type Sites={id:string;holder:string;reachable:string[]}[]
type Depot={id:string;name:string;system:string}
const back='/jeu/comptoirs#contrats',action='contrat-maisons'

function Conditions({depots,deal,risk,desk,sites}:{desk:Desk;sites:Sites;depots:Depot[];risk:boolean;deal?:Deal}){
  return <>
    <Select name="matière" label="Matière du contrat" required value={deal?.resource} items={materials.map(k=>[k,names[k]])}/>
    <DeliveryFields sites={sites} house={desk.house} parties={deal?{seller:deal.seller,buyer:deal.buyer}:undefined} partners={deal?[]:desk.partners.map(h=>({id:h.id,name:h.name}))} risk={risk} depots={depots.map(({id,name,system})=>({id,name,system}))} origin={deal?.fief} initial={deal?.shipping}/>
    <Select name="cycles" label="Durée du contrat" empty={null} required value={String(deal?.plan?.cycles??1)}
      items={Array.from({length:12},(_,i):[string,string]=>[String(i+1),i? (i+1)+' cycles · un lot par cycle':'Un seul lot'])}/>
    <small>Quantité, prix et fret s’appliquent à chaque lot.</small>
    <Sale max={2147483647} proposed={{quantity:deal?.quantity,price:deal?.price}}/>
    <label>Message privé (facultatif)<textarea name="note" maxLength={800} rows={3} defaultValue={deal?.note}/></label>
    <small>Le message est destiné au jeu de rôle. Les champs du formulaire déterminent la transaction.</small>
  </>
}

function Schedule({d,desk,cycle}:{d:Deal;desk:Desk;cycle?:number}){
  if(!d.plan)return null
  const {cycles,seller_stop,buyer_stop}=d.plan
  const ours=d.seller===desk.house?seller_stop:buyer_stop
  const remaining=d.dues?.some(x=>['prévue','en attente'].includes(x.state))
  const ref={id:d.id,cycle:cycle??0,version:d.version,confirmer:'oui'}
  return <section className="gx-schedule" id={'accord-'+d.id}>
    <strong>Cycles {d.cycle} à {d.cycle+cycles-1} · {cycles} lots de {d.quantity} u.</strong>
    <p>Total prévu · {cycles*d.quantity} u. pour {cycles*d.price} C{d.shipping&&' + '+cycles*d.shipping.fee+' C de fret'}</p>
    {d.dues&&<ol>{d.dues.map(x=><li key={x.cycle}>
      <b>Cycle {x.cycle}</b><span>{x.status==='exécuté'?'Remise au dépôt':x.status==='transport'?'Convoi réservé':x.status??x.state}
      {x.received!=null&&<> · {x.received} u. reçues · {x.paid} C versés</>}
      {x.reason&&x.state!=='annulée'&&<small>{x.reason}</small>}</span>
      {desk.manage&&cycle===x.cycle&&x.state==='en attente'&&<Form action={action} back={back} values={{...ref,operation:'relancer'}}><Btn>Relancer cette échéance</Btn></Form>}
    </li>)}</ol>}
    {remaining&&<>
      {ours&&<p>Votre demande de résiliation attend l’accord de l’autre Maison.</p>}
      {!ours&&(seller_stop||buyer_stop)&&<p>L’autre Maison souhaite mettre fin au contrat.</p>}
      {desk.manage&&cycle&&<details><summary>Résiliation à l’amiable</summary>
        <p>Les échéances continuent jusqu’à l’accord des deux Maisons. Les lots déjà engagés sont conservés.</p>
        <Form action={action} back={back} values={{...ref,operation:ours?'maintenir':'résilier'}}>
          <Btn quiet>{ours?'Retirer ma demande':seller_stop||buyer_stop?'Accepter la résiliation':'Demander la résiliation'}</Btn>
        </Form>
      </details>}
    </>}
  </section>
}

export function PrivateDeals({desk,depots,starts,cycle,risk,sites}:{sites:Sites;desk:Desk;risk:boolean;depots:Depot[];starts:Set<string>;cycle?:number}){
  const places=new Map(depots.map(w=>[w.id,w.name]))
  const terms=(d:Pick<Deal,'resource'|'quantity'|'price'|'fief'>)=>
    names[d.resource]+' · '+d.quantity+' u. · '+d.price+' C le lot · '+(places.get(d.fief)??'Dépôt indisponible')
  return <section className="panel" id="contrats">
    <h2>Contrats privés entre Maisons</h2>
    <p>Les négociants et les responsables de l’intendance des deux Maisons peuvent consulter et discuter les conditions. Les prix restent hors de la cote publique.</p>
    <details className="record"><summary>Comment engager ma Maison ?</summary>
      <p>Pour un approvisionnement de 2 à 12 cycles, seul le premier lot est engagé à la signature. À chaque ouverture, la Bourse tente de régler le lot suivant ou de réserver son convoi. Chaque départ reste à ordonner.</p>
      <p>En cas de blocage, corrigez le problème et relancez avant le gel. Au gel, un convoi précédent encore en attente suspend l’échéance. Sinon, elle est manquée. Aucun rattrapage ni pénalité automatique.</p>
      <p>La proposition ne bloque rien. La première signature réserve la part du signataire, fret compris. La seconde règle la vente au dépôt ou réserve le convoi, le prix et le fret. En cas de livraison, la Maison organisatrice doit donner l’ordre de départ. Pour vendre, le signataire doit aussi posséder Négoce.</p>
      <p>Une contre-proposition annule la signature et libère la réserve. La Maison organisatrice engage ses patrouilles et s’expose aux corsaires qui la ciblent. Le refus, le retrait ou la fin du cycle libèrent les offres en négociation. Un convoi signé reste réservé jusqu’à la livraison ou au rappel. Après le premier cycle, les deux Maisons peuvent le rappeler avant son départ.</p>
    </details>
    {cycle&&desk.partners.length>0&&<details className="record"><summary>Proposer un contrat privé</summary>
      <Form action={action} back={back} values={{id:randomUUID(),operation:'proposer',cycle}}>
        <Conditions desk={desk} sites={sites} risk={risk} depots={depots}/>
        <Btn>Transmettre la proposition</Btn>
      </Form>
    </details>}
    {!desk.deals.length&&<p>Aucun contrat privé pour votre Maison.</p>}
    {desk.deals.map(d=>{
      const selling=d.seller===desk.house,ours=d.proposer===desk.house
      const signed=selling?d.seller_signature:d.buyer_signature,other=selling?d.buyer_signature:d.seller_signature
      const t=d.shipping,organizer=t?.organizer===(selling?'vendeur':'acheteur')
      const active=cycle===d.cycle&&d.state==='discussion'
      const ref={id:d.id,cycle:d.cycle,version:d.version}
      return <article id={'vente-'+d.id} className="gx-deal" key={d.id}>
        <small>Cycle {d.cycle} · Version {d.version} · {d.dues?'Approvisionnement':d.state==='discussion'?(active?'En négociation':'Cycle clos'):d.state==='livré'&&t?.received===0?'Cargaison perdue':d.state}</small>
        <h3>{selling?'Vente à ':'Achat auprès de '}{d.partner}</h3>
        <b>{terms(d)}</b>
        {d.series&&<p><a href={'#accord-'+d.series}>Voir l’échéancier du contrat</a></p>}
        <Schedule d={d} desk={desk} cycle={cycle}/>
        {t&&<div className="gx-transport">
          <strong>Livraison à {places.get(t.destination)??'un dépôt indisponible'} · {t.fee} C de fret</strong>
          <p>Organisation · {t.organizer} · Fret · {t.payer} · Pertes · {t.risk}</p>
          <p>{t.departure===t.arrival?'Trajet local':'Porte directe · visa des Passeurs'}{t.protection!==null&&' · '+freightPlans[t.protection].name}</p>
          <p>{t.risk==='vendeur'?'Prix au prorata des unités reçues, arrondi au crédit inférieur.':'Prix intégral après départ, même en cas de perte.'}</p>
          {d.state==='transport'&&<>
            <p>{t.status==='affrété'?'En attente de l’ordre de départ.':t.visa?'Visa réservé pour ce cycle.':t.waiting??(t.departure!==t.arrival?'Visa des Passeurs requis.':'Départ prévu à la clôture.')}</p>
            {cycle&&desk.manage&&organizer&&t.status==='affrété'&&
              <Form action={action} back={back} values={{...ref,cycle,operation:'expédier'}}><Btn>Donner l’ordre de départ</Btn></Form>}
            {cycle&&desk.manage&&(organizer||cycle>d.cycle)&&<details><summary>Rappeler le convoi</summary>
              <p>La vente sera annulée. Les marchandises, le prix, le fret et la Nacre réservée seront restitués.</p>
              <Form action={action} back={back} values={{...ref,cycle,operation:'rappeler'}}><Btn quiet>Confirmer le rappel</Btn></Form>
            </details>}
          </>}
          {d.state==='livré'&&<p>Reçu · {t.received} / {d.quantity} u. · Versé au vendeur · {t.paid} C · Rendu à l’acheteur · {d.price-(t.paid??0)} C</p>}
          {d.state==='rappelé'&&<p>Convoi rappelé avant départ. Avoirs restitués.</p>}
          {t.raid_report&&<p>{t.raid_report}</p>}
        </div>}
        {d.note&&<blockquote>{d.note}</blockquote>}
        {active&&<>
          <p>{ours?'Votre proposition':'Proposition de l’autre Maison'} · {signed?'Vous avez signé. Votre part est réservée.':other?'Le partenaire a signé. Votre signature engagera les deux Maisons.':'En attente des deux signatures.'}</p>
          {!t&&!selling&&!starts.has(d.fief)&&<p className="notice">Aucun départ local possible pour votre Maison depuis ce dépôt.</p>}
          {!signed&&(desk.manage&&(!selling||desk.trade)&&places.has(d.fief)?
            <Form action={action} back={back} values={{...ref,operation:'signer'}}>
              <label className="check"><input type="checkbox" name="confirmer" value="oui" required/> Je confirme la version {d.version} et {t?'les conditions de livraison.':'la remise au dépôt, sans transport.'}{d.plan&&<> J’autorise un lot par cycle pendant {d.plan.cycles} cycles.</>}</label>
              <Btn>{other?(t?'Signer et affréter le convoi':'Signer et régler la vente'):selling?'Signer et réserver le lot':'Signer et réserver les crédits'}</Btn>
            </Form>:<p>{selling?'La vente exige un mandataire d’intendance avec Négoce.':'La signature exige les droits d’intendance.'}</p>)}
          {!ours&&(!signed||desk.manage)&&<details className="record"><summary>Faire une contre-proposition</summary>
            <Form action={action} back={back} values={{...ref,operation:'contrer'}}>
              <Conditions desk={desk} sites={sites} risk={risk} depots={depots} deal={d}/>
              <p>Cette version remplacera la précédente et libérera sa réserve.</p>
              <Btn>Transmettre la contre-proposition</Btn>
            </Form>
          </details>}
          {(!signed||desk.manage)&&<Form action={action} back={back} values={{...ref,operation:'clore'}}>
            <Btn quiet>{ours?'Retirer la proposition':'Refuser la proposition'}</Btn>
          </Form>}
        </>}
        {!d.series&&<details><summary>Historique des échanges</summary>{d.history.map(({event,record:r},i)=>
          <p key={i}>V{r.version} · {event} · {r.proposer===desk.house?'Votre offre':'Offre partenaire'} · {terms(r)}{r.plan&&<> · {r.plan.cycles} cycles</>}{r.shipping&&<> · Livraison à {places.get(r.shipping.destination)??'un dépôt indisponible'} · {r.shipping.fee} C · Organisation {r.shipping.organizer} · Fret {r.shipping.payer} · Pertes {r.shipping.risk}</>}{r.note&&<> · {r.note}</>}</p>)}</details>}
      </article>
    })}
  </section>
}
