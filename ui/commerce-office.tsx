import { notFound } from 'next/navigation'
import { pool, rows, one, allowed, transaction, type Actor } from '../lib/db'
import { office } from '../lib/pass-actions'
import { settings, settlePass } from '../lib/pass-mode'
import { kinds } from '../lib/pass-receipts'
import { PassForm, testAccount, dateLabel } from './commerce'
import { Page, Panel, Area, Input, Btn, Select } from './shared'
export async function CommercialOffice({ a }: { a: Actor }) {
  await testAccount(a)
  const db = pool(),
    finance = await allowed(db, a, 'finance'),
    support = await allowed(db, a, 'assistance-achats'),
    catalog = await allowed(db, a, 'catalogue-marchand')
  if (!finance && !support && !catalog) notFound()
  await transaction(settlePass)
  const reason = <Input name="motif" label="Motif de l’opération" max={500} required />
  const cfg = await settings(db),
    orders = finance
      ? await rows(
          db,
          'SELECT o.*,h.name FROM pass_orders o JOIN houses h ON h.id=o.house ORDER BY agreed DESC'
        )
      : [],
    receipts = finance
      ? await rows(db, 'SELECT * FROM pass_receipts ORDER BY created DESC LIMIT 100')
      : []
  const report = finance
    ? await one(
        db,
        `SELECT (SELECT count(*) FROM pass_orders WHERE state='actif') active,(SELECT count(*) FROM pass_periods WHERE issuer IS NOT NULL) pilot,(SELECT count(*) FROM pass_periods WHERE subscription IS NOT NULL) periods,(SELECT count(*) FROM pass_periods WHERE revoked IS NOT NULL) refunds`
      )
    : undefined
  return (
    <Page
      title="Administration des offres"
      kicker="Campagne d’essai"
      intro="Les opérations de cet espace sont simulées. Recettes réelles de cette campagne · 0 €."
    >
      {finance && (
        <>
          <Panel title="Souscriptions d’essai">
            <p>
              {cfg?.sales ? 'Ouvertes' : 'Fermées'}. {report!.active} souscription(s) active(s),{' '}
              {report!.periods} échéance(s) confirmée(s), {report!.refunds} période(s) remboursée(s),{' '}
              {report!.pilot} droit(s) pilote(s).
            </p>
            <PassForm op="ventes" back={office}>
              {reason}
              <div className="actions">
                <Btn choice="ouvrir">Ouvrir les simulations</Btn>
                <Btn quiet choice="suspendre">
                  Suspendre les simulations
                </Btn>
              </div>
            </PassForm>
          </Panel>
          <Panel title="Rapprochement">
            {!orders.length && <p>Aucune commande d’essai.</p>}
            {orders.map((o) => (
              <details key={o.id}>
                <summary>
                  {o.name} · {o.state}
                </summary>
                <p>
                  Commande {o.id}. Première ouverture · {dateLabel(o.anchor)}. Dernière séquence
                  rapprochée · {o.seq}.
                </p>
                <PassForm op="avis" back={office} values={{ commande: o.id }}>
                  <Select label="Nature de l’avis simulé" name="type" items={[...kinds]} required />
                  <Input name="sequence" label="Séquence de l’avis" value={String(o.seq + 1)} required />
                  <Input name="echeance" label="Numéro d’échéance" value="1" required />
                  <Input name="montant" label="Montant en centimes" value={String(o.cents)} required />
                  {reason}
                  <Btn>Transmettre l’avis simulé</Btn>
                </PassForm>
              </details>
            ))}
            {finance && (
              <p>
                {(await one(db, 'SELECT count(*) n FROM pass_receipt_conflicts'))!.n} référence(s)
                contradictoire(s) isolée(s).
              </p>
            )}
            <ul>
              {receipts.map((r) => (
                <li key={r.event_id}>
                  {r.kind} · {r.outcome} · séquence {r.serial} · {dateLabel(r.created)}
                  {r.outcome === 'séquence manquante' && (
                    <PassForm op="rejouer" id={r.event_id} back={office}>
                      {reason}
                      <Btn>Rapprocher après réception de l’avis manquant</Btn>
                    </PassForm>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Droit pilote à durée déterminée">
            <p>
              Un mois à partir de la prochaine ouverture disponible. La Maison doit aussi voter
              l’Expansion. Aucune souscription ni reconduction.
            </p>
            <PassForm op="pilote" back={office}>
              <Select
                name="maison"
                label="Maison bénéficiaire"
                items={(
                  await rows(
                    db,
                    "SELECT id,name FROM houses WHERE state IN ('reconnu','historique') ORDER BY name"
                  )
                ).map((h) => [h.id, h.name])}
                required
              />
              {reason}
              <Btn>Attribuer un mois d’essai</Btn>
            </PassForm>
          </Panel>
        </>
      )}
      {support && (
        <Panel title="Assistance achats">
          {(await rows(db, 'SELECT * FROM pass_tickets ORDER BY created DESC')).map((t) => (
            <article key={t.id}>
              <h3>{t.subject}</h3>
              <p>{t.body}</p>
              <p>{t.answer}</p>
              <PassForm op="répondre" id={t.id} back={office}>
                <Area name="reponse" label="Réponse privée" required />
                {reason}
                <Btn>Enregistrer la réponse</Btn>
              </PassForm>
            </article>
          ))}
        </Panel>
      )}
      {catalog && (
        <Panel title="Catalogue d’essai">
          {(await rows(db, 'SELECT * FROM pass_partners ORDER BY label')).map((p) => (
            <article key={p.id}>
              <p>
                {p.label} · {p.available ? 'visible en recette' : 'retiré'}
              </p>
              {p.available && (
                <PassForm op="retirer" id={p.id} back={office}>
                  {reason}
                  <Btn>Retirer la fiche</Btn>
                </PassForm>
              )}
            </article>
          ))}
          <details>
            <summary>Préparer une fiche partenaire en recette</summary>
            <PassForm op="fiche" back={office}>
              <Select
                name="categorie"
                label="Catégorie"
                items={['Livre imprimé', 'Armoiries', 'Accessoire de cour']}
                required
              />
              <Input name="nom" label="Produit" required />
              <Input name="vendeur" label="Vendeur identifié" required />
              <Input name="site" label="Page du vendeur" type="url" required />
              <Input name="conditions" label="Adresse des conditions du vendeur" type="url" required />
              <Input name="contact" label="Adresse d’assistance du vendeur" type="url" required />
              <Input name="prix" label="Prix annoncé ou mode de confirmation" required />
              {reason}
              <Btn>Afficher la fiche en recette</Btn>
            </PassForm>
          </details>
        </Panel>
      )}
    </Page>
  )
}
