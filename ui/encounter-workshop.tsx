import { pool, one, rows } from '../lib/db'
import type { EventView, GuestActor } from '../lib/encounter-access'
import { participantProps } from '../lib/encounter-props'
import { civilSkills } from '../lib/professional'
import { eventUrl, fieldDesk } from '../lib/encounter-formats'
import { Act, options, QRCard, Tick } from './encounter-common'
import { Distribution } from './encounter-roles'
import { Scan } from './encounter-scan'
import { PrintReading } from './professional-print'
import { Area, Empty, Input, Panel, Select, type R } from './shared'
function CardFields({ old = {}, notes = [] }: { old?: R; notes?: R[] } = {}) {
  return (
    <>
      <Input name="titre" label="Titre du support" value={old.title} required max={150} />
      <Area name="description" label="Texte commun de l’indice" value={old.brief} required />
      <Input name="source" label="Provenance dans le récit" value={old.source} required max={300} />
      {[1, 2, 3].map((i) => (
        <details key={i} className="record">
          <summary>Lecture réservée {i}</summary>
          <Select
            name={'competence' + i}
            label="Compétence nécessaire"
            value={notes[i - 1]?.skill}
            items={civilSkills.map((x) => [x.id, x.name])}
          />
          <Area name={'note' + i} label="Texte réservé à cette compétence" value={notes[i - 1]?.note} />
        </details>
      ))}
    </>
  )
}
export async function Workshop({
  a,
  v,
  paper = false,
}: {
  a: GuestActor
  v: EventView
  paper?: boolean
}) {
  const db = pool(),
    { e, power, admitted, live } = v,
    id = e.event,
    designer = power('atelier') && e.current && ['brouillon', 'publié'].includes(e.state)
  if (!designer && (!admitted || !live || !e.current))
    return (
      <Panel title="Atelier clos">
        <p>Les supports de cette rencontre sont fermés.</p>
      </Panel>
    )
  const scenario = await one(
      db,
      `SELECT intro,question,alternative,revealed,revision,CASE WHEN $2 OR revealed THEN ending END ending FROM gn_scenarios WHERE event=$1`,
      [id, designer && !paper]
    ),
    props = designer || (admitted && live && e.current) ? await participantProps(db, id, designer) : []
  const models = designer
    ? await rows(
        db,
        'SELECT c.id,c.title FROM pro_card_hosts h JOIN pro_cards c ON c.id=h.card WHERE h.person=$1 ORDER BY c.title',
        [a.person]
      )
    : []
  const modelsInput = (
    <Select
      name="modele"
      label="Modèle confié par le greffe"
      items={options(models, 'id', 'title')}
      required
    />
  )
  if (paper)
    return (
      <>
        <div className="no-print">
          <PrintReading />
        </div>
        <Panel title="Planches communes à distribuer">
          {props.length ? (
            props.map((p) => (
              <article className="gn-paper-card" key={p.id}>
                <h3>{p.title}</h3>
                <p>{p.brief as string}</p>
                <QRCard code={p.code} />
                <small>
                  {e.title} · édition {p.version}
                </small>
              </article>
            ))
          ) : (
            <Empty>Aucun support préparé.</Empty>
          )}
        </Panel>
      </>
    )
  const editableNotes = designer
    ? await rows(
        db,
        `SELECT p.id,n.skill,n.note FROM gn_props p JOIN gn_editions d ON d.prop=p.id AND d.version=p.version JOIN pro_notes n ON n.card=d.card WHERE p.event=$1 AND p.level='A' AND p.active ORDER BY n.skill`,
        [id]
      )
    : []
  return (
    <>
      {scenario && (
        <Panel title="L’enquête">
          <p>{scenario.intro}</p>
          <p>
            <strong>{scenario.question}</strong>
          </p>
          <p>Autre manière de participer · {scenario.alternative}</p>
          {scenario.revealed && <p>{scenario.ending}</p>}
        </Panel>
      )}
      {designer && (
        <Panel title="Atelier de l’hôte">
          <details className="record">
            <summary>{scenario ? 'Réviser le scénario' : 'Écrire le scénario local'}</summary>
            <Act
              event={id}
              view="atelier"
              op="scénario"
              values={{ version: scenario?.revision || 0 }}
              label="Enregistrer le scénario"
            >
              <Area name="intro" label="Situation de départ" value={scenario?.intro} required />
              <Area name="question" label="Question de l’enquête" value={scenario?.question} required />
              <Area
                name="alternative"
                label="Alternative par lecture ou échange de cartes"
                value={scenario?.alternative}
                required
              />
              <Area
                name="fin_scenario"
                label="Dénouement réservé à l’atelier"
                value={scenario?.ending}
                required
              />
            </Act>
          </details>
          {scenario && !scenario.revealed && live && e.begun && (
            <Act
              event={id}
              view="atelier"
              op="révéler"
              values={{ version: scenario.revision }}
              label="Partager le dénouement"
            />
          )}
          <details className="record">
            <summary>Créer un indice local</summary>
            <Act event={id} view="atelier" op="support" values={{ niveau: 'A' }} label="Créer l’indice">
              <CardFields />
              <Tick
                name="partage"
                label="Permettre la transmission individuelle d’une note par missive"
              />
              <Tick name="anticipation" label="Autoriser la lecture avant l’ouverture" />
            </Act>
          </details>
          {models.length > 0 && (
            <details className="record">
              <summary>Préparer un support du greffe</summary>
              <Act
                event={id}
                view="atelier"
                op="support"
                values={{ niveau: 'B' }}
                label="Préparer le support reconnu"
              >
                {modelsInput}
                <Tick name="anticipation" label="Ouvrir la lecture avant la rencontre" />
              </Act>
            </details>
          )}
          {props.length > 0 && (
            <p>
              <a className="button secondary" href={eventUrl(id, 'planches')}>
                Imprimer les indices communs
              </a>
            </p>
          )}
        </Panel>
      )}
      <Distribution a={a} v={v} />
      <Panel title="Indices de la rencontre">
        {props.length ? (
          props.map((p) => (
            <div className="record" key={p.id}>
              <strong>
                <a href={fieldDesk + '?code=' + p.code}>{p.title}</a>
              </strong>{' '}
              ·{' '}
              {p.level === 'A'
                ? 'Indice local'
                : p.level === 'B'
                ? 'Modèle du greffe'
                : 'Objet du registre'}{' '}
              · édition {p.version}
              {designer && (
                <details>
                  <summary>Code, révision et retrait</summary>
                  <QRCard code={p.code} />
                  {p.level !== 'C' && (
                    <Act
                      event={id}
                      view="atelier"
                      op="support"
                      values={{ support: p.id, version: p.version }}
                      label="Publier une nouvelle édition"
                    >
                      {p.level === 'A' ? (
                        <CardFields old={p} notes={editableNotes.filter((n) => n.id === p.id)} />
                      ) : (
                        modelsInput
                      )}
                      <Input name="motif" label="Motif de la révision" required />
                      {p.level === 'A' && (
                        <Tick
                          name="partage"
                          label="Permettre le partage par missive"
                          checked={p.shareable}
                        />
                      )}{' '}
                      <Tick
                        name="anticipation"
                        label="Ouvrir la lecture avant la rencontre"
                        checked={p.early}
                      />
                    </Act>
                  )}
                  <Act
                    event={id}
                    view="atelier"
                    op="retirer-support"
                    values={{ support: p.id, version: p.version }}
                    label="Retirer le support"
                  />
                </details>
              )}
            </div>
          ))
        ) : (
          <Empty>Aucun indice ouvert pour votre personnage.</Empty>
        )}
      </Panel>
      <Scan />
    </>
  )
}
