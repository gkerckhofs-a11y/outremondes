import { nextFiscalForecast } from '../lib/fiscal-forecast'
import { pool, type Actor } from '../lib/db'
import { Panel } from './shared'

export async function FiscalForecast({a}:{a:Actor}) {
  const view=await nextFiscalForecast(pool(),a)
  if (!view) return null
  return <section id="prevision-fiscale"><Panel title={'Prévision du cycle '+view.cycle}>
    <p>{view.enabled ? 'D’après les titres, le contrôle des fiefs et les actes actuellement reconnus.' :
      'Aucun impôt féodal ne sera prélevé à l’ouverture du prochain cycle.'}</p>
    <ul className="eco-list"><li><span>Impôt féodal à recevoir</span><strong>{view.receivable} C</strong></li>
      <li><span>Impôt féodal à verser</span><strong>{view.payable} C</strong></li></ul>
    {!view.pacts.length && <p>Aucun droit fiscal direct reconnu pour votre Maison.</p>}
    {view.pacts.map(p=><details className="record" key={p.vassal}><summary>{p.vassalName} → {p.liegeName} · {p.total} C prévus</summary>
      <p>{p.basis}</p><p>Forfait annoncé · {p.rate} C par fief{p.exempt?' · exonération en vigueur':''}. Plafond du pacte · {p.ceiling} C.</p>
      {p.fiefs.length ? <ul className="eco-list">{p.fiefs.map(f=><li key={f.id}><span>{f.name}<small>{f.gross} C bruts − {f.admin} C d’administration − {f.imperial} C impériaux = {f.net} C imposables</small>
        <small>{f.retained} C conservés par la Maison vassale</small></span><strong>{f.levy} C féodaux</strong></li>)}</ul> : <p>Aucun fief imposable à ce jour.</p>}
      {p.liege===view.house && <p>Avec un forfait nul · 0 C. Avec le forfait maximal de {p.ceiling} C, si la perception est activée et l’exonération levée · {p.atCeiling} C.</p>}
    </details>)}
  </Panel></section>
}
