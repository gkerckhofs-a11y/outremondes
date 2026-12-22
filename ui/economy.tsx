import {cabinet,cabinetScope} from '../lib/argentier'
import {Cabinet} from './argentier'
import {deliverySites} from '../lib/assistance-freight'
import {individualModule} from '../lib/individual-modules'
import { privateDesk } from '../lib/private-deals'
import { PrivateDeals } from './private-deals'
import { auraEnabled } from '../lib/aura'
import { FiscalForecast } from './fiscal-forecast'
import { fiscalScope } from '../lib/feudal-tax'
import { dockProjectBlock, orbitalCycle } from '../lib/war-orbit'
import { cohortsEnabled } from '../lib/war-command'
import { militaryProjectBlock } from '../lib/war-cycle'
import {freightPlans,freightQuote} from '../lib/course-rules'
import { Board,Buyer,Sale,OrderFields,Requests } from './galactic-market'
import { publicWorlds } from '../lib/atlas'
import { marketHistory,orderBook } from '../lib/galactic-market'
import { freightClosures } from '../lib/college-watch'
import { financeNominations,houseActsPath,warHref } from '../lib/palace-routes'
import { freightStarts, freightRiskEnabled, freightList, localFreightDepots } from '../lib/economy-freight'
import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { houseRoom, rooms } from '../lib/court'
import { allowed, one, pool, Refus, rows, transaction, type Actor } from '../lib/db'
import { forecast, type CycleStep } from '../lib/economy-cycle'
import { activeCivil, activeMember, authority, available, economyTest, holdings, houseAccount, latestCycle, personalAccount, storage, titledWorlds } from '../lib/economy-ledger'
import { localOffers, reliefUsed } from '../lib/economy-orders'
import { materials, names, profiles, projectCosts, relief, yieldLabel, type Profile, type Resource } from '../lib/economy-rules'
import { distributionOffice } from '../lib/individual-distribution'
import { creditLetterDesk } from '../lib/individual-credit'
import { activityPoints } from '../lib/individual-pa'
import { Btn, Empty, Form, Page, Panel, Select, type R, type Search } from './shared'
import { ActivityBalance, argentierDesk, DistributionDesk } from './individual-treasury'
import { CreditLetters } from './individual-letters'

const stewardship = '/jeu/intendance', market = '/jeu/comptoirs', freight = '/jeu/convois', office = '/regie/economie'
const date = (v: Date) => new Intl.DateTimeFormat('fr-BE', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Brussels' }).format(new Date(v))
const title = (key: string) => names[key as Resource]
const stockText = (values: Record<string, number>) => Object.entries(values).filter(([, n]) => n > 0).map(([k, n]) => n + ' ' + k).join(' · ') || '0'
const countText = (n: unknown, one: string, many: string) => String(n) === '1' ? one : many
function EconomicNav({ active, treasury = false }: { active: string; treasury?: boolean }) {
  return <p className="actions">
    {active!==stewardship+'?vue=personnel' && <a href={stewardship+'?vue=personnel'}>Mes avoirs personnels</a>}
    {active===stewardship+'?vue=personnel' && <><a href="/jeu/ma-maison?onglet=intendance">Intendance de ma Maison</a><a href={market}>Bourse des matières</a></>}
    {treasury && active!==argentierDesk && <a href={argentierDesk}>Bureau de l’Argentier</a>}
    <a href="/jeu/professions">Comptoirs professionnels</a>
    <a href="/regles/regles-iv">Livre de l’économie</a>
  </p>
}
function CycleLine({ cycle }: { cycle?: R }) {
  return <p className="notice">{cycle ? <>Cycle {cycle.number} · {cycle.state}{cycle.trading && ' · Clôture le ' + date(cycle.ends) + ' (Bruxelles)'}{cycle.state === 'ouvert' && !cycle.trading && ' · Échéance atteinte'}</> :
    'Le premier cycle n’est pas encore ouvert.'}</p>
}
function EmptyDesk() {
  return <Page title="Intendance" room={rooms.atlas}><Panel><p>Votre personnage doit être actif pour accéder aux comptes.</p><a href="/accueil">Reprendre mon parcours</a></Panel></Page>
}
function StockCards({ positions }: { positions: R[] }) {
  return <div className="eco-stocks">{materials.map(k => {
    const row = positions.find(p => p.resource === k)
    return <div key={k}><span>{names[k]}</span><strong>{row?.available ?? 0}</strong><small>{row?.reserved ?? 0} réservés</small></div>
  })}</div>
}
async function HouseFief({ world: w, all, home, manage, cycle }: { world: R; all: R[]; home: string; manage: boolean; cycle: R }) {
  const db = pool(), controlled = w.holder === home && w.controller === home
  const stores = all.filter(p => p.fief === w.id)
  const { used, cap } = await storage(db, w.id, cycle.number)
  const receipt = (await one(db, "SELECT detail FROM eco_operations WHERE cycle=$1 AND kind='production' AND detail->>'fief'=$2 AND detail->>'house'=$3", [cycle.number, w.id, home]))?.detail
  const projects = await rows(db, `SELECT p.*,u.target FROM eco_projects p LEFT JOIN war_recruitment_units u ON u.project=p.id
    WHERE p.house=$1 AND p.fief=$2 AND p.cycle=$3 ORDER BY p.created_at,p.id`, [home, w.id, cycle.number])
  const buildings = await rows(db, 'SELECT * FROM eco_buildings WHERE fief=$1 AND active_from<=$2 ORDER BY kind', [w.id, cycle.number])
  const mode = await one(db, 'SELECT mode FROM eco_modes WHERE house=$1 AND cycle=$2', [home, cycle.number])
  const v2=await cohortsEnabled(db,cycle.number)
  const orbit=await orbitalCycle(db,cycle.number)
  const pending=projects.some(p=>p.state==='préparé' && !p.recruit_slot)
  const candidates: [string, string][] = buildings.filter(b => b.damaged).map(b => ['réparer/' + b.kind, 'Réparer · ' + b.kind + ' (' + projectCosts.réparer.C + ' C et ' + projectCosts.réparer.A + ' A)'])
  if (mode?.mode === 'Expansion' && !buildings.some(b => b.kind === 'entrepôt')) candidates.push(['entrepôt/entrepôt', 'Construire un entrepôt (' + projectCosts.entrepôt.C + ' C et ' + projectCosts.entrepôt.A + ' A)'])
  if (controlled && manage && cycle.trading) for (const task of ['légion','fortification'] as const) {
    if (v2 && task==='légion') continue
    if (!await militaryProjectBlock(db,home,w.id,cycle.number,task,task))
      candidates.push([task+'/'+task,(task==='légion' ? 'Recruter une légion' : 'Construire une fortification')+' ('+projectCosts[task].C+' C et '+projectCosts[task].A+' A)'])
  }
  const orbitalBuild=orbit && controlled && manage && cycle.trading
  if(orbitalBuild && !await dockProjectBlock(db,home,w.id,cycle.number,'chantier naval')) candidates.push(['chantier naval/chantier naval','Construire un chantier naval (5 C et 4 A)'])
  return <article key={w.id} id={'depot-'+w.id} className="article eco-depot"><h3>{w.name}</h3>
    <p>{w.profile || 'Profil à confirmer'} · {controlled ? 'Titre et contrôle réunis' : w.holder === home ? 'Titre conservé · contrôle extérieur' : 'Sous contrôle de la Maison'}
      {w.ancestral === home ? ' · Fief ancestral' : ''}{w.holder === home && w.dated && w.reference ? ' · Référence fiscale' : ''}</p>
    {receipt ? <p>Production reçue · <b>{receipt.gross - receipt.admin} C</b> et {stockText(receipt.received)} de matières. Charge administrative · {receipt.admin} C.
      {Object.values(receipt.lost).some(v => Number(v) > 0) && <> Excédent perdu · {stockText(receipt.lost)}.</>}</p> :
      <p>Aucune production inscrite pour cette Maison sur ce fief au cycle {cycle.number}.</p>}
    {w.profile && Object.hasOwn(profiles, w.profile) && <p className="muted">Barème de base par cycle · {yieldLabel(w.profile as Profile)}.</p>}
    <StockCards positions={stores} />
    {controlled && <div className="eco-capacity">{materials.map(k => <span key={k}>{names[k]} · dépôt occupé à {used[k]}/{cap[k]}</span>)}</div>}
    {buildings.length > 0 && <p>Ouvrages · {buildings.map(b => b.kind + (b.damaged ? ' endommagé' : ' en service')).join(', ')}.</p>}
    {projects.map(p => <div key={p.id}><p>Projet · {p.task === 'réparer' ? 'Réparation' : p.target?'Renfort':'Construction'} · {p.target&&p.task==='légion'?'cohorte':p.building} · {p.state}{p.reason && ' · ' + p.reason}{p.state === 'exécuté' ? ' · Effet au cycle ' + (cycle.number + 1) : ''}</p>
      {manage && cycle.trading && p.state === 'préparé' && <Form action="économie" back={stewardship} values={{ operation: 'retirer-projet', cycle: cycle.number, id: p.id, fief: w.id }}><Btn quiet>Retirer le projet</Btn></Form>}</div>)}
    {(orbitalBuild||v2&&manage&&controlled&&cycle.trading)&&<p>
      <a href={warHref('recrutement')+'#recrutement-'+(v2?'':'orbite-')+encodeURIComponent(w.id)}>Recrutement militaire · {w.name}</a>
    </p>}
    {manage && controlled && cycle.trading && !pending && candidates.length > 0 && <details className="record"><summary>Préparer un projet</summary>
      <Form action="économie" back={stewardship} values={{ operation: 'projet', cycle: cycle.number, fief: w.id, id: randomUUID() }}>
        <Select name="modèle" label="Ouvrage et coût" items={candidates} value={candidates.length === 1 ? candidates[0][0] : ''} required />
        <p>Le financement est vérifié à la clôture. Si le chantier aboutit, l’ouvrage entre en service au cycle suivant.</p><Btn>Inscrire le projet</Btn>
      </Form></details>}
  </article>
}
export async function Stewardship({ a, q = {} }: { a: Actor; q?: Search }) {
  const db = pool()
  if (!await economyTest(db)) notFound()
  const member = await (q.vue==='personnel'?activeCivil:activeMember)(db, a.id)
  if (!member) return <EmptyDesk />
  const home = member.house, personal = personalAccount(member.id), owner = houseAccount(home)
  const [distribution, letters, cycle, room] = await Promise.all([
    distributionOffice(db, a), creditLetterDesk(db, a), latestCycle(db), home?houseRoom(db, home):undefined,
  ])
  const mayReadLetters = Boolean(letters && (letters.isArgentier || letters.letters.length > 0))
  const fiscalAccess=await fiscalScope(db,a)
  const mayOpenDesk = Boolean(await cabinetScope(db,a)) || Boolean(distribution) || mayReadLetters || Boolean(fiscalAccess)
  if (q.vue === 'argentier') {
    if (!mayOpenDesk) notFound()
    const access=await authority(db,a,home)
    return (
      <Page title="Bureau de l’Argentier" kicker={'Maison ' + member.name} room={room}>

        <EconomicNav active={argentierDesk} treasury />
        <CycleLine cycle={cycle} />
        <Panel title="Mes droits financiers">
          <ul>
            <li>Trésor · {access.manage?'Gestion des achats et projets':access.read?'Consultation seule':'Pas d’accès aux comptes collectifs'}</li>
            <li>Vente de ressources · {access.manage&&member.skills.includes('NEGOCE')?'Autorisée':'Gestion du trésor et Négoce requis'}</li>
            <li>Fiscalité · {fiscalAccess?.write?'Signature des forfaits':fiscalAccess?'Consultation seule':'Aucun mandat fiscal'}</li>
            <li>Redistribution · {distribution?.role==='titulaire'?'Titulaire de la Maison':distribution?distribution.mandateRemaining+' C restants sur '+distribution.mandateLimit+' C ce cycle':'Aucune autorisation active ce cycle'}</li>
          </ul>
          {fiscalAccess?.lord&&<a href={financeNominations}>Gérer les mandats financiers</a>}
        </Panel>
        <Cabinet data={await cabinet(db,a)}/>
        <div id="dossiers-financiers" className="actions">
          <a href={houseActsPath}>Actes de l’intendance</a>
          <a href="/regles/metiers/argentier">Relire la fiche de l’Argentier</a>
        </div>
        {distribution && <DistributionDesk office={distribution} account={a.id} />}
        <FiscalForecast a={a}/>
        {letters && mayReadLetters && <CreditLetters desk={letters} />}

      </Page>
    )
  }
  if (q.vue==='personnel') {
    const [purse, points, journal] = await Promise.all([
      holdings(db,personal),
      cycle && !await auraEnabled(db) ? activityPoints(db,cycle.number,member.id) : null,
      rows(db, `SELECT o.id,o.label,o.cycle,o.created_at,
        sum(CASE WHEN m.credit=$1 THEN m.quantity ELSE -m.quantity END)::text AS delta
        FROM eco_moves m JOIN eco_operations o ON o.id=m.operation
        WHERE m.resource='C' AND $1 IN(m.credit,m.debit)
        GROUP BY o.id ORDER BY o.created_at DESC,o.id DESC LIMIT 20`, [personal]),
    ])
    const credits = purse.find(p=>p.resource==='C' && !p.fief)
    return <Page title="Avoirs personnels">
      <EconomicNav active={stewardship+'?vue=personnel'} treasury={mayOpenDesk}/>
      <a href="/personnage?onglet=patrimoine">Retour à mon patrimoine</a>
      <Panel title="Ma bourse">
        {cycle ? <>
          <p className="eco-figure">{credits?.available ?? 0} <small>{countText(credits?.available,'crédit personnel disponible','crédits personnels disponibles')}</small></p>
          {Number(credits?.reserved)>0 && <p>{credits?.reserved} crédits réservés.</p>}
        </> : <p>La dotation reconnue sera inscrite à l’ouverture.</p>}
        {purse.filter(x=>x.fief).map(x=><p key={x.fief+x.resource}>{x.name} · {title(x.resource)} · {x.available} {countText(x.available,'disponible','disponibles')} · {x.reserved} en réserve</p>)}
        {points && <ActivityBalance points={points}/>}
      </Panel>
      <Panel title="Journal des crédits personnels">
        {journal.length ? <ul className="eco-list">{journal.map(entry=><li key={entry.id}>
          <span>{entry.label}<small>{date(entry.created_at)}{entry.cycle && ' · cycle '+entry.cycle}</small></span>
          <b>{Number(entry.delta)>0?'+':''}{entry.delta}</b>
        </li>)}</ul> : <Empty>Votre journal de crédits est encore vide.</Empty>}
      </Panel>
    </Page>
  }
  const rights=await authority(db,a,home)
  const collective = rights.read && cycle ? await holdings(db, owner) : []
  const worlds = rights.read && cycle ? (await titledWorlds(db)).filter(w => w.holder === home || w.controller === home) : []
  const controlled = worlds.filter(w => w.holder === home && w.controller === home)
  const usage = cycle && rights.read ? await reliefUsed(db, home, cycle.number) : { V: 0, A: 0 }
  const mode = rights.read && cycle ? await one(db, 'SELECT mode FROM eco_modes WHERE house=$1 AND cycle=$2', [home, cycle.number]) : undefined
  const journal = rights.read && cycle ? await rows(db, `SELECT o.id,o.label,o.cycle,o.created_at,
      string_agg((CASE WHEN m.credit=$1 THEN '+' ELSE '−' END)||m.quantity||' '||m.resource,' · ' ORDER BY m.line) AS changes
    FROM eco_moves m JOIN eco_operations o ON o.id=m.operation WHERE $1 IN(m.credit,m.debit)
    GROUP BY o.id ORDER BY o.created_at DESC,o.id DESC LIMIT 20`, [owner]) : []
  return <Page title="Intendance" kicker={'Maison ' + member.name} room={room}><EconomicNav active={stewardship} treasury={mayOpenDesk} /><CycleLine cycle={cycle} />
    <div className="cols eco-wallets">
      {rights.read && cycle && <Panel title="Trésor de la Maison"><p className="eco-figure">{collective.find(p => p.resource === 'C')?.available ?? 0} <small>crédits disponibles</small></p><p>{mode?.mode ?? 'Orientation à préciser à l’ouverture'} · Cycle {cycle.number}</p></Panel>}</div>
    {!rights.read && <p>Les comptes collectifs sont accessibles aux membres habilités par la Maison.</p>}
    {rights.read && cycle && <><Panel title="Fiefs et dépôts">{worlds.length ? await Promise.all(worlds.map(w => HouseFief({ world: w, all: collective, home, manage: rights.manage, cycle }))) :
      <Empty>Aucun fief ne relève de votre Maison à ce jour.</Empty>}
      {collective.filter(p => p.fief && !worlds.some(w => w.id === p.fief)).map(p => <p key={p.fief + p.resource}>{p.name} · {p.available} {title(p.resource)} disponibles · {p.reserved} en réserve</p>)}
    </Panel>
      {rights.manage && cycle.trading && controlled.length > 0 && <Panel title="Secours impérial"><p>Retrait immédiat sur un fief de la Maison. Chaque unité coûte {relief.unitPrice} crédits.</p>
        <p>Encore disponibles ce cycle · {relief.limit - usage.V} V et {relief.limit - usage.A} A.</p>
        <Form action="économie" back={stewardship} values={{ operation: 'secours', cycle: cycle.number, id: randomUUID() }}>
          <Select label="Fief de retrait" name="fief" items={controlled.map(w => [w.id, w.name])} value={controlled.length === 1 ? controlled[0].id : ''} required />
          <Select label="Matière de secours" name="matière" items={[['V', 'Vivres'], ['A', 'Alliages']]} required />
          <Select label="Quantité et prix" name="quantité" items={[['1', '1 unité · 3 crédits'], ['2', '2 unités · 6 crédits']]} required />
          <Btn>Acheter au secours impérial</Btn></Form></Panel>}
      <Panel title="Journal de la Maison">{journal.length ? <ul className="eco-list">{journal.map(j => <li key={j.id}><span>{j.label}<small>{j.cycle ? 'Cycle ' + j.cycle : 'Acte de fondation'}</small></span><b>{j.changes}</b></li>)}</ul> : <Empty>Le journal de votre Maison est encore vide.</Empty>}</Panel></>}
  </Page>
}
export async function Market({ a }: { a: Actor }) {
  const db = pool()
  if (!await economyTest(db)) notFound()
  const member = await activeMember(db, a.id)
  if (!member) return <EmptyDesk />
  const cycle = await latestCycle(db), personal = personalAccount(member.id), house = houseAccount(member.house)
  const rights = await authority(db, a, member.house), atlas = await publicWorlds(db), known=atlas.map(w=>w.id)
  const sellers = [{ key: 'personnage', name: 'Mes stocks personnels', wallet: personal }]
  const trade=member.skills.includes('NEGOCE')
  if (rights.manage && trade) sellers.push({ key: 'maison', name: 'Stocks de la Maison', wallet: house })
  const [offers,history,balance,treasury,worlds]=await Promise.all([
    cycle?.trading ? localOffers(db,cycle.number,known) : [],marketHistory(db,known),
    available(db,personal,'C'),rights.manage?available(db,house,'C'):null,
    rights.manage&&cycle?.trading?localFreightDepots(db,member.house):[]
  ])
  const closed=worlds.length?await freightClosures(db,cycle!.number,worlds.map(w=>w.id)):new Set<string>()
  const starts=new Set(freightStarts(worlds,closed).map(w=>w.id))
  const stock=cycle?.trading?await Promise.all(sellers.map(async s=>({...s,
    positions:(await holdings(db,s.wallet)).filter(p=>p.fief&&p.available>0&&known.includes(p.fief))
  }))):[]
  const deals=await privateDesk(db,a)
  const sites=deals&&cycle?.trading?await deliverySites(db,known,!!await individualModule(db,'assistance',cycle.number),member.house):[]
  const book=cycle?await orderBook(db,cycle.number,known,rights.manage?member.house:null):[]
  const requests=book.filter(o=>o.state==='ouvert').map(o=>{
    const mine=o.house===member.house
    const sources=mine&&rights.manage?[]:stock.filter(s=>o.actor!==a.id&&s.wallet!==houseAccount(o.house)&&
      s.positions.some(p=>p.fief===o.fief&&p.resource===o.resource&&Number(p.available)>=o.quantity))
    const ref={id:o.id,cycle:cycle!.number}
    return {id:o.id,name:o.depot??'destination indisponible',resource:o.resource,price:o.price,quantity:o.quantity,
      mine,buyer:o.buyer??'Maison acheteuse',eligible:!!sources.length,
      form:mine&&rights.manage?<Form action="comptoir" back={market+'#ordres'} values={{...ref,compte:'maison',operation:'ordre-retirer'}}>
        <span>{o.price} C réservés</span><Btn quiet>Retirer cet ordre</Btn>
      </Form>:sources.length?<Form action="comptoir" back={market+'#ordres'} values={{...ref,operation:'ordre-servir'}}>
        <Select name="compte" label="Stock à céder" items={sources.map(s=>[s.key,s.name])} required/>
        <Btn>Vendre le lot pour {o.price} C</Btn>
      </Form>:<span>Lot complet indisponible dans vos stocks à ce dépôt.</span>}
  })
  const lots=offers.map(o=>{
    const mine=o.seller===personal||rights.manage&&o.seller===house
    return {id:o.id,name:o.name,resource:o.resource,price:o.price,quantity:o.quantity,mine,
      form:<Form action="comptoir" back={market} values={{id:o.id,cycle:o.cycle,operation:mine?'retirer-offre':'acheter'}}>
        {mine?<><input type="hidden" name="compte" value={o.seller===personal?'personnage':'maison'}/>
          <span>{o.seller===personal?'Stock personnel':'Stock de la Maison'}</span><Btn quiet>Retirer cette offre</Btn></>:
          <Buyer personal={balance} treasury={treasury} cost={o.price} route={starts.has(o.fief)}/>}
      </Form>}
  })
  const match=(o:R,request:boolean)=>({resource:o.resource,fief:o.fief,quantity:o.quantity,price:o.price,request})
  const matches=[
    ...offers.filter(o=>o.seller!==house&&o.seller!==personal).map(o=>match(o,false)),
    ...book.filter(o=>o.state==='ouvert'&&o.house===member.house).map(o=>match(o,true))
  ]
  return <Page title="Bourse des matières" room={rooms.guildes} kicker="Bourse galactique">
    <div className="gx">
      <div className="gx-wallet">
        <span>Ma bourse <b>{balance} C</b></span>
        {treasury!==null&&<span>Trésor de la Maison <b>{treasury} C</b></span>}
        {cycle?.trading&&<nav aria-label="Raccourcis de la Bourse">
          <a href="#offres">Voir les lots ({lots.length})</a><a href="#ordres">Ordres d’achat ({requests.length})</a>{deals&&<a href="#contrats">Contrats privés</a>}<a href="#vendre">Mettre en vente ↓</a>
        </nav>}
      </div>
      <CycleLine cycle={cycle}/>
      <Board lots={lots} history={history} open={!!cycle?.trading}/>
      {cycle&&<section className="panel" id="ordres">
        <h2>Ordres d’achat</h2>
        <p>Les Maisons annoncent leurs besoins et réservent les crédits. Le premier vendeur qui fournit le lot entier au dépôt indiqué reçoit le paiement immédiatement.</p>
        {cycle.trading&&treasury!==null&&(treasury>0?<details className="record">
          <summary>Publier un ordre d’achat · {treasury} C disponibles</summary>
          <Form action="comptoir" back={market+'#ordres'} values={{id:randomUUID(),cycle:cycle.number,compte:'maison',operation:'ordre-ouvrir'}}>
            <OrderFields matches={matches} budget={treasury} depots={atlas.map(d=>({id:d.id,name:d.name,system:d.system,route:starts.has(d.id)}))}/>
            <p>Le trésor de la Maison réserve le prix total jusqu’à la vente, au retrait ou à la fin du cycle. Aucun transport inclus.</p>
            <Btn>Réserver les crédits et publier</Btn>
          </Form>
        </details>:<p>Le trésor ne dispose plus de crédits libres pour publier un ordre.</p>)}
        {cycle.trading? <Requests orders={requests}/>:<p>Le carnet est fermé pour ce cycle.</p>}
        {book.some(o=>o.state!=='ouvert')&&<details className="record"><summary>Ordres clos de ma Maison · cycle {cycle.number}</summary>
          {book.filter(o=>o.state!=='ouvert').map(o=><p key={o.id}>{o.depot??'Dépôt non public'} · {title(o.resource)} · {o.quantity} u. · {o.price} C · {o.state}</p>)}
        </details>}
      </section>}
      {deals&&<PrivateDeals sites={sites} risk={!!cycle?.trading&&await freightRiskEnabled(db,cycle.number)} desk={deals} depots={atlas} starts={starts} cycle={cycle?.trading?cycle.number:undefined}/>}
      {cycle?.trading&&<section id="vendre" className="panel"><h2>Mettre en vente</h2>
        <p>Le lot est réservé jusqu’à la vente, au retrait ou à la clôture du cycle.</p>
        {stock.map(s=>{
          return <div key={s.key}><h3>{s.name}</h3>
            {s.positions.length?s.positions.map(p=><details className="record" key={p.fief+p.resource}>
              <summary>{p.name} · {title(p.resource)} · {p.available} {countText(p.available,'disponible','disponibles')}</summary>
              <Form action="comptoir" back={market} values={{id:randomUUID(),cycle:cycle.number,operation:'offrir',compte:s.key,fief:p.fief,matière:p.resource}}>
                <Sale max={Number(p.available)}/><Btn>Publier l’offre ferme</Btn>
              </Form></details>):<p>Aucune matière disponible à la vente dans un dépôt public.</p>}
          </div>
        })}
        {trade&&!rights.manage&&<a href={houseActsPath}>Préparer une offre collective à faire signer</a>}
        {!trade&&<p>La vente pour la Maison exige Négoce et les droits d’intendance.</p>}
        <a href="#offres">Revenir aux offres ↑</a>
      </section>}
      {rights.manage&&<p><a href={freight}>Consulter les convois de ma Maison</a></p>}
    </div>
    <EconomicNav active={market} treasury={Boolean(await cabinetScope(db,a))}/>
  </Page>
}
export async function EconomicOffice({ a, q }: { a: Actor; q: Search }) {
  const db = pool()
  if (!await allowed(db, a, 'régie') || !await economyTest(db)) notFound()
  const cycle = await latestCycle(db), step: CycleStep = cycle?.state === 'gelé' ? 'publier' : 'ouvrir'
  const n = step === 'publier' ? cycle!.number : (cycle?.number ?? 0) + 1
  const canSimulate = !cycle || cycle.state !== 'ouvert'
  let report: Awaited<ReturnType<typeof forecast>> | undefined, problem = ''
  if (canSimulate && q.simuler === 'oui') {
    try {      
report = await transaction(async tx => {
        if (!await allowed(tx, a, 'régie') || !await economyTest(tx)) notFound()
        return forecast(tx, n, step)
      })    
} catch (e) { if (e instanceof Refus) problem = e.message; else throw e }
  }
  const members = await rows(db, `SELECT p.account,p.sheet->>'nom' name,h.name house,h.id,
    EXISTS(SELECT FROM mandates m WHERE m.account=p.account AND role='intendance' AND scope=h.id) delegated
    FROM people p JOIN houses h ON h.id=p.house JOIN seats s ON s.account=p.account AND s.house=h.id
    WHERE p.state='actif' AND s.state='actif' ORDER BY h.name,name,p.id`)
  const prior = await rows(db, `SELECT number,state,starts,ends,result FROM eco_cycles ORDER BY number DESC LIMIT 10`)
  return <Page title="Régie économique" room={rooms.atlas} kicker="Campagne d’essai"><nav className="subnav"><a href="/regie">Retour à la régie</a><a href="/regie/economie-individuelle">Paramètres économiques</a><a href="/regie/guerres">Régie des guerres</a><a href="/regles/regles-iv">Livre de l’économie</a></nav>
    <p><a href="/regie/guerres#manoeuvres-fondatrices">Manœuvres fondatrices · dotations, Wargame et suivi des six duchés</a></p>
    <Panel title="Calendrier des cycles"><CycleLine cycle={cycle} />
      {canSimulate ? <a className="button" href={office + '?simuler=oui'}>Simuler {step === 'ouvrir' ? 'l’ouverture' : 'la clôture'} du cycle {n}</a> :
        <Form action="régie-économie" back={office} values={{ operation: 'geler', cycle: cycle!.number }}><p>Le gel met fin aux achats et aux offres du cycle. Vous pouvez le déclencher avant l’échéance.</p><Btn>Geler le cycle {cycle!.number}</Btn></Form>}
      {problem && <p role="alert" className="notice error">{problem}</p>}
      {report && <div className="article"><h3>Bilan à blanc · cycle {n}</h3>
        <p>{report.production.length} fief(s) examiné(s) · {report.aides.length} aide(s) d’accueil · {report.charges.length} charge(s) à la clôture · {report.projets.length} projet(s) · {report.convois.length} convoi(s) traité(s).</p>
        {'professions' in report && report.professions && <p>Activités professionnelles · {report.professions.commandes.length} commandes · {report.professions.études.length} études · {report.professions.œuvres.length} œuvres · {report.professions.recherches.length} recherches · {report.professions.analyses.length} lectures approfondies · {report.professions.communions.length} communions examinées.</p>}
        {'guerre' in report && report.guerre && <p>{report.guerre.terrain.battles.length} combat{report.guerre.terrain.battles.length>1 ? 's' : ''} · {report.guerre.entretien.filter(u=>u.payée).length} légions entretenues · {Object.keys(report.guerre.terrain.captures).length} {Object.keys(report.guerre.terrain.captures).length>1 ? 'prises terrestres' : 'prise terrestre'}.</p>}
        <ul className="eco-list">{report.totals.map(t => <li key={t.resource}><b>{title(t.resource)}</b><span>{t.created} créés · {t.consumed} consommés · {t.transferred} transférés depuis l’initialisation</span></li>)}</ul>
        <details className="record"><summary>Consulter les décisions calculées</summary>
          {report.production.map(p => <p key={p.monde}>{p.monde} · {'résultat' in p ? p.résultat :
            (p.gross - p.admin) + ' C nets · matières reçues ' + stockText(p.received) + ' · excédent ' + stockText(p.lost)}</p>)}
          {report.charges.map(c => <p key={c.fief}>{c.fief} · {c.payée ? 'Charge réglée' : 'Administration insuffisante'}</p>)}
          {report.projets.map(p => <p key={p.projet}>Projet {p.projet} · {p.résultat}</p>)}
          {report.convois.map(c => <p key={c.convoi}>Convoi {c.convoi} · {c.résultat}</p>)}
          {report.ouvrages.map(o => <p key={o.projet}>{o.ouvrage} disponible.</p>)}
        </details><Form action="régie-économie" back={office} values={{ operation: step, cycle: n, empreinte: report.hash }}>
          <Btn>{step === 'ouvrir' ? 'Ouvrir le cycle ' + n : 'Publier le bilan du cycle ' + n}</Btn></Form></div>}
    </Panel>
    <Panel title="Mandats d’intendance">{members.length ? <Form action="régie-économie" back={office} values={{ operation: 'mandat' }}>
      <Select name="personne" label="Membre et Maison" items={members.map(m => [m.account, m.name + ' · ' + m.house + (m.delegated ? ' · mandat actif' : '')])} required />
      <Select name="choix" label="Décision" items={[['accorder', 'Accorder le mandat'], ['retirer', 'Retirer le mandat']]} required />
      <label>Acte ou motif<input name="motif" required maxLength={500} /></label>
      <Btn>Enregistrer le mandat</Btn></Form> : <Empty>Aucun membre actif.</Empty>}</Panel>
    {prior.length > 0 && <Panel title="Registre des cycles"><ul className="eco-list">{prior.map(c => <li key={c.number}><span>Cycle {c.number} · {c.state}<small>Ouvert le {date(c.starts)}</small></span></li>)}</ul></Panel>}
  </Page>
}

export async function Freight({ a }: { a: Actor }) {
  const db = pool()
  if (!await economyTest(db)) notFound()
  const member = await activeMember(db, a.id)
  if (!member) return <EmptyDesk />
  const home = member.house, rights = await authority(db, a, home), cycle = await latestCycle(db)
  const risk=cycle?.trading&&rights.manage&&await freightRiskEnabled(db,cycle.number)
  const shipments = rights.read ? await freightList(db, home) : []
  const worlds = rights.manage && cycle?.trading ? await localFreightDepots(db,home) : []
  const stock = rights.manage ? await holdings(db, houseAccount(home)) : []
  const starts = freightStarts(worlds)
  return <Page title="Les Convois" kicker={'Maison ' + member.name} room={await houseRoom(db, home)}>
    <EconomicNav active={freight} /><CycleLine cycle={cycle} />
    {rights.read ? <><Panel title="Carnet des transports">
      {shipments.length ? shipments.map(c => <article key={c.id} className="article">
        <h3>{c.start} → {c.finish}</h3><p>Cycle {c.cycle} · {c.state} · {c.protection!=null&&freightPlans[Number(c.protection)].name+' · Chargement initial · '}{stockText({ V: c.v, A: c.a, N: c.n })}</p>
        <p>{c.state === 'préparé' ? (c.premium?(1+c.premium)+' C':'Un crédit')+' sous séquestre. Départ prévu à la clôture.' : c.state === 'livré' ? (c.reason||'Remise complète au cycle ' + c.delivered + '.') : c.reason}</p>
        {rights.manage && cycle?.trading && c.state === 'préparé' && <Form action="convoi" back={freight} values={{ cycle: cycle.number, id: c.id, operation: 'retirer' }}><Btn quiet>Retirer le convoi</Btn></Form>}
      </article>) : <Empty>Aucun convoi de Maison inscrit.</Empty>}
    </Panel>
      {rights.manage && cycle?.trading && <Panel title="Affréter un convoi local">
        {risk&&<img src="/art/course/convoi.webp" alt="Interception d’un convoi marchand" style={{width:'100%',maxHeight:260,objectFit:'cover',borderRadius:10}}/>}
        <p>{risk?'Un':'Pour un crédit, un'} convoi transporte jusqu’à huit unités entre deux dépôts du même système. Il part à la clôture du cycle. Si le dépôt d’arrivée manque de place, toute la cargaison reste en transit.</p>
        {starts.length ? starts.map(w => <details className="record" key={w.id}><summary>Départ · {w.name} · système {w.system_name}</summary>
          <Form action="convoi" back={freight} values={{ cycle: cycle.number, id: randomUUID(), operation: 'préparer', origine: w.id }}>
            <Select label="Dépôt d’arrivée" name="destination" required items={worlds.filter(v => v.system_name === w.system_name && v.id !== w.id).map(v => [v.id, v.name])} />
            {materials.map(k => {              
const units = stock.find(r => r.fief === w.id && r.resource === k)?.available ?? 0
              return <label key={k}>{names[k]} · {units} disponibles<input type="number" defaultValue="0" required name={k.toLowerCase()} min="0" max={Math.min(8, units)} /></label>
            })}
            {risk&&<label>Protection · Risque pirate hors contrats corsaires<select name="protection" defaultValue="1">{freightPlans.map((plan,i)=>{
              const q=freightQuote(i,1,10)
              return <option key={i} value={i}>{plan.name} · {q.cost} C · risque {q.basisPoints/100} %</option>
            })}</select>Une attaque peut coûter la totalité d’un envoi d’une unité.</label>}
            <Btn>{risk?'Réserver le convoi':'Réserver le convoi pour 1 C'}</Btn>
          </Form></details>) : <Empty>Votre Maison doit détenir et contrôler deux fiefs dans le même système pour affréter ce transport.</Empty>}
      </Panel>}</> : <Panel><p>Votre Maison doit vous mandater pour suivre ses convois.</p></Panel>}
  </Page>
}
