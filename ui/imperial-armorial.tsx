import {InstitutionArmorial} from './institution-arms'
import {BookMediaFrame} from './book-media'
import { extraArt } from '../lib/editorial-art'
import { catalogue, type Book } from '../lib/catalogue'
import { armsRegister } from '../lib/figures'
import { defaultArms, studioArms } from '../lib/armorial'
import { drawingsFor } from '../lib/armorial-server'
import { Armorial } from './armorial'
import { BookNavigation, LibraryShelf } from './library-navigation'
import { Emblem, LinkBtn, Page } from './shared'

const art = '/art/heraldique/'
const imperialDescription =
  'Sur fond d’azur, une étoile d’or à huit branches entre deux rameaux de laurier d’or.'

export function ImperialArms({ inRegister = false }: { inRegister?: boolean }) {
  return (
    <figure className="imperial-arms">
      <a href={inRegister ? art + 'imperium.webp' : armsRegister + '#imperium'}>
        <img
          src={art + 'ecu-imperial.webp'}
          alt="Blason de l’Imperium d’Outreciel"
          width="525"
          height="616"
        />
      </a>
      <figcaption>
        <strong>Les armes de l’Imperium</strong>
        <p>{imperialDescription}</p>
        <a href={inRegister ? art + 'imperium.webp' : armsRegister}>
          {inRegister ? 'Voir la planche impériale' : 'Ouvrir l’armorial illustré'}
        </a>
      </figcaption>
    </figure>
  )
}

export function DucalPlate() {
  return (
    <BookMediaFrame kind="plate" className="heraldic-plate" href={armsRegister + '#maisons-ducales'}
      label="Ouvrir l’armorial des six Maisons ducales" action="Voir dans l’Armorial"
      caption="Les six bannières ducales." width={1448}>
      <img src={art + 'armorial-ducal.webp'}
        alt="Les six écus des Maisons ducales, réunis sur une planche"
        width={1448} height={1086} loading="lazy" decoding="async" />
    </BookMediaFrame>
  )
}

export function ImperialArmorial({ books, atelier }: { books: Book[]; atelier: boolean }) {
  if (atelier) {
    const arms = studioArms({ ...defaultArms, charge: 'Cerf couronné', field: 'Azur' })
    return (
      <Page title="L’atelier du blason" kicker="Héraldique de l’Imperium">
        <nav className="reader-crumb">
          <a href={armsRegister}>← Revenir à l’armorial</a>
        </nav>
        <Armorial initial={arms} initialDrawings={drawingsFor(arms)} />
      </Page>
    )
  }
  return (
    <Page
      title="L’Armorial de l’Imperium"
      cover={extraArt.armorial}
      kicker="Grande Bibliothèque impériale"
      intro="Avant même que le héraut annonce une délégation, sa bannière vous dit quelle Maison ou quelle institution s’avance."
    >
      <LibraryShelf
        bookNavigation={<BookNavigation books={books} />}
        entries={[
          { href: '#imperium', label: 'Les armes de l’Imperium' },
          { href: '#maisons-ducales', label: 'Les six Maisons ducales' },
          { href: '#institutions', label: 'Les armes des institutions' },
          { href: '#figures', label: 'Les figures de l’héritage ducal' },
          { href: armsRegister + '/atelier', label: 'L’atelier du blason' },
        ]}
      >
        <section id="imperium" aria-label="Les armes de l’Imperium">
          <ImperialArms inRegister />
        </section>
        <section id="maisons-ducales" className="heraldic-section">
          <h2>Les six Maisons ducales</h2>
          <div className="ducal-gallery">
            {['aelys', 'kryos', 'ordan', 'sereim', 'valdrenn', 'varkhan'].map((id) => {
              const house = catalogue.houses.find((h) => h.id === id)!
              return (
                <a key={id} href={'/maisons/' + id}>
                  <Emblem id={id} name={house.name} />
                  <strong>{house.name}</strong>
                  <span>{house.emblem}</span>
                </a>
              )
            })}
          </div>
          <a href={art + 'armorial-ducal.webp'}>Voir la planche des six écus</a>
        </section>
        <InstitutionArmorial/>
        <section id="figures" className="heraldic-section">
          <h2>Les figures de l’héritage ducal</h2>
          <p>
            Le cerf et la couronne de Valdrenn peuvent se porter séparément. Comme les clefs de
            Sereïm ou la roue de Kryos, ces figures peuvent prendre les couleurs de votre Maison et
            se combiner sur un même écu.
          </p>
          <LinkBtn href={armsRegister + '/atelier'}>Essayer les figures dans l’atelier</LinkBtn>
          <figure className="heraldic-plate">
            <a href={art + 'figures-ducales.webp'}>
              <img
                src={art + 'figures-ducales.webp'}
                alt="Les treize figures ducales, du cerf passant à l’étoile des horizons"
                width="1448"
                height="1086"
                loading="lazy"
              />
            </a>
            <figcaption>
              <a href={art + 'figures-ducales.webp'}>Voir les treize figures en grand</a>
            </figcaption>
          </figure>
        </section>
      </LibraryShelf>
    </Page>
  )
}
