import { pool, rows, one, allowed, type Actor } from '../lib/db'
import { latestCycle, economyTest } from '../lib/economy-ledger'
import { notFound } from 'next/navigation'
import { uuid } from '../lib/politics'
import { eventRecord, type GuestActor, type EventView } from '../lib/encounter-access'
import { clock, fieldOffice } from '../lib/encounter-formats'
import { skillName } from '../lib/professional'
import { warMap } from '../lib/war-command'
import { rooms } from '../lib/court'
import { meetingSealQueue } from '../lib/aura-meetings'
import { RpRegiePage } from './rp-events'
import { rpRegie } from '../lib/rp-events'
import { Act, localTime, options } from './encounter-common'
import { Area, Empty, Input, Page, Panel, Select, type R, type Search } from './shared'
const roster = (id: string) =>
  rows(
    pool(),
    `SELECT p.account,p.sheet->>'nom' name FROM people p JOIN social_receptions r ON r.id=$1 WHERE p.account=r.host OR EXISTS (SELECT FROM social_guests g WHERE g.reception=r.id AND g.reply='accepté' AND g.guest=p.account) ORDER BY name`,
    [id]
  )
const camps = ['Azur', 'Or', 'aucune']
async function Mission({
  m,
  e,
  a,
  staff = false,
  cycle,
}: {
  m: R
  e: R
  a: Actor
  staff?: boolean
  cycle?: R
}) {
  const db = pool(),
    id = e.event,
    ref = await one(db, 'SELECT FROM gn_referees WHERE mission=$1 AND account=$2 AND active', [
      m.id,
      a.id,
    ]),
    who = m.guest === a.id,
    windows = await rows(db, 'SELECT * FROM gn_windows WHERE mission=$1 ORDER BY starts_at', [m.id]),
    goals = await rows(db, 'SELECT * FROM gn_goals WHERE mission=$1 ORDER BY name', [m.id]),
    others = staff
      ? options(
          (await roster(id)).filter((x) => ![m.applicant, m.guest, a.id].includes(x.account)),
          'account'
        )
      : []
  const reviews =
    m.state === 'reconnue'
      ? await rows(
          db,
          'SELECT revision,decision,reason,amendment FROM gn_fact_reviews WHERE mission=$1 ORDER BY revision',
          [m.id]
        )
      : []
  const effect = await one(
    db,
    'SELECT e.*,f.name FROM gn_effect_plans e JOIN fiefs f ON f.id=e.site WHERE model=$1',
    [m.model]
  )
  const cards =
    !staff && (who || ref)
      ? await rows(
          db,
          "SELECT *,until_at>now() AS valid FROM gn_scene_cards WHERE mission=$1 AND state NOT IN ('retirée','terminée') ORDER BY until_at",
          [m.id]
        )
      : []
  const common = { event: id, staff, view: 'missions', values: { mission: m.id, version: m.revision } }
  return (
    <article className="record gn-mission">
      <h3>{m.title}</h3>
      <p>
        <strong>{m.state}</strong> · {m.guest_name} · version {m.revision}
      </p>
      <p>{m.proposal}</p>
      <p>Preuve prévue · {m.proof}</p>
      {effect && (
        <p>
          Effet annoncé pour le cycle {effect.cycle} à {effect.name} ·{' '}
          {effect.kind === 'avantage'
            ? 'un point au groupe ' + effect.army
            : 'neutralisation de la fortification lors de cet assaut'}
          .
        </p>
      )}
      {m.report && (
        <p>
          {m.reported_paper ? 'Constat papier du ' + clock(m.occurred_at) : 'Rapport à examiner'} ·{' '}
          {m.report}
        </p>
      )}
      {m.verification && <p>Décision du greffe · {m.verification}</p>}
      {reviews.map((x) => (
        <p key={x.revision}>
          Rectification {x.revision} · {x.decision} · {x.reason} · {x.amendment}
        </p>
      ))}
      {staff && m.state === 'reconnue' && (
        <details className="record">
          <summary>Rectifier un acte reconnu</summary>
          <Act
            {...common}
            op="rectifier-acte"
            values={{ ...common.values, acte_version: reviews.length }}
            label="Consigner la rectification"
          >
            <Select
              name="decision"
              label="Décision de correction"
              items={['précision', 'retirer du plateau', 'réexamen']}
              required
            />
            <Area name="motif" label="Motif de la rectification" required />
            <Area name="preuve" label="Preuve rectifiée ou point à réexaminer" required />
          </Act>
        </details>
      )}
      {who && m.state === 'soumise' && !m.consent && (
        <Act
          {...common}
          op="consentir-mission"
          values={{ ...common.values, choix: 'oui' }}
          label="Accepter ma mission"
        />
      )}
      {who && m.consent && !['reconnue', 'retirée', 'refusée'].includes(m.state) && (
        <Act
          {...common}
          op="consentir-mission"
          values={{ ...common.values, choix: 'retirer' }}
          label="Retirer mon consentement"
        />
      )}
      {!staff && m.applicant === a.id && ['soumise', 'prévalidée'].includes(m.state) && (
        <details>
          <summary>Réviser la demande</summary>
          <Act {...common} op="réviser-mission" label="Renvoyer à la validation">
            <Area name="texte" label="Proposition modifiée" value={m.proposal} required />
          </Act>
        </details>
      )}
      {staff && m.state === 'soumise' && m.consent && cycle?.trading && (
        <Act
          {...common}
          values={{ ...common.values, cycle: cycle.number }}
          op="prévalider"
          label="Prévalider la mission"
        >
          <Select name="arbitre" label="Référent indépendant" items={others} required />
        </Act>
      )}
      {staff && m.state === 'prévalidée' && (
        <>
          <details>
            <summary>Mandater un second arbitre</summary>
            <Act {...common} op="arbitre" label="Appliquer le mandat">
              <Select
                name="arbitre"
                label="Arbitre supplémentaire"
                items={others.filter((x) => x[0] !== m.referee)}
                required
              />
              <Select
                name="choix"
                label="Décision"
                value="oui"
                items={[
                  ['oui', 'Mandater'],
                  ['non', 'Révoquer'],
                ]}
              />
            </Act>
          </details>
          <details>
            <summary>Préparer un exercice de table</summary>
            <Act {...common} op="exercice" label="Préparer la phase">
              <Input name="phase_titre" label="Intitulé de la phase" required />
              <Input
                name="debut"
                type="datetime-local"
                label="Ouverture à Bruxelles"
                value={localTime(e.starts_at)}
                required
              />
              <Input
                name="fin"
                type="datetime-local"
                label="Clôture à Bruxelles"
                value={localTime(e.ends_at)}
                required
              />
              <Input name="objectif_titre" label="Objectif symbolique" required />
              <Area name="critere" label="Critère observable sur les cartes" required />
            </Act>
          </details>
        </>
      )}
      {!staff &&
        m.referee === a.id &&
        m.state === 'prévalidée' &&
        m.consent &&
        e.begun &&
        e.current &&
        !e.paused && <Act {...common} op="ouvrir-mission" label="Ouvrir la mission" />}
      {!staff && ref && m.state === 'ouverte' && !e.paused && (
        <details className="record">
          <summary>Proposer une scène écrite au participant</summary>
          <Act {...common} op="proposer-scène" label="Proposer la carte de scène">
            <Select
              name="genre"
              label="Situation fictive"
              items={['retenue narrative', 'hors d’action']}
              required
            />
            <Area name="texte" label="Situation racontée sur la carte" required />
            <Area name="alternative" label="Alternative libre par récit ou échange de cartes" required />
            <Input name="duree" type="number" label="Durée maximale en minutes" required />
          </Act>
        </details>
      )}
      {await Promise.all(
        cards
          .filter((c) => c.valid)
          .map(async (c) => (
            <div key={c.id} className="record">
              <strong>
                {c.kind} · {c.state}
              </strong>
              <p>{c.brief}</p>
              <p>Alternative · {c.alternative}</p>
              <p>Échéance · {clock(c.until_at)}</p>
              {who && c.state === 'proposée' && (
                <Act
                  {...common}
                  op="accepter-scène"
                  values={{ ...common.values, carte: c.id }}
                  label="Choisir de vivre cette scène écrite"
                />
              )}
              {who && (
                <Act
                  {...common}
                  op="quitter-scène"
                  values={{ ...common.values, carte: c.id }}
                  label="Quitter la scène librement"
                />
              )}
              {who &&
                c.kind === 'hors d’action' &&
                ['active', 'stabilisée'].includes(c.state) &&
                !e.paused && (
                  <details>
                    <summary>Choisir une intervention de jeu par écrit</summary>
                    <Act
                      {...common}
                      op="demander-soin"
                      values={{ ...common.values, carte: c.id }}
                      label="Demander cette scène écrite"
                    >
                      <Select
                        name="competence"
                        label="Compétence de jeu"
                        items={['PREMIERS_SOINS', 'MEDECINE'].map((s) => [s, skillName(s)])}
                        required
                      />
                      <Select
                        name="intervenant"
                        label="Intervenant invité"
                        items={options(
                          (await roster(id)).filter((x) => x.account !== a.id),
                          'account'
                        )}
                        required
                      />
                    </Act>
                  </details>
                )}
              {ref && ['active', 'stabilisée', 'traitée'].includes(c.state) && (
                <Act
                  {...common}
                  op="retour-scène"
                  values={{ ...common.values, carte: c.id }}
                  label="Confirmer le retour entre les phases"
                >
                  <Input name="motif" label="Issue observée" required />
                </Act>
              )}
            </div>
          ))
      )}
      {windows.map((w) => (
        <section className="gn-phase" key={w.id}>
          <h4>
            {w.label} · {w.state}
          </h4>
          <p>
            {clock(w.starts_at)} – {clock(w.ends_at)}
          </p>
          {!staff && ref && m.state === 'ouverte' && !e.paused && w.state !== 'close' && (
            <Act
              {...common}
              op="phase"
              values={{
                ...common.values,
                phase: w.id,
                choix: w.state === 'ouverte' ? 'clore' : 'ouvrir',
              }}
              label={w.state === 'ouverte' ? 'Clore la phase' : 'Ouvrir la phase'}
            />
          )}
          {goals.map((g) => (
            <Goal key={g.id} e={e} m={m} w={w} g={g} staff={staff} refRole={!!ref} />
          ))}
        </section>
      ))}
      {!staff &&
        m.referee === a.id &&
        ['prévalidée', 'ouverte'].includes(m.state) &&
        m.report_until > new Date() &&
        e.begun &&
        !e.paused &&
        ['publié', 'clos'].includes(e.state) && (
          <details className="record">
            <summary>Transcrire un constat papier</summary>
            <Act {...common} op="rapport-papier" label="Déposer le constat en attente de vérification">
              <Input
                type="datetime-local"
                name="constate_le"
                label="Moment observé à Bruxelles"
                required
              />
              <Area name="texte" label="Référence de la fiche et faits constatés" required />
            </Act>
          </details>
        )}
      {!staff && m.referee === a.id && m.state === 'ouverte' && !e.paused && (
        <Act {...common} op="rapporter" label="Soumettre le rapport au greffe">
          <Area name="texte" label="Faits constatés et référence de la preuve" required />
        </Act>
      )}
      {staff && m.state === 'soumise au greffe' && (
        <Act {...common} op="reconnaître" label="Reconnaître le résultat">
          <Area name="preuve" label="Preuve vérifiée et décision" required />
        </Act>
      )}
      {staff && ['soumise', 'prévalidée', 'soumise au greffe'].includes(m.state) && (
        <details>
          <summary>Refuser le dossier</summary>
          <Act {...common} op="refuser" label="Consigner le refus">
            <Area name="motif" label="Motif du refus" required />
          </Act>
        </details>
      )}
    </article>
  )
}
async function Goal({
  e,
  m,
  w,
  g,
  staff,
  refRole,
}: {
  e: R
  m: R
  w: R
  g: R
  staff: boolean
  refRole: boolean
}) {
  const db = pool(),
    score = await one(db, 'SELECT side,revision,reason FROM gn_scores WHERE period=$1 AND goal=$2', [
      w.id,
      g.id,
    ]),
    findings = staff
      ? await rows(
          db,
          'SELECT side,proof FROM gn_findings WHERE period=$1 AND goal=$2 ORDER BY referee',
          [w.id, g.id]
        )
      : [],
    values = { mission: m.id, version: m.revision, phase: w.id, objectif: g.id }
  return (
    <div className="record">
      <strong>{g.name}</strong>
      <p>{g.criterion}</p>
      {score && (
        <p>
          Décision arbitrée · {score.side} · {score.reason}
        </p>
      )}
      {!staff && refRole && w.state === 'ouverte' && m.state === 'ouverte' && !e.paused && (
        <Act event={e.event} view="missions" op="constat" values={values} label="Déposer mon constat">
          <Select name="camp" label="Camp observé" items={camps} required />
          <Area name="preuve" label="Observation personnelle" required />
        </Act>
      )}
      {staff && findings.length > 0 && (
        <>
          <ul>
            {findings.map((x, i) => (
              <li key={i}>
                {x.side} · {x.proof}
              </li>
            ))}
          </ul>
          {w.state === 'close' && ['ouverte', 'soumise au greffe'].includes(m.state) && (
            <Act
              event={e.event}
              staff
              op="arbitrer"
              values={{ ...values, score_version: score?.revision || 0 }}
              label={score ? 'Corriger la décision' : 'Arbitrer cet objectif'}
            >
              <Select name="camp" label="Décision sur l’objectif" items={camps} required />
              <Area name="motif" label="Motif de la décision" required />
            </Act>
          )}
        </>
      )}
    </div>
  )
}
const list = (id: string, a: Actor, staff: boolean) =>
  rows(
    pool(),
    `SELECT m.*,t.title,t.proof,p.sheet->>'nom' guest_name FROM gn_missions m JOIN gn_templates t ON t.id=m.model JOIN people p ON p.account=m.guest
  WHERE m.event=$1 AND ($3 OR m.applicant=$2 OR m.guest=$2 OR EXISTS(SELECT FROM gn_referees x WHERE x.mission=m.id AND x.account=$2 AND x.active)) ORDER BY t.title,m.id`,
    [id, a.id, staff]
  )
export async function Missions({ a, v }: { a: GuestActor; v: EventView }) {
  const id = v.e.event,
    ms = await list(id, a, false),
    models = v.power('atelier')
      ? await rows(
          pool(),
          `SELECT t.id,t.title,t.brief FROM gn_templates t WHERE autonomous OR EXISTS(SELECT FROM gn_template_events x WHERE x.model=t.id AND x.event=$1) ORDER BY title`,
          [id]
        )
      : []
  const work =
    v.live && v.e.current && !v.e.paused
      ? await rows(
          pool(),
          `SELECT t.card,t.skill,t.begun FROM gn_treatments t JOIN gn_scene_cards c ON c.id=t.card JOIN gn_missions m ON m.id=c.mission WHERE m.event=$1 AND t.helper=$2 AND NOT t.done AND c.until_at>now() AND c.state IN ('active','stabilisée') AND m.consent AND m.state='ouverte'`,
          [id, a.id]
        )
      : []
  return (
    <Panel title="Mes missions">
      {work.map((t) => (
        <article className="record" key={t.card}>
          <strong>Scène écrite demandée · {skillName(t.skill)}</strong>
          <p>
            Durée de jeu · {t.skill === 'MEDECINE' ? 'deux minutes' : 'une minute'}.{' '}
            {t.begun && 'Commencée à ' + clock(t.begun)}
          </p>
          <Act
            event={id}
            view="missions"
            op={t.begun ? 'confirmer-soin' : 'commencer-soin'}
            values={{ carte: t.card }}
            label={t.begun ? 'Confirmer la scène terminée' : 'Commencer ma lecture'}
          />
        </article>
      ))}
      {ms.length ? (
        ms.map((m) => <Mission key={m.id} a={a} e={v.e} m={m} />)
      ) : (
        <Empty>Aucune mission ne vous est attribuée.</Empty>
      )}
      {v.live && models.length > 0 && (
        <details className="record">
          <summary>Proposer une mission</summary>
          <ul>
            {models.map((t) => (
              <li key={t.id}>
                <b>{t.title}</b> · {t.brief}
              </li>
            ))}
          </ul>
          <Act event={id} view="missions" op="soumettre-mission" label="Soumettre la proposition">
            <Select
              name="modele"
              label="Modèle de mission"
              items={options(models, 'id', 'title')}
              required
            />
            <Select
              name="destinataire"
              label="Participant pressenti"
              items={options(await roster(id), 'account')}
              required
            />
            <Area name="texte" label="Proposition et alternative par écrit" required />
          </Act>
        </details>
      )}
    </Panel>
  )
}
export async function EncounterOffice({ a, q }: { a: Actor; q: Search }) {
  const db = pool()
  if (!(await economyTest(db)) || !(await allowed(db, a, 'régie'))) notFound()
  if (q.vue==='propositions') return <RpRegiePage a={a} q={q}/>
  const all = await rows(
      db,
      `SELECT event id,r.title,state FROM gn_events JOIN social_receptions r ON r.id=event ORDER BY starts_at DESC`
    ),
    id = q.rencontre,
    e = id && uuid(id) ? await eventRecord(db, id) : null
  if (id && !e) notFound()
  const leads = await rows(db, 'SELECT id,title FROM pro_leads ORDER BY title'),
    cycle = await latestCycle(db),
    seals = await meetingSealQueue(db, a)
  const canAttest = e && cycle?.trading && e.begun && e.starts_at>=cycle.starts &&
    await one(db, `SELECT 1 FROM aura_meeting_seals WHERE event=$1 AND approval IS NOT NULL AND NOT revoked
      AND (issued_revision=$2 OR ($3='clos' AND issued_revision=$2-1))`,[id,e.revision,e.state])
  const presenceChoices = canAttest ? await rows(db,`SELECT p.id,p.sheet->>'nom' name FROM people p
    JOIN rp_adult_attestations_v51 age ON age.account=p.account
    JOIN accounts a ON a.id=p.account WHERE p.state='actif' AND a.verified AND NOT a.suspended
      AND (p.account=$2 OR $3 OR EXISTS (SELECT FROM social_guests g WHERE g.reception=$1 AND g.guest=p.account AND g.reply='accepté'))
    ORDER BY name,p.id`,[id,e.host,Boolean(e.managed_rp && e.audience==='ouverte')]) : []
  return (
    <Page title="Régie des rencontres" room={rooms.saison}>
      <p>
        <a href="/regie">Retour à la régie</a>
      </p>
      <p><a href={rpRegie}>Propositions d’événements</a></p>
      {seals.length > 0 && <Panel title="Demandes de QR de présence">
        {seals.map(request => <article key={request.id} className="article">
          <h3><a href={fieldOffice + '?rencontre=' + request.event}>{request.title}</a></h3>
          <p>Demandé par {request.alias} · {clock(request.requested_at)}</p>
          <p className="political-prose">{request.purpose}</p>
          {request.kit_pending ? <a href={rpRegie+'&rencontre='+request.event}>Examiner le kit demandé</a> :
          <Act staff event={request.event} op="sceau-remettre" values={{ demande: request.id, aura: request.proposed_reward }} label="Remettre le QR à l’organisateur">
            <p><strong>{request.proposed_reward} points d’Aura par personnage présent</strong>{request.proposed_reward!==5?' · Montant historique conservé pour les présences déjà enregistrées.':''}</p>
          </Act>}
        </article>)}
      </Panel>}
      {presenceChoices.length>0 && <Panel title="Régulariser une présence">
        <Act staff event={id} op="sceau-attester" label="Enregistrer la présence attestée">
          <Select name="personne" label="Personnage présent" items={options(presenceChoices)} empty="Sélectionner un personnage" required/>
          <Area name="motif" label="Justification de la présence" max={1000} required/>
        </Act>
      </Panel>}
      <Panel title="Dossiers de rencontre">
        {all.length ? (
          <ul>
            {all.map((x) => (
              <li key={x.id}>
                <a href={fieldOffice + '?rencontre=' + x.id}>{x.title}</a> · {x.state}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Aucune rencontre en préparation.</Empty>
        )}
        <details className="record">
          <summary>Préparer un modèle de mission</summary>
          <Act staff op="modèle" label="Signer le modèle">
            <Input name="titre" label="Titre du modèle" required />
            <Area name="texte" label="Brief de mission" required />
            <Area name="preuve" label="Preuve attendue" required />
            <Input name="source" label="Source et référence de la mission" required />
            <Select
              name="diffusion"
              label="Diffusion"
              value="dossier"
              items={[
                ['dossier', 'Uniquement une rencontre'],
                ['catalogue', 'Catalogue des hôtes'],
              ]}
            />
            <Select
              name="rencontre"
              label="Rencontre destinataire"
              items={options(all, 'id', 'title')}
              value={id}
            />
            <Select
              name="piste"
              label="Piste préparée à révéler au bénéficiaire"
              items={options(leads, 'id', 'title')}
              empty="Constat sans effet de découverte"
            />
            {cycle?.trading && (
              <details className="record">
                <summary>Prévoir un effet sur le plateau stratégique</summary>
                <input type="hidden" name="cycle" value={cycle.number} />
                <Select
                  name="effet"
                  label="Effet exclusif du cycle"
                  empty="Aucun"
                  items={[
                    ['avantage', 'Un point pour un seul groupe au lieu désigné'],
                    ['neutralisation', 'Neutraliser la fortification au lieu désigné'],
                  ]}
                />
                <Select
                  name="site"
                  label="Lieu de la bataille du plateau"
                  items={options((await warMap(db, cycle.number)).filter((s) => !s.protected))}
                />
                <Select
                  name="groupe"
                  label="Groupe bénéficiaire du point"
                  items={options(
                    await rows(
                      db,
                      'SELECT id,id AS name FROM war_groups WHERE place IS NOT NULL ORDER BY id'
                    )
                  )}
                />
              </details>
            )}
          </Act>
        </details>
      </Panel>
      {e && (
        <>
          <Panel title={e.title}>
            <p>
              {e.state} · {clock(e.starts_at)} · {e.paused ? 'jeu suspendu' : 'suivi des dossiers'}
            </p>
            {e.paused && (
              <Act staff event={id} op="reprendre" label="Autoriser la reprise">
                <Input name="motif" label="Motif de la reprise" required />
              </Act>
            )}
            {(await list(id, a, true)).map((m) => (
              <Mission staff key={m.id} m={m} e={e} a={a} cycle={cycle} />
            ))}
            <details className="record">
              <summary>Exposer un objet du registre</summary>
              <Act staff event={id} op="objet-enregistré" label="Créer le cartel de l’objet">
                <Select
                  name="objet"
                  label="Objet du chapitre"
                  items={options(await rows(db, 'SELECT id,name FROM pro_relics ORDER BY name'))}
                  required
                />
                <Area name="texte" label="Texte commun du cartel" required />
              </Act>
            </details>
          </Panel>
          <Panel title="Signalements confidentiels">
            {(
              await rows(
                db,
                'SELECT id,note,handling,closed_by FROM gn_incidents WHERE event=$1 ORDER BY filed_at DESC',
                [id]
              )
            ).map((i) => (
              <article key={i.id} className="record">
                <p>{i.note}</p>
                {i.closed_by ? (
                  <p>{i.handling}</p>
                ) : (
                  <Act
                    staff
                    event={id}
                    op="traiter-incident"
                    values={{ dossier: i.id }}
                    label="Consigner le traitement"
                  >
                    <Area name="suite" label="Suite donnée" required />
                  </Act>
                )}
              </article>
            ))}
          </Panel>
        </>
      )}
    </Page>
  )
}
