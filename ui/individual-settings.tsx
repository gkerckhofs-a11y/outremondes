import { notFound } from 'next/navigation'
import { allowed, pool, rows, type Actor } from '../lib/db'
import { economyTest, latestCycle } from '../lib/economy-ledger'
import { defaultActivityCosts, personalModules, type IndividualModule } from '../lib/individual-modules'
import { Btn, Form, Input, Page, Panel, Select } from './shared'

type SettingsRow = {
  module: IndividualModule
  enabled: boolean
  parameters: { dotation?: number; couts?: Record<string, number> }
}

export async function IndividualSettings({ a }: { a: Actor }) {
  const db = pool()
  if (!await economyTest(db) || !await allowed(db, a, 'régie')) notFound()
  const previous = await latestCycle(db)
  const [settings, applied] = await Promise.all([
    rows<SettingsRow>(db, 'SELECT module,enabled,parameters FROM individual_module_settings'),
    previous
      ? rows<{ module: IndividualModule }>(db, 'SELECT module FROM individual_cycle_modules WHERE cycle=$1', [previous.number])
      : [],
  ])
  return <Page title="Économie individuelle" kicker="Réglages de la campagne d’essai">
    <p>Les réglages s’appliquent à l’ouverture du prochain cycle. La régie peut simuler cette ouverture avant de la confirmer.</p>
    <nav className="subnav" aria-label="Régie économique"><a href="/regie/economie">Cycles et bilans</a></nav>
    {(Object.keys(personalModules) as IndividualModule[]).map(module => {
      const current = settings.find(row => row.module === module)
      const snapshot = applied.some(row => row.module === module)
      return <Panel key={module} title={personalModules[module]}>
        {previous && <p>Cycle {previous.number} · {snapshot ? 'Autorisé à l’ouverture' : 'Fermé'}</p>}
        <Form action="régie-économie-individuelle" back="/regie/economie-individuelle" values={{ module }}>
          <Select name="actif" label="Prochain cycle" items={[[ 'non', 'Fermé' ], [ 'oui', 'Actif' ]]} value={current?.enabled ? 'oui' : 'non'} empty={null} required />
          {module === 'pa' && <>
            <Input name="dotation" label="PA par personnage" type="number" value={String(current?.parameters.dotation ?? 14)} required />
            {Object.entries(defaultActivityCosts).map(([kind, fallback]) =>
              <Input key={kind} name={'cout_' + kind} label={'Coût en PA · ' + kind} type="number"
                value={String(current?.parameters.couts?.[kind] ?? fallback)} required />)}
          </>}
          <Btn>Enregistrer pour le prochain cycle</Btn>
        </Form>
      </Panel>
    })}
  </Page>
}
