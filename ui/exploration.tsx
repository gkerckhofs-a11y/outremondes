import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { rooms } from '../lib/court'
import { pool, type Actor } from '../lib/db'
import { explorationDesk, explorationDetail } from '../lib/exploration'
import { explorationSiteOffice } from '../lib/exploration-sites'
import { auraEnabled } from '../lib/aura'
import { Btn, Empty, Form, Input, Page, Panel, Select, type Search } from './shared'

const explorerPath = '/jeu/exploration'
const registryPath = '/regie/exploration'
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i
const expeditionPath = (id: string) => explorerPath + '?expedition=' + encodeURIComponent(id)
const sitePath = (id: string) => registryPath + '?site=' + encodeURIComponent(id)
const stateNames = { active: 'En cours', terminée: 'Terminée', abandonnée: 'Abandonnée' } as const

type Desk = NonNullable<Awaited<ReturnType<typeof explorationDesk>>>
type Expedition = NonNullable<Awaited<ReturnType<typeof explorationDetail>>>

function SiteCards({ desk }: { desk: Desk }) {
  return (
    <Panel title="Sites connus">
      {desk.sites.length === 0 && <Empty>Aucun site connu ne figure sur votre carte.</Empty>}
      <div className="pro-directory">
        {desk.sites.map(site => {
          const id = randomUUID()
          return (
            <article className="pro-card" key={site.id}>
              <h3>{site.title}</h3>
              <p className="prose">{site.description}</p>
              {site.canStart ? (
                <Form action="exploration" back={expeditionPath(id)} values={{
                  operation: 'partir', id, site: site.id, version: site.version, cycle: desk.cycle ?? 0,
                }}>
                  <p>{desk.auraFree ? 'Cette exploration ne coûte aucun point d’Aura.' : `Coût de l’expédition · ${desk.cost} PA`}</p>
                  <Btn>Partir en expédition</Btn>
                </Form>
              ) : site.reason && <p>{site.reason}</p>}
            </article>
          )
        })}
      </div>
    </Panel>
  )
}

function Notebook({ desk }: { desk: Desk }) {
  return (
    <Panel title="Mon carnet d’exploration">
      {desk.expeditions.length ? <ul className="eco-list">
        {desk.expeditions.map(expedition => (
          <li key={expedition.id}>
            <a href={expeditionPath(expedition.id)}>{expedition.title}</a>
            <span>{expedition.shared ? 'Carnet partagé' : stateNames[expedition.state]}</span>
          </li>
        ))}
      </ul> : <Empty>Aucune expédition ni carnet partagé.</Empty>}
    </Panel>
  )
}

function ShareNotebook({ expedition, back }: { expedition: Expedition; back: string }) {
  const recipients = expedition.recipients.filter(person => !expedition.shares.some(share => share.person === person.id))
  return (
    <Panel title="Partager ce carnet">
      {recipients.length > 0 && (
        <Form action="exploration" back={back} values={{ operation: 'partager', id: expedition.id }}>
          <Select name="destinataire" label="Destinataire du carnet" items={recipients.map(({ id, name }) => [id, name])} required />
          <Btn>Partager le carnet</Btn>
        </Form>
      )}
      {expedition.shares.map(share => (
        <Form key={share.person} action="exploration" back={back} values={{ operation: 'retirer-partage', id: expedition.id, destinataire: share.person }}>
          <Btn quiet>Retirer le partage avec {share.name}</Btn>
        </Form>
      ))}
      {!recipients.length && !expedition.shares.length && <Empty>Aucun destinataire disponible.</Empty>}
    </Panel>
  )
}

function ExpeditionView({ expedition }: { expedition: Expedition }) {
  const back = expeditionPath(expedition.id)
  const values = { id: expedition.id, version: expedition.revision }
  return (
    <>
      <p>
        <a href={'/atlas/' + encodeURIComponent(expedition.world)}>{expedition.worldName}</a>
        {' · '}{stateNames[expedition.state]}
        {expedition.isOwner && (expedition.auraFree ? ' · sans coût en Aura' : ` · ${expedition.cost} PA engagés`)}
      </p>
      {expedition.state === 'active' && expedition.isOwner && <Panel title={`Étape ${expedition.step + 1}`}>
        {expedition.prompt && <p className="prose">{expedition.prompt}</p>}
        {expedition.canChoose ? <div className="actions expedition-decisions">
          {expedition.choices.map(({ id, label }) => (
            <Form key={id} action="exploration" back={back} values={{ ...values, operation: 'choisir', choix: id }}>
              <Btn>{label}</Btn>
            </Form>
          ))}
        </div> : <p>La reprise est momentanément indisponible.</p>}
        {expedition.canAbandon && <details className="record">
          <summary>Abandonner l’expédition</summary>
          <Form action="exploration" back={back} values={{ ...values, operation: 'abandonner' }}>
            <Btn quiet>Confirmer l’abandon</Btn>
          </Form>
        </details>}
      </Panel>}
      {(expedition.results.length > 0 || expedition.state !== 'active') && (
        <Panel title="Résultats de l’expédition">
          {expedition.results.length > 0 ? <ol className="political-ledger">
            {expedition.results.map(result => (
              <li key={result.step}><h3>{result.label}</h3><p className="prose">{result.outcome}</p></li>
            ))}
          </ol> : <Empty>Aucun résultat enregistré.</Empty>}
          {expedition.isOwner && expedition.finds.length > 0 && <div>
            <h3>Collecte</h3>
            <ul className="eco-list">{expedition.finds.map(({ item, quantity }) => item && (
              <li key={item}><a href={'/jeu/possessions?objet=' + encodeURIComponent(item)}>Consulter dans mes possessions</a><b>× {quantity}</b></li>
            ))}</ul>
          </div>}
        </Panel>
      )}
      {expedition.canShare && <ShareNotebook expedition={expedition} back={back} />}
      {expedition.isOwner && expedition.state === 'terminée' && (
        <p><a href="/bibliotheque/wiki/cartographie">Rubrique Cartographie de la Grande Bibliothèque</a></p>
      )}
      <a href={explorerPath}>Revenir au carnet d’exploration</a>
    </>
  )
}

export async function ExplorationPage({ a, q }: { a: Actor; q: Search }) {
  const db = pool()
  const aura = await auraEnabled(db)
  if (q.expedition && !uuid.test(q.expedition)) notFound()
  const [desk, expedition] = await Promise.all([
    explorationDesk(db, a), q.expedition ? explorationDetail(db, a, q.expedition) : null,
  ])
  if (q.expedition && !expedition) notFound()
  if (!desk) return <Page title="Expéditions" kicker="Atlas impérial"><Panel><p>Le registre d’exploration n’est pas accessible à votre personnage actuellement.</p><a href="/atlas">Retour à la carte stellaire</a></Panel></Page>
  return (
    <Page title={expedition?.title || 'Exploration planétaire'} kicker="Atlas impérial · Carnet de voyage" room={rooms.atlas}>

      <nav className="subnav" aria-label="Exploration et déplacements">
        <a href={explorerPath} aria-current={expedition ? undefined : 'page'}>Exploration</a>
        <a href="/jeu/professions?vue=expeditions">Bureau des Explorateurs</a>
        <a href="/jeu/secrets?vue=expeditions">Demandes de missions</a>
      </nav>
      {expedition ? <ExpeditionView expedition={expedition} /> : <>
        <Panel title={desk.auraFree ? 'Position et exploration' : 'Position et points d’activité'}>
          {desk.enRoute ? <p>En transit · <a href="/jeu/voyages">Suivre mon voyage</a></p>
            : desk.world && desk.worldName ? <p>Votre position · <a href={'/atlas/' + encodeURIComponent(desk.world)}>{desk.worldName}</a></p>
              : <p>Aucune position accessible pour une expédition.</p>}
          {!desk.enabled && <p>Les départs d’expédition ne sont pas ouverts pour ce cycle.</p>}
          {desk.enabled && !desk.canExplore && <p>Les départs d’expédition sont réservés aux Explorateurs.</p>}
          {desk.auraFree && <p>Les Explorateurs peuvent tenir un carnet personnel et visiter les sites dans la limite des places et des autorisations disponibles.</p>}
          {!desk.auraFree && desk.cost !== null && desk.available !== null && <ul className="eco-list">
            <li><span>Points d’activité disponibles</span><b>{desk.available} PA</b></li>
            <li><span>Coût d’une expédition</span><b>{desk.cost} PA</b></li>
          </ul>}
        </Panel>
        <Notebook desk={desk} />
        {desk.enabled && desk.canExplore && !desk.enRoute && <SiteCards desk={desk} />}
      </>}
    </Page>
  )
}

type SiteOffice = NonNullable<Awaited<ReturnType<typeof explorationSiteOffice>>>
type OfficeSite = SiteOffice['sites'][number]

function SiteEditor({ office, site }: { office: SiteOffice; site?: OfficeSite }) {
  const source = site?.draft || site?.published
  const id = site?.id || randomUUID()
  const models: [string, string][] = office.models.map(model => [model.id + '/' + model.version, model.name + ' · v' + model.version])
  return (
    <Form action="exploration-site" back={sitePath(id)} values={{
      operation: 'préparer', site: id, version: site?.draft?.version || 0, revision: site?.draft?.revision || 0,
    }}>
      {site ? <>
        <input type="hidden" name="monde" value={site.world} />
        <p>Monde de l’Atlas · {office.worlds.find(world => world.id === site.world)?.name || site.world}</p>
      </> : <Select name="monde" label="Monde de l’Atlas" items={office.worlds.map(({ id, name }) => [id, name])} required />}
      <Input name="titre" label="Nom du site" value={source?.title} max={160} required />
      <label>Description visible aux explorateurs<textarea name="description" defaultValue={source?.description} rows={3} maxLength={1000} required /></label>
      <Select name="visibilite" label="Accès à la piste" items={[
        ['private', 'Personnages auxquels la piste est confiée'], ['public', 'Tout explorateur habilité'],
      ]} value={source?.visibility || 'private'} empty={null} />
      <Select name="protege" label="Autorisation de prospection" items={[
        ['non', 'Site sans autorisation locale'], ['oui', 'Site protégé par une autorisation locale'],
      ]} value={source?.protected ? 'oui' : 'non'} empty={null} />
      <label>Capacité du site par cycle<input type="number" name="capacite" min="1" max="40" step="1" defaultValue={source?.capacity ?? 1} required /></label>
      {([1, 2] as const).map(number => {
        const step = source?.steps?.[number - 1]
        return (
          <fieldset key={number}>
            <legend>Étape {number}</legend>
            <label>Scène de l’étape {number}<textarea name={'etape' + number} defaultValue={step?.prompt} rows={3} maxLength={1400} required /></label>
            {(['a', 'b'] as const).map(letter => {
              const suffix = `${number}${letter}`
              const choice = step?.choices.find(candidate => candidate.id === letter)
              const label = `${number}${letter.toUpperCase()}`
              return (
                <fieldset key={suffix}>
                  <legend>Choix {label}</legend>
                  <Input name={'choix' + suffix} label={`Action proposée ${label}`} value={choice?.label} max={140} required />
                  <label>Issue du choix {label}<textarea name={'issue' + suffix} defaultValue={choice?.outcome} rows={3} maxLength={1400} required /></label>
                  {number === 2 && <>
                    <Select name={'modele' + suffix} label={`Composant récolté ${label}`} items={models}
                      value={choice?.model ? choice.model.id + '/' + choice.model.version : ''} empty="Aucun composant" />
                    <label>Quantité récoltée {label}<input type="number" name={'quantite' + suffix} min="1" max="10" step="1" defaultValue={choice?.quantity} /></label>
                  </>}
                </fieldset>
              )
            })}
          </fieldset>
        )
      })}
      <Btn>Enregistrer le brouillon</Btn>
    </Form>
  )
}

function SiteGrants({ office, site, registrar, kind }: { office: SiteOffice; site: OfficeSite; registrar: boolean; kind: 'knowledge' | 'permit' }) {
  if (!site.published || site.retired || (kind === 'knowledge' ? !registrar || site.published.visibility !== 'private' : !site.mayAuthorize)) return null
  const registered = office.grants.filter(grant => grant.site === site.id && grant.kind === kind && grant.active)
  const people = office.people.filter(person => !registered.some(grant => grant.person === person.id))
  const knowledge = kind === 'knowledge'
  const back = sitePath(site.id)
  return (
    <details className="record">
      <summary>{knowledge ? 'Accès à la piste privée' : 'Autorisations de prospection'}</summary>
      {people.length > 0 && (
        <Form action="exploration-site" back={back} values={{ operation: knowledge ? 'confier' : 'autoriser', site: site.id }}>
          <Select name="personne" label={knowledge ? 'Personnage auquel confier la piste' : 'Personnage autorisé à prospecter'} items={people.map(({ id, name }) => [id, name])} required />
          <Btn>{knowledge ? 'Confier la piste' : 'Autoriser la prospection'}</Btn>
        </Form>
      )}
      {registered.map(grant => (
        <Form key={grant.person} action="exploration-site" back={back} values={{
          operation: knowledge ? 'révoquer' : 'retirer-autorisation', site: site.id, personne: grant.person,
        }}>
          <Btn quiet>{knowledge ? 'Retirer la piste à ' : 'Retirer l’autorisation de '}{grant.name}</Btn>
        </Form>
      ))}
      {!people.length && !registered.length && <Empty>Aucun personnage disponible.</Empty>}
    </details>
  )
}

export async function ExplorationOffice({ a, q = {} }: { a: Actor; q?: Search }) {
  const office = await explorationSiteOffice(pool(), a)
  if (!office) notFound()
  const registrar = office.staff
  return (
    <Page title={registrar ? 'Régie de l’exploration' : 'Autorisations de prospection'} kicker={registrar ? 'Campagne d’essai' : 'Exploration planétaire'} room={rooms.atlas}>
      <nav className="subnav" aria-label="Exploration et autorisations">
        <a href="/jeu/exploration">Mon carnet d’exploration</a>
        {registrar ? <a href="/regie/economie-individuelle">Paramètres économiques</a> : <a href="/jeu/ma-maison">Ma Maison</a>}
      </nav>
      {registrar && <Panel title="Préparer un site d’exploration">
        <details className="record"><summary>Créer un site</summary><SiteEditor office={office} /></details>
      </Panel>}
      <Panel title={registrar ? 'Sites d’exploration' : 'Sites protégés sous votre contrôle'}>
        {!office.sites.length && <Empty>Aucun site accessible dans cet espace.</Empty>}
        {office.sites.map(site => {
          const source = site.draft || site.published
          if (!source) return null
          const published = site.published
          const back = sitePath(site.id)
          return (
            <details className="record" key={site.id} open={q.site === site.id}>
              <summary>{source.title} · {site.retired ? 'Retiré' + (site.draft ? ' · Brouillon' : '') : site.draft ? 'Brouillon' : 'Publié'}</summary>
              {source.description && <p>{source.description}</p>}
              {registrar && (
                <>
                  <details className="record"><summary>{site.draft ? 'Modifier le brouillon' : 'Préparer une nouvelle version'}</summary>
                    <SiteEditor office={office} site={site} />
                  </details>
                  {site.draft && <Form action="exploration-site" back={back} values={{
                    operation: 'publier', site: site.id, version: site.draft.version, revision: site.draft.revision,
                  }}><Btn>Publier le site</Btn></Form>}
                  {published && !site.retired && <Form action="exploration-site" back={back} values={{
                    operation: 'retirer', site: site.id, version: published.version, revision: published.revision,
                  }}><Btn quiet>Retirer le site</Btn></Form>}
                </>
              )}
              <SiteGrants office={office} site={site} registrar={registrar} kind="knowledge" />
              <SiteGrants office={office} site={site} registrar={registrar} kind="permit" />
            </details>
          )
        })}
      </Panel>
    </Page>
  )
}
