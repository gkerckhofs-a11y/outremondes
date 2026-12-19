import { pool, rows } from '../lib/db'
import { researchAuraCode, researchAuraPrices } from '../lib/professional-sciences'
import { authority } from '../lib/economy-ledger'
import { guilds, skillName } from '../lib/professional'
import { Empty, Panel, Select } from './shared'
import { Act, Decision, type Desk, type Options } from './professional-common'

export async function SciencesDesk({ a, p, cycle, paPrices }: Desk) {
  const db = pool(), n = cycle?.number || 0, open = cycle?.trading
  const researchPrices = await researchAuraPrices(db), aura = researchPrices !== null
  const master = await rows(db, "SELECT scope FROM pro_mandates WHERE person=$1 AND role='enseigner' AND active AND until_at>now() AND scope=ANY($2::text[]) ORDER BY scope", [p.id, p.skills])
  const treasuries = await rows(db, "SELECT scope FROM pro_mandates WHERE person=$1 AND role='trésor-guilde' AND active AND until_at>now() ORDER BY scope", [p.id])
  const manage = (await authority(db, a, p.house)).manage, guildWallets = treasuries.map(g => 'guilde:' + g.scope), own = 'maison:' + p.house
  const sponsors: Options = [['personnel', 'Ma bourse et mes stocks']]
  if (manage) sponsors.push(['maison', 'Trésorerie et stocks de ma Maison'])
  for (const g of treasuries) sponsors.push(['guilde:' + g.scope, guilds[g.scope]])
  const places = await rows(db, `SELECT f.id,f.name,f.holder FROM fiefs f JOIN houses h ON h.id=f.holder WHERE f.controller=f.holder
    AND (f.holder=$1 OR h.listed AND h.state IN ('historique','reconnu')) ORDER BY f.name`, [p.house])
  const facilities = await rows(db, `SELECT f.*,w.name AS world,m.sheet->>'nom' mentor FROM pro_facilities f JOIN fiefs w ON w.id=f.fief JOIN people m ON m.id=f.master WHERE
    f.state='actif' OR f.master=$1 OR f.financier=$1 OR f.local_signer=$1 OR (f.house=$2 AND $3) OR f.owner=ANY($4::text[]) ORDER BY f.name`, [p.id, p.house, manage, guildWallets])
  const labs = await rows(db, `SELECT f.id,f.name FROM pro_facilities f WHERE state='actif' AND kind='laboratoire' AND (master=$1 OR EXISTS(SELECT FROM pro_lab_users u
    WHERE u.facility=f.id AND u.person=$1)) ORDER BY f.name`, [p.id])
  const models = await rows(db, 'SELECT id,title,brief,kind FROM pro_science_models ORDER BY title,id')
  const proposalOptions = (researchPrices ?? [null]).map(price => ({
    price,
    models: price ? models.filter(model => researchAuraCode(model.kind) === price.code) : models,
  })).filter(group => group.models.length)
  const known = await rows(db, 'SELECT id,name FROM pro_players WHERE published OR house=$1 ORDER BY name,id', [p.house])
  const projects = await rows(db, `SELECT r.*,m.title,f.name AS lab,held.amount AS aura_cost,held.state AS aura_state,EXISTS(SELECT 1 FROM pro_slots s
    WHERE s.person=r.researcher AND s.ref=r.id AND s.kind='recherche' AND s.state='effectuée' AND s.pa_cost IS NOT NULL) AS pa_started
    FROM pro_research r JOIN pro_science_models m ON m.id=r.model
    JOIN pro_facilities f ON f.id=r.facility
    LEFT JOIN research_aura_funding_v51 d ON d.research=r.id LEFT JOIN aura_reservations held ON held.reference=d.reservation WHERE r.researcher=$1 OR r.patron=$1 ORDER BY r.cycle DESC,r.id`, [p.id])
  const balances = treasuries.length ? await rows(db, `SELECT b.owner,b.resource,b.available,w.name FROM eco_positions b LEFT JOIN fiefs w ON w.id=b.fief
    WHERE b.owner=ANY($1::text[]) AND b.total>0 ORDER BY b.owner,w.name,b.resource`, [guildWallets]) : []
  return <><Panel title="Écoles, comptoirs et laboratoires">{facilities.map(x => <details className="record" key={x.id}><summary>{x.name} · {x.kind} · {x.state}</summary>
    <p>{x.world} · Maître responsable {x.mentor}. {x.owner.startsWith('guilde:') ? guilds[x.owner.slice(7)] : 'Établissement de Maison'}.{x.active_from && ' En activité depuis le cycle ' + x.active_from + '.'}</p>
    {open && x.cycle === n && x.state === 'proposé' && (guildWallets.includes(x.owner) || manage && x.owner === own) && <Act op="financer-établissement" view="sciences" row={x} values={{ cycle: n }} label="Autoriser 3 crédits et 2 alliages" />}
    {open && manage && x.cycle === n && x.state === 'financé' && x.house === p.house && <Act op="accord-local" view="sciences" row={x} values={{ cycle: n }} label="Inscrire au créneau du fief">
      <label>Acte d’accord local<input name="acte" required maxLength={350} /></label></Act>}
    {open && x.state === 'actif' && x.kind === 'laboratoire' && x.master === p.id && <Act op="accès-laboratoire" view="sciences" row={x} values={{ cycle: n }} label="Enregistrer le droit d’usage">
      <Select name="personne" label="Chercheur" required items={known.filter(k => k.id !== p.id).map(k => [k.id, k.name])} /><Select name="choix" label="Décision" items={['accorder', 'retirer']} empty={null} /></Act>}
  </details>)}
    {!facilities.length && <Empty>Aucun établissement en activité ou proposé à votre signature.</Empty>}
    {open && master.length > 0 && places.length > 0 && <details className="record"><summary>Proposer un établissement</summary><Act op="proposer-établissement" view="sciences" values={{ cycle: n }} label="Présenter le projet">
      <label>Nom de l’établissement<input name="nom" required maxLength={160} /></label><Select name="type" label="Établissement" items={['école', 'atelier', 'comptoir', 'salon', 'laboratoire']} required />
      <Select name="competence" label="Domaine habilité du maître" items={master.map(m => [m.scope, skillName(m.scope)])} required />
      <Select name="fief" label="Fief d’accueil" items={places.map(w => [w.id, w.name])} required /><Select name="proprietaire" label="Propriétaire et financeur" items={[['maison', 'Maison titulaire du fief'], ...Object.entries(guilds) as Options]} required />
      <small>3 crédits et 2 alliages, un créneau de projet. Le financeur et l’autorité du fief doivent donner leur accord.</small></Act></details>}
  </Panel>
    <Panel title="Recherches documentaires">{aura && !proposalOptions.length && <p>Les recherches pourront commencer dès que le barème d’Aura sera en vigueur.</p>}{projects.map(r => <article className="article" id={'recherche-'+r.id} key={r.id}><h3>{r.title}</h3>
      <p>{r.lab} · {r.stage}/2 cycles de travail · {r.state}</p>{r.result && <p>{r.result}</p>}
      {(r.aura_cost ? aura && r.aura_state === 'reserved' : !aura) && open && r.cycle === n && r.state === 'proposée' && r.patron === p.id && <Act op="financer-recherche" view="sciences" row={r} values={{ cycle: n }} label="Financer le lancement">
        <Select name="compte" label="Compte et stocks du mécène" items={sponsors} empty={null} /><p>3 crédits, 2 alliages et 1 unité de Nacre du dépôt du laboratoire.{r.aura_cost ? ` Le chercheur a réservé ${r.aura_cost} points d’Aura pour le lancement.` : paPrices && ` Le lancement réserve ${paPrices.recherche} PA au chercheur.`}</p></Act>}
      {open && r.state === 'en cours' && r.cycle < n && r.researcher === p.id && <Act op="reprendre-recherche" view="sciences" row={r} values={{ cycle: n }} label={r.aura_cost || aura ? 'Poursuivre la recherche' : r.pa_started || paPrices ? `Poursuivre la recherche · ${r.pa_started ? 0 : paPrices?.recherche} PA` : 'Consacrer mon action au second cycle'} />}
      {open && ['en cours', 'proposée', 'réservée'].includes(r.state) && <details className="record"><summary>Clore le projet</summary><Act op="annuler-recherche" view="sciences" row={r} values={{ cycle: n }} label="Annuler la recherche" /></details>}
    </article>)}
      {!projects.length && <Empty>Aucun projet de recherche à votre nom.</Empty>}
      {open && labs.length > 0 && p.skills.includes('RECHERCHE') && proposalOptions.map(({ price, models: eligible }) =>
        <details className="record" key={price?.code ?? 'recherche'}><summary>{price ? `Préparer une recherche · ${eligible[0].kind} · ${price.points} Aura` : 'Préparer une recherche'}</summary>
          <Act op="proposer-recherche" view="sciences" values={{ cycle: n, ...(price && { aura_version: price.version, aura_points: price.points }) }} label="Proposer la recherche au mécène">
            <Select name="modele" label="Modèle reconnu" items={eligible.map(m => [m.id, m.title + ' · ' + m.brief])} required />
            <Select name="laboratoire" label="Laboratoire autorisé" items={labs.map(l => [l.id, l.name])} required />
            <Select name="mecene" label="Mécène sollicité" items={known.map(k => [k.id, k.name])} required />
            <small>Deux cycles de travail personnel. {price ? 'Le coût en Aura est débité au lancement effectif. Confirmez la poursuite au second cycle.' : paPrices ? `Le lancement coûte ${paPrices.recherche} PA. Confirmez la poursuite au second cycle.` : 'Le second demande un nouvel engagement du chercheur.'}</small>
            {price && <Decision name="aura_accord" label={`Je réserve ${price.points} points d’Aura pour ce lancement.`} />}
          </Act></details>)}</Panel>
    {open && <Panel title="Financement des guildes">{balances.map(b => <p key={b.owner + b.resource + b.name}>{guilds[b.owner.slice(7)]} · {b.name || 'Trésorerie'} · {b.available} {b.resource}</p>)}
      <details className="record"><summary>Faire un versement volontaire</summary><Act op="verser-guilde" view="sciences" values={{ cycle: n }} label="Verser à la guilde">
        <Select name="guilde" label="Guilde bénéficiaire" items={Object.entries(guilds)} required /><Select name="compte" label="Compte débité" items={sponsors.filter(s => !s[0].startsWith('guilde:'))} empty={null} />
        <Select name="depot" label="Dépôt si des matières sont versées" items={places.filter(w => w.holder === p.house).map(w => [w.id, w.name])} />
        {([['credits', 'Crédits'], ['alliages', 'Alliages'], ['nacre', 'Nacre']] as const).map(([v, l]) => <label key={v}>{l}<input type="number" name={v} defaultValue={0} min={0} max={1000000} /></label>)}</Act></details></Panel>}</>
}
