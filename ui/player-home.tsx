import { CollectionCard } from './editorial-art'
import { courtArt } from '../lib/editorial-art'
import { redirect } from 'next/navigation'
import { one, pool, rows, type Actor } from '../lib/db'
import { dailyAgenda, type DailyItem } from '../lib/daily-agenda'
import { houseRoom } from '../lib/court'
import { economyTest, latestCycle } from '../lib/economy-ledger'
import { auraBalance } from '../lib/aura'
import { recognizedHouseTitle } from '../lib/recognized-ranks'
import { individualModule } from '../lib/individual-modules'
import { member } from '../lib/politics'
import { oraclePath, oracleReader } from '../lib/oracle-recipe'
import { catalogue, skills } from '../lib/catalogue'
import { entryUrl, jobNotes } from '../lib/profession-guide'
import { JobPortrait } from './job-portrait'
import { Empty, Page, Panel, Portrait } from './shared'
import { courtCollections, courtTabs } from '../lib/section-navigation'
import { CareerWorkbench } from './career-workbench'
import {comptoirEnabled,comptoirPath} from '../lib/comptoirs-rules'
const date = new Intl.DateTimeFormat('fr-BE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Brussels',
})
function Schedule({ items, empty }: { items: DailyItem[]; empty: string }) {
  if (!items.length) return <Empty>{empty}</Empty>
  return (
    <ul className="player-tasks">
      {items.map((i) => (
        <li key={i.key}>
          <a href={i.href}>{i.label}</a>
          {i.when && <time dateTime={i.when.toISOString()}>{date.format(i.when)}</time>}
        </li>
      ))}
    </ul>
  )
}
export async function Today({ a }: { a: Actor }) {
  const db = pool(),
    p = await member(db, a.id)
  if (!p) redirect('/accueil')
  const pilot = await economyTest(db)
  const [room, profile, day, news, cycle, aura, oracle] = await Promise.all([
    houseRoom(db, p.house),
    one(
      db,
      "SELECT p.sheet->>'formeAdresse' address,p.sheet->>'portrait' portrait,act.kind,               CASE WHEN (SELECT mode FROM launch_v54 WHERE singleton)<>'legacy' THEN coalesce(fr.rank,act.details->>'rang') ELSE act.details->>'rang' END rank FROM people p        LEFT JOIN titles t ON t.person=p.id AND t.house=p.house AND t.ended_at IS NULL        LEFT JOIN acts act ON act.id=t.act AND act.house=t.house LEFT JOIN house_ranks_v54 fr ON fr.id=t.house WHERE p.account=$1",
      [a.id],
    ),
    dailyAgenda(db, a.id, p.house, pilot),
    rows(
      db,
      'SELECT id,title,publish_at FROM imperial_dispatches WHERE NOT withdrawn AND publish_at<=now() ORDER BY publish_at DESC,id LIMIT 4',
    ),
    pilot ? latestCycle(db) : undefined,
    auraBalance(db, a, p.person),
    oracleReader(db,a),
  ])
  const title = p.lord ? recognizedHouseTitle(p.house, profile?.kind, profile?.rank, profile?.address) : ''
  return (
    <Page
      title="Aujourd’hui"
      room={room}
      kicker={['Maison ' + room?.name, title, p.name].filter(Boolean).join(' · ')}
      intro={cycle ? 'Cycle ' + cycle.number + ' · ' + cycle.state : 'Dans l’attente du premier cycle'}
    >
      {profile?.portrait && <Portrait id={profile.portrait} name={p.name}/>}
      {(aura || oracle) && <Panel title="Mon Nexus">
        {aura && <p><strong>{aura.available}</strong> {aura.available === 1 ? 'point d’Aura disponible' : 'points d’Aura disponibles'}</p>}
        <div className="actions">
          {aura && <a href="/jeu/patrimoine">Ouvrir mon Nexus</a>}
          {oracle && <a href={oraclePath}>Interroger l’Oracle</a>}
        </div>
      </Panel>}
      <Panel title="Actions en attente">
        <Schedule items={day.actions} empty="Aucune décision à prendre pour le moment." />
        <a href="/jeu/correspondances">Ouvrir mes correspondances</a>
      </Panel>
      <Panel title="Agenda">
        <Schedule items={day.agenda} empty="Votre agenda est libre." />
        <a href="/jeu/politique?vue=saison">Ma saison mondaine</a>
      </Panel>
      <Panel title="Actualités">
        {news.length ? (
          <ul>
            {news.map((n) => (
              <li key={n.id}>
                <a href={'/actualite#annonce-' + n.id}>{n.title}</a>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Aucune annonce publiée.</Empty>
        )}
        <a href="/gazette">Lire la Gazette</a>
      </Panel>
      <nav className="actions" aria-label="Mes raccourcis">
        <a href="/jeu/ma-maison">Ma Maison</a>
        {pilot && <a href="/personnage?onglet=carriere">Mon bureau de métier</a>}
        <a href="/personnage">Mon personnage</a>
      </nav>
    </Page>
  )
}
export async function Career({ a }: { a: Actor }) {
  return <CareerWorkbench a={a}/>
}
export function CourtHub() {
  return <Page title="Vie impériale" intro="Institutions, décisions, rencontres et vie des mondes : choisissez une rubrique." cover={courtArt.accueil}>
    {comptoirEnabled()&&<Panel title="Boutiques de l’Imperium"><p>Choisissez une enseigne pour découvrir les marchandises en stock et les acheter avec vos crédits.</p><a className="button" href={comptoirPath}>Toutes les boutiques</a></Panel>}
    <div className="section-collections">
      {courtCollections.map(collection=>{
        const tab=courtTabs.find(t=>t.id===collection.id)!
        return <CollectionCard key={tab.id} href={tab.href} label={tab.label} description={collection.description} art={courtArt[collection.id==='atlas'?'carte':collection.id]}/>
      })}
    </div>
  </Page>
}
