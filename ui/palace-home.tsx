import {HouseBoard} from './house-board'
import type { CSSProperties } from 'react'
import { one, rows, pool, type Actor } from '../lib/db'
import { economyTest, latestCycle } from '../lib/economy-ledger'
import { member } from '../lib/politics'
import { houseRoom } from '../lib/court'
import { launchEnabled } from '../lib/feudal-v54'
import { administrationHref, palaceTabs,palaceDescriptions,palaceHref,councilHref } from '../lib/palace-routes'
import { rankLabel } from '../lib/identity'
import { Page,Panel,Empty,Emblem, type R } from './shared'
import { HouseCareerPanel } from './career-workbench'

const when=(d:Date)=>new Intl.DateTimeFormat('fr-BE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Brussels'}).format(d)
const symbols:Record<string,string>={intendance:'◈',conseil:'✦',guerre:'⚔',lignage:'♜',compagnons:'✧',domaines:'◎',vassalite:'⚜',archives:'▤'}
export async function PalaceHome({a,h,m}:{a:Actor;h:R;m:NonNullable<Awaited<ReturnType<typeof member>>>}){
 const db=pool(),pilot=await economyTest(db)
 const [room,home,leader,rank,cycle,members,polls,cases]=await Promise.all([
  houseRoom(db,h.id),one(db,'SELECT name FROM fiefs WHERE ancestral=$1',[h.id]),
  one(db,`SELECT p.sheet->>'nom' name FROM titles t JOIN people p ON p.id=t.person WHERE t.house=$1 AND t.ended_at IS NULL AND (p.published OR p.house=$1)`,[h.id]),
  launchEnabled(db).then(enabled=>enabled?one(db,'SELECT rank FROM house_ranks_v54 WHERE id=$1',[h.id]):undefined),
  pilot?latestCycle(db):undefined,
  one(db,`SELECT count(DISTINCT p.id)::int n FROM people p JOIN seats s ON s.account=p.account AND s.house=p.house AND s.state='actif' WHERE p.house=$1 AND p.state='actif'`,[h.id]),
  rows(db,`SELECT p.id,p.document,p.closes_at,t.title,v.ballot,
     EXISTS(SELECT 1 FROM aura_ballots b WHERE b.poll=p.id AND b.person=$3) AS aura_voted
     FROM political_polls p JOIN political_texts t ON t.id=p.document JOIN political_voters v ON v.poll=p.id AND v.account=$2
     WHERE p.constituency=$1 AND p.result IS NULL AND p.closes_at>now() AND t.kind IN ('alliance','serment')
     AND t.state IN ('vote','débat') AND $1 IN(t.first_house,t.second_house)
     AND (t.kind<>'serment' OR t.sponsor_house=$1 OR t.dispatched_at IS NOT NULL)
     ORDER BY p.closes_at,p.id LIMIT 20`,[h.id,a.id,m.person]),
  rows(db,`SELECT t.id,t.title,t.kind,t.state,t.version FROM political_texts t WHERE t.kind IN ('alliance','serment') AND $1 IN(t.first_house,t.second_house)
    AND (t.kind<>'serment' OR t.sponsor_house=$1 OR t.dispatched_at IS NOT NULL)
    AND t.state IN ('débat','vote','ratifié') ORDER BY t.created_at DESC LIMIT 10`,[h.id])
 ])
 const rankName=rank?.rank&&['LORD','BARON','COMTE','COMTE_ELECTEUR','DUC'].includes(rank.rank)?rankLabel(rank.rank):undefined
 return <Page title="Accueil du palais" kicker={'Maison '+h.name} intro="Sous une même bannière, chacun contribue à la destinée de sa Maison.">
  <section className="palace-hero" style={{'--palace-field':room?.field??'#25394c','--palace-trim':room?.trim??'#bd9b64'} as CSSProperties}><div className="palace-hero-art">{room?.art&&<img src={room.art} alt="" decoding="async"/>}</div>
    <div className="palace-hero-identity"><Emblem id={h.id} name={h.name} image={h.image} large/><div><small>VOTRE MAISON</small><h2>{h.name}</h2>{h.motto&&<p>« {h.motto} »</p>}</div></div>
    <dl className="palace-hero-facts"><div><dt>Rang reconnu</dt><dd>{rankName??(h.state==='historique'?'Maison ducale':'Rang non renseigné')}</dd></div><div><dt>Titulaire</dt><dd>{leader?.name??'Non renseigné'}</dd></div><div><dt>Fief ancestral</dt><dd>{home?.name??'En attente d’investiture'}</dd></div><div><dt>Membres actifs</dt><dd>{members?.n??0}</dd></div></dl>
  </section>
  {m.lord && h.state==='reconnu' && h.founder===a.id && <section id="guide-baron">
    <Panel title="Baron, Baronne · Vos premiers pas">
      <p>Votre Maison porte désormais votre sceau. Pour votre premier Conseil, donnez à chacun une raison de prendre part à son histoire.</p>
      <ol>
        <li><a href={administrationHref('recrutement')}>Accueillez vos compagnons.</a> Vérifiez si les candidatures sont ouvertes et répondez aux demandes en attente.</li>
        <li><a href={administrationHref('mandats')}>Partagez les responsabilités.</a> Demandez qui souhaite recruter, tenir les comptes ou représenter la Maison. Confiez à chacun le mandat convenu.</li>
        <li><a href={palaceHref('intendance')}>Examinez votre trésor.</a> Avant de promettre une dépense, vérifiez vos ressources et les engagements du cycle.</li>
        <li><a href={palaceHref('vassalite')}>Relisez votre hommage.</a> Prenez contact avec votre suzerain et convenez de ce que vos deux Maisons feront ensemble.</li>
        <li><a href={councilHref('salle')}>Réunissez votre Conseil.</a> Choisissez un premier projet, par exemple une expédition. Qui la mènera et quand vous retrouverez-vous pour en parler ?</li>
      </ol>
      <p>Ces pistes sont libres. Vous pouvez exercer les mandats de votre Maison sans vous les attribuer un à un.</p>
    </Panel>
  </section>}
  <div className="palace-dashboard-grid">
    <Panel title="Mes affaires en cours">
      <p>{cycle?<>Cycle {cycle.number} · {cycle.state}{cycle.trading?' · Clôture '+when(cycle.ends):''}</>:'Aucun cycle économique ouvert.'}</p>
      <h3>Mes scrutins ouverts</h3>{polls.length?<ul className="palace-task-list">{polls.map(p=><li key={p.id}><a href={'/jeu/politique?vue=conseil&salon=scrutins&dossier='+p.document}>{p.title}</a><small>{p.ballot||p.aura_voted?'Participation enregistrée':'À examiner'} · clôture {when(p.closes_at)}</small></li>)}</ul>:<Empty>Aucun scrutin ouvert à votre personnage.</Empty>}
      <a href={councilHref('scrutins')}>Consulter les scrutins →</a>
    </Panel>
    <Panel title="La vie de la Maison"><h3>Dossiers du Conseil</h3>{cases.length?<ul className="palace-task-list">{cases.map(d=><li key={d.id}><a href={'/jeu/politique?vue=conseil&salon=ordre&dossier='+d.id}>{d.title}</a><small>{d.state} · version {d.version}</small></li>)}</ul>:<Empty>Aucun dossier actif au registre.</Empty>}<a href={councilHref('ordre')}>Ouvrir l’ordre du jour →</a></Panel>
  </div>
  <section className="palace-rooms-index"><h2>Les espaces du palais</h2><div className="palace-room-grid">{palaceTabs.map(([id,label])=><a key={id} href={palaceHref(id)}><span className="palace-room-symbol" aria-hidden="true">{symbols[id]}</span><div><strong>{label}</strong><p>{palaceDescriptions[id]}</p></div><span aria-hidden="true">→</span></a>)}</div></section>
  <HouseBoard a={a} home={h.id}/>
  <HouseCareerPanel a={a}/>
 </Page>
}
