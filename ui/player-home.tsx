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
      "SELECT p.sheet->>'formeAdresse' address,p.sheet->>'portrait' portrait,act.kind,               act.details->>'rang' rank FROM people p        LEFT JOIN titles t ON t.person=p.id AND t.house=p.house AND t.ended_at IS NULL        LEFT JOIN acts act ON act.id=t.act AND act.house=t.house WHERE p.account=$1",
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
      intro={cycle ? 'Cycle ' + cycle.number + ' · ' + cycle.state : 'Préparation de la campagne'}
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
        <Schedule items={day.agenda} empty="Aucune échéance inscrite à votre agenda." />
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
        {pilot && <a href="/jeu/professions?origine=personnage">Mes activités professionnelles</a>}
        <a href="/personnage">Mon personnage</a>
      </nav>
    </Page>
  )
}
export async function Career({ a }: { a: Actor }) {
  const db = pool(),
    p = await one(db, "SELECT profession,skills FROM people WHERE account=$1 AND state='actif'", [a.id])
  if (!p) redirect('/accueil')
  const job = catalogue.jobs.find((j) => j.id === p.profession)
  return (
      <Panel title={job?.name || 'Profession'}>
        {job && (
          <>
            <JobPortrait id={job.id} small/>
            <p>{jobNotes[job.id]?.[1]}</p>
            <a href={entryUrl('metiers', job.id) + '?origine=personnage'}>Lire la fiche métier</a>
          </>
        )}
        <h3>Compétences acquises</h3>
        {!p.skills.length && <Empty>Aucune compétence acquise.</Empty>}
        <ul>
          {p.skills.map((id: string) => (
            <li key={id}>
              <a href={entryUrl('competences', id) + '?origine=personnage'}>{skills.get(id)?.name || id}</a>
            </li>
          ))}
        </ul>
        <nav className="player-local" aria-label="Outils du métier">
          {(await economyTest(db)) && <>
            <a href="/jeu/professions?origine=personnage">Ouvrir mes activités professionnelles</a>
            <a href="/jeu/professions?vue=parcours&origine=personnage">Apprentissage et compétences</a>
          </>}
          {(await individualModule(db, 'ateliers')) && (
            <a href="/jeu/ateliers?origine=personnage">Mon atelier et mon grimoire</a>
          )}
          {(await individualModule(db, 'santé')) && <a href="/jeu/sante?origine=personnage">Santé de mon personnage</a>}
          {await individualModule(db, 'voyages') && <a href="/jeu/voyages?origine=personnage">Mes voyages</a>}
          {await individualModule(db, 'exploration') && <a href="/jeu/exploration?origine=personnage">Mon carnet d’exploration</a>}
        </nav>
      </Panel>
  )
}
export function CourtHub() {
  return (
    <Page title="Vie impériale">
      <Panel title="Institutions et décisions">
        <nav className="player-local">
          <a href="/institutions/couronne">La Couronne</a>
          <a href="/institutions/gouvernement">Gouvernement impérial</a>
          <a href="/jeu/casting">Casting des dynasties</a>
          <a href="/institutions">Guildes et ordres de chevalerie</a>
          <a href="/jeu/politique?vue=lois&chambre=lords">Chambre des Lords</a>
          <a href="/jeu/politique?vue=lois&chambre=guildes">Chambre des Guildes</a>
          <a href="/jeu/politique?vue=lois">Dossiers législatifs</a>
        </nav>
      </Panel>
      <Panel title="Vie de cour">
        <nav className="player-local">
          <a href="/jeu/politique?vue=agora">Agora</a>
          <a href="/jeu/politique?vue=saison">Saison mondaine</a>
          <a href="/jeu/rumeurs">Livre des rumeurs</a>
          <a href="/jeu/encheres">Ventes aux enchères</a>
          <a href="/gazette">Gazette impériale</a>
          <a href="/rencontres">Rencontres GN</a>
        </nav>
      </Panel>
    </Page>
  )
}
