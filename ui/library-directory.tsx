import { armsRegister } from '../lib/figures'

const shelves = [
  { title: 'Livres du Monde', href: '/bibliotheque/mondes', description: 'Les neuf ouvrages de Solance sur l’histoire, les peuples et les coutumes.',
    links: [['Histoire de l’Imperium', '/bibliotheque/monde-1'], ['Livre des Maisons', '/bibliotheque/monde-2'], ['Livre des Guildes', '/bibliotheque/monde-7']] },
  { title: 'Guides des règles', href: '/regles', description: 'Les sept guides pour créer un personnage et prendre part au jeu.',
    links: [['Premiers pas', '/regles/regles-i/p4'], ['Métiers et compétences', '/regles/metiers'], ['Index des règles', '/regles/numeros'], ['Lexique', '/regles/lexique']] },
  { title: 'Registres de l’Imperium', description: 'Retrouver une personne, reconnaître un blason ou situer un monde.',
    links: [['Lignages de l’Imperium', '/bibliotheque/lignages'], ['Armorial illustré', armsRegister], ['Atlas interactif', '/atlas']] },
  { title: 'Écrits de la communauté', description: 'Lire les textes déposés aux archives ou proposer une œuvre.',
    links: [['Chroniques et articles', '/bibliotheque/articles'], ['Complaintes', '/bibliotheque/complaintes'], ['Contribuer', '/bibliotheque/contribuer']] },
] as const

export function LibraryDirectory() {
  return (
    <div className="library-collections shelf-directory">
      {shelves.map((shelf) => (
        <section className="panel library-section" key={shelf.title}>
          <h2>{'href' in shelf ? <a href={shelf.href}>{shelf.title}</a> : shelf.title}</h2>
          <p>{shelf.description}</p>
          <ul>
            {shelf.links.map(([label, href]) => <li key={href}><a href={href}>{label}</a></li>)}
          </ul>
        </section>
      ))}
    </div>
  )
}
