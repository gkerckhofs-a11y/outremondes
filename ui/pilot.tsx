import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { rooms } from '../lib/court'
import { economyTest } from '../lib/economy-ledger'
import {
  decisions,
  pilotHouseChoices,
  pilotPath,
  readings,
  reviews,
  runs,
} from '../lib/pilot-observation'
import { resultsWithHistory } from '../lib/pilot-results'
import { Area, Btn, Form, Input, Page, Panel, Select, type R, type Search } from './shared'
const reportLink = (id: string, cycle: number) => pilotPath + '?suivi=' + id + '&cycle=' + cycle
function Register({ choices, first }: { choices: R[]; first: number }) {
  return (
    <Panel title="Préparer quatre cycles">
      {choices.length < 3 ? (
        <p>
          Maisons reconnues disponibles · {choices.length}. Il en faut au moins trois pour préparer le suivi.
        </p>
      ) : (
        <Form
          action="suivi-pilote"
          back={pilotPath}
          values={{ operation: 'préparer', id: randomUUID(), premier: first }}
        >
          <fieldset>
            <legend>Sélectionnez trois à six nouvelles Maisons reconnues</legend>
            {choices.map((h) => (
              <label key={h.id}>
                <input type="checkbox" name="maisons" value={h.id} />
                {h.name}
              </label>
            ))}
          </fieldset>
          <p>
            Les relevés commenceront à l’ouverture du cycle {first} et se termineront à la clôture du
            cycle {first + 3}.
          </p>
          <Btn>Préparer le suivi</Btn>
        </Form>
      )}
    </Panel>
  )
}
function HouseResult({ r, opening }: { r: R; opening?: R }) {
  const regained = opening?.ancestral_control === false && r.ancestral_control === true,
    lost = opening?.ancestral_control === true && r.ancestral_control === false
  return (
    <details className="panel">
      <summary>
        <strong>{r.house_name}</strong> · Fiefs titrés sous contrôle · {r.held_titles} sur {r.titled}
      </summary>
      <p>
        {r.mode || 'Aucun mode enregistré à l’ouverture'} · Personnages actifs au relevé · {r.members}.
      </p>
      {r.without_title && <p>La Maison ne détient aucun titre foncier.</p>}
      {r.streak > 0 && (
        <p>Clôtures consécutives sans contrôle de ses propres fiefs · {r.streak}.</p>
      )}
      <p>
        Fief ancestral ·{' '}
        {r.ancestral_control === null
          ? 'aucun fief ancestral enregistré'
          : regained
          ? 'repris depuis l’ouverture'
          : lost
          ? 'perdu depuis l’ouverture'
          : r.ancestral_control
          ? 'contrôlé'
          : 'hors de son contrôle'}
      </p>
      <dl className="pilot-metrics">
        {[
          ['Crédits en caisse', r.treasury],
          ['Ventes de la Maison', r.sales],
          ['Convois livrés', r.deliveries],
          ['Unités terrestres', r.units],
          ['Unités avec arriérés', r.unpaid_units],
          ['Commandes professionnelles réglées', r.contracts],
          ['Créneaux de métier effectués', r.slots],
          ['Recherches achevées', r.research_done],
          ['Œuvres retenues', r.artwork],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
function Debrief({ id, n, history }: { id: string; n: number; history: R[] }) {
  const last = history[0]
  return (
    <Panel title="Retour de terrain">
      {last ? (
        <>
          <p>
            Décision de régie · <strong>{last.decision}</strong>
          </p>
          <p>
            Participation déclarée · {last.participants ?? 'non relevée'}. Temps de régie ·{' '}
            {last.minutes === null ? 'non relevé' : last.minutes + ' min'}.
          </p>
          {last.notes && <p className="political-prose">{last.notes}</p>}
        </>
      ) : (
        <p>Aucun retour de terrain pour ce cycle.</p>
      )}
      <details>
        <summary>{last ? 'Réviser le bilan' : 'Saisir le bilan'}</summary>
        <Form
          action="suivi-pilote"
          back={reportLink(id, n)}
          values={{
            operation: 'bilan',
            id: randomUUID(),
            suivi: id,
            cycle: n,
            revision: last?.revision || 0,
          }}
        >
          <Input
            name="participants"
            type="number"
            label="Joueurs distincts ayant réellement participé (facultatif)"
            value={last?.participants?.toString() || ''}
          />
          <Input
            name="minutes"
            type="number"
            label="Temps de régie en minutes (facultatif)"
            value={last?.minutes?.toString() || ''}
          />
          <Area
            name="observations"
            label="Accueils, départs, cibles accessibles, obstacles ou accords observés"
            value={last?.notes || ''}
          />
          <Select
            name="decision"
            label="Suite proposée"
            items={decisions}
            value={last?.decision || 'à observer'}
            required
          />
          <Btn>Enregistrer le bilan</Btn>
        </Form>
      </details>
      {history.length > 1 && (
        <details>
          <summary>Versions antérieures ({history.length - 1})</summary>
          {history.slice(1).map((v) => (
            <p key={v.revision}>
              Version {v.revision} · {v.decision} · participation {v.participants ?? 'non relevée'} ·
              minutes {v.minutes ?? 'non relevées'} · {v.notes}
            </p>
          ))}
        </details>
      )}
    </Panel>
  )
}
export async function PilotDesk({ a, q }: { a: Actor; q: Search }) {
  const db = pool()
  if (!(await allowed(db, a, 'régie')) || !(await economyTest(db))) notFound()
  const list = await runs(db),
    selected = q.suivi ? list.find((r) => r.id === q.suivi) : list[0]
  if (q.suivi && !selected) notFound()
  const next = (await one(db, 'SELECT coalesce(max(number),0)+1 n FROM eco_cycles'))!.n
  const canStart = !list.length || next > list[0].first_cycle + 3
  const register = canStart ? <Register choices={await pilotHouseChoices(db)} first={next} /> : null
  if (!selected)
    return (
      <Page
        title="Suivi du pilote"
        room={rooms.atlas}
        kicker="Régie de campagne"
        intro="Observer trois à six nouvelles Maisons pendant quatre cycles de quatorze jours."
      >
        <a href="/regie">Retour à la régie</a>
        {register}
      </Page>
    )
  const id = selected.id,
    first = selected.first_cycle,
    roster = await rows(
      db,
      'SELECT h.name FROM pilot_houses p JOIN houses h ON h.id=p.house WHERE p.pilot=$1 ORDER BY h.name',
      [id]
    )
  const all = resultsWithHistory(await readings(db, id)),
    lastSeen = all.at(-1)?.cycle,
    n = q.cycle ? Number(q.cycle) : lastSeen || first
  if (!Number.isInteger(n) || n < first || n > first + 3) notFound()
  const end = all.filter((r) => r.cycle === n && r.phase === 'clôture'),
    start = all.filter((r) => r.cycle === n && r.phase === 'ouverture'),
    shown = end.length ? end : start
  const closed = new Set(all.filter((r) => r.phase === 'clôture').map((r) => r.cycle)),
    history = (await reviews(db, id)).filter((r) => r.cycle === n)
  return (
    <Page
      title="Suivi du pilote"
      room={rooms.atlas}
      kicker="Régie de campagne"
      intro={roster.map((h) => h.name).join(' · ')}
    >
      <nav className="political-nav" aria-label="Suivi du pilote">
        <a href="/regie">Retour à la régie</a>
        <a href={'/api/pilote/' + id}>Exporter les relevés (CSV)</a>
      </nav>
      <Panel title={'Cycles ' + first + ' à ' + (first + 3)}>
        <p>Clôtures publiées · {closed.size} sur 4.</p>
        <nav className="political-nav" aria-label="Cycles du pilote">
          {Array.from({ length: 4 }, (_, i) => first + i).map((c) => (
            <a key={c} href={reportLink(id, c)} aria-current={c === n ? 'page' : undefined}>
              Cycle {c} ·{' '}
              {closed.has(c) ? 'clos' : all.some((r) => r.cycle === c) ? 'ouvert' : 'à venir'}
            </a>
          ))}
        </nav>
      </Panel>
      {!shown.length ? (
        <Panel title={'Cycle ' + n}>
          <p>Le relevé sera disponible à l’ouverture du cycle {n}.</p>
        </Panel>
      ) : (
        <>
          <Panel title={(end.length ? 'Clôture' : 'Ouverture') + ' du cycle ' + n}>
            <div className="cols">
              {['Conservation', 'Expansion'].map((mode) => {
                const group = shown.filter((r) => r.mode === mode)
                return (
                  <div key={mode}>
                    <h3>{mode}</h3>
                    <p>Maisons suivies · {group.length}</p>
                    <p>
                      Sans titre foncier · <strong>{group.filter((r) => r.without_title).length}</strong>
                      <br />
                      Sans contrôle de ses propres fiefs ·{' '}
                      <strong>{group.filter((r) => r.without_control).length}</strong>
                    </p>
                  </div>
                )
              })}
            </div>
            {shown.some(r=>!r.mode)&&<p>Maisons sans mode enregistré à l’ouverture · {shown.filter(r=>!r.mode).length}.</p>}
            <p>
              Une Maison occupée peut conserver tous ses titres. Une Maison sans titre compte aussi parmi
              celles qui ne contrôlent aucun de leurs propres fiefs.
            </p>
          </Panel>
          {shown.map((r) => (
            <HouseResult
              key={r.house}
              r={r}
              opening={end.length ? start.find((s) => s.house === r.house) : undefined}
            />
          ))}
          {end.length > 0 && <Debrief id={id} n={n} history={history} />}
        </>
      )}
      {list.length > 1 && (
        <Panel title="Autres suivis">
          {list
            .filter((r) => r.id !== id)
            .map((r) => (
              <p key={r.id}>
                <a href={reportLink(r.id, r.first_cycle)}>
                  Cycles {r.first_cycle} à {r.first_cycle + 3}
                </a>
              </p>
            ))}
        </Panel>
      )}
      {register&&<details className="panel"><summary>Préparer le prochain pilote</summary>{register}</details>}
    </Page>
  )
}
