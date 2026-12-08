import { pool, rows } from '../lib/db'
import { holdings, personalAccount } from '../lib/economy-ledger'
import { names, resources, type Resource } from '../lib/economy-rules'
import { bishopDioceses } from '../lib/souffle-synods'
import { souffleAccount, treasuriesForBishop } from '../lib/souffle-treasuries'
import { Act, Decision, type Desk, type Options } from './professional-common'
import { Panel, Select, type R } from './shared'

const assetNames: Options = resources.map(asset=>[asset,names[asset]])

function deposits(holdings: R[]): Options {
  return [...new Map(holdings.filter(row=>row.fief).map(row=>[row.fief,row.name])).entries()] as Options
}

export function BudgetTerms({ order }: {order: R}) {
  return <p>Mandat de dépense · {order.units} {names[order.asset as Resource]} pour {order.recipient_name}
    {order.depot_name ? ' · dépôt de '+order.depot_name : ''}{order.executed_operation ? ' · exécuté' : ''}</p>
}

export async function SynodBudgetFields({p}: {p:Desk['p']}) {
  const db=pool(), treasuries=await treasuriesForBishop(db,p.id)
  if (!treasuries.length) return null
  const recipients = await rows(db,`SELECT p.id,p.name FROM pro_players p WHERE p.id<>$1 AND (p.published OR p.house=$2)
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$3 AND b.contact=p.account) OR (b.contact=$3 AND b.owner=p.account))
    ORDER BY p.name,p.id`,[p.id,p.house,p.account])
  if (!recipients.length) return null
  const reserves=(await Promise.all(treasuries.map(t=>holdings(db,souffleAccount(t.id))))).flat()
  return <fieldset><legend>Mandat de dépense proposé (facultatif)</legend>
    <Select name="trésor" label="Trésor du diocèse" items={treasuries.map(t=>[t.id,t.diocese])} empty="Sans mandat de dépense"/>
    <Select name="bénéficiaire" label="Bénéficiaire" items={recipients.map(r=>[r.id,r.name])}/>
    <Select name="ressource" label="Ressource à verser" items={assetNames}/>
    <label>Quantité<input name="quantite" type="number" min={1} max={1000000}/></label>
    <Select name="depot" label="Dépôt des biens (vide pour les crédits)" items={deposits(reserves)}/>
  </fieldset>
}

export async function SouffleTreasuryDesk({p,cycle}:{p:Desk['p'];cycle:Desk['cycle']}) {
  const db=pool()
  const all=await rows(db,'SELECT id,diocese FROM souffle_treasuries_v51 ORDER BY diocese,id')
  const own=p.profession==='DESSERVANT' ? await treasuriesForBishop(db,p.id) : []
  const seats=p.profession==='DESSERVANT' ? await bishopDioceses(db,p.id) : []
  const unopened=seats.filter(s=>!own.some(t=>t.diocese.toLowerCase()===s.place.toLowerCase()))
  if (!all.length && !unopened.length) return null
  const personal=cycle?.trading && all.length ? await holdings(db,personalAccount(p.id)) : []
  const assets=assetNames.filter(([asset])=>personal.some(h=>h.resource===asset && Number(h.available)>0))
  return <Panel title="Trésors diocésains">
    {unopened.length>0 && <Act view="souffle" op="souffle-ouvrir-trésor" label="Ouvrir le trésor du diocèse">
      <Select name="diocèse" label="Diocèse" items={unopened.map(s=>[s.id,s.place])} required/>
    </Act>}
    {await Promise.all(own.map(async t=>{
      const reserve=await holdings(db,souffleAccount(t.id))
      return <details className="record" key={t.id}><summary>Solde du trésor · {t.diocese}</summary>
        {reserve.length ? <ul>{reserve.map(row=><li key={row.resource+':'+(row.fief??'')}>
          {row.available} {names[row.resource as Resource]} disponibles{row.name?' · '+row.name:''}
        </li>)}</ul> : <p>Aucun crédit ni bien en dépôt.</p>}
      </details>
    }))}
    {cycle?.trading && assets.length>0 && <details className="record"><summary>Faire un don volontaire</summary>
      <Act view="souffle" op="souffle-don-diocèse" values={{cycle:cycle.number}} label="Verser mon don">
        <Select name="trésor" label="Diocèse bénéficiaire" items={all.map(t=>[t.id,t.diocese])} required/>
        <Select name="ressource" label="Ressource offerte" items={assets} required/>
        <label>Quantité<input name="quantite" type="number" min={1} max={1000000} required/></label>
        <Select name="depot" label="Dépôt des biens (vide pour les crédits)" items={deposits(personal)}/>
        <Decision name="accord" label="Je verse cette contribution depuis mes avoirs personnels."/>
      </Act>
    </details>}
  </Panel>
}
