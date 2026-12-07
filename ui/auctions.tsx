import { randomUUID } from 'node:crypto'
import { pool, rows, type Actor } from '../lib/db'
import { latestCycle } from '../lib/economy-ledger'
import { visitor } from '../lib/professional'
import { listPossessions } from '../lib/possessions'
import { individualModule } from '../lib/individual-modules'
import { Page, Panel, Form, Input, Select, Btn } from './shared'
export async function Auctions({ a }: { a: Actor }) {
  const db = pool(),
    p = await visitor(db, a),
    c = await latestCycle(db),
    back = '/jeu/encheres'
  const active = c?.trading && (await individualModule(db, 'possessions', c.number))
  const items = (await listPossessions(db, p.id)).filter((i) => i.canTransfer && i.legalStatus === 'licite')
  const brokers = await rows(
    db,
    "SELECT id,name FROM pro_players WHERE profession='NEGOCIANT' AND published AND id<>$1 ORDER BY name",
    [p.id],
  )
  const offers = await rows(
    db,
    `SELECT id,label,minimum,commission,price,deadline,state,deadline<=now() expired,
    seller=$1 seller,broker=$1 broker,bidder IS NOT NULL engaged FROM individual_auctions WHERE cycle=$2 AND
    (state='ouverte' OR seller=$1 OR broker=$1 OR bidder=$1) ORDER BY deadline,id`,
    [p.id, c?.number || 0],
  )
  return (
    <Page title="Ventes aux enchères" kicker="Comptoirs">
      <a href="/jeu/possessions">Mes possessions</a>
      {active && items.length > 0 && brokers.length > 0 && (
        <Panel title="Mandater un négociant">
          <Form
            action="enchères"
            back={back}
            values={{ operation: 'mandater', id: randomUUID(), cycle: c!.number }}
          >
            <Select
              label="Unité mise en vente"
              name="objet"
              items={items.map((i) => [i.id, i.name])}
              required
            />
            <Select label="Négociant" name="negociant" items={brokers.map((b) => [b.id, b.name])} required />
            <Input name="minimum" type="number" label="Mise à prix en crédits" required />
            <Input name="commission" type="number" label="Commission convenue en %" required />
            <Input
              name="heures"
              type="number"
              label="Durée en heures (maximum 168, dans le cycle)"
              required
            />
            <Btn>Proposer le mandat et réserver le lot</Btn>
          </Form>
        </Panel>
      )}
      <Panel title="Ventes du cycle">
        {!offers.length && <p>Aucune vente disponible.</p>}
        {offers.map((x) => (
          <article key={x.id}>
            <h3>{x.label}</h3>
            <p>
              {x.state} · Mise à prix {x.minimum} C · Commission {x.commission} % · Meilleure enchère{' '}
              {x.price} C · Clôture{' '}
              {new Date(x.deadline).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels' })} (Bruxelles)
            </p>
            {active && ['ouverte', 'proposée'].includes(x.state) && (
              <>
                {(x.expired
                  ? ['clore']
                  : [
                      ...(x.broker && x.state === 'proposée' ? ['ouvrir'] : []),
                      ...((x.seller || x.broker) && !x.engaged ? ['retirer'] : []),
                      ...(!x.seller && !x.broker && x.state === 'ouverte' ? ['enchérir'] : []),
                    ]
                ).map((op) => (
                  <Form
                    key={op}
                    action="enchères"
                    back={back}
                    values={{ operation: op, id: x.id, cycle: c!.number }}
                  >
                    {op === 'enchérir' && (
                      <Input name="prix" label="Votre enchère en crédits" type="number" required />
                    )}
                    <Btn>{op}</Btn>
                  </Form>
                ))}
              </>
            )}
          </article>
        ))}
      </Panel>
    </Page>
  )
}
