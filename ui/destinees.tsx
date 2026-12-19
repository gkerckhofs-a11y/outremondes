import { notFound } from 'next/navigation'
import { one, pool, rows, type Actor } from '../lib/db'
import { memberSql, uuid } from '../lib/politics'
import {
  availableObjects,
  cabinet,
  domains,
  storyRights,
  storyList,
  stages,
  conditions,
  modules,
  scanPath,
} from '../lib/destinees'
import { secretCommercialIllustrations, secretObjectArt } from '../lib/secrets-art'
import { secretsOpen } from '../lib/secrets'
import { clock } from '../lib/encounter-formats'
import type { EventView } from '../lib/encounter-access'
import { qrDrawing } from '../lib/encounter-qr'
import { origin } from '../lib/auth'
import { PrintSlips } from './regie-menu'
import { Area, Btn, Form, Input, Page, Panel, Select, type R, type Search } from './shared'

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
    WHERE c.event=$1 AND s.stage='live' AND c.ticket IS NOT NULL AND NOT (c.single_use AND EXISTS
    (SELECT FROM story_finds f WHERE f.clue=c.id)) ORDER BY c.created_at`,
    [v.e.event],
  )
  if (!cards.length) return null
  return <Cards cards={cards} meeting={v.e.title} />
}
function Cards({ cards, meeting }: { cards: R[]; meeting?: string }) {
  return (
    <Panel title="Plis à remettre">
      <div className="no-print">
        <p>Découpez chaque carte sous la consigne. Seule la carte est destinée aux joueurs.</p>
        <PrintSlips />
      </div>
      {cards.map((c) => {
        const qr = qrDrawing(origin() + scanPath(c.ticket))
        return (
          <article className="story-slip" key={c.ticket}>
            <strong>Consigne confidentielle · {meeting || c.meeting}</strong>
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
              <code className="ri-code">OC-{c.ticket}</code>
              {c.single_use ? 'Exemplaire unique' : 'Un exemplaire par personnage'} · À ouvrir pendant la
              rencontre
            </div>
          </article>
        )
      })}
    </Panel>
  )
}

const actionNames: Record<string, string> = {
  creer: 'Création du dossier',
  modifier: 'Intrigue mise à jour',
  inviter: 'Invitation accordée',
  retirer: 'Invitation retirée',
  lier: 'Rencontre liée',
  preparer: 'Étape ajoutée',
  corriger: 'Étape modifiée',
  soumettre: 'Soumission à la direction',
  renvoyer: 'Retour en préparation',
  confier: 'QR confié à la rencontre',
  revoquer: 'QR invalidé',
  ouvrir: 'Ouverture des découvertes',
  suspendre: 'Mise en pause',
  effectuer: 'Suite effectuée',
  cloturer: 'Clôture du scénario',
}
const teamUrl = cabinet + '?equipe=1'
async function Team({ a }: { a: Actor }) {
  const db = pool()
  const [users, grants, invites] = await Promise.all([
    rows(
      db,
      "SELECT id,alias FROM accounts WHERE verified AND NOT suspended AND kind<>'npc' AND id<>$1 ORDER BY alias",
      [a.id],
    ),
    rows(
      db,
      'SELECT t.*,a.alias FROM story_domains t JOIN accounts a ON a.id=t.account ORDER BY a.alias,t.domain',
    ),
    rows(
      db,
      `SELECT t.*,a.alias,s.title,s.revision FROM story_team t JOIN accounts a ON a.id=t.account
   JOIN story_cases s ON s.id=t.dossier ORDER BY a.alias,s.title`,
    ),
  ])
  return (
    <>
      <Panel title="Équipe et accès">
        <p>
          Pour une seule intrigue, invitez la personne depuis le scénario. Pour tout un domaine, choisissez un
          accès ci-dessous.
        </p>
        <p>
          <b>Lecture</b> donne accès aux intrigues et aux découvertes du domaine. <b>Animation</b> permet
          aussi de créer et de préparer ses dossiers. La direction garde la validation, les QR et la clôture.
        </p>
        <Form action="destinees" back={teamUrl} values={{ operation: 'acces' }}>
          <Select
            name="compte"
            label="Compte vérifié"
            required
            items={users.map((u) => [u.id, u.alias + ' · ' + u.id.slice(0, 6)])}
          />
          <Select name="domain" label="Domaine" items={domains} required />
          <Select name="access" label="Accès" items={['lecture', 'animation']} required />
          <Btn>Enregistrer l’accès</Btn>
        </Form>
        <p>
          Les accès se cumulent. Retirer un domaine conserve les invitations individuelles et réattribue les
          dossiers en cours à la direction.
        </p>
        {grants.map((g) => (
          <div key={g.account + g.domain} className="ri-line">
            <div>
              {g.alias} · {g.domain} · {g.access}
            </div>
            <Form
              action="destinees"
              back={teamUrl}
              values={{ operation: 'acces', compte: g.account, domain: g.domain, access: 'retirer' }}
            >
              <Btn quiet>Retirer le domaine</Btn>
            </Form>
          </div>
        ))}
      </Panel>
      <Panel title="Invitations individuelles">
        {!invites.length && <p>Aucune invitation individuelle.</p>}
        {invites.map((t) => (
          <div className="ri-line" key={t.account + t.dossier}>
            <a href={cabinet + '?dossier=' + t.dossier}>
              {t.alias} · {t.title}
            </a>
            <Form
              action="destinees"
              back={teamUrl}
              values={{ operation: 'retirer', dossier: t.dossier, revision: t.revision, cible: t.account }}
            >
              <Btn quiet>Retirer l’invitation</Btn>
            </Form>
          </div>
        ))}
      </Panel>
    </>
  )
}

function StoryFields({ s }: { s?: R }) {
  return (
    <>
      <Input name="titre" label="Titre interne" value={s?.title} max={140} required />
      <Area
        name="synopsis"
        label="Synopsis confidentiel, personnages et prochaine action"
        required
        max={5000}
        value={s?.synopsis}
      />
    </>
  )
}

export async function Cabinet({ a, q }: { a: Actor; q: Search }) {
  const db = pool(),
    rights = await storyRights(db, a)
  const { admin, write } = rights
  const cases = await storyList(db, a, rights)
  if ((!rights.visible.length && !cases.length) || (q.equipe && !admin)) notFound()
  const s = cases.find((x) => x.id === q.dossier)
  if (q.dossier && !s) notFound()
  const nav = (
    <nav className="actions ri-filters" aria-label="Cabinet des Destinées">
      <a href={cabinet}>Tous les scénarios</a>
      {admin && <a href={teamUrl}>Équipe et accès</a>}
    </nav>
  )
  if (q.equipe)
    return (
      <Page title="Cabinet des Destinées">
        {nav}
        <Team a={a} />
      </Page>
    )
  if (!s) {
    const filters: Record<string, string> = { actifs: 'En cours', ...stages, suites: 'Suites à traiter' }
    const state = Object.hasOwn(filters, q.etat) ? q.etat : 'actifs'
    const matches = (c: R, k: string) =>
      k === 'actifs' ? c.stage !== 'closed' : k === 'suites' ? c.pending > 0 : c.stage === k
    const list = cases.filter((x) => matches(x, state))
    return (
      <Page title="Cabinet des Destinées" kicker={admin ? 'Régie impériale' : 'Co-organisation'}>
        {nav}
        {!!write.length && (
          <details className="panel">
            <summary>Nouveau scénario</summary>
            <Form action="destinees" back={cabinet} values={{ operation: 'creer' }}>
              <Select name="domain" label="Domaine" items={write} required empty={null} />
              <StoryFields />
              <Btn>Créer le brouillon</Btn>
            </Form>
          </details>
        )}
        <Panel title="Scénarios">
          <nav className="ri-filters" aria-label="État du scénario">
            {Object.entries(filters).map(([k, v]) => (
              <a href={cabinet + '?etat=' + k} key={k} aria-current={state === k ? 'page' : undefined}>
                {v} ({cases.filter((x) => matches(x, k)).length})
              </a>
            ))}
          </nav>
          {!list.length && <p>Aucun scénario dans cette sélection.</p>}
          {list.map((x) => (
            <div className="ri-line" key={x.id}>
              <div>
                <small>
                  {x.domain} · {x.alias} · {x.steps} étape{x.steps === 1 ? '' : 's'}
                </small>
                <h3>
                  <a href={cabinet + '?dossier=' + x.id}>{x.title}</a>
                </h3>
              </div>
              <b>
                {stages[x.stage]}
                {x.pending > 0 && ' · ' + x.pending + ' suite' + (x.pending === 1 ? '' : 's') + ' à traiter'}
              </b>
            </div>
          ))}
        </Panel>
      </Page>
    )
  }
  const id = s.id,
    back = cabinet + '?dossier=' + id,
    ref = { dossier: id, revision: s.revision }
  const draft = s.stage === 'draft',
    review = s.stage === 'review',
    live = s.stage === 'live',
    closed = s.stage === 'closed'
  const manage = admin || (s.owner === a.id && write.includes(s.domain))
  const prepare =
    draft &&
    (manage || !!(await one(db, 'SELECT FROM story_team WHERE dossier=$1 AND account=$2', [id, a.id])))
  const [detail, linked, events, players, team, owners, clues, finds, objects, open, log] = await Promise.all(
    [
      one(db, 'SELECT synopsis FROM story_cases WHERE id=$1', [id]),
      rows(
        db,
        `SELECT r.id,r.title,r.starts_at FROM story_events t JOIN social_receptions r ON r.id=t.event WHERE t.dossier=$1 ORDER BY r.starts_at`,
        [id],
      ),
      admin && draft
        ? rows(
            db,
            `SELECT r.id,r.title,r.starts_at FROM social_receptions r JOIN gn_events g ON g.event=r.id
     WHERE g.state='publié' AND NOT r.cancelled AND g.ends_at>now() AND NOT EXISTS
     (SELECT FROM story_events t WHERE t.event=r.id AND t.dossier=$1) ORDER BY r.starts_at`,
            [id],
          )
        : [],
      admin && !closed ? rows(db, memberSql + ' ORDER BY name') : [],
      admin
        ? rows(
            db,
            `SELECT t.account,a.alias FROM story_team t JOIN accounts a ON a.id=t.account WHERE t.dossier=$1`,
            [id],
          )
        : [],
      admin && draft
        ? rows(
            db,
            `SELECT a.id,a.alias FROM accounts a JOIN story_domains t ON t.account=a.id WHERE t.domain=$1 AND t.access='animation' AND NOT a.suspended AND a.verified`,
            [s.domain],
          )
        : [],
      rows(
        db,
        `SELECT c.id,c.title,c.body,c.art,c.image,c.instruction,c.next_step,c.module,c.single_use,c.requirement,c.event,
      c.author,c.position,c.previous_required,c.scene,c.handled_at,c.ticket IS NOT NULL ready,
      CASE WHEN $2 THEN c.ticket END ticket,r.title meeting,r.starts_at FROM story_clues c
      JOIN social_receptions r ON r.id=c.event WHERE c.dossier=$1 ORDER BY c.position`,
        [id, admin],
      ),
      rows(
        db,
        `SELECT f.clue,f.found_at,f.person,p.sheet->>'nom' AS name FROM story_finds f JOIN story_clues c ON c.id=f.clue
      JOIN people p ON p.id=f.person WHERE c.dossier=$1 ORDER BY f.found_at DESC`,
        [id],
      ),
      admin ? rows(db, availableObjects + " WHERE o.state='validated' ORDER BY v.name") : [],
      secretsOpen(db),
      admin
        ? rows(
            db,
            `SELECT e.action,e.created_at,a.alias FROM events e LEFT JOIN accounts a ON a.id=e.actor
    WHERE e.target=$1 AND e.action LIKE 'destinees.%' ORDER BY e.seq DESC LIMIT 100`,
            [id],
          )
        : [],
    ],
  )
  const options: [string, string][] = [
    ...conditions,
    ...objects.map((o): [string, string] => ['item:' + o.model, 'Objet · ' + o.name]),
  ]
  const button = (operation: string, label: string, cible = '', quiet = true) => (
    <Form action="destinees" back={back} values={{ ...ref, operation, cible }}>
      <Btn quiet={quiet}>{label}</Btn>
    </Form>
  )
  const editor = (position: number, c?: R) => (
    <details className="record">
      <summary>{c ? 'Modifier cette étape' : 'Ajouter une étape'}</summary>
      <Form
        action="destinees"
        back={back}
        multipart
        values={{ ...ref, operation: c ? 'corriger' : 'preparer', indice: c?.id || '' }}
      >
        <Input name="scene" label="Étape du scénario" required max={140} value={c?.scene} />
        <Select
          name="cible"
          label="Rencontre"
          items={linked.map((e) => [e.id, e.title + ' · ' + clock(e.starts_at)])}
          value={c?.event || (linked.length === 1 ? linked[0].id : '')}
          required
        />
        <Area
          name="consigne"
          label="Emplacement et consigne pour l’organisateur local"
          required
          max={1000}
          value={c?.instruction}
        />
        <Input name="titre" label="Titre révélé au joueur" required max={140} value={c?.title} />
        <Area name="texte" label="Révélation dans le carnet" required max={5000} value={c?.body} />
        <Select
          name="art"
          label="Illustration du catalogue"
          items={Object.keys(secretCommercialIllustrations.objects)}
          empty="Sans illustration du catalogue"
          value={c?.art}
        />
        <label>
          Ou importer une illustration privée (5 Mo maximum)
          <input type="file" name="image" accept="image/png,image/jpeg,image/webp" />
        </label>
        {c?.image && (
          <label className="check">
            <input type="checkbox" name="effacer" value="oui" />
            Retirer l’illustration importée
          </label>
        )}
        <Select
          name="mode"
          label="Distribution"
          required
          value={c?.single_use ? 'unique' : 'collectif'}
          items={[
            ['unique', 'Premier personnage éligible'],
            ['collectif', 'Chaque participant éligible'],
          ]}
        />
        {position > 1 && (
          <label className="check">
            <input type="checkbox" name="precedent" value="oui" defaultChecked={c?.previous_required} />
            Exiger la découverte de l’étape {position - 1} par ce personnage
          </label>
        )}
        <Select
          name="condition"
          label="Condition supplémentaire"
          items={options}
          empty="Aucune"
          value={c?.requirement}
        />
        <Select
          name="module"
          label="Module concerné"
          items={[...modules.keys()]}
          value={c?.module}
          required
        />
        <Area
          name="suite_orga"
          label="Suite à donner une seule fois après la première découverte"
          max={1000}
          value={c?.next_step}
        />
        <Btn>Enregistrer l’étape</Btn>
      </Form>
    </details>
  )
  const cards = clues.filter((c) => c.ticket && !(c.single_use && finds.some((x) => x.clue === c.id)))
  return (
    <Page title={s.title} kicker={s.domain + ' · ' + stages[s.stage]}>
      {nav}
      {!open && <p role="status">Le module Secrets est fermé. Les plis restent indisponibles.</p>}
      <Panel title="Intrigue confidentielle">
        <p>
          {s.alias} · {linked.length} rencontre(s) · {clues.length} étape(s) · {finds.length} découverte(s)
        </p>
        <p className="political-prose">{detail?.synopsis}</p>
        {manage && draft && (
          <details className="record">
            <summary>Modifier l’intrigue</summary>
            <Form action="destinees" back={back} values={{ ...ref, operation: 'modifier' }}>
              <StoryFields s={{ ...s, ...detail }} />
              {admin && (
                <Select
                  name="owner"
                  label="Responsable"
                  value={s.owner}
                  empty={null}
                  items={[
                    ...new Map<string, string>([
                      [s.owner, s.alias],
                      [a.id, 'Moi-même'],
                      ...owners.map((o): [string, string] => [o.id, o.alias]),
                    ]).entries(),
                  ]}
                />
              )}
              <Btn>Enregistrer</Btn>
            </Form>
          </details>
        )}
        {s.pending > 0 && <p role="status">{s.pending} suite(s) à traiter avant la clôture.</p>}
        {review && (
          <p>
            La direction peut confier les QR aux rencontres puis lancer les découvertes. Un retour en
            préparation invalide les QR.
          </p>
        )}
        {live && !cards.length && clues.length > 0 && (
          <p>Aucune carte disponible. Vérifiez la distribution des QR.</p>
        )}
        <div className="actions">
          {manage && draft && button('soumettre', 'Soumettre à validation', '', false)}
          {admin && review && button('renvoyer', 'Renvoyer en préparation')}
          {admin &&
            (review || s.stage === 'paused') &&
            button('ouvrir', review ? 'Lancer le scénario' : 'Reprendre le scénario', '', false)}
          {admin && live && button('suspendre', 'Suspendre les découvertes')}
          {admin && (live || s.stage === 'paused') && !s.pending && (
            <details>
              <summary>Clôturer</summary>
              <p>Cette action invalide tous les QR et archive le scénario.</p>
              {button('cloturer', 'Confirmer la clôture')}
            </details>
          )}
        </div>
      </Panel>
      {admin && (
        <Panel title="Organisation">
          <details className="record">
            <summary>Équipe du scénario ({team.length})</summary>
            <p>
              Une invitation donne accès à toute cette intrigue, à ses découvertes et à la préparation des
              indices. Les organisateurs locaux reçoivent uniquement leurs consignes et cartes.
            </p>
            {team.map((t) => (
              <div key={t.account} className="ri-line">
                {t.alias}
                {button('retirer', 'Retirer l’accès', t.account)}
              </div>
            ))}
            {!closed && (
              <Form action="destinees" back={back} values={{ ...ref, operation: 'inviter' }}>
                <Select
                  name="cible"
                  label="Personnage du co-organisateur"
                  required
                  items={players
                    .filter((p) => p.account !== a.id && !team.some((t) => t.account === p.account))
                    .map((p) => [p.account, p.name + ' · ' + p.house + ' · ' + p.account.slice(0, 6)])}
                />
                <Btn>Donner accès à ce scénario</Btn>
              </Form>
            )}
          </details>
          <details className="record" open={draft && !linked.length}>
            <summary>Rencontres liées ({linked.length})</summary>
            {linked.map((e) => (
              <p key={e.id}>
                {e.title} · {clock(e.starts_at)}
              </p>
            ))}
            {draft &&
              (events.length ? (
                <Form action="destinees" back={back} values={{ ...ref, operation: 'lier' }}>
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
              ))}
          </details>
        </Panel>
      )}
      <Panel title="Fil de l’intrigue">
        {clues.length > 1 && (
          <nav className="ri-filters" aria-label="Étapes du scénario">
            {clues.map((c) => (
              <a key={c.id} href={'#etape-' + c.position}>
                {c.position} · {c.scene}
                {c.next_step && !c.handled_at && finds.some((x) => x.clue === c.id) && ' · Suite à traiter'}
              </a>
            ))}
          </nav>
        )}
        {!linked.length && <p>La direction doit lier une rencontre au scénario pour y placer des indices.</p>}
        {clues.map((c) => {
          const found = finds.filter((x) => x.clue === c.id),
            used = c.single_use && found.length > 0
          return (
            <article className="article" id={'etape-' + c.position} key={c.id}>
              <small>
                {clock(c.starts_at)} · {c.meeting} · {c.module}
              </small>
              <h3>
                {c.position} · {c.scene}
              </h3>
              <p>
                {used
                  ? 'Épuisé'
                  : closed
                    ? 'Archivé'
                    : !c.ready
                      ? 'Non distribué'
                      : live && open
                        ? 'Confié'
                        : 'En attente'}{' '}
                · {found.length} découverte(s) · {c.single_use ? 'Unique' : 'Collectif'}
                {c.previous_required && ' · Étape précédente requise'} ·{' '}
                {options.find(([k]) => k === c.requirement)?.[1] ||
                  (c.requirement ? 'Objet requis' : 'Sans condition')}
              </p>
              <details className="record">
                <summary>Aperçu joueur · {c.title}</summary>
                {c.art && <img src={secretObjectArt(c.art) || undefined} alt={c.art} width="140" />}
                {c.image && (
                  <img
                    className="ri-illustration"
                    src={'data:image/webp;base64,' + c.image}
                    alt="Illustration de l’indice"
                  />
                )}
                <p className="political-prose">{c.body}</p>
              </details>
              <p>Consigne locale · {c.instruction}</p>
              {prepare &&
                (manage || c.author === a.id) &&
                (!c.requirement.startsWith('item:') || admin) &&
                editor(c.position, c)}
              {found.map((x) => (
                <p key={x.person}>
                  {clock(x.found_at)} · {x.name}
                </p>
              ))}
              {c.next_step && (
                <p>
                  <b>Suite en régie</b> · {c.next_step}{' '}
                  {c.handled_at && ' · Effectuée le ' + clock(c.handled_at)}
                </p>
              )}
              <div className="actions">
                {admin && c.next_step && <a href={modules.get(c.module)}>Ouvrir le module {c.module}</a>}
                {admin &&
                  c.next_step &&
                  found.length > 0 &&
                  !c.handled_at &&
                  button('effectuer', 'Marquer la suite effectuée', c.id, false)}
                {admin &&
                  !draft &&
                  !closed &&
                  !used &&
                  (c.ready
                    ? button('revoquer', 'Invalider le QR', c.id)
                    : button('confier', 'Confier le QR à la rencontre', c.id))}
              </div>
            </article>
          )
        })}
        {!!linked.length && prepare && editor(clues.length + 1)}
      </Panel>
      {admin && !!cards.length && <Cards cards={cards} />}
      {admin && (
        <details className="panel">
          <summary>Journal du dossier</summary>
          {log.map((l, i) => (
            <p key={i}>
              {clock(l.created_at)} · {l.alias} · {actionNames[l.action.slice(10)] || l.action}
            </p>
          ))}
        </details>
      )}
    </Page>
  )
}
