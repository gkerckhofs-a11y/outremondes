import { holdings,personalAccount } from '../lib/economy-ledger'
import { Resources } from './depot-board'
import { randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { origin } from '../lib/auth'
import { rooms } from '../lib/court'
import { allowed, pool, rows, type Actor } from '../lib/db'
import { activeCivil, activeMember, economyTest } from '../lib/economy-ledger'
import { individualModule } from '../lib/individual-modules'
import { searchForm } from '../lib/lecture'
import { qrDrawing } from '../lib/encounter-qr'
import {
  listPossessions, possessionCategories, possessionForOwner, possessionHistory, staffPossessionModels,
  type PossessionView,
} from '../lib/possessions'
import { possessionQrLabels } from '../lib/possession-qr'
import { possessionTradeDesk } from '../lib/possession-trade'
import { exchangesPath, PossessionTrades } from './possession-trades'
import { QrScope } from './possession-qr-scope'
import { Area, Btn, Empty, Form, Input, LinkBtn, Page, Panel, Select, type Search } from './shared'

export const possessionsPath = '/jeu/possessions'
const officePath = '/regie/possessions'
const validId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i
const categories = Object.entries(possessionCategories) as [string, string][]
const legality: [string, string][] = [['licite', 'Licite'], ['restreint', 'Restreint'], ['interdit', 'Interdit']]
const statuses = { active: 'En possession', consumed: 'Consommé', destroyed: 'Détruit' }
const dates = new Intl.DateTimeFormat('fr-BE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Brussels' })

const itemPath = (id: string) => possessionsPath + '?objet=' + encodeURIComponent(id)
const itemName = (item: PossessionView) => item.identified ? item.name : 'Objet non identifié'

function categoryName(item: PossessionView) {
  return categories.find(([id]) => id === item.category)?.[1] || 'Objets inconnus'
}

function PossessionGallery({ items, q }: { items: PossessionView[]; q: Search }) {
  const term = (q.q || '').trim().slice(0, 120)
  const search = searchForm(term)
  const rarities = [...new Set(items.flatMap(item => item.identified && item.rarity ? [item.rarity] : []))].sort((a, b) => a.localeCompare(b, 'fr'))
  const filtered = items.filter(item => (
    (!q.categorie || (item.identified ? item.category : 'inconnu') === q.categorie) &&
    (!q.rarete || item.identified && item.rarity === q.rarete) &&
    (q.unique !== 'oui' || item.identified && !item.stackable) &&
    (!q.etat || q.etat === 'disponible' && item.status === 'active' && item.available > 0 ||
      q.etat === 'reserve' && item.reserved > 0 || q.etat === 'archive' && item.status !== 'active') &&
    (!search || searchForm(itemName(item) + ' ' + categoryName(item)).includes(search))
  ))
  return (
    <Panel title="Mon inventaire">
      <form className="form pro-filter" method="get" action={possessionsPath}>
        <Input type="search" name="q" label="Rechercher une possession" value={term} max={120} />
        <Select name="categorie" label="Catégorie" items={categories} value={q.categorie} empty="Toutes les catégories" />
        <Select name="etat" label="Disponibilité" items={[
          ['disponible', 'Disponible'], ['reserve', 'Réservée'], ['archive', 'Consommée ou détruite'],
        ]} value={q.etat} empty="Tous les états" />
        {rarities.length > 0 && <Select name="rarete" label="Rareté" items={rarities} value={q.rarete} empty="Toutes les raretés" />}
        <label className="pro-check"><input name="unique" type="checkbox" value="oui" defaultChecked={q.unique === 'oui'} /> Objets uniques</label>
        <Btn quiet>Filtrer les possessions</Btn>
      </form>
      {(q.q || q.categorie || q.etat || q.rarete || q.unique) && <p role="status">{filtered.length} résultat{filtered.length === 1 ? '' : 's'} · <a href={possessionsPath}>Effacer les filtres</a></p>}
      {!filtered.length && <Empty>{items.length ? 'Aucune possession ne correspond à ces filtres.' : 'Votre inventaire est vide.'}</Empty>}
      <div className="pro-directory">
        {filtered.map(item => (
          <article className="pro-card" key={item.id}>
            {item.identified && item.illustration && <img className="possession-picture" src={item.illustration} alt={'Illustration · ' + itemName(item)} loading="lazy" />}
            <h3><a href={itemPath(item.id)}>{itemName(item)}</a></h3>
            <p>{categoryName(item)}{item.identified && item.rarity && ` · ${item.rarity}`}</p>
            {item.status === 'active' ? <p>{item.available} disponible{item.available === 1 ? '' : 's'}{item.reserved > 0 && ` · ${item.reserved} en réserve`}</p> : <p>{statuses[item.status]}</p>}
          </article>
        ))}
      </div>
    </Panel>
  )
}

type QrLabel = Awaited<ReturnType<typeof possessionQrLabels>>[number]

function ObjectLabel({ item, label, active }: { item: PossessionView; label?: QrLabel; active: boolean }) {
  const current = label?.consentCurrent
  if (!label && (!active || item.status !== 'active')) return null
  const scanPath = label && '/possessions/q/' + encodeURIComponent(label.token)
  const qr = current && scanPath ? qrDrawing(origin() + scanPath) : null
  return (
    <Panel title="Étiquette de consultation">
      <p>Lors d’une rencontre, apposez cette étiquette sur l’objet. Son code QR ouvre la fiche de consultation.</p>
      {label && !current && <p>Confirmez votre choix de diffusion pour cette étiquette.</p>}
      {active && item.status === 'active' && (
        <Form action="possession-qr" back={itemPath(item.id)} values={{ operation: current ? 'régler' : 'émettre', possession: item.id }}>
          <QrScope initial={current ? label.scope : 'privé'} displayProfile={item.identified} initialProfile={Boolean(current && label.profile)} />
          {item.identified && <Input name="désignation" label="Désignation de l’accessoire" max={100} value={current ? label.designation : ''} />}
          <Btn>{current ? 'Enregistrer la visibilité du QR' : 'Générer le QR'}</Btn>
        </Form>
      )}
      {qr && <figure>
        <svg role="img" aria-label="QR de consultation" viewBox={`0 0 ${qr.size} ${qr.size}`} width="148" height="148">
          <rect fill="#fff" width={qr.size} height={qr.size} />
          <path fill="#000" d={qr.path} />
        </svg>
      </figure>}
      {scanPath && label && (
        <div className="actions">
          {current && <>
            <LinkBtn href={scanPath}>Ouvrir la fiche de consultation</LinkBtn>
            <LinkBtn href={scanPath + '?imprimer=oui'} quiet>Imprimer l’étiquette A4</LinkBtn>
          </>}
          <Form action="possession-qr" back={itemPath(item.id)} values={{ operation: 'révoquer', possession: item.id }}>
            <Btn quiet>Révoquer le QR</Btn>
          </Form>
        </div>
      )}
    </Panel>
  )
}

const movementNames: Record<string, string> = {
  mint: 'Attribution', reserve: 'Réservation', release: 'Fin de la réservation', transfer: 'Transmission',
  identified: 'Identification', discard: 'Retrait de l’inventaire',
}

function PossessionDetail({ item, history, label, active, canExchange }: {
  item: PossessionView
  history: Awaited<ReturnType<typeof possessionHistory>>
  label?: QrLabel
  active: boolean
  canExchange: boolean
}) {
  return (
    <>
      <Panel title="Fiche de ma possession">
        {item.identified && item.illustration && <img className="possession-picture" src={item.illustration} alt={'Illustration · ' + itemName(item)} />}
        {item.identified && item.description && <p className="prose">{item.description}</p>}
        <ul className="eco-list">
          <li><span>Catégorie</span><b>{categoryName(item)}</b></li>
          <li><span>État</span><b>{statuses[item.status]}</b></li>
          <li><span>Quantité</span><b>{item.quantity} · {item.available} disponible{item.available === 1 ? '' : 's'} · {item.reserved} en réserve</b></li>
          {item.identified && <>
            {item.rarity && <li><span>Rareté</span><b>{item.rarity}</b></li>}
            <li><span>Exemplaire</span><b>{item.stackable ? 'Lot divisible' : 'Objet unique'}</b></li>
            {item.legalStatus && <li><span>Statut juridique</span><b>{legality.find(([id]) => id === item.legalStatus)?.[1]}</b></li>}
            {item.condition && <li><span>État de conservation</span><b>{item.condition}</b></li>}
            {item.provenance && <li><span>Provenance</span><b>{item.provenance}</b></li>}
            {item.creator && <li><span>Création</span><b>{item.creator}</b></li>}
            {item.signature&&<><li><span>Nom donné par le fabricant</span><b>{item.signature.title}</b></li><li><span>Signature</span><b>{item.signature.maker}</b></li>{item.signature.commissioner&&<li><span>Commanditaire confirmé</span><b>{item.signature.commissioner}</b></li>}{item.signature.dedication&&<li><span>Dédicace</span><b>{item.signature.dedication}</b></li>}</>}
            {item.estimate && <li><span>Valeur estimée<small>{item.estimate.source} · {dates.format(new Date(item.estimate.asOf))}</small></span><b>{item.estimate.amount} C</b></li>}
            {item.lastPrice && <li><span>Dernière vente<small>Pour {item.lastPrice.quantity} · {dates.format(new Date(item.lastPrice.at))}</small></span><b>{item.lastPrice.amount} C</b></li>}
          </>}
        </ul>
        {item.identified && item.effects && <><h3>Effets connus</h3><p className="prose">{item.effects}</p></>}
        {item.identified && item.edition && <p><a href={'/bibliotheque/articles/' + item.edition.work}>Voir l’œuvre dans la Bibliothèque</a> · Édition référencée {item.edition.version}</p>}
        {canExchange && item.canTransfer && item.available > 0 && (
          <nav className="subnav" aria-label="Échanger cette possession">
            <a href={exchangesPath + '&mode=cadeau&objet=' + item.id}>Offrir ce bien</a>
            <a href={exchangesPath + '&mode=vente&objet=' + item.id}>Vendre ce bien</a>
            <a href={exchangesPath + '&mode=troc&objet=' + item.id}>Proposer un troc</a>
          </nav>
        )}
      </Panel>
      <ObjectLabel item={item} label={label} active={active} />
      <Panel title="Historique de cette possession">
        {history.length ? <ul className="eco-list">{history.map(event => (
          <li key={event.reference + '/' + event.kind}><span>{movementNames[event.kind] || event.kind}<small>{dates.format(new Date(event.at))}</small></span><b>{event.quantity}</b></li>
        ))}</ul> : <Empty>Aucun mouvement consultable.</Empty>}
      </Panel>
    </>
  )
}

export async function PossessionsPage({ a, q }: { a: Actor; q: Search }) {
  const db = pool()
  if (!await economyTest(db)) notFound()
  const member = await activeCivil(db, a.id)
  if (!member) notFound()
  const offerId = q.offre && validId.test(q.offre) ? q.offre : undefined
  const tradeView = q.vue === 'echanges'
  if (q.objet && !tradeView && !validId.test(q.objet)) notFound()
  const [active, tradeDesk] = await Promise.all([
    individualModule(db, 'possessions'), tradeView ? possessionTradeDesk(db, a, offerId) : null,
  ])
  if (!active && tradeView && !tradeDesk) notFound()
  const item = !tradeView && q.objet ? await possessionForOwner(db, member.id, q.objet) : undefined
  if (!tradeView && q.objet && !item) notFound()
  const layout = (title: string, content: ReactNode) => (
    <Page title={title} kicker="Mon patrimoine" room={rooms.guildes}>

      <p className="actions"><a href="/jeu/correspondances">Correspondances</a><a href="/jeu/encheres">Ventes aux enchères</a></p>
      {content}
    </Page>
  )
  if (tradeView) return layout('Échanges et comptoir', tradeDesk && <PossessionTrades desk={tradeDesk} q={q} />)
  if (item) {
    const [history, labels] = await Promise.all([
      possessionHistory(db, member.id, item.id), possessionQrLabels(db, a),
    ])
    return layout(itemName(item), <PossessionDetail item={item} history={history} label={labels.find(label => label.possession === item.id)} active={Boolean(active)} canExchange={Boolean(active)} />)
  }
  const items = await listPossessions(db, member.id)
  const personal=await holdings(db,personalAccount(member.id))
  return layout('Mes possessions', <>{personal.length>0&&<details className="record"><summary>Mes crédits et matières</summary><Resources stock={personal}/><a href="/jeu/intendance?vue=personnel">Voir mes dépôts personnels</a></details>}<PossessionGallery items={items} q={q} /></>)
}

type Model = Awaited<ReturnType<typeof staffPossessionModels>>[number]

function ModelFields({ model }: { model?: Model }) {
  return (
    <>
      <Input name="nom" label="Nom du modèle" value={model?.name} required />
      <Select name="categorie" label="Catégorie du modèle" items={categories} value={model?.category} required />
      <label>Description de l’objet<textarea name="description" defaultValue={model?.description} rows={3} required /></label>
      <Input name="rarete" label="Rareté" value={model?.rarity} required />
      <Select name="empilable" label="Type d’exemplaire" items={[
        ['non', 'Objet unique'], ['oui', 'Lot divisible'],
      ]} value={model?.stackable ? 'oui' : 'non'} empty={null} />
      <Select name="legalite" label="Statut juridique" items={legality} value={model?.legalStatus || 'licite'} empty={null} />
      <Select name="cessible" label="Objet transmissible" items={[
        ['oui', 'Cessible'], ['non', 'Non cessible'],
      ]} value={model?.transferable === false ? 'non' : 'oui'} empty={null} />
      <Input name="illustration" label="Image du catalogue" value={model?.illustration ?? undefined} placeholder="/art/…" />
      <label>Effets connus<textarea name="effets" defaultValue={model?.effects} rows={2} /></label>
      <details className="record">
        <summary>Lier une édition de la Bibliothèque</summary>
        <Input name="ouvrage" label="Identifiant de l’œuvre publiée" value={model?.edition?.work} />
        <Input name="edition" label="Numéro de l’édition publiée" type="number" value={model?.edition ? String(model.edition.version) : undefined} />
      </details>
    </>
  )
}

export async function PossessionOffice({ a }: { a: Actor }) {
  const db = pool()
  if (!await economyTest(db) || !await allowed(db, a, 'régie')) notFound()
  const [models, people, active, unknown] = await Promise.all([
    staffPossessionModels(db, a),
    rows<{ id: string; name: string }>(db, 'SELECT id,name FROM pro_players ORDER BY name,id'),
    individualModule(db, 'possessions'),
    rows<{ id: string; name: string; owner: string; quantity: number }>(db, `SELECT p.id,m.name,coalesce(o.sheet->>'nom','Personnage') owner,p.quantity
      FROM possessions p JOIN possession_model_versions m ON (p.model,p.model_version)=(m.model,m.version)
      JOIN people o ON o.id=p.owner WHERE NOT p.identified AND p.status='active'
      AND NOT EXISTS (SELECT 1 FROM possession_reservations r WHERE r.item=p.id AND r.state='active')
      ORDER BY lower(m.name),p.id LIMIT 100`),
  ])
  const latest = new Map<string, Model>()
  for (const model of models) if (!latest.has(model.id) || latest.get(model.id)!.version < model.version) latest.set(model.id, model)
  return (
    <Page title="Régie des possessions" kicker="Campagne d’essai" room={rooms.guildes}>
      <nav className="subnav" aria-label="Régie économique"><a href="/regie/economie-individuelle">Réglages économiques</a><a href="/regie">Retour à la régie</a></nav>
      <Panel title="Modèles de possessions">
        <details className="record">
          <summary>Créer un modèle</summary>
          <Form action="possession" back={officePath} values={{ operation: 'créer-modèle', modele: randomUUID() }}>
            <ModelFields />
            <Btn>Enregistrer le brouillon du modèle</Btn>
          </Form>
        </details>
        {Array.from(latest.values()).map(model => {
          const values = { modele: model.id, version: model.version, revision: model.revision }
          return (
            <details className="record" key={model.id}>
              <summary>{model.name} · v{model.version} · {model.publishedAt ? 'Publié' : 'Brouillon'}</summary>
              <Form action="possession" back={officePath} values={{ ...values, operation: 'sauver-modèle' }}>
                <ModelFields model={model} />
                <Btn>{model.publishedAt ? 'Préparer une nouvelle version' : 'Enregistrer les modifications'}</Btn>
              </Form>
              {!model.publishedAt && <Form action="possession" back={officePath} values={{ ...values, operation: 'publier-modèle' }}><Btn>Publier ce modèle</Btn></Form>}
            </details>
          )
        })}
      </Panel>
      {active && people.length > 0 && (
        <Panel title="Attribuer une possession à un personnage">
          {models.filter(model => model.publishedAt).map(model => (
            <details className="record" key={`${model.id}/${model.version}`}>
              <summary>{model.name} · v{model.version}</summary>
              <Form action="possession" back={officePath} values={{ operation: 'attribuer', objet: randomUUID(), modele: model.id, version: model.version }}>
                <Select name="personnage" label="Personnage destinataire" items={people.map(({ id, name }) => [id, name])} required />
                <label>Quantité à attribuer<input type="number" name="quantite" min="1" max={model.stackable ? 1000000 : 1} defaultValue="1" step="1" required /></label>
                <Input name="provenance" label="Provenance de la possession" required />
                <Input name="condition" label="État de conservation" required />
                <Select name="identifie" label="Identité connue du personnage" items={[
                  ['oui', 'Identifiée'], ['non', 'Non identifiée'],
                ]} value="oui" empty={null} />
                <Select name="createur" label="Créateur de l’objet" items={people.map(({ id, name }) => [id, name])} empty="Créateur non renseigné" />
                <label>Valeur estimée en crédits<input type="number" name="estimation" min="0" step="1" /></label>
                <Input name="sourceEstimation" label="Source de l’estimation" />
                <Btn>Attribuer la possession</Btn>
              </Form>
            </details>
          ))}
        </Panel>
      )}
      {unknown.length > 0 && <Panel title="Possessions à identifier">
        {unknown.map(item => <details className="record" key={item.id}>
          <summary>{item.name} · {item.owner} · × {item.quantity}</summary>
          <Form action="possession" back={officePath} values={{ operation: 'identifier', objet: item.id }}>
            <Area name="motif" label="Motif de l’identification" required />
            <Btn>Identifier la possession</Btn>
          </Form>
        </details>)}
      </Panel>}
    </Page>
  )
}
