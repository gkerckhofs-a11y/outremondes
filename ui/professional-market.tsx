import { MissionBoard } from './mission-board'
import { boardPath } from '../lib/mission-board'
import { ordinationTrainingSkills } from '../lib/souffle-ordinations'
import { souffleEnabled } from '../lib/souffle-offices'
import { catalogue } from '../lib/catalogue'
import { commissionAuraPrice } from '../lib/professional-contracts'
import { one, pool, rows } from '../lib/db'
import { bodies } from '../lib/institution-life'
import { authority, personalAccount } from '../lib/economy-ledger'
import { individualModule } from '../lib/individual-modules'
import { listPossessions } from '../lib/possessions'
import { civilSkills, directory, hasMandate, skillName } from '../lib/professional'
import { Empty, Panel, Select, type Search } from './shared'
import { JobPortrait } from './job-portrait'
import { FormOptions } from './form-options'
import { Act, at, Decision, Note, type Desk, type Options } from './professional-common'

export async function ProfessionalMarket({ p, a, cycle, paPrices, q }: { q: Search } & Desk) {
  if(q.onglet==='missions')return <MissionBoard {...{p,a,cycle,q}}/>
  const db = pool(), skill = q.competence || '', type = q.type || ''
  const price = await commissionAuraPrice(db), terms = price?.terms
  const offers = await directory(db, p.id, skill, type), mine = await rows(db, 'SELECT * FROM pro_listings WHERE person=$1 ORDER BY kind,skill', [p.id])
  const teach = await rows(db, `SELECT scope FROM pro_mandates WHERE person=$1 AND role='enseigner' AND active AND until_at>now() AND scope=ANY($2::text[]) ORDER BY scope`, [p.id, p.skills])
  const funds: Options = [['personnel', 'Ma bourse']]
  if (p.house && (await authority(db, a, p.house)).manage) funds.push(['maison', 'Trésorerie de ma Maison'])
  const ordinationTraining = p.profession==='DESSERVANT' && await souffleEnabled(db)
  const candidates = p.skills.filter(id => civilSkills.some(s => s.id === id) && !mine.some(m => m.skill === id && m.kind === 'service')).map(id => [id, skillName(id)] as [string, string])
  const teachers: Options = teach.filter(t => !mine.some(m => m.skill === t.scope && m.kind === 'formation')).map(t => [t.scope, skillName(t.scope)])
  return <><nav className="actions" aria-label="Missions et commandes"><a className="button" href={boardPath}>Bourse impériale des missions</a><a href={at('commandes')}>Suivre mes commandes</a></nav><Panel title="Trouver un professionnel">{price && !terms && <p>Les commandes qui engagent une action du cycle seront possibles dès que le barème d’Aura sera en vigueur.</p>}<form className="form pro-filter" method="get" action="/jeu/professions">
    <input type="hidden" name="vue" value="annuaire" />
    {q.origine === 'personnage' && <input type="hidden" name="origine" value="personnage" />}
    <Select name="competence" label="Compétence" empty="Toutes les compétences" value={skill} items={civilSkills.map(s => [s.id, s.name])} />
    <Select name="type" label="Prestation" empty="Toutes les prestations" value={type} items={[['service', 'Service'], ['formation', 'Formation']]} />
    <button className="button secondary" type="submit">Filtrer</button>
  </form>
    {!offers.length && <Empty>Aucune offre pour cette sélection.</Empty>}
    <div className="pro-directory">{offers.map(l => <article className="pro-card" key={l.id}>
      <div className="pro-byline"><JobPortrait id={l.profession} small /><div><small>{l.kind === 'formation' ? 'Formation' : 'Service'} · {skillName(l.skill)}</small><h3>{l.name}</h3></div></div>
      <p>{l.description}</p><p className="muted">{l.availability}</p>
      {l.person !== p.id && (l.kind === 'formation' ? Boolean(p.house) && (!p.skills.includes(l.skill) || (ordinationTraining && ordinationTrainingSkills.includes(l.skill))) && <details className="record"><summary>Demander une formation</summary>
        <Act op="solliciter" values={{ annonce: l.id }} label="Envoyer ma demande">
          <Note name="objet" label="Ce que je souhaite apprendre" max={600} />
          <Select name="format" label="Forme du cours" items={['à distance', 'en présence', 'travail accompagné']} empty={null} /></Act></details> :
        cycle?.trading && <details className="record"><summary>Passer commande</summary>
          <Act op="commander" values={{ annonce: l.id, cycle: cycle.number }} label="Proposer la commande">
            <Note name="livrable" label="Travail attendu avant la clôture" />
            <FormOptions label="Droits de publication (remise privée par défaut)"><label>Droits de publication<input required name="diffusion" maxLength={350} defaultValue="Remise privée au commanditaire" /></label></FormOptions>
            <Select name="compte" label="Payeur" items={funds} empty={null} />
            <label>Prix convenu en crédits<input type="number" min={0} max={1000000} name="prix" required defaultValue="0" /></label>
            <Select name="portee" label="Engagement du prestataire" items={price && !terms ? [['ordinaire', 'Service ordinaire']] : [
              ['ordinaire', 'Service ordinaire'],
              ['cycle', terms ? `Effet de cycle · ${terms.points} points d’Aura pour le prestataire` : paPrices ? `Réalisation · ${paPrices.commande} PA pour le prestataire` : 'Réalisation avec action du cycle'],
            ]} empty={null} />
            <small>La somme convenue est réservée dès la signature. Chaque partie peut annuler avant la clôture tant que le paiement est en attente. Toute commande sans remise confirmée à la clôture est remboursée.</small>
          </Act></details>)}
    </article>)}</div></Panel>
    <Panel title="Mon étal" id="mes-services">{mine.map(l => <details className="record" key={l.id}><summary>{skillName(l.skill)} · {l.kind} · {l.active ? 'visible' : 'retirée'}</summary>
      <Act op="annonce" row={l} values={{ competence: l.skill, type: l.kind }} label={l.active ? 'Mettre à jour mon offre' : 'Rouvrir mon offre'}>
        <label>Offre<textarea name="description" rows={2} maxLength={500} defaultValue={l.description} required /></label>
        <label>Disponibilité<input name="disponibilite" defaultValue={l.availability} required maxLength={120} /></label></Act>
      {l.active && <Act op="retirer-annonce" row={l} values={{ competence: l.skill, type: l.kind }} label="Retirer de l’annuaire" />}</details>)}
      {([['service', candidates], ['formation', teachers]] as [string, Options][]).filter(([, opts]) => opts.length > 0).map(([kind, opts]) =>
        <details className="record" key={kind}><summary>{kind === 'service' ? 'Proposer un service' : 'Proposer une formation'}</summary>
          <Act op="annonce" values={{ type: kind }} label="Publier mon offre"><Select name="competence" label="Compétence proposée" items={opts} required />
            <Note name="description" label="Ma proposition" max={500} /><label>Mes disponibilités<input name="disponibilite" required maxLength={120} /></label>
            <small>Votre offre paraîtra dans l’annuaire sous le nom de votre personnage.</small></Act></details>)}
    </Panel></>
}
export async function ProfessionalOrders({ p, cycle, paPrices }: Desk) {
  const db = pool(), price = await commissionAuraPrice(db), terms = price?.terms
  const list = await rows(db, `SELECT c.*,m.institution,pc.sheet->>'nom' customer,pp.sheet->>'nom' professional,
   d.title item_name,d.quantity item_quantity,received.id received_item
   FROM pro_contracts c JOIN people pc ON pc.id=c.client JOIN people pp ON pp.id=c.provider
   LEFT JOIN pro_missions m ON m.id=c.mission
   LEFT JOIN pro_contract_deliveries d ON d.contract=c.id
   LEFT JOIN possessions received ON received.id=d.received_item AND received.owner=$1 AND received.status='active'
   WHERE (c.client=$1 OR c.provider=$1) AND NOT EXISTS(SELECT FROM lineage_orders lo WHERE lo.contract=c.id) ORDER BY c.cycle DESC,c.id`, [p.id])
  const personalDelivery = (client: string, payer: string) => payer === personalAccount(client)
  const mayDeliver = cycle?.trading && list.some(c => c.provider === p.id && c.state === 'signée' && c.cycle === cycle.number && personalDelivery(c.client, c.payer))
  const inventoryOptions: Options = mayDeliver && await individualModule(db, 'possessions', cycle.number)
    ? (await listPossessions(db, p.id)).filter(item => item.canTransfer && item.available > 0)
      .map(item => [item.id, `${item.name} · ${item.available} disponible${item.available === 1 ? '' : 's'}`])
    : []
  return <Panel title="Mes commandes"><a href={boardPath+'&filtre=suivi'}>Mes annonces et candidatures</a>{!list.length && <Empty>Les services que vous commandez ou que l’on vous confie apparaissent ici. <a href={at('annuaire')}>Ouvrir l’annuaire</a></Empty>}
    {list.map(c => {
      const provider = c.provider === p.id, can = cycle?.trading && c.cycle === cycle.number, params = { cycle: c.cycle }
      return <article id={'commande-'+c.id} className="article" key={c.id}><small>Cycle {c.cycle} · {skillName(c.skill)}{c.mission&&" · Bourse impériale"}</small><h3>{c.terms}</h3>
        {c.mission&&<p>{c.institution?bodies[c.institution]+' · ':''}{personalDelivery(c.client,c.payer)?'Financement personnel du commanditaire':'Paiement par la Maison du commanditaire'}</p>}
        <p>{c.customer} commande à {c.professional} · {c.price} crédit{c.price > 1 ? 's' : ''} · {c.state}.</p>
        <p>{!c.significant ? 'Service ordinaire.' : can && paPrices ? `Réserve ${paPrices.commande} PA au prestataire à la signature.` : 'Engagement professionnel du cycle de signature.'} {c.rights}.</p>
        {c.delivery && <p><b>Remise</b> · {c.delivery}</p>}{c.reason && <p>{c.reason}</p>}
        {c.item_name && <p>Bien joint · {c.item_quantity} × {c.item_name}. {c.state === 'réglée' ?
          'Livré dans l’inventaire du commanditaire.' : ['annulée', 'expirée'].includes(c.state) ? 'Réserve libérée.' : 'Réservé au commanditaire.'}
          {c.received_item && <>{' '}<a href={'/jeu/possessions?objet=' + c.received_item}>Voir le bien reçu</a></>}</p>}
        {can && provider && c.state === 'proposée' && (!c.significant || !price || terms) &&
          <Act op="signer-commande" view="commandes" row={c}
            values={{ ...params, ...(c.significant && terms && { aura_version: terms.version, aura_points: terms.points }) }}
            label={c.significant && !terms ? paPrices ? `Signer et réserver ${paPrices.commande} PA` : 'Signer et réserver mon action' : 'Signer la commande'}>
            {c.significant && terms && <Decision name="aura_accord" label={`Je réserve ${terms.points} points d’Aura. Ils seront débités si la remise est confirmée et la commande réglée.`} />}
          </Act>}
        {can && provider && c.state === 'signée' && <Act op="livrer" view="commandes" row={c} values={params} label="Remettre le travail">
          <Note name="preuve" label="Livrable ou preuve de remise" max={1600} />
          {personalDelivery(c.client, c.payer) && inventoryOptions.length > 0 && <FormOptions label="Joindre un bien d’inventaire (facultatif)">
            <Select name="objet" label="Bien à livrer (facultatif)" items={inventoryOptions} empty="Remise sans bien d’inventaire" />
            <label>Quantité<input type="number" name="quantite" min={1} max={1000000} defaultValue={1} /></label>
            <small>Le bien choisi est réservé puis transféré dans l’inventaire du commanditaire au règlement.</small>
          </FormOptions>}
        </Act>}
        {can && !provider && c.state === 'livrée' && <Act op="recevoir" view="commandes" row={c} values={params} label={c.significant ? 'Confirmer la remise pour la clôture' : 'Confirmer et régler'} />}
        {can && ['proposée', 'signée', 'livrée', 'confirmée'].includes(c.state) && <details className="record"><summary>Annulation</summary><Act op="annuler-commande" view="commandes" row={c} values={params} label="Annuler et libérer les réserves" /></details>}
      </article>
    })}</Panel>
}
