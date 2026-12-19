import type { Reading } from '../lib/related-readings'

const pirate:Reading={group:'monde',label:'Les pirates, enfants de la route',href:'/bibliotheque/monde-1/p176'}
const routes:Reading={group:'monde',label:'Les routes des confins',href:'/bibliotheque/monde-5/p50'}
const captains:Reading={group:'monde',label:'Les figures des Confins',href:'/bibliotheque/confins'}
const risks:Reading={group:'regles',label:'Piraterie et lettres de course',href:'/regles/piraterie'}
const health:Reading={group:'monde',label:'Codex médical',href:'/bibliotheque/medecine'}
const physician:Reading={group:'monde',label:'Le médecin',href:'/bibliotheque/monde-7/p82'}
const sciences:Reading={group:'monde',label:'La Guilde des Sciences',href:'/bibliotheque/monde-1/p126'}
const volumes=[
  {book:captains,art:'/art/course/abordage.webp',chapter:pirate},
  {book:health,art:'/art/medecine/college.webp',chapter:physician}
]
export function Supplements(){
 return <ul className="world-volumes">{volumes.map(({book,art,chapter})=>
   <li key={book.href}>
     <a className="volume-thumbnail" href={book.href} aria-hidden="true" tabIndex={-1}><img src={art} alt="" className="editorial-image-thumb" loading="lazy"/></a>
     <div><a className="volume-title" href={book.href}>{book.label}</a>
       <a className="volume-passage" href={chapter.href}>{chapter.label} <span aria-hidden="true">↗</span></a>
     </div>
   </li>)}</ul>
}
export function ReturnReadings({medical=false}:{medical?:boolean}){
 return <nav className="actions" aria-label="Lectures liées">
   <a href="/bibliotheque/mondes">Les Livres du Monde</a>
   {(medical?[sciences,physician,{group:'monde',label:'Commerce et quarantaines',href:'/bibliotheque/monde-5/p147'}]:[pirate,routes,risks]).map(link=><a key={link.href} href={link.href}>{link.label}</a>)}
 </nav>
}
export const supplements:Record<string,Reading[]>={
 'monde-1/Les pirates, enfants de la route':[captains,routes,risks],
 'monde-1/IX. Les forces des confins':[captains],
 'monde-5/Les routes des confins':[pirate,captains,risks],
 'monde-5/Le commerce et les droits de passage':[risks,health],
 'monde-7/Les Passeurs':[routes],
 'monde-7/Les Explorateurs':[routes],
 'monde-1/La Guilde des Sciences':[physician,health],
 'monde-7/IV. La Guilde des Sciences':[health],
 'monde-7/Le médecin':[sciences,health,{group:'monde',label:'Pharmacopée',href:health.href+'#officine'}],
 'monde-1/Le trône, les chambres et la Grande Charte':[
   {group:'monde',label:'L’élection du souverain',href:'/bibliotheque/monde-6/p75'},
   {group:'monde',label:'La Cour des Sceaux',href:'/bibliotheque/monde-6/p162'}],
 'monde-6/Article 26 — De la Chambre des Guildes':[
   {group:'monde',label:'Les Passeurs',href:'/bibliotheque/monde-7/p149'},
   {group:'monde',label:'Les Explorateurs',href:'/bibliotheque/monde-7/p159'}]
}
