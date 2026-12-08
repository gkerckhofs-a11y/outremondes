import { publicWorlds } from '../lib/atlas'
import { names,resources,type Resource } from '../lib/economy-rules'
import { individualModule } from '../lib/individual-modules'
import { listPossessions,listTradeablePossessionModels } from '../lib/possessions'
import { randomUUID } from 'node:crypto'
import { auraSaleContacts, auraSalesEnabled, ownAuraSales } from '../lib/aura-sales'
import { pool } from '../lib/db'
import { Decision } from './professional-common'
import { Btn, Form, Panel, Select, type R } from './shared'

const states:Record<string,string> = {
  offered:'En attente', accepted:'Acceptée', refused:'Refusée', cancelled:'Retirée', expired:'Expirée',
}

export async function AuraSalesDesk({person,cycle,points}: {
  person:{id:string;house:string;account:string}; cycle?:R; points:number;
}) {
  const db=pool()
  if (!await auraSalesEnabled(db)) return null
  const sales=await ownAuraSales(db,person.id)
  const contacts=cycle?.trading && points>0 ? await auraSaleContacts(db,person) : []
  if (!sales.length && !contacts.length) return null
  const possessions=Boolean(await individualModule(db,'possessions'))
  const models=possessions && contacts.length ? await listTradeablePossessionModels(db) : []
  const worlds=contacts.length ? await publicWorlds(db) : []
  const hands=possessions && sales.some(s=>s.asset==='objet' && s.buyer===person.id && s.state==='offered')
    ? await listPossessions(db,person.id) : []
  return <Panel title="Échanges privés d’Aura">
    {contacts.length>0 && <details className="record"><summary>Proposer un échange d’Aura</summary>
      <Form action="aura-vente" back="/jeu/patrimoine" values={{id:randomUUID(),operation:'proposer',cycle:cycle!.number}}>
        <Select name="destinataire" label="Acheteur proposé" items={contacts.map(c=>[c.id,c.name])} required/>
        <label>Points d’Aura proposés<input name="points" type="number" min={1} max={Math.min(points,1_000_000)} required/></label>
        <Select name="ressource" label="Contrepartie" items={[...resources.map(asset=>[asset,names[asset]] as [string,string]),
          ...(models.length ? [['objet','Objet personnel'] as [string,string]] : [])]} empty={null}/>
        <label>Quantité demandée<input name="prix" type="number" min={1} max={1_000_000} required/></label>
        <Select name="depot" label="Dépôt demandé pour les ressources" items={worlds.map(w=>[w.id,w.name])} empty="Sans dépôt"/>
        {models.length>0&&<Select name="modèle" label="Modèle demandé pour un objet" items={models.map(m=>[m.id,m.name])}/>}
        <Decision name="accord" label="Je réserve ces points jusqu’à la décision sur l’offre ou au gel du cycle."/>
        <Btn>Proposer l’échange</Btn>
      </Form>
    </details>}
    {sales.map(sale=>{
      const seller=sale.seller===person.id
      const offeredItems=hands.filter(item=>item.canTransfer && item.model===sale.wanted_model && item.available>=sale.price)
      const canAccept=cycle?.trading && cycle.number===sale.cycle &&
        (sale.asset!=='objet' || offeredItems.length>0)
      return <details className="record" key={sale.id}>
        <summary>{seller ? 'Offre envoyée à ' : 'Offre reçue de '}{sale.counterpart} · {states[sale.state]}</summary>
        <p>{sale.points} points d’Aura contre {sale.price} {sale.wanted_name || names[sale.asset as Resource]}
          {sale.depot_name ? ' · dépôt de '+sale.depot_name : ''} · cycle {sale.cycle}</p>
        {sale.state==='offered' && (seller ? ['retirer'] : [
          ...(canAccept ? ['accepter'] : []),'refuser',
        ]).map(operation=><Form key={operation} action="aura-vente" back="/jeu/patrimoine" values={{id:sale.id,operation}}>
          {operation==='accepter' && sale.asset==='objet' &&
            <Select name="objet" label="Objet remis" items={offeredItems.map(item=>[item.id,item.name])} required/>}
          <Decision name="accord" label={operation==='accepter' ? 'Je remets la contrepartie affichée.' :
            operation==='retirer' ? 'Je retire mon offre.' : 'Je refuse cette offre.'}/>
          <Btn>{operation==='accepter' ? 'Accepter et payer' : operation==='retirer' ? 'Retirer' : 'Refuser'}</Btn>
        </Form>)}
      </details>
    })}
  </Panel>
}
