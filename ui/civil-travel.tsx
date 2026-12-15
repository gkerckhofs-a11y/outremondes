import { randomUUID } from 'node:crypto'
import { redirect } from 'next/navigation'
import { catalogue } from '../lib/catalogue'
import { observatoryData } from '../lib/observatoire'
import { Observatory } from './observatoire'
import { PassageOffice } from './passage-notices'
import { passageOfficePath } from '../lib/passage-notices'
import { civilTravelDesk, civilTravelPreview } from '../lib/civil-travel'
import { pool, type Actor } from '../lib/db'
import { systemById } from '../lib/gate-network'
import { Btn, Empty, Form, LinkBtn, Page, Panel, Select, type Search } from './shared'

const travelPath = '/jeu/voyages'
const crossingAction = 'voyage-civil'
const brusselsTime = new Intl.DateTimeFormat('fr-BE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Brussels',
})

type Desk = NonNullable<Awaited<ReturnType<typeof civilTravelDesk>>>
type Journey = Desk['journeys'][number]
type Route = Desk['routes'][number]

const stateNames = {
  devis: 'Devis',
  'en cours': 'En cours',
  arrivé: 'Arrivée enregistrée',
  annulé: 'Annulé',
} as const

function duration(minutes: number) {
  const hours = Math.floor(minutes / 60), remaining = minutes % 60
  if (!hours) return remaining + ' min'
  return hours + ' h' + (remaining ? ' ' + remaining + ' min' : '')
}

function Ticket({ voyage, desk }: { voyage: Journey; desk: Desk }) {
  const route = voyage.routeLabels.join(' → ')
  const terms = { cycle: desk.cycle, id: voyage.id }
  const state = voyage.state === 'devis' && !voyage.canCancel ? 'Devis expiré' : stateNames[voyage.state]
  return (
    <article className="article">
      <h3>{voyage.originName} → {voyage.destinationName}</h3>
      <p className="meta">{state} · {voyage.fare} C · {duration(voyage.minutes)}</p>
      {voyage.route.length > 1 && <p>Itinéraire · {route}</p>}
      <p>Compte de paiement · {voyage.payer}</p>
      {voyage.state === 'devis' && voyage.canCancel && voyage.quoteExpiresAt && (
        <p>Devis valable jusqu’au {brusselsTime.format(new Date(voyage.quoteExpiresAt))}.</p>
      )}
      {voyage.state === 'en cours' && voyage.arriveAt && (
        <p>Arrivée prévue le {brusselsTime.format(new Date(voyage.arriveAt))}.</p>
      )}
      {voyage.state === 'arrivé' && voyage.settledAt && (
        <p>Arrivée le {brusselsTime.format(new Date(voyage.settledAt))}.</p>
      )}
      {voyage.canConfirm && (
        <Form action={crossingAction} back={travelPath} values={{ ...terms, operation: 'confirmer' }}>
          <p>Votre confirmation fait partir votre personnage et réserve {voyage.fare} C. La durée prévue est de {duration(voyage.minutes)}. À l’arrivée, sa position sera enregistrée sur {voyage.destinationName}. Si vous annulez avant l’heure d’arrivée, vous récupérez cette somme.</p>
          {desk.corsairs && voyage.route.length>1 && <fieldset><legend>Scène corsaire facultative</legend>
            <label><input type="checkbox" name="corsaires" value="oui"/> J’accepte une éventuelle rencontre corsaire sur ce voyage.</label>
            <p>Le prix du voyage reste le même. La scène dure au maximum 48 h. Vous pouvez la quitter à tout moment et toute contribution reste facultative. <a href="/jeu/corsaires">Consulter les compagnies et les conditions</a></p></fieldset>}
          <Btn>Confirmer et réserver le voyage</Btn>
        </Form>
      )}
      {voyage.canCancel && (
        <Form action={crossingAction} back={travelPath} values={{ ...terms, operation: 'annuler' }}>
          <Btn quiet>{voyage.state === 'devis' ? 'Annuler le devis' : 'Annuler le voyage'}</Btn>
        </Form>
      )}
    </article>
  )
}

function FoundRoute({ route, destination, desk }: { route: Route; destination: string; desk: Desk }) {
  const eligible = desk.finance.filter((option) => Number(option.available) >= route.fare)
  return (
    <article className="pro-card">
      <h3>{route.kind === 'local' ? 'Liaison locale' : route.systems.map((system) => system.name).join(' → ')}</h3>
      <p className="meta">{route.fare} C · {duration(route.minutes)}</p>
      {eligible.length ? (
        <Form action={crossingAction} back={travelPath} values={{
          operation: 'préparer', cycle: desk.cycle, id: randomUUID(), destination, itineraire: route.key,
        }}>
          <Select
            name="compte"
            label="Compte de paiement"
            items={eligible.map((option): [string, string] => [option.id, option.name + ' · ' + option.available + ' C disponibles'])}
            required
            empty={eligible.length > 1 ? 'Choisir un compte' : null}
          />
          <Btn>Préparer le devis</Btn>
        </Form>
      ) : <p>Aucun compte habilité ne couvre ce tarif.</p>}
    </article>
  )
}

function TravelMapLink({ initial = false, selected }: { initial?: boolean; selected?: string }) {
  const href = travelPath + '?vue=atlas' + (selected ? '&monde=' + encodeURIComponent(selected) : '')
  return (
    <a className="observatory-entry travel-map-entry" id="choose-in-atlas" href={href}>
      <svg className="orbital-mark" viewBox="0 0 64 64" aria-hidden="true"><use href="/icon.svg#rose" /></svg>
      <span>
        <strong>{initial ? 'Choisir mon monde de départ en 3D' : 'Choisir ma destination en 3D'}</strong>
        {initial
          ? 'Repérez votre monde dans l’Atlas. Vous confirmerez votre position au bureau des voyages.'
          : 'Survolez les mondes et consultez les étapes, la durée et le prix du voyage avant de demander un devis.'}
      </span>
      <span className="enter">Ouvrir l’Atlas</span>
    </a>
  )
}

export async function CivilTravel({ a, q }: { a: Actor; q: Search }) {
  if(q.vue==='passeurs')return <PassageOffice a={a} q={q}/>
  if (q.vue === 'atlas') {
    const db = pool()
    const preview = await civilTravelPreview(db, a)
    if (!preview) redirect(travelPath)
    const data = await observatoryData(db)
    return <Observatory signedIn voyages data={data} travel={preview} duchies={catalogue.houses.map(h => h.id)} />
  }
  const desk = await civilTravelDesk(pool(), a, q.destination || undefined)
  if (!desk) return (
    <Page title="Voyages civils" kicker="Portes du Ciel">
      <Panel><p>Vous n’avez pas accès aux voyages civils pour le moment.</p><LinkBtn href="/atlas">Consulter l’Atlas</LinkBtn> <LinkBtn href={passageOfficePath} quiet>Bureau des Passeurs</LinkBtn></Panel>
    </Page>
  )

  const onWorld = desk.worlds.find((world) => world.id === desk.presence.world)
  const destination = desk.worlds.find((world) => world.id === q.destination && world.id !== desk.presence.world)
  const departure = desk.presence.world ? undefined : desk.worlds.find(world => world.id === q.depart)
  const current = desk.journeys.find((voyage) => voyage.id === desk.presence.tripId && voyage.state === 'en cours')
  const history = desk.journeys.filter((voyage) => voyage.id !== current?.id)
  const worldOptions = desk.worlds
    .filter((world) => world.id !== desk.presence.world)
    .map((world): [string, string] => [
      world.id, world.name + (world.system ? ' · ' + (systemById.get(world.system)?.name ?? world.system) : ''),
    ])

  return (
    <Page title="Voyages civils" kicker="Transport de mon personnage"
      intro="Déplacez votre personnage d’un monde à l’autre. Consultez le prix en crédits et la durée du trajet, puis confirmez votre départ auprès des Passeurs.">
      <nav className="actions" aria-label="Navigation des voyages">
        <LinkBtn href="/atlas/reseau" quiet>Réseau des Portes du Ciel</LinkBtn>
        <LinkBtn href={passageOfficePath} quiet>Bureau des Passeurs · avis de traversée</LinkBtn>
        {desk.presence.world && !desk.presence.enRoute && <LinkBtn href="/jeu/exploration" quiet>Explorer ce monde</LinkBtn>}
      </nav>
      <p>Les itinéraires et tarifs proposés ici tiennent compte de la position de votre personnage et des liaisons accessibles. Consulter les trajets et préparer un devis est gratuit.</p>
      <details className="panel">
        <summary>À quoi sert le transport de mon personnage ?</summary>
        <p>À l’arrivée, le monde choisi devient la nouvelle position de votre personnage. Un Explorateur doit être sur le monde d’un site pour y engager une exploration. Certaines fabrications demandent aussi de rejoindre un atelier, un laboratoire ou un salon auquel vous avez accès.</p>
        <p>Seule la confirmation du départ réserve les crédits et lance le voyage. L’heure d’arrivée prévue s’affiche ensuite dans le suivi.</p>
        <p>Pour les <a href="/rencontres">rencontres GN</a>, consultez les modalités de la fiche : sur place, en ligne ou en hybride. L’inscription et la validation de présence ne demandent actuellement aucun voyage civil préalable.</p>
      </details>

      {(desk.corsairs||desk.corsairHistory) && <p><a href="/jeu/corsaires">Incidents et négociations de voyage</a></p>}
      <Panel id="position" title={desk.presence.enRoute ? 'Voyage en cours' : 'Votre position'}>
        {current ? <Ticket voyage={current} desk={desk} /> : desk.presence.enRoute ? (
          <p>Vous êtes en route.{desk.presence.arrivalAt && ' Arrivée prévue le ' + brusselsTime.format(new Date(desk.presence.arrivalAt)) + '.'}</p>
        ) : desk.presence.world ? (
          onWorld ? <p>{onWorld.name}{onWorld.system && ' · ' + (systemById.get(onWorld.system)?.name ?? onWorld.system)}</p>
          : <p>Votre monde actuel est enregistré.</p>
        ) : (
          <p>Avant de partir, indiquez sur quel monde vous vous trouvez.</p>
        )}
        {desk.presence.enRoute && desk.presence.tripId && (
          <Form action={crossingAction} back={travelPath} values={{
            operation: 'actualiser', id: desk.presence.tripId, cycle: desk.cycle,
          }}>
            <Btn quiet>Actualiser le suivi</Btn>
          </Form>
        )}
        {desk.canBook && !desk.presence.world && worldOptions.length > 0 && (
          <>
            <TravelMapLink initial selected={departure?.id} />
            <Form action={crossingAction} back={travelPath} values={{ operation: 'se-localiser', cycle: desk.cycle }}>
              <Select name="monde" label="Monde de départ" value={departure?.id} items={worldOptions} required />
              <p>Vous ne pouvez fixer votre première position qu’une seule fois.</p>
              <Btn>Indiquer mon monde de départ</Btn>
            </Form>
          </>
        )}
        {desk.expeditionActive && <p>Terminez votre exploration avant de préparer un voyage.</p>}
        {!desk.enabled && <p>Les réservations de voyages civils sont fermées pour ce cycle.</p>}
      </Panel>

      {desk.canBook && desk.presence.world && !desk.presence.enRoute && (
        <Panel title="Préparer un voyage">
          {worldOptions.length > 0 && onWorld && <TravelMapLink selected={destination?.id} />}
          {worldOptions.length ? (
            <form className="form" method="get" action={travelPath}>
              <Select name="destination" label="Destination" value={destination?.id} items={worldOptions} required />
              <Btn>Voir les itinéraires et tarifs</Btn>
            </form>
          ) : <Empty>Aucune autre destination n’est accessible.</Empty>}
          {destination && (
            <section id="itineraires">
              <h3>Itinéraires vers {destination.name}</h3>
              <p>Les tarifs ci-dessous couvrent le trajet complet, escales comprises.</p>
              {desk.routes.length ? (
                <div className="pro-directory">
                  {desk.routes.map((route) => <FoundRoute key={route.key} route={route} destination={destination.id} desk={desk} />)}
                </div>
              ) : <Empty>Aucune liaison civile ne dessert ce monde actuellement.</Empty>}
            </section>
          )}
        </Panel>
      )}

      {desk.quotes.length > 0 && (
        <Panel title="Devis de voyage">
          {desk.quotes.map((quote) => <Ticket key={quote.id} voyage={quote} desk={desk} />)}
        </Panel>
      )}
      {history.length > 0 && (
        <Panel title="Historique de vos voyages">
          {history.map((voyage) => <Ticket key={voyage.id} voyage={voyage} desk={desk} />)}
        </Panel>
      )}
    </Page>
  )
}
