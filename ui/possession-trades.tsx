import { randomUUID } from 'node:crypto'
import { origin } from '../lib/auth'
import { qrDrawing } from '../lib/encounter-qr'
import { comptoirEnabled } from '../lib/comptoirs-rules'
import { searchForm } from '../lib/lecture'
import type { possessionTradeDesk } from '../lib/possession-trade'
import { Btn, Empty, Form, Input, Panel, Select, type Search } from './shared'

export const exchangesPath = '/jeu/possessions?vue=echanges'
export const exchangeHref = (id: string) => exchangesPath + '&offre=' + encodeURIComponent(id)

type Desk = NonNullable<Awaited<ReturnType<typeof possessionTradeDesk>>>
type Offer = Desk['offers'][number]

const modes = [
  { key: 'cadeau', mode: 'cadeau', label: 'Offrir un bien', submit: 'Proposer le cadeau' },
  { key: 'vente', mode: 'vente', label: 'Vendre par missive', submit: 'Envoyer la proposition de vente' },
  { key: 'troc', mode: 'troc', label: 'Proposer un troc', submit: 'Envoyer la proposition de troc' },
  { key: 'credits', mode: 'cadeau-crédits', label: 'Offrir des crédits', submit: 'Proposer le don de crédits' },
  { key: 'comptoir', mode: 'vente', label: 'Mettre en vente au comptoir', submit: 'Publier l’offre au comptoir' },
  { key: 'demande', mode: 'demande', label: 'Demander un bien au comptoir', submit: 'Publier la demande au comptoir' },
] as const

const deadline = new Intl.DateTimeFormat('fr-BE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Brussels' })

function TradeComposer({ desk, q }: { desk: Desk; q: Search }) {
  const choice = modes.find(({ key }) => key === q.mode)
  const items = desk.holdings.filter(item => item.identified && item.canTransfer && item.available > 0)
  const recipient = desk.contacts.find(({ id }) => id === q.destinataire)?.id
  const acceptedModes = modes.filter(({ key }) => {
    if (key === 'comptoir') return desk.canListPublic && items.some(item => item.legalStatus === 'licite')
    if (key === 'demande') return desk.canListPublic && desk.creditsAvailable > 0 && desk.models.length > 0
    if (!desk.contacts.length) return false
    if (key === 'credits') return desk.creditsAvailable > 0
    return items.length > 0 && (key !== 'troc' || desk.models.length > 0)
  })
  if (!desk.canOffer || !acceptedModes.length) return null
  const selectedMode = acceptedModes.find(({ key }) => key === choice?.key)
  const selectedItems = selectedMode?.key === 'comptoir' ? items.filter(item => item.legalStatus === 'licite') : items
  const selectedItem = selectedItems.find(item => item.id === q.objet) ?? (selectedItems.length === 1 ? selectedItems[0] : undefined)
  const isPublic = selectedMode?.key === 'comptoir' || selectedMode?.key === 'demande'
  return (
    <Panel title="Préparer un échange">
      <nav className="subnav" aria-label="Type d’échange">
        {acceptedModes.map(({ key, label }) => (
          <a key={key} href={exchangesPath + '&mode=' + key + (selectedItem ? '&objet=' + selectedItem.id : '') + (recipient ? '&destinataire=' + recipient : '')}
            aria-current={key === selectedMode?.key ? 'page' : undefined}>{label}</a>
        ))}
      </nav>
      {selectedMode && (
        <Form action="echange-possessions" back={exchangesPath} values={{
          id: randomUUID(), cycle: desk.cycle, operation: 'proposer', mode: selectedMode.mode,
          visibilite: isPublic ? 'publique' : 'privée',
        }}>
          {!isPublic && <Select name="destinataire" label="Destinataire" items={desk.contacts.map(({ id, name }) => [id, name])} value={recipient} required />}
          {selectedMode.mode !== 'cadeau-crédits' && selectedMode.mode !== 'demande' && (
            <>
              <Select name="objet" label="Bien proposé" items={selectedItems.map(item => [item.id, `${item.name} · ${item.available} disponible${item.available === 1 ? '' : 's'}`])} value={selectedItem?.id} required />
              <label>Quantité proposée<input name="quantite" type="number" min="1" step="1" defaultValue="1" inputMode="numeric" required /></label>
            </>
          )}
          {selectedMode.mode === 'vente' && <label>Prix du lot en crédits<input name="credits" type="number" min="1" step="1" inputMode="numeric" required /></label>}
          {selectedMode.mode === 'cadeau-crédits' && <label>Crédits à offrir<input name="credits" type="number" min="1" max={desk.creditsAvailable} step="1" inputMode="numeric" required /></label>}
          {selectedMode.mode === 'demande' && <label>Prix offert pour le lot en crédits<input name="credits" type="number" min="1" max={desk.creditsAvailable} step="1" inputMode="numeric" required /></label>}
          {(selectedMode.mode === 'troc' || selectedMode.mode === 'demande') && (
            <>
              <Select name="contrepartie" label={selectedMode.mode === 'demande' ? 'Bien recherché' : 'Bien souhaité en échange'} items={desk.models.map(({ id, name }) => [id, name])} required />
              <label>Quantité souhaitée<input name="quantite_demandee" type="number" min="1" step="1" defaultValue="1" inputMode="numeric" required /></label>
            </>
          )}
          {!isPublic && <label>Message au destinataire<textarea name="message" rows={3} maxLength={1200} /></label>}
          <p>Le bien ou les crédits proposés sont réservés jusqu’à la décision du destinataire ou à l’échéance. L’envoi individuel est gratuit.</p>
          <Btn>{selectedMode.submit}</Btn>
        </Form>
      )}
    </Panel>
  )
}

function OfferQr({id}:{id:string}){
 const qr=qrDrawing(origin()+exchangeHref(id))
 return <details className="record"><summary>Carte commerciale pour le GN</summary><figure className="comptoir-qr"><svg role="img" aria-label="QR de l’offre actuelle" viewBox={'0 0 '+qr.size+' '+qr.size} width="160" height="160"><rect fill="white" width={qr.size} height={qr.size}/><path fill="black" d={qr.path}/></svg><figcaption>Scanner pour ouvrir l’offre ; vérifier le prix et la disponibilité avant achat.</figcaption></figure><a href={exchangeHref(id)}>Ouvrir l’offre</a></details>
}
function OfferCard({ offer, desk }: { offer: Offer; desk: Desk }) {
  const actions = { id: offer.id, cycle: desk.cycle }
  const requiresHolding = offer.mode === 'troc' || offer.mode === 'demande'
  const requested = requiresHolding ? desk.holdings.filter(item =>
    item.identified && item.canTransfer && item.model === offer.wantedModel && item.available >= offer.wantedUnits,
  ) : []
  const needCounterpart = requiresHolding && !requested.length
  const affirmative = offer.mode === 'vente' ? 'Acheter pour ' + offer.credits + ' C'
    : offer.mode === 'demande' ? 'Vendre ce lot pour ' + offer.credits + ' C'
      : offer.mode === 'troc' ? 'Confirmer le troc' : 'Accepter le cadeau'
  return (
    <article className="pro-card" id={'offre-' + offer.id}>
      <small>{offer.role === 'publique' ? offer.mode === 'demande' ? 'Demande publique' : 'Offre publique' : offer.role} · {offer.state}</small>
      <h3>{offer.title}</h3>
      {offer.senderName && <p>{offer.senderName}{offer.recipientName && ` → ${offer.recipientName}`}</p>}
      <ul className="eco-list">
        {offer.itemName && <li><span>{offer.itemName}</span><b>× {offer.units}</b></li>}
        {offer.credits > 0 && <li><span>{offer.mode === 'vente' || offer.mode === 'demande' ? 'Prix du lot' : 'Crédits offerts'}</span><b>{offer.credits} C</b></li>}
        {offer.wantedName && <li><span>{offer.mode === 'demande' ? 'Bien recherché' : 'En échange'} · {offer.wantedName}</span><b>× {offer.wantedUnits}</b></li>}
      </ul>
      {offer.notes && <p className="prose">{offer.notes}</p>}
      {offer.state === 'ouverte' && <p>Échéance le {deadline.format(new Date(offer.expiresAt))}.</p>}
      {comptoirEnabled()&&offer.role==='envoyée'&&offer.visibility==='publique'&&offer.mode==='vente'&&offer.state==='ouverte'&&<OfferQr id={offer.id}/>}
      {offer.canAccept && needCounterpart && <p>Pour accepter, vous devez disposer de la quantité demandée.</p>}
      {offer.canAccept && !needCounterpart && (
        <Form action="echange-possessions" back={exchangesPath} values={{ ...actions, operation: 'accepter' }}>
          {requiresHolding && <Select name="objet" label={offer.mode === 'demande' ? 'Bien à vendre' : 'Bien à remettre en échange'} items={requested.map(item => [item.id, `${item.name} · ${item.available} disponible${item.available === 1 ? '' : 's'}`])} required />}
          <Btn>{affirmative}</Btn>
        </Form>
      )}
      {offer.state === 'ouverte' && offer.canRefuse && <Form action="echange-possessions" back={exchangesPath} values={{ ...actions, operation: 'refuser' }}><Btn quiet>Refuser la proposition</Btn></Form>}
      {offer.state === 'ouverte' && offer.canWithdraw && <Form action="echange-possessions" back={exchangesPath} values={{ ...actions, operation: 'retirer' }}><Btn quiet>Retirer la proposition</Btn></Form>}
      {offer.messageId && <a href={'/jeu/politique?vue=lettre#missive-' + offer.messageId}>Voir dans les Correspondances</a>}
    </article>
  )
}

export function PossessionTrades({ desk, q }: { desk: Desk; q: Search }) {
  const selected = q.offre && [...desk.offers, ...desk.publicOffers].find(offer => offer.id === q.offre)
  const query = (q.marche || '').trim().slice(0, 120)
  const folded = searchForm(query)
  const ceiling = /^\d{1,9}$/.test(q.prix || '') ? Number(q.prix) : null
  const kind = q.type === 'vente' || q.type === 'demande' ? q.type : ''
  const publicOffers = desk.publicOffers.filter(offer => (
    (!folded || searchForm([offer.title, offer.itemName, offer.wantedName].filter(Boolean).join(' ')).includes(folded)) &&
    (ceiling === null || offer.credits <= ceiling) && (!kind || offer.mode === kind) && offer.id !== q.offre
  ))
  return (
    <>
      {selected && <Panel title="Proposition sélectionnée"><OfferCard offer={selected} desk={desk} /></Panel>}
      {q.offre && !selected && <p role="status">Cette proposition est indisponible.</p>}
      <TradeComposer desk={desk} q={q} />
      <Panel title="Mes propositions">
        <p>Solde personnel · {desk.creditsAvailable} C disponibles.</p>
        {desk.offers.length ? <div className="pro-directory">{desk.offers.filter(offer => offer.id !== q.offre).map(offer => <OfferCard key={offer.id} offer={offer} desk={desk} />)}</div>
          : <Empty>Aucune proposition reçue ou envoyée.</Empty>}
      </Panel>
      <Panel title="Comptoir des possessions">
        <form className="form pro-filter" method="get" action="/jeu/possessions">
          <input type="hidden" name="vue" value="echanges" />
          <Input name="marche" label="Rechercher au comptoir" type="search" value={query} max={120} />
          <Select name="type" label="Type d’annonce" items={[
            ['vente', 'Offres de vente'], ['demande', 'Demandes d’achat'],
          ]} value={kind} empty="Toutes les annonces" />
          <label>Prix maximum du lot en crédits<input name="prix" type="number" min="0" max="100000000" step="1" defaultValue={ceiling ?? ''} /></label>
          <Btn quiet>Filtrer les offres</Btn>
        </form>
        {(query || ceiling !== null || kind) && <p role="status">{publicOffers.length} annonce{publicOffers.length === 1 ? '' : 's'} · <a href={exchangesPath}>Effacer la recherche</a></p>}
        {publicOffers.length ? <div className="pro-directory">{publicOffers.map(offer => <OfferCard key={offer.id} offer={offer} desk={desk} />)}</div>
          : <Empty>{desk.publicOffers.length ? 'Aucune offre publique ne correspond à la recherche.' : 'Aucune offre publique ouverte.'}</Empty>}
      </Panel>
    </>
  )
}
