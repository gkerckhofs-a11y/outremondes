import { publishedFormationImages } from '../lib/formation-commissions'
import { commissionLink } from '../lib/formation-art'
import { StudioPrint } from './formation-studio'
import { warHref } from '../lib/palace-routes'
import { chartedWorlds } from '../lib/atlas'
import { visibleWarSites } from '../lib/war-display'
import { battleArt } from '../lib/battle-art'
import { notFound } from 'next/navigation'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { activeMember, economyTest, latestCycle } from '../lib/economy-ledger'
import { orbitalCycle } from '../lib/war-orbit'
import { cohortsEnabled, commandRight, isLord, warEnabled, warMap } from '../lib/war-command'
import { houseRoom, rooms } from '../lib/court'
import { Btn, Empty, Form, Page, Panel, Select } from './shared'
import { OrderForm } from './war-order'
import { MilitaryRewardOffice, MobilisationPrices, WarAuraFunding, WarRewardPlan } from './war-aura'
import { frontierDefences, simulateFrontierDefence } from '../lib/frontier-defence'
import { FoundingTrainingPanel } from './founding-training'

const credits = (n: number) => n + ' crédit' + (n > 1 ? 's' : '')
const desk = '/jeu/armees', office = '/regie/guerres'
export async function WarRoom({ a, section, back=desk, embedded=false }: { a: Actor; section?:string; back?:string; embedded?:boolean }) {
  const db = pool()
  if (!await warEnabled(db)) notFound()
  const m = await activeMember(db, a.id)
  if (!m) return embedded?<Panel>Votre personnage doit appartenir à une Maison active.</Panel>:<Page title="Conseil de guerre" room={rooms.salle}><Panel>Votre personnage doit appartenir à une Maison active.</Panel></Page>
  const room = await houseRoom(db, m.house), cycle = await latestCycle(db), n = cycle?.number || 0
  const orbital=await orbitalCycle(db,n)
  const v2=await cohortsEnabled(db,n)
  const sites = await visibleWarSites(db,await warMap(db,n),m.house), lord = await isLord(db, m), label = (id: string) => sites.find(s => s.id === id)?.name || id
  if (!section && !sites.some(s => s.holder === m.house || s.controller === m.house) && !await one(db, 'SELECT 1 FROM war_groups WHERE house=$1 UNION ALL SELECT 1 FROM war_warrants WHERE house=$1 AND cycle=$2 LIMIT 1', [m.house, n])) notFound()
  const groups = await rows(db, `SELECT g.id,g.display_name,g.description,g.place,g.depot,count(u.id)::int size,count(u.id) FILTER(WHERE u.arrears>0)::int arrears
    FROM war_groups g JOIN war_units u ON u.army=g.id AND u.retired IS NULL WHERE g.house=$1 AND g.place IS NOT NULL GROUP BY g.id ORDER BY g.place,g.id`, [m.house])
  const pictures=await publishedFormationImages(db,groups.map(g=>g.id))
  const colonies=lord && section!=='logistique' ? await rows(db,`SELECT p.id,f.name,p.state,p.requested_cycle,p.captured_cycle,p.invested_cycle
    FROM frontier_colonies_v51 p JOIN fiefs f ON f.id=p.world WHERE p.house=$1 ORDER BY p.requested_cycle DESC,p.id`,[m.house]) : []
  const warrant = await one(db, 'SELECT decision,credits FROM war_warrants WHERE cycle=$1 AND house=$2 AND active', [n, m.house])
  const officers = lord ? await rows(db, `SELECT p.account,coalesce(nullif(p.sheet->>'nom',''),a.alias) name FROM people p JOIN accounts a ON a.id=p.account
    JOIN seats s ON s.account=a.id AND s.house=p.house WHERE p.house=$1 AND p.state='actif' AND s.state='actif' AND a.verified AND NOT a.suspended
    AND 'COMMANDEMENT'=ANY(p.skills) ORDER BY name,p.account`, [m.house]) : []
  const reports = await rows(db, `SELECT r.*,EXISTS(SELECT 1 FROM war_freezes f WHERE f.cycle=r.cycle) AS archived,commander.sheet->>'nom' commander,glory.points
    FROM war_reports r JOIN eco_cycles c ON c.number=r.cycle AND c.state='publié'
    LEFT JOIN war_command_roll frozen ON frozen.cycle=r.cycle AND frozen.army=r.army
    LEFT JOIN people commander ON commander.id=frozen.person AND (commander.published OR commander.house=r.house)
    LEFT JOIN war_glory glory ON glory.cycle=r.cycle AND glory.army=r.army
    WHERE r.house=$1 AND ($2 OR NOT EXISTS(SELECT FROM individual_cycle_modules m WHERE m.cycle=r.cycle AND m.module='cohortes')
      OR ($3 AND EXISTS(SELECT FROM war_commands cmd JOIN war_warrants w ON w.house=r.house AND w.cycle=cmd.cycle AND w.active
        WHERE cmd.cycle=r.cycle AND cmd.army=r.army AND $4::uuid IN(cmd.officer,cmd.deputy))))
    ORDER BY r.cycle DESC,r.army`, [m.house,lord,m.skills.includes('COMMANDEMENT'),a.id])
  const landscape=new Map((!section||section==='rapports'?await chartedWorlds(db):[]).map(w=>[w.id,w]))
  const title=section==='rapports'?'Rapports militaires':section==='ordres'?'Ordres du cycle':section==='logistique'?'Logistique et entretien':'État-major'
  const commands=!section||section==='ordres',identity=!section||section==='etat-major',maintenance=!section||section==='logistique'
  const content=<>
    {!section && <nav className="subnav" aria-label="Conseil de guerre"><a href={warHref()}>Table de guerre</a><a href={warHref('recrutement')}>Recruter une armée ou une flotte</a><a href="/jeu/alliances-militaires">Traités d’assistance</a>{orbital && <a href="/jeu/flottilles">Flottilles et transports</a>}<a href="/jeu/ma-maison">Ma Maison</a><a href="#armees">Mes armées</a><a href="#rapports">Rapports</a><a href="/jeu/intendance">Intendance</a><a href="/regles/regles-v">Livre des Guerres</a></nav>}
    {!embedded && <p className="notice">{cycle ? <>Campagne terrestre · Cycle {n} · {cycle.state}{cycle.trading && ' · Gel prévu le ' + new Intl.DateTimeFormat('fr-BE', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Brussels' }).format(cycle.ends) + ' (Bruxelles)'}</> : 'Le premier cycle n’est pas encore ouvert.'}</p>}
    {section!=='rapports' && <section id="armees"><Panel title={commands?'Ordres des légions':maintenance?'Entretien des légions':'Formations terrestres'}>
      {commands&&cycle?.trading && warrant && <MobilisationPrices/>}
      {warrant && <p>{warrant.decision} · Enveloppe des opérations de ce cycle <b>{warrant.credits} crédits</b>.</p>}
      {!groups.length && <Empty>Aucune légion de la Maison n’est en station. <a href={warHref('recrutement')}>Voir les possibilités de recrutement</a></Empty>}
      {await Promise.all(groups.map(async g => {
        const c = await commandRight(db, a.id, g.id, n)
        const o = c ? await one(db, 'SELECT instructions,revision,priority FROM war_orders WHERE cycle=$1 AND army=$2', [n, g.id]) : undefined
        const draft = c && cycle?.trading ? await one(db,"SELECT instructions,priority FROM war_order_drafts WHERE cycle=$1 AND army=$2 AND author=$3 AND NOT(instructions ? 'carrier')",[n,g.id,a.id]) : undefined
        const local = sites.filter(s => !s.protected && s.system === sites.find(v => v.id === g.place)?.system)
        const units=(lord || c) && v2 ? await rows(db,`SELECT u.id,c.priority,c.release,c.version FROM war_units u LEFT JOIN war_upkeep_choices c ON c.unit=u.id AND c.cycle=$2
          WHERE u.army=$1 AND u.retired IS NULL ORDER BY u.born,u.id`,[g.id,n]):[]
        return <article className="article" id={g.id} key={g.id}><h3>{g.display_name||'Garnison de '+label(g.place)}</h3>
          {v2&&lord&&identity&&cycle?.trading&&<p>
            <strong>Effectif · {g.size}/3</strong> · {g.size>=3?'Légion complète':
              sites.some(s=>s.id===g.place&&s.holder===m.house&&s.controller===m.house)?
                <a href={warHref('recrutement')+'#recrutement-'+encodeURIComponent(g.place)}>Acheter des cohortes</a>:
                'Renforts possibles sur un fief détenu et contrôlé par la Maison.'}
          </p>}
          {section && g.place && <p><a href={warHref()+'&monde='+encodeURIComponent(g.place)}>Voir cette légion sur la Table de guerre</a></p>}
          {g.description && <p>{g.description}</p>}<StudioPrint house={m.house} kind="legion" picture={pictures.get(g.id)}/><a href={commissionLink(g.id)}>Illustration de la légion</a>
          {v2 && lord && cycle?.trading && (identity||maintenance) && <details><summary>{identity&&maintenance?'Nom et entretien des cohortes':identity?'Identité de la légion':'Entretien des cohortes'}</summary>{identity&&<Form action="guerre" back={back} values={{operation:'nommer',cycle:n,groupe:g.id}}>
            <label>Nom de la légion<input name="nom" maxLength={80} required defaultValue={g.display_name||''}/></label><label>Histoire de la légion<textarea name="description" rows={3} maxLength={600} defaultValue={g.description}/></label><Btn>Enregistrer la fiche</Btn></Form>}
            {maintenance&&units.map((u,i)=><Form key={u.id} action="guerre" back={back} values={{operation:'entretien',cycle:n,groupe:g.id,unite:u.id,version:u.version??0}}>
              <h4>Cohorte {i+1}</h4><Select name="choix" label="À la clôture" value={u.release?'licencier':'conserver'} items={[[ 'conserver','Entretenir'],['licencier','Licencier']]} required/>
              <label>Priorité (1 en premier)<input type="number" name="priorite" min={1} max={999} defaultValue={u.priority??999} required/></label><Btn>Enregistrer le choix</Btn></Form>)}</details>}
          <p>{v2 && !lord && !c ? 'Effectif inconnu' : g.size + ' ' + (v2 ? (g.size===1?'cohorte':'cohortes') : (g.size===1?'légion':'légions'))} · {(!v2||lord||c) && <>{g.arrears} en défaut d’entretien · </>} Dépôt de {label(g.depot)}</p>
          <p>Référence à transmettre à vos alliés <code>{g.id}</code></p>{identity&&section&&<p><a href={warHref('ordres')+'#'+encodeURIComponent(g.id)}>Ordres du cycle</a> · <a href={warHref('logistique')+'#'+encodeURIComponent(g.id)}>Entretien</a></p>}
          {c && <p>{o ? 'Ordre scellé · ' + o.instructions.action + ' · version ' + o.revision : 'Ordre par défaut · Tenir'}{o?.instructions.target && ' · ' + label(o.instructions.target)}</p>}
          {commands&&c && cycle?.trading && <><WarAuraFunding a={a} cycle={n} army={g.id} back={back}/><WarRewardPlan a={a} cycle={n} army={g.id} back={back}/></>}
          {commands&&c&&cycle?.trading&&o?.instructions.carrier&&<p className="notice">Un ordre d’embarquement est scellé pour cette légion. <a href={warHref('ordres')+'#embarquement-'+encodeURIComponent(g.id)}>Consulter les embarquements</a>.</p>}
          {commands&&c && cycle?.trading && <details className="record" open={!o?.instructions.carrier && groups.length === 1}>
            <summary>{o?.instructions.carrier ? 'Remplacer l’embarquement par un ordre terrestre' : 'Donner un ordre'}</summary>
            {local.some(s=>s.frontier) && <p>Un assaut sur la frontière réserve 4 crédits, 2 unités de vivres et 2 alliages pour le chantier, plus 1 crédit pour le fret local. Les coûts militaires et l’Aura s’y ajoutent.</p>}
            <OrderForm formationName={g.display_name||'Garnison de '+label(g.place)} v2={v2} units={units.map(u=>u.id)} cycle={n} army={g.id} house={m.house} mode={c.mode} origin={g.place} sites={local.map(s => ({ id: s.id, name: s.name, holder: s.holder, controller: s.controller, fort:s.fort }))}
              draft={!!draft} depot={(draft??o)?.instructions.depot || g.depot} initial={draft?.instructions ?? (o?.instructions.carrier ? undefined : o?.instructions) ?? { action: 'tenir' }} back={back} revision={o?.revision || 0} priority={(draft??o)?.priority || 100} /></details>}
          {identity&&lord && c && cycle?.trading && <details className="record"><summary>Général et suppléant</summary>
            <Form action="guerre" back={back} values={{ operation: 'officiers', cycle: n, groupe: g.id, version: c.revision }}>
              <Select name="officier" label="Général" value={c.officer || ''} empty="Charge vacante" items={officers.map(x => [x.account, x.name])} />
              <Select name="suppleant" label="Suppléant" value={c.deputy || ''} empty="Charge vacante" items={officers.map(x => [x.account, x.name])} />
              <Btn>Enregistrer les charges</Btn></Form></details>}
          {commands&&!c && cycle?.trading && <p>{warrant ? 'Les officiers mandatés préparent les ordres de ce groupe.' : 'Le Conseil n’a pas encore consigné sa décision pour ce cycle.'}</p>}
        </article>
      }))}
    </Panel></section>}
    {colonies.length>0 && <Panel title="Chantiers de colonisation"><ul className="eco-list">
      {colonies.map(project=><li key={project.id}><span>{project.name}<small>Ordre du cycle {project.requested_cycle}
        {project.captured_cycle && ' · Contrôle provisoire au cycle '+project.captured_cycle}
        {project.invested_cycle && ' · Investiture au cycle '+project.invested_cycle}</small></span><strong>{project.state}</strong></li>)}
    </ul></Panel>}
    {!section && <Panel title="Carte de campagne"><ul className="eco-list">{sites.map(s => <li key={s.id}><span>{s.name}<small>{s.system} · {s.protected ? 'Hors opérations' : s.holder === s.controller ? 'Contrôle légitime' : 'Sous occupation'}</small></span></li>)}</ul></Panel>}
    {(!section||section==='rapports') && <section id="rapports"><Panel title="Rapports de la Maison">{!reports.length && <Empty>Le premier rapport paraîtra à l’issue du cycle.</Empty>}
      {reports.map(r => {
        const b = r.result
        const replay=r.archived&&<p><a href={warHref()+'&cycle='+r.cycle+'&formation='+encodeURIComponent(r.army)}>Revivre le cycle {r.cycle} sur la Table de guerre</a></p>
        const recognition=r.commander && <p>Commandement au gel · {r.commander}{r.points!=null && ' · Mérite '+(r.points>0?'+':'')+r.points}</p>
        const field=landscape.get(b.bataille?.lieu??b.origine)
        if(b.orbital) return <details className="record" key={r.cycle+r.army}><summary>Cycle {r.cycle} · Opération orbitale</summary>
          {recognition}{replay}<p>{b.ordre} · {b.origine} → {b.position??'Flottille dissoute'}</p>{b.motif && <p>{b.motif}</p>}{b.bataille && <p>{b.bataille.verdict}</p>}</details>
        return <details className="record" key={r.cycle + r.army}><summary>Cycle {r.cycle} · {label(b.origine)} · {b.ordre}</summary>
          {recognition}{replay}
          {field && <a href={field.sheet.href}><img width={320} height={180} loading="lazy" src={field.sheet.landscape+'?largeur=640'} alt={field.sheet.alt}/></a>}
          <p>{b.motif || (b.retenu ? 'La garnison a été retenue par un assaut.' : 'Ordre résolu.')} {b.soutien === true ? 'Soutien pris en compte.' : b.soutien === false ? 'Soutien sans contribution.' : ''}</p>
          {b.bataille?.verdict && <figure><img className="war-result" src={battleArt(b.bataille.verdict)} alt=""/><figcaption>{b.bataille.verdict} · {label(b.bataille.lieu||b.origine)}</figcaption></figure>}
          {b.bataille && !b.bataille.verdict && <p>{b.bataille.type === 'rencontre' ? 'Rencontre' : 'Assaut'} · {b.bataille.issue}</p>}
          <p>Entretien réglé pour {b.entretenues} légion{b.entretenues > 1 ? 's' : ''} · {b.impayées} en défaut · {b.pertes} {b.pertes > 1 ? 'pertes' : 'perte'} au combat · {b.dissoutes} {b.dissoutes > 1 ? 'dissolutions' : 'dissolution'}.</p>
          <p>Opérations · {credits(b.mobilisation)}. Occupation · {credits(b.occupation)}.</p>
          {b.réserve && <p>Légions inactives regroupées à {label(b.réserve)}.</p>}
          <p>{b.origine && <a href={'/jeu/ma-maison?onglet=guerre&monde='+encodeURIComponent(b.origine)}>Position de départ · {label(b.origine)}</a>}</p>
          <p>{b.repli ? 'Repli à ' + label(b.repli) : b.position ? 'Position finale · ' + label(b.position) : 'Groupe dissous'}</p>
        </details>
      })}</Panel></section>}
  </>
  return embedded?content:<Page title={title} room={room} kicker={m.name}>{content}</Page>
}
export async function WarOffice({ a }: { a: Actor }) {
  const db = pool()
  if (!await economyTest(db) || !await allowed(db, a, 'régie')) notFound()
  const cycle = await latestCycle(db), sites = await warMap(db, cycle?.number || 0)
  const frontier=await frontierDefences(db)
  const choices = await rows(db, `SELECT f.id,f.name,f.system_name FROM fiefs f LEFT JOIN welcome_worlds w ON w.fief=f.id
    WHERE f.holder IS NOT NULL AND f.controller IS NOT NULL AND f.kind NOT IN ('fermé','protégé') AND f.reserved_for IS NULL
    AND coalesce(w.opening='ouvert',true) AND NOT EXISTS(SELECT FROM war_sites s WHERE s.fief=f.id) ORDER BY f.system_name,f.name`)
  const houses = cycle ? await rows(db, 'SELECT h.id,h.name FROM eco_modes m JOIN houses h ON h.id=m.house WHERE m.cycle=$1 ORDER BY h.name', [cycle.number]) : []
  const warrants = cycle?.trading ? await rows(db, 'SELECT w.house,h.name FROM war_warrants w JOIN houses h ON h.id=w.house WHERE w.cycle=$1 AND w.active ORDER BY h.name', [cycle.number]) : []
  return <Page title="Régie des guerres" room={rooms.atlas} kicker="Campagne terrestre d’essai">
    <nav className="subnav"><a href="/regie/table-de-guerre">Table de guerre du greffe</a><a href="/regie/economie">Cycles, simulation et publication</a><a href="/regie">Régie impériale</a></nav>
    <FoundingTrainingPanel a={a}/>
    <MilitaryRewardOffice a={a} back={office}/>
    {frontier.length>0 && <Panel title="Résistance des mondes d’expansion">
      <p>Simulez un assaut sans soutien ni bastion. Cet exercice n’engage ni troupes ni ressources.</p>
      {frontier.map(world=><details className="record" key={world.id}><summary>{world.name} · {world.system} · Résistance {world.strength}</summary>
        <p>Profil du catalogue · {world.profile}</p>
        {world.source && <p>Révision {world.revision} · {world.source}</p>}
        {world.charter && <p>Charte d’expansion · {world.charter}</p>}
        <table><caption>Assaut simulé sur {world.name}</caption>
          <thead><tr><th scope="col">Cohortes</th><th scope="col">Résultat</th><th scope="col">Pertes</th><th scope="col">Contrôle</th></tr></thead>
          <tbody>{simulateFrontierDefence(world).map(r=><tr key={r.cohorts}>
            <th scope="row">{r.cohorts}</th><td>{r.verdict}</td><td>{r.losses}</td><td>{r.control?'Oui':'Non'}</td>
          </tr>)}</tbody>
        </table>
        {(!cycle||cycle.state==='publié') && <Form action="régie-frontière" back={office} values={{monde:world.id,version:world.revision}}>
          <Select name="force" label="Force de résistance" items={['1','2','3']} value={String(world.strength)} required/>
          <label>Référence du réglage<input name="source" maxLength={300} required/></label><Btn>Enregistrer la résistance</Btn>
        </Form>}
        {(!cycle||cycle.state==='publié') && <Form action="régie-charte-frontière" back={office} values={{monde:world.id}}>
          <label>Référence de la charte autorisant les assauts<input name="source" maxLength={300} defaultValue={world.charter??''} required/></label>
          <Btn>Inscrire la charte d’expansion</Btn>
        </Form>}
      </details>)}
    </Panel>}
    <Panel title="Fiefs du scénario"><p>Les Maisons participantes partagent cette carte. Chaque fief ajouté devient visible dans leur conseil de guerre.</p>
      {sites.length > 0 && <ul>{sites.map(s => <li key={s.id}>{s.name} · {s.system}</li>)}</ul>}
      {(!cycle || cycle.state === 'publié') && choices.length > 0 && <Form action="régie-guerres" back={office} values={{ operation: 'site' }}>
        <Select name="fief" label="Fief à inclure" required items={choices.map(s => [s.id, s.name + ' · ' + s.system_name])} />
        <label>Référence du scénario<input name="source" required maxLength={300} /></label><Btn>Inclure le fief dans l’essai</Btn></Form>}
      {!sites.length && !choices.length && <Empty>Un fief investi et contrôlé est nécessaire pour commencer cette campagne.</Empty>}</Panel>
    {cycle?.trading && sites.length > 0 && <Panel title="Décisions des Conseils"><p>Inscrivez l’orientation déjà adoptée par le Conseil et le montant qu’il a confié à ses officiers pour ce cycle.</p>
      <Form action="régie-guerres" back={office} values={{ operation: 'mandat', cycle: cycle.number }}>
        <Select name="house" label="Maison" required items={houses.map(h => [h.id, h.name])} />
        <label>Référence de la décision adoptée<input name="source" required maxLength={300} /></label>
        <label>Crédits autorisés pour les opérations<input name="credits" type="number" min={0} max={1000000} required /></label>
        <Btn>Inscrire la décision du Conseil</Btn></Form>
      {warrants.length > 0 && <details className="record"><summary>Retirer une autorisation</summary><Form action="régie-guerres" back={office} values={{ operation: 'retirer-mandat', cycle: cycle.number }}>
        <Select name="house" label="Maison mandatée" required items={warrants.map(w => [w.house, w.name])} /><Btn>Retirer le mandat de ce cycle</Btn></Form></details>}</Panel>}
  </Page>
}
