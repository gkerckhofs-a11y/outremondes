import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { premiumRights } from '../lib/premium'
import { Btn, Form, Input, Page, Panel, Select } from './shared'
export async function PremiumOffice({ a, q }: { a: Actor; q: Record<string, string> }) {
  const db = pool()
  if (!(await allowed(db, a, 'finance'))) notFound()
  const current = Number((await one(db, 'SELECT coalesce(max(number),0) n FROM eco_cycles'))?.n)
  const counts = await one(
    db,
    "SELECT (SELECT count(*) FROM houses WHERE state='reconnu') maisons,(SELECT count(DISTINCT p.account) FROM pro_players p JOIN accounts a ON a.id=p.account WHERE a.kind<>'npc') joueurs",
  )
  const scenario = (k: string, max: number) => Math.max(0, Math.min(max, Number(q[k]) || 0))
  const projected =
    Math.round((Number(counts?.maisons) * scenario('maisons', 100)) / 100) * scenario('prixMaison', 10000) +
    Math.round((Number(counts?.joueurs) * scenario('joueurs', 100)) / 100) * scenario('prixIndividuel', 10000)
  return (
    <Page title="Abonnements" kicker="Administration">
      <p>Au lancement, les deux offres sont gratuites. Aucun service de paiement n’est actif.</p>
      <Panel title="Coûts d’exploitation">
        <p>
          Maisons reconnues · {counts?.maisons}. Comptes avec un personnage actif siégeant dans une Maison ·{' '}
          {counts?.joueurs}.
        </p>
        <Form
          action="régie-premium"
          back="/regie/abonnements"
          values={{ operation: 'coût', id: randomUUID() }}
        >
          <Input name="periode" type="month" label="Mois de la dépense" required />
          <Input name="devise" label="Devise ISO" value="EUR" max={3} required />
          <Input
            name="centimes"
            type="number"
            label="Montant en unités mineures (centimes pour EUR)"
            required
          />
          <Input name="source" label="Référence de la facture ou du relevé" required />
          <Btn>Consigner cette dépense</Btn>
        </Form>
        {(
          await rows(
            db,
            "SELECT to_char(period,'YYYY-MM') mois,currency,sum(minor_units) total FROM operating_costs GROUP BY period,currency ORDER BY period DESC,currency",
          )
        ).map((r) => (
          <p key={r.mois + r.currency}>
            {r.mois} · {r.total} unités mineures {r.currency}
          </p>
        ))}
      </Panel>
      <Panel title="Projection mensuelle en euros">
        <form action="/regie/abonnements" className="form">
          {[
            ['maisons', 'Maisons participantes (%)'],
            ['joueurs', 'Comptes participants (%)'],
            ['prixMaison', 'Prix mensuel Maison simulé (€)'],
            ['prixIndividuel', 'Prix mensuel individuel simulé (€)'],
          ].map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                min="0"
                max={key.startsWith('prix') ? 10000 : 100}
                step="0.01"
                name={key}
                defaultValue={q[key] || '0'}
              />
            </label>
          ))}
          <button className="button">Calculer la projection</button>
        </form>
        <p>
          Recette brute mensuelle simulée ·{' '}
          {projected.toLocaleString('fr-BE', { style: 'currency', currency: 'EUR' })}. Les taux de
          participation sont arrondis au nombre entier de souscriptions le plus proche.
        </p>
      </Panel>
      <Panel title="Simulation des quatre combinaisons">
        <table>
          <thead>
            <tr>
              <th>Maison</th>
              <th>Individuel</th>
              <th>Jeu stratégique</th>
              <th>Compétences en ligne</th>
            </tr>
          </thead>
          <tbody>
            {[false, true].flatMap((h) =>
              [false, true].map((i) => {
                const r = premiumRights(h, i)
                return (
                  <tr key={String(h) + i}>
                    <td>{h ? 'Premium' : 'Gratuit'}</td>
                    <td>{i ? 'Premium' : 'Gratuit'}</td>
                    <td>{r.expansion ? 'Expansion possible' : 'Conservation'}</td>
                    <td>{r.competences ? 'Avec compétence et mandat' : 'Vie de cour et contributions'}</td>
                  </tr>
                )
              }),
            )}
          </tbody>
        </table>
      </Panel>
      {process.env.CAMPAIGN_KIND === 'test' && process.env.OUTRECIEL_PREMIUM_LAUNCH !== 'offert' && (
        <Panel title="Configurer une simulation">
          {['politique', 'invitation'].map((op) => (
            <Form key={op} action="régie-premium" back="/regie/abonnements" values={{ operation: op }}>
              <Select name="offre" label="Offre à simuler" items={['maison', 'individuel']} />
              {op === 'politique' ? (
                <Select name="regime" label="Régime" items={['offert', 'restreint']} />
              ) : (
                <>
                  <Input name="titulaire" label="Identifiant du titulaire invité" required />
                  <Input name="fin" type="number" label="Dernier cycle offert (facultatif)" />
                </>
              )}
              <Input
                name="cycle"
                type="number"
                label="Premier cycle concerné"
                value={String(current + 1)}
                required
              />
              <Input name="motif" label="Motif" required />
              <label>
                <input type="checkbox" name="confirmer" value="oui" required /> Je confirme cette simulation
                pour le cycle indiqué.
              </label>
              <Btn>Enregistrer la simulation</Btn>
            </Form>
          ))}
          {(
            await rows(db, 'SELECT offer,cycle,offered FROM premium_policies ORDER BY seq DESC LIMIT 20')
          ).map((p, i) => (
            <p key={i}>
              {p.offer} · cycle {p.cycle} · {p.offered ? 'offert' : 'restreint'}
            </p>
          ))}
        </Panel>
      )}
    </Page>
  )
}
