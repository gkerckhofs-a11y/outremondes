import type { CSSProperties } from 'react'
import { pool, type Actor } from '../lib/db'
import { member } from '../lib/politics'
import { imperialRecipe } from '../lib/imperial-appointments'
import { publicImperialDignities } from '../lib/imperial-regie'
import { souffleEnabled } from '../lib/souffle-offices'
import { HonourRegister } from './honours'
import { Page, Panel } from './shared'

const fresco = (name:string) => '/art/fresques/'+name+'-lecture.webp'
const charter = '/bibliotheque/monde-6/p'
const guild = 'Guildes autonomes'
const power = 'Pouvoir impérial'
const justice = 'Justice impériale'
const faith = 'Autorités spirituelles'
const college = 'Institutions spécialisées'
type Entry = {name:string; group:string; art:string; text:string; links:[string,string][]}
export const institutions = {
  'college-electoral': {
    name:'Collège électoral', group:power, art:fresco('conseil-de-succession'),
    text:'À la vacance du trône, le Chancelier convoque les Comtes électeurs. Chacun dispose d’une voix pour élire l’un des leurs au scrutin secret, quel que soit le nombre de ses fiefs.',
    links:[['Élection et convocation · art. 15 à 17',charter+75],['La Couronne','/institutions/couronne']]
  },
  garde: {
    name:'Garde impériale', group:power, art:fresco('defile-imperial'),
    text:'Lorsqu’une légion de la réserve impériale assure une escorte, son autorisation désigne la loi publiée, le commandant et la mission. Le Maréchal impérial peut rappeler l’escorte.',
    links:[['La Garde et les institutions','/bibliotheque/monde-1/p137'],['Les offices impériaux · art. 38',charter+124]]
  },
  honneurs: {
    name:'Grande Chancellerie des Honneurs', group:power, art:fresco('remise-d-une-distinction'),
    text:'Un sauvetage en pleine épidémie, une traversée périlleuse, une découverte aux Confins… La Chancellerie reçoit les propositions de distinction. Les décrets signés rejoignent le Livre d’Or.',
    links:[['Les honneurs à la cour','/bibliotheque/monde-9/p30'],['Feuilleter le Livre d’Or','#livre-or'],['Voir les distinctions','#insignes']]
  },
  'cour-des-sceaux': {
    name:'Cour des Sceaux', group:justice, art:fresco('grande-charte-des-sceaux'),
    text:'Les deux Chambres établissent ensemble le collège des juges. La Cour tranche les différends qui touchent à la Grande Charte, aux lois communes, aux titres impériaux et aux engagements entre autorités.',
    links:[['Compétences de la Cour · art. 56',charter+162],['Formule de requête',charter+241],['Lois promulguées','/institutions#lois']]
  },
  passeurs: {
    name:'Guilde des Passeurs', group:guild, art:fresco('premiere-traversee'),
    text:'Deux anneaux reliés par un trait signalent les Passeurs. Tenus à la neutralité envers les Maisons, ils assurent les traversées entre les systèmes grâce à la Nacre noire.',
    links:[['Le pacte des Passeurs','/bibliotheque/monde-7/p149'],['Les figures des Confins','/bibliotheque/confins'],['Préparer un voyage','/jeu/voyages']]
  },
  explorateurs: {
    name:'Guilde des Explorateurs', group:guild, art:fresco('cartes-du-ciel'),
    text:'Une étoile au-dessus d’une ligne ouverte distingue les Explorateurs. Ils parcourent les Confins, consignent leurs découvertes et soumettent leurs relevés à la Guilde.',
    links:[['Le Livre des Guildes','/bibliotheque/monde-7/p159'],['Explorer les mondes','/jeu/exploration'],['Consulter l’Atlas','/atlas']]
  },
  medecine: {
    name:'Collège impérial de médecine', group:college, art:'/art/medecine/college.webp',
    text:'Sous l’égide de la Guilde des Sciences, les médecins des Maisons confrontent leurs observations, étudient les affections des mondes et préparent les remèdes. Le serment du Collège les engage à garder le secret des confidences.',
    links:[['Le médecin dans le Livre des Guildes','/bibliotheque/monde-7/p82'],['Consulter le Codex médical','/bibliotheque/medecine'],['Pharmacopée','/bibliotheque/medecine#officine'],['Guilde des Sciences','/institutions/sciences'],['Santé et soins','/jeu/sante']]
  },
  'trois-voix': {
    name:'Conseil des Trois Voix', group:faith, art:fresco('paix-des-trois-voix'),
    text:'Le Conseil réunit les trois traditions du Souffle pour délibérer des questions qui les engagent ensemble. Le Livre du Souffle présente chacune de leurs voies.',
    links:[['La Paix des Trois Voix','/bibliotheque/monde-3/p130'],['Naëra et la Première Parole','/bibliotheque/monde-3/p19'],['Éren et la Voie intérieure','/bibliotheque/monde-3/p52'],['Ilyr et l’Ascension','/bibliotheque/monde-3/p85']]
  }
} satisfies Record<string,Entry>

export function InstitutionDirectory({autonomous=false}:{autonomous?:boolean}) {
  return (autonomous?[guild]:[power,justice,college,faith]).map(group=>
    <section className="society-directory" key={group}>
      <h2>{group}</h2>
      {group===guild && <p>Ces deux guildes reconnues ne disposent pas de siège automatique à la Chambre des Guildes.</p>}
      {group===justice && <nav className="actions"><a href="/bibliotheque/monde-6">Grande Charte des Sceaux</a><a href="#lois">Lois promulguées</a></nav>}
      <div className="salon-cards">
        {Object.entries(institutions).filter(([,entry])=>entry.group===group).map(([id,e])=>
          <a key={id} href={'/institutions/'+id} className="salon-card"
            style={{'--cloth':'#172c46','--trim':'#d9b677',overflowWrap:'anywhere'} as CSSProperties}>
            <img src={e.art} alt="" loading="lazy"/><strong>{e.name}</strong><span aria-hidden="true">→</span>
          </a>)}
      </div>
    </section>)
}

export async function Institution({id,a}:{id:keyof typeof institutions;a:Actor|null}) {
  const entry:Entry=institutions[id]
  const active=a && await member(pool(),a.id)
  const judges=active && id==='cour-des-sceaux' && await imperialRecipe(pool())
    ? (await publicImperialDignities(pool())).filter(d=>['grand-juge','juge','juge-suppleant'].includes(d.kind)) : []
  return <Page title={entry.name} kicker={entry.group} room={{field:'#172c46',trim:'#d9b677',art:entry.art}}>
    <nav className="reader-crumb"><a href={'/institutions'+(entry.group===guild?'#guildes':'')}>← Institutions impériales</a></nav>
    <Panel title="Attributions">
      <p>{entry.text}</p>
      {entry.group===guild && <p>Guilde autonome reconnue, sans siège automatique à la Chambre des Guildes.</p>}
      <div className="listing">
        {entry.links.map(([label,url])=><a key={url} href={url}>{label}<span aria-hidden="true">→</span></a>)}
        {active && (id==='garde'||id==='college-electoral') && <a href="/institutions/gouvernement">Gouvernement impérial</a>}
        {active && id==='trois-voix' && await souffleEnabled(pool()) && <a href="/jeu/professions?vue=souffle">Institutions du Souffle</a>}
        {active && <a href="/jeu/correspondances?onglet=rediger">Écrire une missive à un personnage</a>}
      </div>
    </Panel>
    {!!judges.length && <Panel title="Juges en fonction"><ul>{judges.map(j=><li key={j.id}>{j.label} · {j.name}</li>)}</ul></Panel>}
    {id==='honneurs' && <HonourRegister active={!!active}/>}
  </Page>
}
