import { catalogue } from '../lib/catalogue'
import { one, pool, rows } from '../lib/db'
import { Area, Form, Input, Btn, Panel, Select, type R } from './shared'
export async function ReceptionDesk({ houses, fiefs }: { houses: R[]; fiefs: R[] }) {
  const db = pool(),
    draws = await rows(
      db,
      "SELECT d.*,f.name world,h.name family FROM reception_draws d JOIN houses h ON h.id=d.house JOIN fiefs f ON f.id=d.fief WHERE d.state='réservé' ORDER BY drawn_at",
    )
  const editions = await rows(
    db,
    "SELECT * FROM world_editions WHERE status='soumis' ORDER BY fief,version",
  )
  const policies = await rows(db, 'SELECT * FROM reception_policies ORDER BY fief'),
    passages = await rows(db, 'SELECT * FROM reception_passages ORDER BY suzerain,destination')
  return (
    <Panel title="Attribution du premier fief">
      <p>
        Validez les profils de départ comparables. Le serveur privilégie le système du suzerain,
        puis ses voisins dont le passage est autorisé.
      </p>
      <details>
        <summary>Inscrire une réserve attestée</summary>
        <Form action="accueil-fief" back="/regie" values={{ choix: 'inscrire-réserve' }}>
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
        <Form action="accueil-fief" back="/regie" values={{ choix: 'profil' }}>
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
        <Form action="accueil-fief" back="/regie" values={{ choix: 'passage' }}>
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
      <Form action="accueil-fief" back="/regie" values={{ choix: 'tirer' }}>
        <Select
          name="maison"
          label="Dossier en attente de tirage"
          items={houses
            .filter(
              (h) =>
                ['soumis', 'reconnu'].includes(h.state) &&
                !fiefs.some((f) => f.ancestral === h.id) &&
                !draws.some((d) => d.house === h.id),
            )
            .map((h) => [h.id, h.name])}
          required
        />
        <Btn>Tirer et réserver le premier fief</Btn>
      </Form>
      {draws.map((d) => (
        <details key={d.id}>
          <summary>
            {d.family} · {d.world} réservé
          </summary>
          <p>{d.candidates.length} profil(s) éligible(s) lors du tirage.</p>
          {houses.some((h) => h.id === d.house && h.state === 'reconnu') && (
            <Form
              action="fief"
              back="/regie"
              values={{ choix: 'investir', maison: d.house, fief: d.fief }}
            >
              <Btn>Confirmer l’investiture</Btn>
            </Form>
          )}
          <Form action="accueil-fief" back="/regie" values={{ choix: 'invalider', tirage: d.id }}>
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
          <Form action="édition-monde" back="/regie" values={{ fief: e.fief, id: e.id }}>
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
function WorldText({ e }: { e: R }) {
  return (
    <>
      <h3>{e.name || 'Chronique du fief'}</h3>
      {e.capital && <p>Capitale · {e.capital}</p>}
      {e.palace && <p>Palais · {e.palace}</p>}
      <p>{e.story}</p>
      {e.image && <img className="portrait" src={'/media/' + e.image} alt="Illustration du fief" />}
    </>
  )
}
export async function WorldRecord({ id, member = false }: { id: string; member?: boolean }) {
  const db = pool(),
    p = await one(
      db,
      'SELECT f.*,coalesce(p.official,true) official FROM fiefs f LEFT JOIN reception_policies p ON p.fief=f.id WHERE f.id=$1',
      [id],
    )
  if (!p?.ancestral) return null
  const e = await one(db, "SELECT * FROM world_editions WHERE fief=$1 AND status='publié'", [id])
  if (!member && !e) return null
  const last = member
    ? await one(
        db,
        'SELECT status,reason FROM world_editions WHERE fief=$1 ORDER BY version DESC LIMIT 1',
        [id],
      )
    : null
  return (
    <Panel title={'Registre de ' + p.name}>
      {e && <WorldText e={e} />}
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
              back="/jeu/ma-maison"
              multipart
              values={{ choix: 'proposer', fief: id }}
            >
              {!p.official && (
                <Input name="nom" label="Nom proposé pour le monde" value={e?.name} />
              )}
              <Input name="capitale" label="Capitale" value={e?.capital} />
              <Input name="palais" label="Palais" value={e?.palace} />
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
