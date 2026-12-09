import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { allowed, pool, type Actor } from '../lib/db'
import { oracleGeminiConfig } from '../lib/oracle-gemini'
import { oracleBudgetOverview, oracleBudgetPath, oracleSimulationCases } from '../lib/oracle-budget'
import { oracleManifest } from '../lib/oracle-manifest'
import { oracleEnabled } from '../lib/oracle-recipe'
import { Btn, Form, Input, Page, Panel, Select } from './shared'

const euros = new Intl.NumberFormat('fr-BE',{style:'currency',currency:'EUR',minimumFractionDigits:2,maximumFractionDigits:6})
const amount = (micros: number) => euros.format(micros/1_000_000)
const time = (date: Date) => new Date(date).toLocaleString('fr-BE',{timeZone:'Europe/Brussels',dateStyle:'short',timeStyle:'short'})
const modes: [string,string][] = [['désactivée','Consultations documentaires'],['recette','Simulations ouvertes'],['active','Assistance Gemini ouverte'],['suspendue','Consultations suspendues']]
const scenarios: [string,string][] = oracleSimulationCases.map(([key,label])=>[key,label])

export async function OracleBudgetOffice({ a }: {a:Actor}) {
  const db = pool()
  if (!await oracleEnabled(db) || !await allowed(db,a,'régie')) notFound()
  const {policy,usage,gemini,recent,history,cap,remaining,ratio,maximum,projections} = await oracleBudgetOverview(db)
  const manifest = await oracleManifest(db)
  const ready=Boolean(oracleGeminiConfig())
  const alert = [95,80,50].find(threshold=>ratio*100>=threshold)
  const status = modes.find(([mode])=>mode===policy.mode)![1]
  return <Page title="Régie de l’Oracle" kicker="Campagne de recette">
    <p>Les essais simulés et les appels Gemini ont chacun leur registre de consommation.</p>
    <Panel title="État des consultations">
      <p>{policy.mode==='active' && !ready ? 'Consultations documentaires · configuration Gemini indisponible' : status}</p>
      {policy.mode!=='suspendue' && <Form action="régie-oracle" back={oracleBudgetPath} values={{operation:'suspendre'}}>
        <Btn quiet>Suspendre les nouvelles consultations</Btn>
      </Form>}
    </Panel>
    <Panel title={'Budget Gemini · '+gemini.month}>
      <dl>
        <dt>Plafond d’admission après marge</dt><dd>{amount(cap)}</dd>
        <dt>Coût estimé à partir de l’usage reçu</dt><dd>{amount(gemini.spent)}</dd>
        <dt>Réservé pour le mois</dt><dd>{amount(gemini.reserved)}</dd>
        <dt>Appels en cours ou à rapprocher</dt><dd>{gemini.pending}</dd>
      </dl>
      {gemini.uncertain>0 && <p role="status">Une consommation incertaine suspend les nouveaux appels Gemini.</p>}
    </Panel>
    <Panel title={'Budget simulé · '+usage.month}>
      {alert && <p role="status">Seuil de {alert} % du plafond d’admission atteint.</p>}
      <dl>
        <dt>Budget mensuel de référence</dt><dd>{amount(policy.budget_cents*10000)}</dd>
        <dt>Plafond d’admission après marge</dt><dd>{amount(cap)}</dd>
        <dt>Coût simulé rapproché</dt><dd>{amount(usage.spent)}</dd>
        {usage.settled>0 && <><dt>Coût simulé moyen par essai rapproché</dt><dd>{amount(Math.round(usage.spent/usage.settled))}</dd></>}
        <dt>Réservé pour le mois</dt><dd>{amount(usage.reserved)}</dd>
        <dt>Disponible</dt><dd>{amount(remaining)}</dd>
        <dt>Essais du mois</dt><dd>{usage.count} · {usage.errors} en incident</dd>
        <dt>Jetons mesurés en simulation</dt><dd>{usage.input_tokens} en entrée · {usage.output_tokens} en sortie</dd>
        <dt>Essais en cours ou incertains</dt><dd>{usage.pending}</dd>
      </dl>
    </Panel>
    <details className="record">
      <summary>Projections mensuelles</summary>
      <p>Chaque compte utilise son quota entier avec une réponse type de 3 000 jetons en entrée et 500 en sortie. Le plafond peut interrompre les essais avant ce volume.</p>
      <table>
        <thead><tr><th>Comptes</th><th>Essais</th><th>Coût simulé</th><th>Admission</th></tr></thead>
        <tbody>{projections.map(item=><tr key={item.accounts}>
          <td>{item.accounts}</td><td>{item.attempts}</td><td>{amount(item.amount)}</td>
          <td>{item.exceeds ? 'Au-dessus du plafond' : 'Dans le plafond'}</td>
        </tr>)}</tbody>
      </table>
    </details>
    <Panel title="Paramètres des consultations">
      <p>Réservation maximale par essai · {amount(maximum)}. Les lectures documentaires et les versets conservés ne consomment aucun quota de simulation.</p>
      <Form action="régie-oracle" back={oracleBudgetPath} values={{operation:'paramétrer',version:policy.version}}>
        <Select name="mode" label="État" value={policy.mode} items={modes.filter(([value])=>value!=='active' || ready || policy.mode==='active')} required empty={null}/>
        <Input name="budget" label="Budget mensuel en euros (maximum 10 €)" value={(policy.budget_cents/100).toFixed(2)} max={6} required/>
        <Input name="marge" label="Marge de sécurité en pourcentage" type="number" value={String(policy.margin)} required/>
        <Input name="journalier" label="Quota journalier par compte" type="number" value={String(policy.daily_limit)} required/>
        <Input name="mensuel" label="Quota mensuel par compte" type="number" value={String(policy.monthly_limit)} required/>
        <Input name="concurrence" label="Nombre maximal d’essais simultanés" type="number" value={String(policy.concurrency)} required/>
        <Input name="motif" label="Motif du changement" max={500} required/>
        <Btn>Enregistrer les paramètres</Btn>
      </Form>
    </Panel>
    {policy.mode==='recette' && <Panel title="Effectuer un essai à blanc">
      <Form action="régie-oracle" back={oracleBudgetPath} values={{operation:'simuler',id:randomUUID()}}>
        <Select name="scenario" label="Scénario simulé" items={scenarios} required/>
        <Btn>Lancer l’essai</Btn>
      </Form>
    </Panel>}
    <Panel title="Registre des essais">
      {!recent.length && <p>Aucun essai enregistré.</p>}
      {recent.map(entry=><article key={entry.id} className="record">
        <h3>{entry.provider==='gemini' ? 'Gemini' : scenarios.find(([key])=>key===entry.scenario)?.[1]} · {entry.state}</h3>
        <p>{time(entry.requested_at)} · Mois {entry.month} · Politique v{entry.policy}</p>
        <p>Réservation {amount(entry.reserved)} · {entry.actual===null ? 'Coût à rapprocher' : (entry.provider==='gemini' ? 'Coût estimé ' : 'Coût simulé ')+amount(entry.actual)}</p>
        {entry.settlement_note && <p>{entry.settlement_note}</p>}
        {entry.actual===null && entry.provider==='gemini' && <Form action="régie-oracle" back={oracleBudgetPath} values={{operation:'rapprocher-gemini',id:entry.id}}>
          <Input name="entrée" label="Jetons d’entrée facturés" type="number" required/>
          <Input name="sortie" label="Jetons de sortie facturés" type="number" required/>
          <label><input type="checkbox" name="releve" value="oui" required/> Usage vérifié sur le relevé fournisseur</label>
          <Btn>Consigner le rapprochement Gemini</Btn>
        </Form>}
        {entry.actual===null && entry.provider==='simulation' && <Form action="régie-oracle" back={oracleBudgetPath} values={{operation:'rapprocher',id:entry.id}}>
          <Select name="decision" label="Issue du rapprochement" items={['facturée','non-facturée']} required/>
          <Input name="motif" label="Justification du rapprochement simulé" max={500} required/>
          <Btn>Consigner le rapprochement</Btn>
        </Form>}
      </article>)}
    </Panel>
    <Panel title="Sections homologuées pour l’Oracle">
      {!manifest.length && <p>Les consultations s’appuient sur les passages de référence. Les nouvelles sections se sélectionnent lors de la relecture d’une édition publique.</p>}
      <ul>{manifest.map(source=><li key={source.slug+source.heading}>
        <a href={'/regie/editions/'+source.slug}>{source.heading}</a> · édition {source.version}
      </li>)}</ul>
    </Panel>
    <Panel title="Historique des politiques">
      {!history.length && <p>Aucun changement enregistré.</p>}
      <ul>{history.map(item=><li key={item.version}>Version {item.version} · {time(item.changed_at!)} · {item.mode} · {item.reason}</li>)}</ul>
    </Panel>
  </Page>
}
