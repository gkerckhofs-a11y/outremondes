import { notFound } from 'next/navigation'
import { allowed, pool, rows, type Actor } from '../lib/db'
import { economyTest, latestCycle } from '../lib/economy-ledger'
import { defaultActivityCosts, defaultCivilTerms, personalModules, type IndividualModule } from '../lib/individual-modules'
import { auraEnabled } from '../lib/aura'
import { Btn, Form, Input, Page, Panel, Select } from './shared'

type SettingsRow = {
  module: IndividualModule
  enabled: boolean
  parameters: { renforts?: number; dotation?: number; couts?: Record<string, number> } & Partial<Record<keyof typeof defaultCivilTerms, number>>
}
const civilLabels: Record<keyof typeof defaultCivilTerms, string> = {
  tarifLocal: 'Trajet dans un même système · C',
  tarifPorte: 'Tarif par Porte franchie · C',
  minutesLocal: 'Durée du trajet local · minutes',
  minutesPorte: 'Durée ajoutée par Porte · minutes',
}

export async function IndividualSettings({ a }: { a: Actor }) {
  const db = pool()
  if (!await economyTest(db) || !await allowed(db, a, 'régie')) notFound()
  const previous = await latestCycle(db)
  const aura = await auraEnabled(db)
  const [settings, applied] = await Promise.all([
    rows<SettingsRow>(db, 'SELECT module,enabled,parameters FROM individual_module_settings'),
    previous
      ? rows<{ module: IndividualModule }>(db, 'SELECT module FROM individual_cycle_modules WHERE cycle=$1', [previous.number])
      : [],
  ])
  return <Page title="Économie individuelle" kicker="Réglages de la campagne d’essai">
    <p>Les réglages s’appliquent à l’ouverture du prochain cycle. La régie peut simuler cette ouverture avant de la confirmer.</p>
    <nav className="subnav" aria-label="Régie économique">
      <a href="/regie/corsaires">Compagnies corsaires</a>
      <a href="/regie/ateliers">Ateliers et scènes de santé</a>
      <a href="/regie/fiscalite">Clauses fiscales</a>
      <a href="/regie/economie">Cycles et bilans</a>
      <a href="/regie/exploration">Sites d’exploration</a>
    </nav>
    {(Object.keys(personalModules) as IndividualModule[]).map(module => {
      const current = settings.find(row => row.module === module)
      const snapshot = applied.some(row => row.module === module)
      return <Panel key={module} title={personalModules[module]}>
        {previous && <p>Cycle {previous.number} · {snapshot ? 'Autorisé à l’ouverture' : 'Fermé'}</p>}
        {aura && module === 'pa' ? <p>L’Aura remplace les points d’activité. Les anciens journaux restent consultables.</p> :
        <Form action="régie-économie-individuelle" back="/regie/economie-individuelle" values={{ module }}>
          <Select name="actif" label="Prochain cycle" items={[[ 'non', 'Fermé' ], [ 'oui', 'Actif' ]]} value={current?.enabled ? 'oui' : 'non'} empty={null} required />
          {module === 'pa' && <>
            <Input name="dotation" label="PA par personnage" type="number" value={String(current?.parameters.dotation ?? 14)} required />
            {Object.entries(defaultActivityCosts).map(([kind, fallback]) =>
              <Input key={kind} name={'cout_' + kind} label={'Coût en PA · ' + kind} type="number"
                value={String(current?.parameters.couts?.[kind] ?? fallback)} required />)}
          </>}
          {(module === 'orbite' || module === 'cohortes') && <Input name="renforts" type="number" label="Plafond de renforts par fief et par cycle (1 à 3)" value={String(current?.parameters.renforts ?? 2)} required/>}
          {module === 'voyages' && (Object.keys(defaultCivilTerms) as (keyof typeof defaultCivilTerms)[]).map(key =>
            <Input key={key} name={key} label={civilLabels[key]} type="number"
              value={String(current?.parameters[key] ?? defaultCivilTerms[key])} required />)}
          {module === 'exploration' && <p>{aura ? 'Explorer un petit site ne coûte pas d’Aura. Les possessions doivent être activées et les conditions d’accès et de capacité du site respectées.' : 'L’ouverture d’une expédition exige aussi un budget de PA et les possessions actives.'}</p>}
          {module === 'renseignement' && aura && <p>Activez le barème d’Aura avant d’ouvrir les missions de renseignement exact.</p>}
          <Btn>Enregistrer pour le prochain cycle</Btn>
        </Form>}
      </Panel>
    })}
  </Page>
}
