import type {CSSProperties} from 'react'
import {armsRegister} from '../lib/figures'
import {bodies, institutionPath} from '../lib/institution-life'
import {institutionArt} from '../lib/institution-art'

export const institutionArmsPath = armsRegister+'#institutions'
export const shieldFile = (id:string,small=false) => '/art/heraldique/institutions/'+(small?'mini/':'')+id+'.webp'

export const armorialGroups = [
  ['Couronne et offices impériaux', ['couronne','gouvernement','college-electoral','garde','honneurs','cour-des-sceaux']],
  ['Chambres impériales', ['lords','chambre-guildes']],
  ['Guildes et Collège', ['commerce','sciences','arts','passeurs','explorateurs','medecine']],
  ['Ordres de chevalerie', ['reliquaire','veilleurs','aube','seuil']],
  ['Traditions du Souffle', ['trois-voix','naera','eren','ilyr']],
] as const

const charges:Record<typeof armorialGroups[number][1][number],string>={
  couronne:'Une couronne de velours et de perles, sommée de l’étoile impériale.',
  gouvernement:'Deux plumes d’or croisées derrière un parchemin lié.',
  'college-electoral':'Un bulletin d’ivoire glissé dans l’urne d’or.',
  garde:'Un casque au cimier écarlate sur deux sabres croisés.',
  honneurs:'Une décoration d’émail blanc suspendue à son ruban d’azur.',
  'cour-des-sceaux':'La balance et le glaive marqués du sceau de cire rouge.',
  lords:'Six lances à fanion d’or derrière une tour d’argent.',
  'chambre-guildes':'Dans trois anneaux entrelacés, la balance du Commerce, l’étoile des Sciences et la lyre des Arts.',
  commerce:'La balance aux plateaux d’ambre repose sur une clef de bronze.',
  sciences:'Une étoile d’argent à six rayons dans un cercle ouvert, sur fond graphite et vert pâle.',
  arts:'Une plume d’ivoire entrelacée avec une lyre d’or dans un cercle ouvert.',
  passeurs:'Deux anneaux d’argent reliés par un trait sur fond bleu nuit.',
  explorateurs:'Un compas de cartographe entre une étoile à quatre pointes et une ligne d’horizon ouverte.',
  medecine:'Un serpent d’argent enroulé autour d’un bâton d’or, sous l’étoile de la Guilde des Sciences.',
  reliquaire:'Une lame d’or traverse un cercle ouvert sur fond d’ivoire.',
  veilleurs:'Une étoile d’argent veille au-dessus d’une porte ouverte.',
  aube:'Le soleil de cuivre se lève derrière une lame inclinée.',
  seuil:'Une lame verticale aux reflets de nacre relie deux anneaux d’argent.',
  'trois-voix':'Trois lampes allumées, comme dans la chapelle des hauteurs d’Astréa.',
  naera:'La clef du grenier sur le Livre des Serments, entre deux épis de blé.',
  eren:'Un bâton de voyageur et sa lanterne au creux d’un croissant d’argent.',
  ilyr:'Quatre marches conduisent à l’arche surmontée d’une étoile.',
}

export function Crest({id}:{id:string}){
  return <img className="institution-crest" width={180} height={216} src={shieldFile(id,true)} alt="" loading="lazy" decoding="async"/>
}

export function CrestLink({id}:{id:string}){
  return <a className="crest-link" href={armsRegister+'#ecu-'+id}
    aria-label={'Voir le blason dans l’Armorial · '+bodies[id]} title="Voir le blason dans l’Armorial">
    <Crest id={id}/>
  </a>
}

export function InstitutionCard({id,field='#172c46',trim='#d9b677'}:{id:string;field?:string;trim?:string}){
  return <a href={institutionPath(id)} className="salon-card institution-card"
    style={{'--cloth':field,'--trim':trim} as CSSProperties}>
    <img src={institutionArt(id)} alt="" loading="lazy"/>
    <Crest id={id}/>
    <strong>{bodies[id]}</strong><span aria-hidden="true">→</span>
  </a>
}

export function InstitutionArmorial(){
  return <section id="institutions" className="heraldic-section institution-armorial">
    <h2>Les armes des institutions</h2>
    <p>Choisissez un écu pour l’examiner en grand. Le nom de l’institution ouvre sa fiche.</p>
    {armorialGroups.map(([group,ids])=><section key={group}>
      <h3>{group}</h3>
      <div className="crest-gallery">
        {ids.map(id=><article key={id} id={'ecu-'+id}>
          <a className="full-crest" href={shieldFile(id)} aria-label={'Agrandir le blason · '+bodies[id]}><Crest id={id}/></a>
          <h4><a href={institutionPath(id)}>{bodies[id]}</a></h4>
          <p>{charges[id]}</p>
        </article>)}
      </div>
    </section>)}
    <a href="/institutions">Retrouver toutes les institutions impériales</a>
  </section>
}
