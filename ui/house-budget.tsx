import { Panel } from './shared'

export type CashFlow = { label: string; receipts: number; charges: number }
export function HouseBudget({ current, following, available, reserved, planned, closeEstimate, followingEstimate, incompleteness }: {
  current?: { cycle:number; rows:CashFlow[] }
  following?: { cycle:number; rows:CashFlow[] }
  available?:number; reserved?:number; planned?:number; closeEstimate?:number; followingEstimate?:number; incompleteness:string[]
}) {
  const columns = [current,following].map(period=>{
    if(!period)return null
    const receipts=period.rows.reduce((total,row)=>total+row.receipts,0)
    const charges=period.rows.reduce((total,row)=>total+row.charges,0)
    return {...period,receipts,charges,net:receipts-charges}
  })
  const scale=Math.max(1,...columns.flatMap(col=>col?[col.receipts,col.charges]:[]))
  const labels=['Cycle en cours','Cycle suivant']
  const money=(value?:number)=>value===undefined?'Indisponible':value+' C'
  const signed=(value?:number)=>value===undefined?'Indisponible':(value>0?'+':'')+money(value)
  return <Panel title="Budget de la Maison">
    <dl className="house-budget-kpis">
      <div><dt>Trésorerie mobilisable</dt><dd>{money(available)}</dd></div>
      <div><dt>Recettes comptabilisées</dt><dd>{money(columns[0]?.receipts)}</dd></div>
      <div><dt>Charges comptabilisées</dt><dd>{money(columns[0]?.charges)}</dd></div>
      <div><dt>Solde réalisé</dt><dd>{signed(columns[0]?.net)}</dd></div>
    </dl>
    <p>Trésorerie totale {money(available===undefined||reserved===undefined?undefined:available+reserved)} · Réservé {money(reserved)}</p>
    <div className="house-budget-chart" aria-hidden="true">
      {columns.map((col,i)=><div key={i}><strong>{labels[i]}</strong>
        {col && (['receipts','charges'] as const).map((metric,j)=><div key={metric} className="house-budget-row">
          <span>{j===0?'Recettes':'Charges'} · {money(col[metric])}</span>
          <div className="house-budget-track"><div data-forecast={i===1} data-charge={j===1} style={{width:(100*col[metric]/scale)+'%'}}/></div>
        </div>)}
      </div>)}
    </div>
    <table className="house-budget-table">
      <caption>Flux en crédits par cycle</caption>
      <thead><tr><th scope="col">Montant</th>{columns.map((col,i)=><th scope="col" key={i}>{labels[i]}{col && ' · '+col.cycle}</th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">Recettes</th>{columns.map((c,i)=><td key={i}>{money(c?.receipts)}</td>)}</tr>
        <tr><th scope="row">Charges</th>{columns.map((c,i)=><td key={i}>{money(c?.charges)}</td>)}</tr>
        <tr><th scope="row">Net</th>{columns.map((c,i)=><td key={i}>{signed(c?.net)}</td>)}</tr>
        <tr><th scope="row">Trésorerie de clôture estimée</th><td>{signed(closeEstimate)}</td><td>{signed(followingEstimate)}</td></tr>
        <tr><th scope="row">Projets à financer</th><td>{money(planned)}</td><td>Indisponible</td></tr>
      </tbody>
    </table>
    {columns.map((col,i)=>col && <details className="record" key={i}><summary>{i===0?'Écritures par catégorie':'Hypothèses chiffrées'} · {labels[i]}</summary>
      <ul>{col.rows.map(r=><li key={r.label}>{i===0?<a href={'/jeu/ma-maison?onglet=intendance&cycle='+col.cycle+'&nature='+encodeURIComponent(r.label)+'#historique'}>{r.label}</a>:r.label} · {money(r.receipts)} de recettes · {money(r.charges)} de charges</li>)}</ul>
    </details>)}
    {!!incompleteness.length && <ul>{incompleteness.map(reason=><li key={reason}>{reason}</li>)}</ul>}
  </Panel>
}
