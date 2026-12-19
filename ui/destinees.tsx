import { notFound } from 'next/navigation'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { memberSql, uuid } from '../lib/politics'
import { availableObjects, cabinet, caseAccess, conditions, modules, scanPath } from '../lib/destinees'
import { secretCommercialIllustrations, secretObjectArt } from '../lib/secrets-art'
import { secretsOpen } from '../lib/secrets'
import { clock } from '../lib/encounter-formats'
import type { EventView } from '../lib/encounter-access'
import { qrDrawing } from '../lib/encounter-qr'
import { origin } from '../lib/auth'
import { PrintReading } from './professional-print'
import { Area, Btn, Form, Input, Page, Panel, Select, type Search } from './shared'

export function Reveal({ code }: { code: string }) {
  if (!uuid(code)) notFound()
  return (
    <Page title="Un pli scellé" kicker="Rencontre">
      <Panel title="Briser le sceau">
        <p>
          Le document rejoindra le carnet des Secrets de votre personnage. Un exemplaire unique ne pourra plus
          être réclamé par un autre joueur.
        </p>
        <Form action="destinees" back={scanPath(code)} values={{ operation: 'lire', code }}>
          <Btn>Ouvrir et conserver</Btn>
        </Form>
      </Panel>
    </Page>
  )
}

// Deliberately project only the handout. Never serialize the scenario or the answer.
export async function Handouts({ v }: { v: EventView }) {
  if (!v.power('atelier') || !v.live || !v.e.current || v.e.paused || !(await secretsOpen(pool())))
    return null
  const cards = await rows(
    pool(),
    `SELECT c.ticket,c.instruction,c.single_use FROM story_clues c JOIN story_cases s ON s.id=c.dossier
    WHERE c.event=$1 AND s.active AND c.ticket IS NOT NULL AND NOT (c.single_use AND EXISTS
    (SELECT FROM story_finds f WHERE f.clue=c.id)) ORDER BY c.created_at`,
    [v.e.event],
  )
  if (!cards.length) return null
  return (
    <Panel title="Plis à remettre">
      <div className="no-print">
        <p>Découpez chaque carte sous la consigne. Seule la carte est destinée aux joueurs.</p>
        <PrintReading />
      </div>
      {cards.map((c) => {
        const qr = qrDrawing(origin() + scanPath(c.ticket))
        return (
          <article className="story-slip" key={c.ticket}>
            <strong>Consigne confidentielle · {v.e.title}</strong>
            <p>{c.instruction}</p>
            <div style={{ textAlign: 'center', border: '1px dashed', padding: '1rem' }}>
              <strong>OUTRECIEL · Pli scellé</strong>
              <svg
                style={{ display: 'block', margin: 'auto', maxWidth: '100%' }}
                width="180"
                height="180"
                viewBox={'0 0 ' + qr.size + ' ' + qr.size}
                role="img"
                aria-label="Scanner pour ouvrir le pli"
                shapeRendering="crispEdges"
              >
                <rect width="100%" height="100%" fill="white" />
                <path d={qr.path} fill="black" />
              </svg>
              {c.single_use ? 'Exemplaire unique' : 'Un exemplaire par personnage'} · À ouvrir pendant la
              rencontre
            </div>
          </article>
        )
      })}
    </Panel>
  )
}

export async function Cabinet({ a, q }: { a: Actor; q: Search }) {
  const db = pool(),
    admin = await allowed(db, a, 'régie')
  const cases = await rows(db, caseAccess + ' ORDER BY s.created_at DESC', [admin, a.id])
  if (!admin && !cases.length) notFound()
  const id = q.dossier
  if (!id)
    return (
      <Page title="Cabinet des Destinées" kicker={admin ? 'Régie impériale' : 'Co-organisation'}>
        {admin && <a href="/regie">Retour à la Régie</a>}
        <Panel title="Scénarios">
          {!cases.length && (
            <p>Commencez par un synopsis confidentiel. Vous pourrez ensuite associer plusieurs rencontres.</p>
          )}
          {cases.map((s) => (
            <p key={s.id}>
              <a href={cabinet + '?dossier=' + s.id}>{s.title}</a> · {s.active ? 'En cours' : 'En attente'}
            </p>
          ))}
        </Panel>
        {admin && (
          <Panel title="Nouveau scénario">
            <Form action="destinees" back={cabinet} values={{ operation: 'creer' }}>
              <Input name="titre" label="Titre interne" required max={140} />
              <Area
                name="synopsis"
                label="Synopsis, personnages et secrets de l’intrigue"
                required
                max={5000}
              />
              <Btn>Créer le dossier en attente</Btn>
            </Form>
          </Panel>
        )}
      </Page>
    )
  const s = cases.find((x) => x.id === id)
  if (!s) notFound()
  const back = cabinet + '?dossier=' + id
  const [linked, events, players, team, clues, finds, objects, open] = await Promise.all([
    rows(
      db,
      `SELECT r.id,r.title,r.starts_at FROM story_events t JOIN social_receptions r ON r.id=t.event WHERE t.dossier=$1 ORDER BY r.starts_at`,
      [id],
    ),
    admin
      ? rows(
          db,
          `SELECT r.id,r.title,r.starts_at FROM social_receptions r JOIN gn_events g ON g.event=r.id
      WHERE g.state='publié' AND NOT r.cancelled AND g.ends_at>now() AND NOT EXISTS
      (SELECT FROM story_events t WHERE t.event=r.id AND t.dossier=$1) ORDER BY r.starts_at`,
          [id],
        )
      : [],
    admin ? rows(db, memberSql + ' ORDER BY name') : [],
    admin
      ? rows(
          db,
          `SELECT t.account,p.sheet->>'nom' AS name FROM story_team t LEFT JOIN people p ON p.account=t.account WHERE t.dossier=$1`,
          [id],
        )
      : [],
    rows(
      db,
      `SELECT c.id,c.title,c.body,c.art,c.instruction,c.next_step,c.module,c.single_use,c.requirement,c.ticket IS NOT NULL AS ready,
      r.title AS meeting,r.starts_at FROM story_clues c JOIN social_receptions r ON r.id=c.event WHERE c.dossier=$1 ORDER BY r.starts_at,c.created_at`,
      [id],
    ),
    rows(
      db,
      `SELECT f.clue,f.found_at,p.sheet->>'nom' AS name FROM story_finds f JOIN story_clues c ON c.id=f.clue
      JOIN people p ON p.id=f.person WHERE c.dossier=$1 ORDER BY f.found_at DESC`,
      [id],
    ),
    admin ? rows(db, availableObjects + " WHERE o.state='validated' ORDER BY v.name") : [],
    secretsOpen(db),
  ])
  const options: [string, string][] = [
    ...conditions,
    ...objects.map((o): [string, string] => ['item:' + o.model, 'Objet · ' + o.name]),
  ]
  const button = (operation: string, label: string, cible = '') => (
    <Form action="destinees" back={back} values={{ operation, dossier: id, cible }}>
      <Btn quiet>{label}</Btn>
    </Form>
  )
  return (
    <Page title={s.title} kicker={'Cabinet des Destinées · ' + (s.active ? 'En cours' : 'En attente')}>
      <a href={cabinet}>Tous les scénarios</a>
      {!open && <p role="status">Le module Secrets est fermé. Les plis restent indisponibles.</p>}
      <Panel title="Intrigue confidentielle">
        <p className="political-prose">{s.synopsis}</p>
        {admin && (
          <details>
            <summary>Modifier l’intrigue</summary>
            <Form action="destinees" back={back} values={{ operation: 'modifier', dossier: id }}>
              <Input name="titre" label="Titre interne" value={s.title} required max={140} />
              <Area
                name="synopsis"
                label="Synopsis, personnages et secrets de l’intrigue"
                value={s.synopsis}
                required
                max={5000}
              />
              <Btn>Enregistrer</Btn>
            </Form>
          </details>
        )}
        <p>
          {linked.length} rencontre(s) · {clues.length} indice(s) · {finds.length} découverte(s)
        </p>
        {admin &&
          button(
            s.active ? 'suspendre' : 'ouvrir',
            s.active ? 'Suspendre les découvertes' : 'Ouvrir le scénario',
          )}
      </Panel>
      {admin && (
        <Panel title="Organisation">
          <details>
            <summary>Équipe du scénario ({team.length})</summary>
            <p>
              Les co-organisateurs retrouvent le Cabinet dans leur carnet de rencontre. Ils peuvent lire toute
              cette intrigue, préparer des indices et suivre les découvertes. Les organisateurs locaux
              reçoivent uniquement leurs plis.
            </p>
            {team.map((t) => (
              <div key={t.account}>
                {t.name}
                {button('retirer', 'Retirer l’accès', t.account)}
              </div>
            ))}
            <Form action="destinees" back={back} values={{ operation: 'inviter', dossier: id }}>
              <Select
                name="cible"
                label="Personnage du co-organisateur"
                required
                items={players.map((p) => [
                  p.account,
                  p.name + ' · ' + p.house + ' · ' + p.account.slice(0, 6),
                ])}
              />
              <Btn>Donner accès à ce scénario</Btn>
            </Form>
          </details>
          <details open={!linked.length}>
            <summary>Rencontres liées ({linked.length})</summary>
            {linked.map((e) => (
              <p key={e.id}>
                {e.title} · {clock(e.starts_at)}
              </p>
            ))}
            {events.length ? (
              <Form action="destinees" back={back} values={{ operation: 'lier', dossier: id }}>
                <Select
                  name="cible"
                  label="Rencontre publiée"
                  required
                  items={events.map((e) => [e.id, e.title + ' · ' + clock(e.starts_at)])}
                />
                <Btn>Lier la rencontre</Btn>
              </Form>
            ) : (
              <p>Aucune autre rencontre publiée à venir.</p>
            )}
          </details>
        </Panel>
      )}
      <Panel title="Fil de l’intrigue">
        {!linked.length && <p>La Régie doit d’abord lier une rencontre au scénario.</p>}
        {!!linked.length && (
          <details>
            <summary>Préparer un indice</summary>
            <Form action="destinees" back={back} values={{ operation: 'preparer', dossier: id }}>
              <Select
                name="cible"
                label="Rencontre"
                items={linked.map((e) => [e.id, e.title + ' · ' + clock(e.starts_at)])}
                required
              />
              <Select name="module" label="Module concerné" items={[...modules.keys()]} required />
              <Input name="titre" label="Titre remis au joueur" required max={140} />
              <Area name="texte" label="Révélation dans le carnet" required max={5000} />
              <Select
                name="art"
                label="Illustration"
                items={Object.keys(secretCommercialIllustrations.objects)}
                empty="Sans illustration"
              />
              <Area name="consigne" label="Consigne pour l’organisateur local" required max={1000} />
              <Select
                name="mode"
                label="Distribution"
                required
                items={[
                  ['unique', 'Premier personnage éligible'],
                  ['collectif', 'Chaque participant éligible'],
                ]}
              />
              <Select name="condition" label="Condition supplémentaire" items={options} empty="Aucune" />
              <Area name="suite_orga" label="Suite à donner par l’équipe du scénario" max={1000} />
              <Btn>Enregistrer le brouillon</Btn>
            </Form>
          </details>
        )}
        {clues.map((c) => {
          const log = finds.filter((x) => x.clue === c.id)
          return (
            <article className="article" key={c.id}>
              <small>
                {clock(c.starts_at)} · {c.meeting} · {c.module}
              </small>
              <h3>{c.title}</h3>
              <p>
                {!c.ready
                  ? 'Non distribué'
                  : !s.active || !open
                    ? 'En attente'
                    : c.single_use && log.length
                      ? 'Épuisé'
                      : 'Confié'}{' '}
                · {log.length} découverte(s)
              </p>
              <details>
                <summary>Consulter l’indice et le suivi</summary>
                {c.art && <img src={secretObjectArt(c.art) || undefined} alt={c.art} width="140" />}
                <p>{c.body}</p>
                <p>Consigne · {c.instruction}</p>
                <p>
                  {c.single_use ? 'Unique' : 'Collectif'} ·{' '}
                  {options.find(([k]) => k === c.requirement)?.[1] ||
                    (c.requirement ? 'Objet requis' : 'Sans condition')}
                </p>
                {log.map((x) => (
                  <p key={x.name + x.found_at}>
                    {x.name} · {clock(x.found_at)}
                  </p>
                ))}
                {c.next_step && <p>Suite à donner · {c.next_step}</p>}
                {admin && <a href={modules.get(c.module)}>Accéder au module {c.module}</a>}
              </details>
              {admin &&
                (c.ready
                  ? button('revoquer', 'Invalider le QR', c.id)
                  : !(c.single_use && log.length) && button('confier', 'Confier le QR à la rencontre', c.id))}
            </article>
          )
        })}
      </Panel>
    </Page>
  )
}
