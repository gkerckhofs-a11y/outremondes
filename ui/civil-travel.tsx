import { catalogue } from '../lib/catalogue'
import { observatoryData } from '../lib/observatoire'
import { Observatory } from './observatoire'
import { civilTravelMap, settleOwnCivilArrival } from '../lib/civil-travel'
import { pool, transaction, type Actor } from '../lib/db'
import { LinkBtn, Page, Panel, type Search } from './shared'
import { TravelFallback } from './travel-fallback'
import { PassageOffice } from './passage-notices'
import { passageOfficePath } from '../lib/passage-notices'

export async function CivilTravel({ a, q }: { a: Actor; q: Search }) {
  if(q.vue==='passeurs')return <PassageOffice a={a} q={q}/>
  // A return to the dashboard or Atlas after the scheduled arrival settles
  // only this character's trip using the existing economic transaction.
  const travel = await transaction(async db=>{
    await settleOwnCivilArrival(db,a)
    return civilTravelMap(db,a)
  })
  if (!travel) return <Page title="Voyages civils" kicker="Portes du Ciel">
    <Panel><p>Le registre des voyages n’est pas encore accessible à votre personnage.</p><LinkBtn href="/atlas">Consulter l’Atlas</LinkBtn> <LinkBtn href="/personnage?onglet=nexus">Mon Nexus</LinkBtn> <LinkBtn href={passageOfficePath} quiet>Bureau des Passeurs</LinkBtn></Panel>
  </Page>
  const selected = q.monde || q.destination || q.depart || undefined
  if(q.vue==='liste')return <Page title="Voyager"><TravelFallback travel={travel} selected={selected} billet={q.billet}/></Page>
  const data = await observatoryData(pool())
  return <Observatory signedIn voyages data={data} travel={travel} duchies={catalogue.houses.map(h => h.id)}
    initialWorld={selected} mobileTravelDefault={!q.vue&&!q.billet&&!q.animation} fallback={<TravelFallback travel={travel} selected={selected} billet={q.billet} fallback/>}/>
}
