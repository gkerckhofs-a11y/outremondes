import type { CSSProperties } from 'react'
import { pool, type Actor } from '../lib/db'
import { member } from '../lib/politics'
import { InstitutionLife } from './institution-life'
import { institutionArt } from '../lib/institution-art'
import { souffleEnabled } from '../lib/souffle-offices'
import { HonourRegister } from './honours'
import { Page, Panel } from './shared'

const charter = '/bibliotheque/monde-6/p'
const guild = 'Guildes autonomes'
const power = 'Pouvoir impérial'
const justice = 'Justice impériale'
const faith = 'Autorités spirituelles'
const college = 'Institutions spécialisées'
type Entry = {name:string; group:string; art:string; text:string; links:[string,string][]}
export const institutions = {
  lords:{name:'Chambre des Lords',group:'Chambres impériales',art:institutionArt('lords'),
    text:'Les représentants des grandes Maisons délibèrent des lois impériales. Leur accord et celui de la Chambre des Guildes sont nécessaires à leur adoption.',
    links:[['Composition de la Chambre · art. 24','/bibliotheque/monde-6/p95'],['Sièges reconnus','/institutions#chambres'],['Délibérations','/jeu/politique?vue=lois&chambre=lords']]},
  'chambre-guildes':{name:'Chambre des Guildes',group:'Chambres impériales',art:institutionArt('chambre-guildes'),
    text:'Le Commerce, les Sciences et les Arts y représentent les intérêts de leurs corporations. Les Passeurs et les Explorateurs conservent leur autonomie.',
    links:[['La représentation des guildes · art. 26','/bibliotheque/monde-6/p99'],['Sièges reconnus','/institutions#chambres'],['Délibérations','/jeu/politique?vue=lois&chambre=guildes']]},
  naera:{name:'Première Parole de Naëra',group:faith,art:institutionArt('naera'),text:'Les fidèles de Naëra se réunissent autour de la Première Parole. Desservants, évêques et cardinaux y exercent leurs charges.',
    links:[['Le Livre du Souffle','/bibliotheque/monde-3/p19'],['Conseil des Trois Voix','/institutions/trois-voix']]},
  eren:{name:'Voie intérieure d’Éren',group:faith,art:institutionArt('eren'),text:'Les guides de la Voie intérieure accompagnent les fidèles d’Éren. Les délégués portent la voix de leur tradition au Conseil.',
    links:[['Le Livre du Souffle','/bibliotheque/monde-3/p52'],['Conseil des Trois Voix','/institutions/trois-voix']]},
  ilyr:{name:'Ascension d’Ilyr',group:faith,art:institutionArt('ilyr'),text:'Les maîtres du seuil accompagnent les fidèles d’Ilyr dans l’Ascension. Leurs délégués siègent au Conseil aux côtés des autres traditions.',
    links:[['Le Livre du Souffle','/bibliotheque/monde-3/p85'],['Conseil des Trois Voix','/institutions/trois-voix']]},
  'college-electoral': {
    name:'Collège électoral', group:power, art:institutionArt('college-electoral'),
    text:'À la vacance du trône, le Chancelier convoque les Comtes électeurs. Chacun dispose d’une voix pour élire l’un des leurs au scrutin secret, quel que soit le nombre de ses fiefs.',
    links:[['Élection et convocation · art. 15 à 17',charter+75],['La Couronne','/institutions/couronne']]
  },
  garde: {
    name:'Garde impériale', group:power, art:institutionArt('garde'),
    text:'Lorsqu’une légion de la réserve impériale assure une escorte, son autorisation désigne la loi publiée, le commandant et la mission. Le Maréchal impérial peut rappeler l’escorte.',
    links:[['La Garde et les institutions','/bibliotheque/monde-1/p137'],['Les offices impériaux · art. 38',charter+124]]
  },
  honneurs: {
    name:'Grande Chancellerie des Honneurs', group:power, art:institutionArt('honneurs'),
    text:'Un sauvetage en pleine épidémie, une traversée périlleuse, une découverte aux Confins… La Chancellerie reçoit les propositions de distinction. Les décrets signés rejoignent le Livre d’Or.',
    links:[['Les honneurs à la cour','/bibliotheque/monde-9/p30'],['Feuilleter le Livre d’Or','#livre-or'],['Voir les distinctions','#insignes']]
  },
  'cour-des-sceaux': {
    name:'Cour des Sceaux', group:justice, art:institutionArt('cour-des-sceaux'),
    text:'Les deux Chambres établissent ensemble le collège des juges. La Cour tranche les différends qui touchent à la Grande Charte, aux lois communes, aux titres impériaux et aux engagements entre autorités.',
    links:[['Compétences de la Cour · art. 56',charter+162],['Formule de requête',charter+241],['Lois promulguées','/institutions#lois']]
  },
  passeurs: {
    name:'Guilde des Passeurs', group:guild, art:institutionArt('passeurs'),
    text:'Deux anneaux reliés par un trait signalent les Passeurs. Tenus à la neutralité envers les Maisons, ils assurent les traversées entre les systèmes grâce à la Nacre noire.',
    links:[['Le pacte des Passeurs','/bibliotheque/monde-7/p149'],['Les figures des Confins','/bibliotheque/confins'],['Préparer un voyage','/jeu/voyages']]
  },
  explorateurs: {
    name:'Guilde des Explorateurs', group:guild, art:institutionArt('explorateurs'),
    text:'Une étoile au-dessus d’une ligne ouverte distingue les Explorateurs. Ils parcourent les Confins, consignent leurs découvertes et soumettent leurs relevés à la Guilde.',
    links:[['Le Livre des Guildes','/bibliotheque/monde-7/p159'],['Explorer les mondes','/jeu/exploration'],['Consulter l’Atlas','/atlas']]
  },
  medecine: {
    name:'Collège impérial de médecine', group:college, art:institutionArt('medecine'),
    text:'Sous l’égide de la Guilde des Sciences, les médecins des Maisons confrontent leurs observations, étudient les affections des mondes et préparent les remèdes. Le serment du Collège les engage à garder le secret des confidences.',
    links:[['Le médecin dans le Livre des Guildes','/bibliotheque/monde-7/p82'],['Consulter le Codex médical','/bibliotheque/medecine'],['Pharmacopée','/bibliotheque/medecine#officine'],['Guilde des Sciences','/institutions/sciences'],['Santé et soins','/jeu/sante']]
  },
  'trois-voix': {
    name:'Conseil des Trois Voix', group:faith, art:institutionArt('trois-voix'),
    text:'Le Conseil réunit les trois traditions du Souffle pour délibérer des questions qui les engagent ensemble. Le Livre du Souffle présente chacune de leurs voies.',
    links:[['La Paix des Trois Voix','/bibliotheque/monde-3/p130'],['Naëra et la Première Parole','/bibliotheque/monde-3/p19'],['Éren et la Voie intérieure','/bibliotheque/monde-3/p52'],['Ilyr et l’Ascension','/bibliotheque/monde-3/p85']]
  }
} satisfies Record<string,Entry>

export function InstitutionDirectory({autonomous=false}:{autonomous?:boolean}) {
  return (autonomous?[guild]:[power,'Chambres impériales',justice,college,faith]).map(group=>
    <section className="society-directory" key={group}>
      <h2>{group}</h2>
      {group===guild && <p>Ces deux guildes reconnues ne disposent pas de siège automatique à la Chambre des Guildes.</p>}
      {group===justice && <nav className="actions"><a href="/bibliotheque/monde-6">Grande Charte des Sceaux</a><a href="#lois">Lois promulguées</a></nav>}
      <div className="salon-cards">
        {group===power&&[['couronne','La Couronne'],['gouvernement','Gouvernement impérial']].map(([id,name])=>
          <a key={id} href={'/institutions/'+id} className="salon-card" style={{'--cloth':'#172c46','--trim':'#d9b677',overflowWrap:'anywhere'} as CSSProperties}>
            <img src={institutionArt(id)} alt="" loading="lazy"/><strong>{name}</strong><span aria-hidden="true">→</span>
          </a>)}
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
  return <Page title={entry.name} kicker={entry.group} room={{field:'#172c46',trim:'#d9b677',art:entry.art}}>
    <nav className="reader-crumb"><a href={'/institutions'+(entry.group===guild?'#guildes':'')}>← Institutions impériales</a></nav>
    {active&&<nav className="actions" aria-label="Bureau de l’institution"><a href="#rejoindre">Écrire ou rejoindre</a><a href="#effectifs">Membres</a><a href="#archives">Archives</a></nav>}
    <Panel title="Attributions">
      <p>{entry.text}</p>
      {entry.group===guild && <p>Guilde autonome reconnue, sans siège automatique à la Chambre des Guildes.</p>}
      <div className="listing">
        {entry.links.map(([label,url])=><a key={url} href={url}>{label}<span aria-hidden="true">→</span></a>)}
        {active && (id==='garde'||id==='college-electoral') && <a href="/institutions/gouvernement">Gouvernement impérial</a>}
        {active && id==='trois-voix' && await souffleEnabled(pool()) && <a href="/jeu/professions?vue=souffle">Institutions du Souffle</a>}

      </div>
    </Panel>
    <InstitutionLife id={id} a={a}/>
    {id==='honneurs' && <HonourRegister active={!!active}/>}
  </Page>
}
