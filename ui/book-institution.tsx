import {armsRegister} from '../lib/figures'
import {bodies,institutionPath} from '../lib/institution-life'
import {Crest,shieldFile} from './institution-arms'

/** One shared heraldic heading for the reader, rules and thematic supplements. */
export function BookInstitutionHeading({institution,anchor,heading,level=2,signedIn=false}:{
  institution:string;anchor?:string;heading:string;level?:2|3;signedIn?:boolean
}){
  const name=bodies[institution]
  const Heading=level===3?'h3':'h2'
  return <div className="book-institution-heading" data-institution={institution}>
    <a className="book-institution-crest" href={shieldFile(institution)} aria-label={'Agrandir le blason · '+name}>
      <Crest id={institution}/>
    </a>
    <div className="book-institution-copy">
      <Heading id={anchor}>{heading}</Heading>
      <div className="book-institution-links">
        <a href={institutionPath(institution)} aria-label={'Fiche institutionnelle · '+name+(signedIn?'':' (connexion requise)')}>{name}</a>
        <a href={armsRegister+'#ecu-'+institution} aria-label={'Voir le blason dans l’Armorial · '+name+(signedIn?'':' (connexion requise)')}>Armorial</a>
        {!signedIn&&<span className="book-institution-login">Connexion requise pour ces liens</span>}
      </div>
    </div>
  </div>
}
