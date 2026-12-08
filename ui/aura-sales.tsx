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
  return <Panel title="Échanges privés d’Aura">
    {contacts.length>0 && <details className="record"><summary>Proposer une vente d’Aura</summary>
      <Form action="aura-vente" back="/jeu/patrimoine" values={{id:randomUUID(),operation:'proposer',cycle:cycle!.number}}>
        <Select name="destinataire" label="Acheteur proposé" items={contacts.map(c=>[c.id,c.name])} required/>
        <label>Points d’Aura proposés<input name="points" type="number" min={1} max={Math.min(points,1_000_000)} required/></label>
        <label>Prix total en crédits de jeu<input name="prix" type="number" min={1} max={1_000_000} required/></label>
        <Decision name="accord" label="Je réserve ces points jusqu’à la décision sur l’offre ou au gel du cycle."/>
        <Btn>Proposer la vente</Btn>
      </Form>
    </details>}
    {sales.map(sale=>{
      const seller=sale.seller===person.id
      return <details className="record" key={sale.id}>
        <summary>{seller ? 'Offre envoyée à ' : 'Offre reçue de '}{sale.counterpart} · {states[sale.state]}</summary>
        <p>{sale.points} points d’Aura contre {sale.price} crédits de jeu · cycle {sale.cycle}</p>
        {sale.state==='offered' && (seller ? ['retirer'] : [
          ...(cycle?.trading && cycle.number===sale.cycle ? ['accepter'] : []),'refuser',
        ]).map(operation=><Form key={operation} action="aura-vente" back="/jeu/patrimoine" values={{id:sale.id,operation}}>
          <Decision name="accord" label={operation==='accepter' ? 'Je paie le prix affiché en crédits de jeu.' :
            operation==='retirer' ? 'Je retire mon offre.' : 'Je refuse cette offre.'}/>
          <Btn>{operation==='accepter' ? 'Accepter et payer' : operation==='retirer' ? 'Retirer' : 'Refuser'}</Btn>
        </Form>)}
      </details>
    })}
  </Panel>
}
