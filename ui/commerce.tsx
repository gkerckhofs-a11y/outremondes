import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { pool, rows, one, transaction, allowed, type Actor } from '../lib/db'
import { economyTest } from '../lib/economy-ledger'
import { member, canConvene } from '../lib/politics'
import { houseRoom, rooms } from '../lib/court'
import {
  conditions,
  versionOffre,
  cents,
  termsText,
  settings,
  settlePass,
  orientation,
  quotation,
  modeSummary,
} from '../lib/pass-mode'
import { desk, wallet, office } from '../lib/pass-actions'
import { Form, Btn, Input, Area, Panel, Page, Select, LinkBtn } from './shared'
export const dateLabel = (v: Date) =>
  v.toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', dateStyle: 'long', timeStyle: 'short' })
export function PassForm({
  op,
  id,
  values = {},
  back = desk,
  children,
}: {
  op: string
  id?: string
  values?: Record<string, string | number>
  back?: string
  children: React.ReactNode
}) {
  return (
    <Form
      action={back === office ? 'régie-commerce' : 'commerce'}
      back={back}
      values={{ operation: op, id: id || randomUUID(), ...values }}
    >
      {children}
    </Form>
  )
}
export async function OfferPage() {
  const db = pool(),
    test = await economyTest(db)
  const partners = test
    ? await rows(
        db,
        'SELECT label,seller,url,terms_url,help_url,price_note FROM pass_partners WHERE available ORDER BY label'
      )
    : []
  return (
    <Page
      title="Jouer gratuitement"
      kicker="Les offres d’Outreciel"
      room={rooms.imperial}
      intro="Une Maison peut faire vivre sa cour, commercer et défendre ses fiefs en Conservation. Le Conseil peut aussi choisir de prendre part à l’expansion territoriale."
    >
      <div className="cols">
        <Panel title="Conservation">
          <p>
            <strong>Gratuit pour chaque joueur et chaque Maison.</strong>
          </p>
          <p>
            Créez un personnage, prêtez serment, votez au Conseil, exercez un métier ou organisez une
            rencontre. Votre Maison conserve ses titres, ses biens, sa défense et la possibilité de
            reprendre ses propres fiefs.
          </p>
          <LinkBtn href="/inscription">Créer mon compte gratuit</LinkBtn>
        </Panel>
        <Panel title="Pass stratégique de Maison">
          <p>
            <strong>9 € par Maison et par mois, tarif envisagé.</strong>
          </p>
          <p>
            En Expansion, les projets de croissance et la conquête de nouveaux fiefs deviennent
            accessibles selon les règles de campagne. Un seul volontaire souscrit pour toute la Maison
            après un vote du Conseil.
          </p>
          <p>Les ventes réelles sont fermées. La simulation ne demande aucune carte bancaire.</p>
          {test && <a href={desk}>Consulter le mode de ma Maison</a>}
        </Panel>
      </div>
      <Panel title="Livres et objets de cour">
        <p>
          Le livre imprimé, les armoiries personnalisées et les reproductions de sceaux sont à l’étude.
          Le livre numérique reste gratuit. Un objet décoratif ne confère aucun titre, sceau reconnu ou
          avantage de jeu.
        </p>
        <a href="/bibliotheque">Lire à la Bibliothèque impériale</a>
        {partners.map((p) => (
          <article key={p.url + p.label}>
            <h3>{p.label}</h3>
            <p>Fiche d’essai · Vendeur indiqué · {p.seller}</p>
            <p>{p.price_note}. Disponibilité et conditions à vérifier auprès du vendeur.</p>
            <div className="actions">
              {[
                [p.url, 'Consulter la fiche externe'],
                [p.terms_url, 'Conditions du vendeur'],
                [p.help_url, 'Contacter le vendeur'],
              ].map(([href, label]) => (
                <a key={label} href={href} rel="noreferrer noopener" referrerPolicy="no-referrer">
                  {label}
                </a>
              ))}
            </div>
          </article>
        ))}
      </Panel>
      <Panel title="Rencontres et billetterie">
        <p>
          Les invitations communautaires restent indépendantes du Pass. L’agenda ne perçoit ni paiement
          ni commission. Aucune billetterie officielle n’est ouverte.
        </p>
        <a href="/rencontres">Consulter les rencontres</a>
      </Panel>
    </Page>
  )
}
export async function testAccount(a: Actor) {
  const db = pool()
  if (
    !(await economyTest(db)) ||
    !(await one(
      db,
      "SELECT 1 FROM accounts WHERE id=$1 AND verified AND NOT suspended AND kind<>'npc'",
      [a.id]
    ))
  )
    notFound()
}
export async function PassDesk({ a }: { a: Actor }) {
  await testAccount(a)
  const db = pool(),
    m = await member(db, a.id)
  if (!m)
    return (
      <Page title="Pass de Maison">
        <Panel>
          <p>Le Conseil d’une Maison reconnue peut choisir son mode de jeu.</p>
          <a href={wallet}>Mes achats et mon assistance</a>
        </Panel>
      </Page>
    )
  await transaction(settlePass)
  const state = await modeSummary(db, m.house),
    decision = await orientation(db, m.house),
    q = await quotation(db, m.house)
  const poll = await one(
    db,
    `SELECT d.*,count(b.account)::int total,count(b.ballot)::int turnout,count(*) FILTER(WHERE b.ballot='pour') yes,count(*) FILTER(WHERE b.ballot='contre') no FROM pass_decisions d JOIN pass_ballots b ON b.decision=d.id WHERE d.house=$1 GROUP BY d.id ORDER BY d.proposed DESC LIMIT 1`,
    [m.house]
  )
  const voter =
    poll &&
    (await one(db, 'SELECT ballot FROM pass_ballots WHERE decision=$1 AND account=$2', [poll.id, a.id]))
  const coverage = await one(
    db,
    'SELECT starts,ends FROM pass_periods WHERE house=$1 AND revoked IS NULL AND ends>now() ORDER BY starts LIMIT 1',
    [m.house]
  )
  const occupied = await one(
    db,
    "SELECT 1 FROM pass_orders WHERE house=$1 AND state IN ('en attente','actif')",
    [m.house]
  )
  return (
    <Page title="Pass de Maison" kicker="Conseil de Maison" room={await houseRoom(db, m.house)}>
      <nav className="political-nav">
        <a href="/jeu/politique?vue=conseil">Retour au Conseil</a>
        <a href={wallet}>Mes achats privés</a>
        <a href="/offres">Comparer les modes</a>
      </nav>
      <div className="cols">
        <Panel title="Mode de jeu">
          <p>
            Mode du cycle en cours · <strong>{state.current}</strong>
          </p>
          <p>Orientation reconnue par le Conseil · {state.decision}</p>
          {state.next && <p>Prochaine ouverture annoncée · {dateLabel(state.next)} (Bruxelles)</p>}
          {coverage && (
            <p>
              Droit de la Maison du {dateLabel(coverage.starts)} au {dateLabel(coverage.ends)} exclu.
            </p>
          )}
          <p>
            L’Expansion exige une décision reconnue et un droit valide à l’ouverture. Le mode reste
            acquis pour tout le cycle.
          </p>
        </Panel>
        <Panel title="Délibération du Conseil">
          {poll && (
            <>
              <p>
                {poll.mode} · {poll.result || 'vote en cours'} · clôture le {dateLabel(poll.closes)}.
              </p>
              <p>
                {poll.turnout} bulletin(s) sur {poll.total} membres inscrits. Quorum ·{' '}
                {Math.ceil(poll.total / 2)}.
                {poll.result && ' Pour · ' + poll.yes + ' ; contre · ' + poll.no + '.'}
              </p>
            </>
          )}
          {poll && !poll.result && voter && (
            <PassForm op="voter" id={poll.id}>
              <p>Votre bulletin · {voter.ballot || 'aucun'}</p>
              <div className="actions">
                {['pour', 'contre', 'abstention'].map((v) => (
                  <Btn key={v} choice={v}>
                    {v}
                  </Btn>
                ))}
              </div>
            </PassForm>
          )}
          {(!poll || poll.result) && (await canConvene(db, a, { house: m.house, lord: m.lord })) && (
            <PassForm op="proposer">
              <Select name="mode" label="Mode proposé" items={['Conservation', 'Expansion']} required />
              <Btn>Ouvrir le vote de trois jours</Btn>
            </PassForm>
          )}
          <p>
            La moitié des membres inscrits doit participer. Les abstentions comptent pour le quorum. Il
            faut davantage de voix pour que de voix contre. Le vote n’engage aucun membre à payer.
          </p>
        </Panel>
      </div>
      <Panel title="Se porter volontaire">
        {!(await settings(db))?.sales ? (
          <p>Les souscriptions d’essai sont fermées.</p>
        ) : occupied ? (
          <p>Une souscription est déjà en cours pour la Maison.</p>
        ) : decision?.mode !== 'Expansion' ? (
          <p>Le Conseil doit d’abord adopter l’Expansion.</p>
        ) : !q ? (
          <p>La prochaine date d’ouverture doit être annoncée avant la souscription.</p>
        ) : (
          <>
            <p>{termsText}</p>
            <p>
              Première période du {dateLabel(q.start)} au {dateLabel(q.end)} exclu, heure de Bruxelles.
              Activation prévue au cycle {q.cycle}.
            </p>
            <PassForm
              op="souscrire"
              values={{
                maison: m.house,
                decision: decision.id,
                offre: versionOffre,
                conditions,
                montant: cents,
                devise: 'EUR',
                debut: q.start.toISOString(),
                fin: q.end.toISOString(),
                cycle: q.cycle,
              }}
            >
              <label>
                <input type="checkbox" name="accord" value="oui" required /> Je consens personnellement à
                la simulation mensuelle, au prix et aux dates indiqués.
              </label>
              <Btn>Simuler ma souscription</Btn>
            </PassForm>
          </>
        )}
      </Panel>
    </Page>
  )
}
export async function PurchaseDesk({ a }: { a: Actor }) {
  await testAccount(a)
  const db = pool()
  await transaction(settlePass)
  const orders = await rows(
    db,
    'SELECT o.*,h.name FROM pass_orders o JOIN houses h ON h.id=o.house WHERE payer=$1 ORDER BY agreed DESC',
    [a.id]
  )
  const inquiries = await rows(
    db,
    'SELECT subject,body,answer FROM pass_tickets WHERE customer=$1 ORDER BY created DESC',
    [a.id]
  )
  const receipts = await rows(
    db,
    `SELECT r.subscription,r.kind,r.outcome,r.installment,r.created FROM pass_receipts r JOIN pass_orders o ON o.id=r.subscription WHERE o.payer=$1 AND outcome IN ('rapproché','suivi financier') ORDER BY r.created`,
    [a.id]
  )
  const periods = await rows(
    db,
    'SELECT p.* FROM pass_periods p JOIN pass_orders o ON o.id=p.subscription WHERE o.payer=$1 ORDER BY p.starts',
    [a.id]
  )
  return (
    <Page title="Mes achats privés" kicker="Mon compte · simulation">
      <nav className="political-nav">
        <a href={desk}>Mon Conseil de Maison</a>
        <a href="/offres">Les offres</a>
      </nav>
      <Panel title="Mes souscriptions">
        {!orders.length && <p>Aucune souscription à votre nom.</p>}
        {orders.map((o) => (
          <article key={o.id}>
            <h3>
              {o.name} · {o.state}
            </h3>
            <p>
              Consentement du {dateLabel(o.agreed)} · {o.cents / 100} € par mois · cycle annoncé{' '}
              {o.target_cycle}.
            </p>
            <p>Début prévu le {dateLabel(o.anchor)} (Bruxelles).</p>
            {o.stop_reason && (
              <p>
                {o.stop_reason}
                {o.cancelled ? ' · ' + dateLabel(o.cancelled) : ''}.
              </p>
            )}
            {periods
              .filter((p) => p.subscription === o.id)
              .map((p) => (
                <p key={p.id}>
                  Échéance {p.installment} · du {dateLabel(p.starts)} au {dateLabel(p.ends)} exclu ·{' '}
                  {p.revoked ? 'remboursée' : 'confirmée'}
                </p>
              ))}
            <details>
              <summary>Conditions acceptées et historique</summary>
              <p>
                {o.terms} · {o.terms_text}
              </p>
              {receipts
                .filter((e) => e.subscription === o.id)
                .map((e, i) => (
                  <p key={i}>
                    {dateLabel(e.created)} · {e.kind} · {e.outcome}
                  </p>
                ))}
            </details>
            {['en attente', 'actif'].includes(o.state) && (
              <PassForm op="résilier" id={o.id} back={wallet}>
                <Btn quiet>Arrêter le renouvellement</Btn>
              </PassForm>
            )}
          </article>
        ))}
      </Panel>
      <Panel title="Assistance achats">
        <p>
          Pour une fiche externe, le vendeur indiqué traite la livraison et la commande. Pour le Pass
          d’essai, écrivez ici sans donnée bancaire.
        </p>
        {inquiries.map((t, i) => (
          <article key={i}>
            <h3>{t.subject}</h3>
            <p>{t.body}</p>
            <p>{t.answer || 'En attente d’une réponse.'}</p>
          </article>
        ))}
        <PassForm op="assistance" back={wallet}>
          <Input label="Objet" name="objet" max={120} required />
          <Area name="message" label="Votre demande" required />
          <Btn>Envoyer ma demande</Btn>
        </PassForm>
      </Panel>
    </Page>
  )
}
