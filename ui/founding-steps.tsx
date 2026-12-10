import { availableWorlds, activeChoice } from '../lib/reservations'
import { catalogue } from '../lib/catalogue'
import { yields } from '../lib/welcome-catalogue'
import { pool, one } from '../lib/db'
import { Form, Btn, Panel, Emblem, Select, type R, type Search } from './shared'
import { AtlasTravel } from './atlas-map'
import { Plate, WorldDetails } from './world-atlas'
export const steps = [
  'Allégeance',
  'Monde fondateur',
  'Identité héraldique',
  'Lignage',
  'Compagnons',
  'Hommage et investiture',
]
export function AllegianceCards() {
  return (
    <div className="allegiance-cards">
      {catalogue.houses.map((h) => (
        <details key={h.id}>
          <summary>
            <Emblem id={h.id} name={h.name} /> {h.name}
          </summary>
          <p>
            {h.tag} · {h.motto}
          </p>
          <p>{h.about}</p>
          <p>{h.colors}. Les clauses précises seront proposées dans votre hommage.</p>
        </details>
      ))}
    </div>
  )
}
export async function WorldSelection({ h, lead, q }: { h: R; lead: boolean; q: Search }) {
  const db = pool(),
    all = await availableWorlds(db, h.id, h.overlord),
    current = await activeChoice(db, h.id),
    waiting = await one(db, 'SELECT protected FROM welcome_waitlist WHERE house=$1', [h.id])
  const back = '/fondation/' + h.id + '?etape=2',
    values = { maison: h.id, revision: h.revision }
  const list = all.filter(
    (w) =>
      (!q.profil || w.profile === q.profil) &&
      (!q.biome || w.record.biome === q.biome) &&
      (!q.systeme || w.system_name === q.systeme),
  )
  return (
    <Panel title="Monde fondateur">
      <AtlasTravel />
      {current && (
        <>
          <h3>
            {current.status === 'héritée' ? 'Choix hérité à confirmer' : 'Monde réservé'} ·{' '}
            {current.name}
          </h3>
          <p>
            Échéance ·{' '}
            {new Date(current.review_until || current.expires_at).toLocaleDateString('fr-BE', {
              timeZone: 'Europe/Brussels',
            })}
          </p>
          {lead && (
            <Form action="monde-fondateur" back={back} values={values}>
              <label className="check">
                <input type="checkbox" name="confirmer" value="oui" /> Je confirme la libération de
                ce monde.
              </label>
              <Btn choice="libérer" quiet>
                Libérer ma réservation
              </Btn>
              {!current.renewed && !current.review_until && (
                <Btn choice="renouveler" quiet>
                  Renouveler après progression
                </Btn>
              )}
            </Form>
          )}
        </>
      )}
      {waiting && (
        <p>
          {waiting.protected
            ? 'Votre Maison peut être reconnue sous accueil protégé avec 6 crédits. Elle recevra ses stocks et sa légion après le choix du domaine.'
            : 'Inscription sur la liste d’attente confirmée.'}
        </p>
      )}
      {lead && (
        <>
          <p>
            Comparez les ressources, les coutumes et les figures de chaque monde.
            Vous pouvez parcourir les fiches librement avant de confirmer votre réservation.
          </p>
          <form className="atlas-filters" method="get">
            <input type="hidden" name="etape" value="2" />
            {(
              [
                ['profil', 'Profil', 'profile'],
                ['biome', 'Environnement', 'biome'],
                ['systeme', 'Système', 'system_name'],
              ] as const
            ).map(([k, label, col]) => (
              <Select
                key={k}
                name={k}
                label={label}
                value={q[k]}
                items={[
                  '',
                  ...new Set(all.map((w) => String(col === 'biome' ? w.record.biome : w[col]))),
                ].map((v) => [v, v || 'Tous'])}
              />
            ))}
            <button className="button">Filtrer les mondes</button>
          </form>
          {list.map((w) => (
            <details className="world-choice" key={w.id}>
              <summary>
                <span>{w.name}</span> · {w.profile} · {w.record.biome}
              </summary>
              <div className="atlas-spread">
                {w.art && <Plate id={w.id} alt={w.record.alt || w.name} />}
                <div>
                  <h3>{w.name}</h3>
                  <p>{w.record.geography}</p>
                  <p>{yields[w.profile]}</p>
                  {w.art && <a href={'/atlas/' + w.id}>Fiche dans l’Atlas</a>}
                </div>
              </div>
              <WorldDetails record={w.record} profile={w.profile} />
              <Form
                action="monde-fondateur"
                back={back}
                values={{ ...values, choix: 'réserver', fief: w.id }}
              >
                <label className="check">
                  <input name="confirmer" value="oui" type="checkbox" required />
                  {current && current.fief !== w.id
                    ? 'Je confirme le changement de planète et la nouvelle demande de consentement.'
                    : 'Je confirme la réservation de ' + w.name + '.'}
                </label>
                <Btn>Choisir ce monde · {w.name}</Btn>
              </Form>
            </details>
          ))}
          {!all.length && !current && (
            <>
              <p>
                Aucun monde n’est disponible sous cette bannière.
                Vous pouvez demander à être averti dès qu’un domaine s’ouvre à vous.
              </p>
              <Form action="monde-fondateur" back={back} values={values}>
                <Btn choice="attendre">M’avertir d’une ouverture</Btn>
                <label className="check">
                  <input type="checkbox" name="confirmer" value="oui" /> Le groupe choisit l’accueil
                  protégé. Les compagnons confirment cet accord dans leur dossier.
                </label>
                <Btn choice="protégé" quiet>
                  Demander l’accueil protégé
                </Btn>
              </Form>
            </>
          )}
          {!list.length && all.length > 0 && <p>Aucun monde ne répond à ces filtres.</p>}
        </>
      )}
    </Panel>
  )
}
