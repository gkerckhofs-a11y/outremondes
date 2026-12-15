import { pool, rows } from '../lib/db'
import type { EventView, GuestActor } from '../lib/encounter-access'
import { myMeetings } from '../lib/encounter-court'
import { approvedCeremonies } from '../lib/ceremony-plans'
import { CeremonyEventPanel, CeremonySheet } from './ceremony-plans'
import { clock, eventUrl } from '../lib/encounter-formats'
import { Act, options, Tick } from './encounter-common'
import { Empty, Input, Panel, Select } from './shared'
export async function Programme({
  a,
  v,
  paper = false,
}: {
  a: GuestActor
  v: EventView
  paper?: boolean
}) {
  const db = pool(),
    { e, admitted, live, power } = v,
    id = e.event,
    editable = power('programme') && e.current && ['brouillon', 'publié'].includes(e.state),
    slots = await rows(
      db,
      'SELECT * FROM gn_programme WHERE event=$1 AND NOT withdrawn ORDER BY starts,label',
      [id]
    ),
    sheets = admitted ? await approvedCeremonies(db,a,v) : [],
    personal = admitted ? await myMeetings(db, id, a.id) : [],
    contacts =
      admitted && live
        ? await rows(
            db,
            `SELECT p.account,p.sheet->>'nom' name FROM people p WHERE p.account<>$2 AND (p.account=$3 OR EXISTS(SELECT FROM gn_guest_options o JOIN social_guests g ON g.reception=o.event AND g.guest=o.account WHERE o.event=$1 AND o.in_directory AND g.reply='accepté' AND o.account=p.account)) AND NOT EXISTS(SELECT FROM social_blocks b WHERE (b.owner=$2 AND b.contact=p.account) OR (b.contact=$2 AND b.owner=p.account)) ORDER BY name`,
            [id, a.id, e.host]
          )
        : [],
    seats = admitted
      ? await rows(
          db,
          `SELECT s.*,p.sheet->>'nom' name FROM gn_seats s JOIN people p ON p.account=s.account WHERE s.event=$1 AND (s.account=$2 OR s.public OR $3) ORDER BY s.table_name,s.position`,
          [id, a.id, power('programme') && !paper]
        )
      : []
  function slotFields(s?: Record<string, any>) {
    return (
      <>
        <Input name="titre" label="Nom de la séquence" value={s?.label} required max={140} />
        <div className="gn-pair">
          <Input
            type="number"
            label="Minutes après l’ouverture"
            name="decalage"
            value={String(s?.starts || 0)}
            required
          />
          <Input
            type="number"
            label="Durée en minutes"
            name="duree"
            value={String(s?.duration || 15)}
            required
          />
        </div>
        <Input name="salle" label="Salon ou espace" value={s?.room} />
        <Tick name="entretiens" label="Ouvrir les rendez-vous de ce créneau" checked={s?.meetings} />
      </>
    )
  }
  return (
    <>
      <Panel title="Programme de la rencontre">
        {!slots.length && <Empty>Le programme est en préparation.</Empty>}
        {slots.map((s) => (
          <article className="record" key={s.id}>
            <strong>{s.label}</strong>
            <p>
              {clock(new Date(e.starts_at.getTime() + s.starts * 60000))} · {s.duration} min
              {admitted && s.room ? ' · ' + s.room : ''}
            </p>
            {sheets.filter(sheet=>sheet.slot===s.id).map(sheet=><CeremonySheet key={sheet.id} sheet={sheet}/>)}
            {editable && !paper && (
              <details>
                <summary>Modifier cette séquence</summary>
                <Act
                  event={id}
                  view="programme"
                  op="séquence"
                  values={{ sequence: s.id, version: e.revision }}
                  label="Enregistrer la séquence"
                >
                  {slotFields(s)}
                </Act>
                <Act
                  event={id}
                  view="programme"
                  op="supprimer-séquence"
                  values={{ sequence: s.id, version: e.revision }}
                  label="Retirer la séquence"
                />
              </details>
            )}
          </article>
        ))}
        {editable && !paper && (
          <details className="record">
            <summary>Ajouter une séquence</summary>
            <Act
              event={id}
              view="programme"
              op="séquence"
              values={{ version: e.revision }}
              label="Ajouter au programme"
            >
              {slotFields()}
            </Act>
          </details>
        )}
      </Panel>
      {admitted && !paper && <CeremonyEventPanel a={a} v={v}/>}
      {admitted && (
        <Panel title="Mon carnet de rendez-vous">
          {personal.map((m) => (
            <div className="record" key={m.id}>
              <strong>{m.subject}</strong>
              <p>
                {m.label} · {m.names} · {m.state}
              </p>
              {!paper && live && (
                <>
                  <Act
                    event={id}
                    view="programme"
                    op="réponse-entretien"
                    values={{ entretien: m.id, choix: 'retirer' }}
                    label="Retirer le rendez-vous"
                  />
                  {m.proposer !== a.id && m.state === 'proposé' && (
                    <Act
                      event={id}
                      view="programme"
                      op="réponse-entretien"
                      values={{ entretien: m.id, choix: 'confirmer' }}
                      label="Confirmer le rendez-vous"
                    />
                  )}
                </>
              )}
            </div>
          ))}
          {!personal.length && <Empty>Votre carnet est libre.</Empty>}
          {live && !paper && contacts.length > 0 && slots.some((s) => s.meetings) && (
            <details className="record">
              <summary>Proposer un rendez-vous</summary>
              <Act event={id} view="programme" op="entretien" label="Adresser la proposition">
                <Select
                  name="sequence"
                  label="Créneau de conversation"
                  items={options(
                    slots.filter((s) => s.meetings),
                    'id',
                    'label'
                  )}
                  required
                />
                <Select
                  name="destinataire"
                  label="Interlocuteur"
                  items={options(contacts, 'account')}
                  required
                />
                <Input name="objet" label="Objet privé" required max={140} />
              </Act>
            </details>
          )}
        </Panel>
      )}
      {admitted && (
        <Panel title="Plan de table">
          {seats.length ? (
            <ol>
              {seats.map((s) => (
                <li key={s.account}>
                  {s.table_name} · place {s.position} · {s.name}
                </li>
              ))}
            </ol>
          ) : (
            <Empty>Aucune place de table annoncée.</Empty>
          )}
          {editable && live && !paper && (
            <details className="record">
              <summary>Consulter les qualités de préséance</summary>
              <p>
                L’hôte choisit les places d’honneur et peut les adapter aux invités. Les qualités
                proviennent des registres en vigueur.
              </p>
              <ol>
                {(
                  await rows(
                    db,
                    `SELECT p.sheet->>'nom' name,EXISTS(SELECT FROM titles t WHERE t.person=p.id AND t.house=p.house AND t.ended_at IS NULL) titled,EXISTS(SELECT FROM political_seats s WHERE s.holder=p.account) represents
       FROM social_guests g JOIN people p ON p.account=g.guest WHERE g.reception=$1 AND g.reply='accepté' ORDER BY titled DESC,represents DESC,name`,
                    [id]
                  )
                ).map((s) => (
                  <li key={s.name}>
                    {s.name}
                    {s.titled ? ' · titulaire de Maison' : ''}
                    {s.represents ? ' · siège de représentation' : ''}
                  </li>
                ))}
              </ol>
            </details>
          )}
          {editable && live && !paper && (
            <details className="record">
              <summary>Attribuer une place</summary>
              <Act event={id} view="programme" op="placer" label="Placer l’invité">
                <Select
                  name="destinataire"
                  label="Invité à placer"
                  items={options(
                    await rows(
                      db,
                      `SELECT g.guest,p.sheet->>'nom' name FROM social_guests g JOIN people p ON p.account=g.guest WHERE g.reception=$1 AND g.reply='accepté' ORDER BY name`,
                      [id]
                    ),
                    'guest'
                  )}
                  required
                />
                <Input name="table" label="Nom de la table" required />
                <Input type="number" name="place" label="Numéro de place" required />
                <Tick name="public" label="Montrer cette attribution aux invités confirmés" />
              </Act>
            </details>
          )}
        </Panel>
      )}
      {admitted && !paper && (
        <Panel title="Papeterie de cour">
          <nav className="gn-links">
            <a href={eventUrl(id, 'papier')}>Mon carton et mon carnet à imprimer</a>
            <a href={eventUrl(id, 'papeterie') + '&feuille=visite'}>Ma carte de visite</a>
            {power('programme') && (
              <>
                <a href={eventUrl(id, 'papeterie') + '&feuille=places'}>Marque-places</a>
                <a href={eventUrl(id, 'papeterie') + '&feuille=c%C3%A9r%C3%A9monie'}>
                  Feuille de cérémonie
                </a>
              </>
            )}
          </nav>
        </Panel>
      )}
    </>
  )
}
