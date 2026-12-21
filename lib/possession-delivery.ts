import { randomUUID } from 'node:crypto'
import { one, requireThat, type Db } from './db'
import { personalAccount } from './economy-ledger'
import { requireIndividualModule } from './individual-modules'
import { releasePossession, reservePossession, transferablePossession, transferPossession } from './possessions'

type Delivery = {
  hold: string
  item: string
  quantity: number
}

export type DeliverableContract = {
  id: string
  cycle: number
  client: string
  provider: string
  payer: string
  possession_delivery: Delivery | null
}

export async function holdContractItem(db: Db, contract: DeliverableContract, item: string, quantity: number) {
  await requireIndividualModule(db, 'possessions', contract.cycle)
  requireThat(contract.payer === personalAccount(contract.client), 'propriété',
    'La remise en inventaire demande une commande financée depuis la bourse du commanditaire.')
  const holding = await transferablePossession(db, contract.provider, item)
  const hold = randomUUID()
  await reservePossession(db, { ref: hold, item, owner: contract.provider, quantity })
  await db.query(`INSERT INTO pro_contract_deliveries(contract,hold,item,quantity,title)
    VALUES($1,$2,$3,$4,$5)`, [contract.id, hold, item, quantity, holding.name])
}

export async function contractItemReady(db: Db, contract: DeliverableContract) {
  const delivery = contract.possession_delivery
  return !delivery || Boolean(await one(db, `SELECT 1 FROM possession_reservations r
    JOIN possessions p ON p.id=r.item AND p.owner=r.owner AND p.status='active' AND p.quantity>=r.quantity
    JOIN civil_players provider ON provider.id=r.owner JOIN civil_players client ON client.id=$5
    WHERE r.ref=$1 AND r.item=$2 AND r.owner=$3 AND r.quantity=$4 AND r.state='active'`,
    [delivery.hold, delivery.item, contract.provider, delivery.quantity, contract.client]))
}

export async function closeContractItem(db: Db, contract: DeliverableContract, delivered: boolean) {
  const delivery = contract.possession_delivery
  if (!delivery) return
  const reservation = { ref: delivery.hold, item: delivery.item, owner: contract.provider, quantity: delivery.quantity }
  if (delivered) {
    const item = await transferPossession(db, { ...reservation, recipient: contract.client })
    await db.query('UPDATE pro_contract_deliveries SET received_item=$2 WHERE contract=$1', [contract.id, item])
  } else {
    await releasePossession(db, reservation)
  }
}
