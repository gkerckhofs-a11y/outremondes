import { notFound } from 'next/navigation'
import { cabinet, domains, rights, stages, notebook } from '../lib/destinees'
import { pool, rows, one, type Actor } from '../lib/db'
import { qrDrawing } from '../lib/encounter-qr'
import { Page, Panel, Area, Input, Select, Form, Btn, LinkBtn, type Search, type R } from './shared'
import { PrintCard } from './regie-menu'
const date = (v: Date) =>
  v.toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', dateStyle: 'short', timeStyle: 'short' })
function Piece({ c }: { c: R }) {
  return (
    <>
      {c.image && (
        <img
          className="dest-image"
          src={'data:image/webp;base64,' + c.image.toString('base64')}
          alt="Illustration de l’indice"
        />
      )}
      <p style={{ whiteSpace: 'pre-wrap' }}>{c.story}</p>
    </>
  )
}
export async function Notebook({ a }: { a: Actor }) {
  const list = await rows(
    pool(),
    `SELECT s.title,s.story,s.image,f.found_at,f.dossier,f.ordinal FROM destiny_finds f JOIN destiny_steps s USING(dossier,ordinal) JOIN people p ON p.id=f.person WHERE p.account=$1 AND p.state='actif' ORDER BY found_at DESC`,
    [a.id],
  )
  return (
    <Panel id="indices" title="Mes indices">
      <p>Scanne la carte avec le Nexus ou saisis le code imprimé.</p>
      <Form action="destinees" back={notebook} values={{ operation: 'lire' }}>
        <Input name="code" label="Code de l’indice" max={50} required auto="off" />
        <Btn>Découvrir</Btn>
      </Form>
      {list.map((c, i) => (
        <details className="record" key={c.dossier + c.ordinal} open={i === 0}>
          <summary>
            {c.title} · {date(c.found_at)}
          </summary>
          <Piece c={c} />
        </details>
      ))}
    </Panel>
  )
}
function Slip({ token }: { token: string }) {
  const code = 'OC-' + token,
    { size, path } = qrDrawing(code)
  return (
    <PrintCard>
      <div className="dest-slip">
        <strong>OUTRECIEL · INDICE</strong>
        <svg viewBox={'0 0 ' + size + ' ' + size} shapeRendering="crispEdges" aria-label="Code QR">
          <rect width={size} height={size} fill="white" />
          <path d={path} fill="black" />
        </svg>
        <code>{code}</code>
        <p>Mon Nexus · Mes indices</p>
      </div>
    </PrintCard>
  )
}
async function Team({ a }: { a: Actor }) {
  const db = pool(),
    accounts = await rows(
      db,
      "SELECT id,alias FROM accounts WHERE verified AND NOT suspended AND kind<>'npc' ORDER BY alias",
    ),
    grants = await rows(
      db,
      'SELECT t.*,a.alias FROM destiny_team t JOIN accounts a ON a.id=t.account ORDER BY a.alias,domain',
    )
  return (
    <Panel title="Équipe du Cabinet">
      <p>
        La lecture donne accès aux notes et aux indices du domaine. L’animation permet aussi de préparer ses
        propres dossiers et d’imprimer les cartes. Seule la direction peut lancer et clôturer.
      </p>
      <Form action="destinees" back={cabinet + '?equipe=1'} values={{ operation: 'acces' }}>
        <Select
          name="account"
          label="Compte vérifié"
          items={accounts.filter((x) => x.id !== a.id).map((a) => [a.id, a.alias])}
          required
        />
        <Select name="domain" label="Domaine" items={domains} required />
        <Select name="access" label="Droit" items={['lecture', 'animation']} required />
        <Btn>Enregistrer l’accès</Btn>
      </Form>
      {grants.map((g) => (
        <div className="dest-line" key={g.account + g.domain}>
          <span>
            {g.alias} · {g.domain} · {g.access}
          </span>
          <Form
            action="destinees"
            back={cabinet + '?equipe=1'}
            values={{ operation: 'acces', account: g.account, domain: g.domain, access: 'retirer' }}
          >
            <Btn quiet>Retirer l’accès</Btn>
          </Form>
        </div>
      ))}
    </Panel>
  )
}
function Fields({ d }: { d?: R }) {
  return (
    <>
      <Input name="title" label="Titre du scénario" required max={120} value={d?.title} />
      <Area name="note" label="Note interne et prochaine action" max={3000} value={d?.note} />
    </>
  )
}
const modes: Record<string, string> = {
  collectif: 'Collectif',
  unique: 'Premier personnage uniquement',
  suite: 'Après l’indice précédent',
}
async function Case({ d, a }: { d: R; a: Actor }) {
  const db = pool(),
    r = await rights(db, a)
  if (!r.visible.includes(d.domain)) notFound()
  const back = cabinet + '?dossier=' + d.id,
    values = { dossier: d.id, revision: d.revision },
    edit = d.state === 'draft' && (r.director || (d.owner === a.id && r.write.includes(d.domain)))
  const owners =
    edit && r.director
      ? await rows(
          db,
          "SELECT a.id,a.alias FROM destiny_team t JOIN accounts a ON a.id=t.account WHERE t.domain=$1 AND access='animation' AND NOT suspended AND verified",
          [d.domain],
        )
      : []
  const steps = await rows(db, 'SELECT * FROM destiny_steps WHERE dossier=$1 ORDER BY ordinal', [d.id])
  const finds = await rows(
    db,
    "SELECT ordinal,p.sheet->>'nom' name,found_at FROM destiny_finds f JOIN people p ON p.id=f.person WHERE dossier=$1 ORDER BY found_at",
    [d.id],
  )
  const log = await rows(
    db,
    'SELECT l.action,l.created_at,a.alias FROM destiny_log l JOIN accounts a ON a.id=l.actor WHERE dossier=$1 ORDER BY seq DESC',
    [d.id],
  )
  const action = (operation: string, label: string, ordinal = 0) => (
    <Form action="destinees" back={back} values={{ ...values, operation, ordinal }}>
      <Btn>{label}</Btn>
    </Form>
  )
  function editor(k: number, c?: R) {
    return (
      <details className="record">
        <summary>{c ? 'Modifier l’étape' : 'Ajouter une étape'}</summary>
        <Form multipart action="destinees" back={back} values={{ ...values, operation: 'etape', ordinal: k }}>
          <Input name="scene" label="Étape du scénario" required max={120} value={c?.scene} />
          <Input name="location" label="Emplacement en rencontre" required max={300} value={c?.location} />
          <Input name="title" label="Titre révélé au joueur" required max={120} value={c?.title} />
          <Area name="story" label="Texte révélé au joueur" max={4000} required value={c?.story} />
          <label>
            Illustration facultative · 4 Mo maximum
            <input type="file" name="image" accept="image/png,image/webp,image/jpeg" />
          </label>
          {c?.image && (
            <label>
              <input type="checkbox" name="clear" value="oui" /> Retirer l’image
            </label>
          )}
          <Select
            name="mode"
            label="Condition de découverte"
            items={Object.entries(modes).slice(0, k === 1 ? 2 : 3)}
            empty={null}
            value={c?.mode || 'collectif'}
          />
          <Area
            name="followup"
            label="Action à effectuer une fois en régie après découverte"
            value={c?.followup}
            max={1000}
          />
          <Btn>Enregistrer l’étape</Btn>
        </Form>
      </details>
    )
  }
  return (
    <>
      <Panel title={d.title}>
        <p>
          {d.domain} · {stages[d.state]} · {d.alias}
        </p>
        <p style={{ whiteSpace: 'pre-wrap' }}>{d.note}</p>
        {edit && (
          <details className="record">
            <summary>Modifier le dossier</summary>
            <Form action="destinees" back={back} values={{ ...values, operation: 'modifier' }}>
              <Fields d={d} />
              {r.director && (
                <Select
                  name="owner"
                  label="Responsable"
                  value={d.owner}
                  empty={null}
                  items={[
                    [a.id, 'Moi-même'],
                    ...owners.filter((o) => o.id !== a.id).map((o) => [o.id, o.alias] as [string, string]),
                  ]}
                />
              )}
              <Btn>Enregistrer</Btn>
            </Form>
          </details>
        )}
        <div className="actions">
          {edit && action('soumettre', 'Soumettre à validation')}
          {r.director && d.state === 'review' && (
            <>
              {action('renvoyer', 'Renvoyer en préparation')}
              {action('lancer', 'Lancer le scénario')}
            </>
          )}
          {r.director && d.state === 'live' && action('cloturer', 'Clôturer le scénario')}
        </div>
      </Panel>
      {steps.map((c) => (
        <Panel key={c.ordinal} title={c.ordinal + ' · ' + c.scene}>
          <p>
            {c.location} · {modes[c.mode]}
          </p>
          <details className="record">
            <summary>Voir l’indice du joueur</summary>
            <h3>{c.title}</h3>
            <Piece c={c} />
          </details>
          {r.write.includes(d.domain) && d.state !== 'closed' && (
            <details className="record">
              <summary>Carte QR à imprimer</summary>
              <Slip token={c.token} />
            </details>
          )}
          {edit && editor(c.ordinal, c)}
          {finds
            .filter((x) => x.ordinal === c.ordinal)
            .map((x) => (
              <p key={x.name + String(x.found_at)}>
                {date(x.found_at)} · {x.name}
              </p>
            ))}
          {c.followup && (
            <p>
              <b>Suite en régie</b> · {c.followup} {c.handled_by && '✓ Effectuée'}
            </p>
          )}
          {r.director &&
            d.state === 'live' &&
            c.followup &&
            !c.handled_by &&
            finds.some((x) => x.ordinal === c.ordinal) &&
            action('effectuer', 'Marquer comme effectué', c.ordinal)}
        </Panel>
      ))}
      {edit && <Panel>{editor(steps.length + 1)}</Panel>}
      <details className="panel">
        <summary>Journal du dossier</summary>
        {log.map((l, i) => (
          <p key={i}>
            {date(l.created_at)} · {l.alias} · {l.action}
          </p>
        ))}
      </details>
    </>
  )
}
export async function Cabinet({ a, q }: { a: Actor; q: Search }) {
  const db = pool(),
    r = await rights(db, a)
  if (!r.visible.length || (q.equipe && !r.director)) notFound()
  const list = await rows(
    db,
    `SELECT d.*,a.alias,(SELECT count(*) FROM destiny_steps s WHERE s.dossier=d.id AND s.followup<>'' AND s.handled_by IS NULL AND EXISTS (SELECT 1 FROM destiny_finds f WHERE f.dossier=s.dossier AND f.ordinal=s.ordinal))::int pending FROM destiny_cases d LEFT JOIN accounts a ON a.id=d.owner WHERE d.domain=ANY($1::text[]) ORDER BY pending DESC,(d.state='review') DESC,d.updated_at DESC`,
    [r.visible],
  )
  const d = list.find((x) => x.id === q.dossier)
  if (q.dossier && !d) notFound()
  const filtered = list.filter((x) => (q.etat ? x.state === q.etat : x.state !== 'closed'))
  return (
    <Page title="Cabinet des Destinées" kicker="Régie · Animation">
      <nav className="actions">
        <LinkBtn href={cabinet}>Scénarios</LinkBtn>
        {r.director && <a href={cabinet + '?equipe=1'}>Équipe et accès</a>}
      </nav>
      {q.equipe ? (
        <Team a={a} />
      ) : d ? (
        <Case d={d} a={a} />
      ) : (
        <>
          {r.write.length > 0 && (
            <details className="panel">
              <summary>Nouveau scénario</summary>
              <Form action="destinees" back={cabinet} values={{ operation: 'creer' }}>
                <Select label="Domaine" name="domain" items={r.write} required empty={null} />
                <Fields />
                <Btn>Créer le brouillon</Btn>
              </Form>
            </details>
          )}
          <Panel title="Dossiers">
            <div className="actions">
              {Object.entries(stages).map(([k, v]) => (
                <a key={k} aria-current={q.etat === k ? 'page' : undefined} href={cabinet + '?etat=' + k}>
                  {v} ({list.filter((x) => x.state === k).length})
                </a>
              ))}
            </div>
            {!filtered.length && <p>Aucun dossier dans cette sélection.</p>}
            {filtered.map((x) => (
              <div className="dest-line" key={x.id}>
                <div>
                  <small>
                    {x.domain} · {x.alias}
                  </small>
                  <h3>
                    <a href={cabinet + '?dossier=' + x.id}>{x.title}</a>
                  </h3>
                </div>
                <b>{x.pending ? x.pending + ' suite(s) à traiter' : stages[x.state]}</b>
              </div>
            ))}
          </Panel>
        </>
      )}
    </Page>
  )
}
