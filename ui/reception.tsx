import { leadsFief } from '../lib/reception'
import { availableWorlds } from '../lib/reservations'
import { profiles } from '../lib/welcome-catalogue'
import { catalogue } from '../lib/catalogue'
import { one, pool, rows } from '../lib/db'
import { Area, Form, Input, Btn, Panel, Select, type R } from './shared'
export async function ReceptionDesk({ houses, fiefs }: { houses: R[]; fiefs: R[] }) {
  const db = pool(),
    draws = await rows(
      db,
      "SELECT d.*,f.name world,h.name family FROM world_reservations d JOIN houses h ON h.id=d.house JOIN fiefs f ON f.id=d.fief WHERE d.status IN ('active','héritée') ORDER BY coalesce(d.review_until,d.expires_at)",
    )
  const editions = await rows(
    db,
    "SELECT * FROM world_editions WHERE status='soumis' ORDER BY fief,version",
  )
  const policies = await rows(db, 'SELECT * FROM reception_policies ORDER BY fief'),
    passages = await rows(db, 'SELECT * FROM reception_passages ORDER BY suzerain,destination')
  const worlds = await rows(
    db,
    'SELECT w.*,f.name,f.holder FROM welcome_worlds w JOIN fiefs f ON f.id=w.fief ORDER BY w.banner,f.name',
  )
  const waiting = await rows(
    db,
    'SELECT l.*,h.name FROM welcome_waitlist l JOIN houses h ON h.id=l.house ORDER BY joined_at',
  )
  const free = new Set(
    (await Promise.all(catalogue.houses.map((h) => availableWorlds(db, '', h.id))))
      .flat()
      .map((x) => x.id),
  )
  const opened = worlds.filter((w) => w.opening === 'ouvert' && w.published).length
  const reviews = await rows(db, 'SELECT * FROM atlas_reviews ORDER BY asset')
  return (
    <Panel title="Attribution du premier fief">
      <p>
        Mondes libres · {free.size} sur {opened}. Ce total inclut les mondes
        d’accueil réservés et attribués parmi les fiches ouvertes et publiées.{' '}
        {free.size < 3 || free.size <= opened * 0.25 ? '⚑ Alerte globale de disponibilité.' : ''}
      </p>
      <table className="welcome-stats">
        <caption>
          Disponibilités par bannière et profil · libres / réservés / attribués / réserve fermée
        </caption>
        <thead>
          <tr>
            <th>Bannière</th>
            {profiles.map((v) => (
              <th key={v}>{v}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {catalogue.houses.map((h) => (
            <tr key={h.id}>
              <th>
                {h.name}{' '}
                {worlds.filter((w) => w.banner === h.id && free.has(w.fief)).length <= 2
                  ? '⚑ Seuil régional'
                  : ''}
              </th>
              {profiles.map((p) => {
                const ws = worlds.filter((w) => w.banner === h.id && w.profile === p),
                  n = ws.filter((w) => free.has(w.fief)).length
                return (
                  <td key={p}>
                    {n} /{' '}
                    {
                      ws.filter((w) =>
                        draws.some(
                          (d) =>
                            d.fief === w.fief &&
                            new Date(d.review_until || d.expires_at) > new Date(),
                        ),
                      ).length
                    }{' '}
                    / {ws.filter((w) => w.holder).length} /{' '}
                    {ws.filter((w) => w.opening === 'réserve').length} {n === 0 ? '⚑ Épuisé' : ''}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <details>
        <summary>Liste d’attente et ouvertures</summary>
        {waiting.map((w) => (
          <p key={w.house}>
            {w.name} · {w.banner} · {w.protected ? 'accueil protégé' : 'alerte demandée'}
          </p>
        ))}
        <Form action="accueil-fief" back="/regie?vue=maisons#fiefs">
          <Select
            name="fief"
            label="Monde de la vague"
            items={worlds.map((w) => [
              w.fief,
              w.name + ' · ' + w.opening + ' · v' + w.content_version,
            ])}
          />
          <Select
            name="bannière"
            label="Bannière de la vague"
            items={catalogue.houses.map((h) => [h.id, h.name])}
          />
          <label className="check">
            <input name="vague" value="oui" type="checkbox" /> Ouvrir un monde de réserve par profil
          </label>
          <Input name="motif" label="Motif de la décision" required />
          <Btn choice="ouvrir">Ouvrir au choix</Btn>
          <Btn choice="suspendre">Suspendre ce monde</Btn>
        </Form>
      </details>
      <details>
        <summary>Relecture des illustrations</summary>
        <p>
          Vérifiez que l’illustration correspond au monde décrit et consultez les droits indiqués dans l’inventaire. Les
          validations de la campagne de test sont simulées.
        </p>
        {[
          ...catalogue.systems.map((x) => ['s/' + x.id, x.name]),
          ...fiefs.map((x) => ['p/' + x.id, x.name]),
        ].map(([key, name]) => (
          <details key={key}>
            <summary>
              {name} ·{' '}
              {reviews.find((x) => x.asset === key)?.approved
                ? 'validée pour cette campagne'
                : 'à recevoir'}
            </summary>
            <a href={'/planche/' + key}>Examiner la planche · {name}</a>
            <Form
              action="accueil-fief"
              back="/regie?vue=maisons#fiefs"
              values={{ choix: 'illustration', asset: key }}
            >
              <label className="check">
                <input name="approuver" type="checkbox" value="oui" /> Approuver cette illustration
              </label>
              <Input name="motif" label="Observation de relecture" required />
              <Btn>Consigner la décision</Btn>
            </Form>
          </details>
        ))}
      </details>
      <details>
        <summary>Révision exceptionnelle d’un nom officiel</summary>
        <Form action="accueil-fief" back="/regie?vue=maisons#fiefs" values={{ choix: 'renommer-officiel' }}>
          <Select name="fief" label="Monde à renommer" items={fiefs.map((w) => [w.id, w.name])} />
          <Input name="nom" label="Nouveau nom officiel" required />
          <Input name="motif" label="Motif du changement de nom officiel" required />
          <label className="check">
            <input type="checkbox" name="confirmer" value="oui" required /> Je confirme cette
            révision et son inscription au registre.
          </label>
          <Btn>Inscrire le changement de nom</Btn>
        </Form>
      </details>
      <details>
        <summary>Échéances des réservations</summary>
        <Form
          action="accueil-fief"
          back="/regie?vue=maisons#fiefs"
          values={{ choix: 'nettoyer', motif: 'Nettoyage demandé en régie' }}
        >
          <Btn>Libérer les réservations échues</Btn>
        </Form>
      </details>
      <details>
        <summary>Inscrire une réserve attestée</summary>
        <Form action="accueil-fief" back="/regie?vue=maisons#fiefs" values={{ choix: 'inscrire-réserve' }}>
          <Input name="nom" label="Désignation de registre" required />
          <Select
            label="Système du monde"
            name="système"
            items={catalogue.systems.map((s) => s.name)}
            required
          />
          <label>
            <input type="checkbox" name="officiel" value="oui" />
            La désignation est un nom historique officiel
          </label>
          <Area name="profil" label="Profil géographique et économique attesté" required />
          <Input name="motif" label="Référence de l’acte d’inscription" required />
          <Btn>Inscrire le monde au registre fermé</Btn>
        </Form>
      </details>
      <details>
        <summary>Profils de départ et Portes du Ciel</summary>
        {policies.map((p) => (
          <p key={p.fief}>
            {p.fief} · {p.viable ? 'Profil validé' : 'Profil suspendu'} · {p.reason}
          </p>
        ))}
        <Form action="accueil-fief" back="/regie?vue=maisons#fiefs" values={{ choix: 'profil' }}>
          <Select
            name="fief"
            label="Fief à qualifier"
            items={fiefs.map((x) => [x.id, x.name])}
            required
          />
          <label>
            <input type="checkbox" name="viable" value="oui" /> Profil viable et comparable aux
            autres premiers fiefs
          </label>
          <label>
            <input type="checkbox" name="officiel" value="oui" /> Nom historique officiel
            (automatique pour les mondes canoniques)
          </label>
          <Input name="motif" label="Justification du profil" required />
          <Btn>Enregistrer le profil</Btn>
        </Form>
        {passages.map((p) => (
          <p key={p.suzerain + p.destination}>
            {p.suzerain} vers {p.destination} ·{' '}
            {p.functional && p.permitted ? 'Praticable' : 'Fermé'} · {p.reason}
          </p>
        ))}
        <Form action="accueil-fief" back="/regie?vue=maisons#fiefs" values={{ choix: 'passage' }}>
          <Select
            name="suzerain"
            label="Suzerain du passage"
            items={catalogue.houses.map((h) => [h.id, h.name])}
            required
          />
          <Select
            label="Système voisin"
            name="destination"
            items={catalogue.systems.map((s) => s.name)}
            required
          />
          <label>
            <input type="checkbox" name="fonctionnelle" value="oui" /> Porte fonctionnelle
          </label>
          <label>
            <input type="checkbox" name="autorisé" value="oui" /> Droit de passage praticable
          </label>
          <Input name="motif" label="Source des droits de passage" required />
          <Btn>Enregistrer le passage</Btn>
        </Form>
      </details>
      {draws.map((d) => (
        <details key={d.id}>
          <summary>
            {d.family} · {d.world} réservé
          </summary>
          <p>
            {d.status} · échéance{' '}
            {new Date(d.review_until || d.expires_at).toLocaleString('fr-BE', {
              timeZone: 'Europe/Brussels',
            })}
          </p>
          {d.review_until && (
            <Form
              action="accueil-fief"
              back="/regie?vue=maisons#fiefs"
              values={{ choix: 'délai', réservation: d.id }}
            >
              <Input name="motif" label="Motif de prolongation de l’examen" required />
              <Btn>Prolonger l’examen</Btn>
            </Form>
          )}
          {houses.some((h) => h.id === d.house && h.state === 'reconnu') && (
            <Form
              action="fief"
              back="/regie?vue=maisons#fiefs"
              values={{ choix: 'investir', maison: d.house, fief: d.fief }}
            >
              <Btn>Confirmer l’investiture</Btn>
            </Form>
          )}
          <Form
            action="accueil-fief"
            back="/regie?vue=maisons#fiefs"
            values={{ choix: 'invalider', réservation: d.id }}
          >
            <Input name="motif" label="Cause technique ou réglementaire" required />
            <Btn quiet>Invalider la réservation</Btn>
          </Form>
        </details>
      ))}
      {editions.map((e) => (
        <details key={e.id}>
          <summary>
            Proposition pour {e.fief} · version {e.version}
          </summary>
          <WorldText e={e} />
          <p>Droits déclarés · {e.rights || 'Sans illustration'}</p>
          <Form action="édition-monde" back="/regie?vue=maisons#fiefs" values={{ fief: e.fief, id: e.id }}>
            <Area name="motif" label="Examen du canon et des droits" required />
            <Btn choice="publier">Publier cette version</Btn>
            <Btn choice="refuser" quiet>
              Refuser
            </Btn>
          </Form>
        </details>
      ))}
    </Panel>
  )
}
function WorldText({ e, landscapeImage }: { e: R; landscapeImage?: string | null }) {
  return (
    <>
      <h3>{e.name || 'Chronique du fief'}</h3>
      {e.capital && <p>Capitale · {e.capital}</p>}
      {e.palace && <p>Palais · {e.palace}</p>}
      <p>{e.story}</p>
      {e.image && e.image !== landscapeImage && <img className="portrait" src={'/media/' + e.image} alt="Illustration du fief" />}
    </>
  )
}
export async function WorldRecord({ id, member = false, account, landscapeImage }: {
  id: string
  member?: boolean
  account?: string
  landscapeImage?: string | null
}) {
  const db = pool(),
    p = await one(
      db,
      'SELECT f.*,coalesce(p.official,true) official FROM fiefs f LEFT JOIN reception_policies p ON p.fief=f.id WHERE f.id=$1',
      [id],
    )
  if (!p) return null
  const leader = account && await leadsFief(db, account, id)
  const e = await one(db, "SELECT * FROM world_editions WHERE fief=$1 AND status='publié'", [id])
  if (!member && !e && !leader) return null
  const project = member
    ? await one(db, 'SELECT capital,palace FROM founding_places WHERE house=$1', [p.ancestral])
    : undefined
  const last = member
    ? await one(
        db,
        'SELECT status,reason FROM world_editions WHERE fief=$1 ORDER BY version DESC LIMIT 1',
        [id],
      )
    : null
  return (
    <Panel title={'Registre de ' + p.name}>
      {e && <WorldText e={e} landscapeImage={landscapeImage} />}
      {leader && <details><summary>Modifier la fiche du fief</summary>
        <Form action="édition-monde" back={'/atlas/'+id} values={{choix:'modifier-fiche', fief:id, version:e?.version ?? 0}}>
          <Input name="capitale" label="Capitale" value={e?.capital}/>
          <Input name="palais" label="Palais" value={e?.palace}/>
          <Area name="récit" label="Récit du fief" value={e?.story} required/>
          <Btn>Publier les modifications</Btn>
        </Form>
      </details>}
      {member && (
        <details>
          <summary>Personnaliser le premier fief</summary>
          {last && (
            <p>
              Dernière proposition · {last.status} {last.reason}
            </p>
          )}
          {last?.status !== 'soumis' && (
            <Form
              action="édition-monde"
              back="/jeu/ma-maison?onglet=domaines"
              multipart
              values={{ choix: 'proposer', fief: id }}
            >
              {!p.official && (
                <Input name="nom" label="Nom proposé pour le monde" value={e?.name} />
              )}
              <Input name="capitale" label="Capitale" value={e?.capital ?? project?.capital} />
              <Input name="palais" label="Palais" value={e?.palace ?? project?.palace} />
              <Area name="récit" label="Récit du fief" value={e?.story} required />
              <label>
                Illustration facultative
                <input type="file" name="illustration" accept="image/png,image/webp,image/jpeg" />
              </label>
              <Input name="droits" label="Origine et droits de diffusion de l’illustration" />
              <Btn>Soumettre à la régie</Btn>
            </Form>
          )}
        </details>
      )}
    </Panel>
  )
}
