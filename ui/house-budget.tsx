import { Panel } from './shared'
import { names } from '../lib/economy-rules'
import type { houseBudgetForecast } from '../lib/house-budget-forecast'

type Forecast = NonNullable<
  Awaited<ReturnType<typeof houseBudgetForecast>>
>['forecast']
const money = (value: number) => value + ' C'
const sign = (value: number) => (value > 0 ? '+' : '') + money(value)
const states = ['réalisé', 'ferme', 'conditionnel'] as const
const labels = {
  réalisé: 'Réalisé',
  ferme: 'Engagé ou prévu',
  conditionnel: 'Conditionnel',
  brouillon: 'Brouillon',
}
export function HouseBudget({
  forecast,
  showDrafts = false, treasury = false,
}: {
  forecast?: Forecast
  showDrafts?: boolean; treasury?: boolean
}) {
  if (!forecast)
    return (
      <Panel title="Budget de la Maison">
        <table className="house-budget-table">
          <caption>Flux en crédits par cycle</caption>
          <tbody>
            <tr>
              <th>Prévision</th>
              <td>Aucun cycle disponible.</td>
            </tr>
          </tbody>
        </table>
      </Panel>
    )
  const {
    current,
    next,
    start,
    reserved,
    available,
    closing,
    following,
    uncovered,
    lines,
  } = forecast
  const periods = [current, next]
  const scale = Math.max(
    1,
    ...periods.flatMap((p) =>
      (['recette', 'charge'] as const).map((s) =>
        states.reduce((total, x) => total + p.groups[x][s], 0),
      ),
    ),
  )
  return (
    <Panel title="Budget de la Maison">
      <dl className="house-budget-kpis">
        <div>
          <dt>Trésorerie comptable</dt>
          <dd>{money(start)}</dd>
        </div>
        <div>
          <dt>Fonds réservés</dt>
          <dd>{money(reserved)}</dd>
        </div>
        <div>
          <dt>Trésorerie mobilisable</dt>
          <dd>{money(available)}</dd>
        </div>
        <div><dt>Clôture estimée hors conditions</dt><dd>{money(closing)}</dd></div>
        <div><dt>Cycle suivant estimé hors conditions</dt><dd>{money(following)}</dd></div>
      </dl>
      {(closing < 0 || following < 0) && (
        <p role="status">Les prévisions indiquent un risque de déficit.</p>
      )}
      <div className="house-budget-chart" aria-hidden="true">
        {periods.map((p, i) => (
          <div key={p.cycle}>
            <strong>
              {i === 0 ? 'Cycle en cours' : 'Cycle suivant'} · {p.cycle}
            </strong>
            {(['recette', 'charge'] as const).map((side) => (
              <div key={side} className="house-budget-row">
                <span>{side === 'recette' ? 'Recettes' : 'Charges'}</span>
                <div className="house-budget-track">
                  {states.map((state) => (
                    <div
                      key={state}
                      data-budget-state={state}
                      data-charge={side === 'charge'}
                      style={{
                        width: (100 * p.groups[state][side]) / scale + '%',
                      }}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <p>
        Légende · Réalisé en aplat · Engagé ou prévu en hachures · Conditionnel
        en pointillés.
      </p>
      <details className="record house-budget-details"><summary>Comparer les flux des deux cycles</summary><div className="palace-table-scroll" tabIndex={0} role="region" aria-label="Flux budgétaires par cycle"><table className="house-budget-table">
        <caption>Flux en crédits par cycle</caption>
        <thead>
          <tr>
            <th scope="col">Montant</th>
            {periods.map((p) => (
              <th key={p.cycle} scope="col">
                Cycle {p.cycle}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {states.map((s) => (
            <tr key={s}>
              <th scope="row">{labels[s]}</th>
              {periods.map((p) => (
                <td key={p.cycle}>
                  +{money(p.groups[s].recette)} / −{money(p.groups[s].charge)}
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <th scope="row">Solde du cycle hors opérations conditionnelles</th>
            {periods.map((p) => (
              <td key={p.cycle}>
                {sign(
                  p.groups.réalisé.recette - p.groups.réalisé.charge + p.firm,
                )}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">Clôture estimée hors opérations conditionnelles</th>
            <td>{money(closing)}</td>
            <td>{money(following)}</td>
          </tr>
          <tr>
            <th scope="row">
              Clôture avec toutes les opérations conditionnelles chiffrées
            </th>
            <td>{money(closing + current.risk)}</td>
            <td>{money(following + current.risk + next.risk)}</td>
          </tr>
        </tbody>
      </table></div></details>
      <form method="get" action="/jeu/ma-maison" className="player-local">
        {treasury&&<input type="hidden" name="salon" value="tresorerie"/>}<input type="hidden" name="onglet" value="intendance" />
        <label>
          <input
            type="checkbox"
            name="brouillons"
            value="oui"
            defaultChecked={showDrafts}
          />{' '}
          Estimer séparément l’effet de mes brouillons
        </label>
        <button className="btn quiet">Calculer</button>
      </form>
      {showDrafts && (
        <p>
          Effet des brouillons sur le cycle en cours · {sign(current.draft)}.
          Le budget de référence reste inchangé.
        </p>
      )}
      {periods.map((p) => (
        <details key={p.cycle} className="record">
          <summary>Détail des engagements · cycle {p.cycle}</summary>
          {(['C', 'V', 'A', 'N'] as const).map((asset) => {
            const entries = lines.filter(
              (l) => l.cycle === p.cycle && l.asset === asset,
            )
            return (
              entries.length > 0 && (
                <section key={asset}>
                  <h3>{names[asset]} · {asset}</h3>
                  <ul>
                    {entries.map((l) => (
                      <li key={l.id}>
                        {l.href ? (
                          <a href={l.href}>{l.category}</a>
                        ) : (
                          l.category
                        )}{' '}
                        · {labels[l.status]} · {l.side === 'charge' ? '−' : '+'}
                        {l.amount === null
                          ? 'Montant indéterminé'
                          : l.amount + ' ' + asset}
                        {l.remaining === 0 &&
                          l.status !== 'réalisé' &&
                          ' · Trésorerie déjà débitée ou aucun nouveau débit collectif.'}
                        {l.note && ' ' + l.note}
                      </li>
                    ))}
                  </ul>
                </section>
              )
            )
          })}
        </details>
      ))}
      <details className="record">
        <summary>Hypothèses et postes à vérifier</summary>
        <ul>
          {uncovered.map((u) => (
            <li key={u}>{u}</li>
          ))}
        </ul>
      </details>
    </Panel>
  )
}
