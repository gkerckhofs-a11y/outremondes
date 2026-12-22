import { JobPortrait } from './job-portrait'
import { UniformologyGallery } from './editorial-art'
import { BookIllustration } from './book-illustrations'
import type { ReadingIndex } from '../lib/related-readings'
import { RelatedReadings } from './related-readings'
import { ReadingText } from './glossary'
import { makeReader } from '../lib/lecture'
import { extraArt, skillArtwork } from '../lib/editorial-art'
import { armsRegister } from '../lib/figures'
import { notFound, permanentRedirect } from 'next/navigation'
import { catalogue, skills, type Book } from '../lib/catalogue'
import { entryUrl, jobLinks, jobNotes, legacyProfessionIds, skillExample, skillLinks } from '../lib/profession-guide'
import jobPlay from '../data/jeu-metiers.json'
import { BookNavigation, LibraryShelf } from './library-navigation'
import { Page } from './shared'
import { PublicInvitation } from './public-invitation'

const jobScenes: Record<string, {
  rencontre: string
  qr?: string
  entreRencontres: string
  bibliotheque: string
}> = jobPlay

export function ProfessionGuide({
  group,
  slug,
  book,
  books,
  readings,
  visitor = false,
}: {
  visitor?: boolean
  books: Book[]
  readings: ReadingIndex
  group: 'metiers' | 'competences'
  slug?: string
  book: Book
}) {
  const legacy = group === 'metiers' && slug ? legacyProfessionIds.get(slug) : undefined
  if (legacy) permanentRedirect(entryUrl('metiers', legacy))
  const isJob = group === 'metiers',
    job = isJob && catalogue.jobs.find((j) => entryUrl(group, j.id).endsWith('/' + slug)),
    skill = !isJob && catalogue.skills.find((s) => entryUrl(group, s.id).endsWith('/' + slug))
  if (slug && !job && !skill) notFound()
  const links = isJob ? jobLinks : skillLinks
  const title = job
    ? job.name
    : skill
      ? skill.name
      : isJob
        ? 'Les métiers de l’Imperium'
        : 'Les compétences de l’Imperium'
  const reader = makeReader(),
    readingUrl = '/regles/' + group + (slug ? '/' + slug : '')
  const linked = (text: string, anchor: string) => (
    <ReadingText tokens={reader.read(text)} back={readingUrl + '#' + anchor} />
  )
  function skillCards(ids: string[], anchor: string) {
    return (
      <div className="skill-cards">
        {ids.map((id) => {
          const s = skills.get(id)!
          return (
            <section key={id}>
              <h3>
                <a href={entryUrl('competences', id)}>{s.name}</a>
              </h3>
              <p>{linked(s.description, anchor)}</p>
              <p>
                <strong>En jeu.</strong> {linked(skillExample[id], anchor)}
              </p>
            </section>
          )
        })}
      </div>
    )
  }
  const civilSkills = new Set(
    catalogue.jobs
      .flatMap((j) => [...j.initial, ...j.options])
      .map((id) => entryUrl('competences', id)),
  )
  const illustratedSkillLinks = skillLinks.map(l=>({...l,id:catalogue.skills.find(s=>entryUrl('competences',s.id)===l.href)?.id}))
  const skillSections = [
    { label: 'Les compétences civiles', links: illustratedSkillLinks.filter((l) => civilSkills.has(l.href)) },
    {
      label: 'Les aptitudes chevaleresques',
      links: illustratedSkillLinks.filter((l) => !civilSkills.has(l.href)),
    },
  ]
  const jobSections = [
    {
      label: 'Conseiller et représenter une Maison',
      ids: ['INTENDANT', 'DIPLOMATE', 'HERAUT', 'COURTISAN', 'GARDIEN_CEREMONIALS'],
    },
    {
      label: 'Produire, négocier et financer',
      ids: ['NEGOCIANT', 'BANQUIER_COURTIER', 'INGENIEUR_ARTISAN'],
    },
    {
      label: 'Explorer, enquêter et soigner',
      ids: [
        'NAVIGATEUR_PASSEUR',
        'EXPLORATEUR',
        'ECLAIREUR_COURTIER',
        'CHERCHEUR_ARCHIVISTE',
        'MEDECIN',
      ],
    },
    {
      label: 'Transmettre la culture et la foi',
      ids: ['MENESTREL_ARTISTE', 'CHRONIQUEUR', 'DESSERVANT'],
    },
    { label: 'Les métiers de la guerre', ids: ['OFFICIER', 'LEGIONNAIRE', 'GARDE'] },
    { label: 'Le Ballet des Lames', ids: ['DUELLISTE_COUR','LAME_LIBRE'] },
    { label: 'Servir un Ordre', ids: ['ECUYER'] },
  ].map((section) => ({
    label: section.label,
    links: section.ids.map((id) => ({
      id,
      href: entryUrl('metiers', id),
      label: id==='GARDE'?'Garde · spécialisation':catalogue.jobs.find((j) => j.id === id)!.name,
    })),
  }))
  const sections: { label: string; links: { href: string; label: string; id?: string }[] }[] =
    isJob ? jobSections : skillSections
  const play = job && jobScenes[job.id]
  const military = Boolean(job && ['LEGIONNAIRE','GARDE'].includes(job.id))
  return (
    <Page title={title} kicker="Livre III · Les Métiers et les Guildes" cover={!job&&!skill ? (isJob?extraArt.metiers:extraArt.competences) : undefined}>
      <nav className="reader-crumb">
        <a href="/regles/regles-iii">Livre III</a>
        <a href="/regles/metiers">Tous les métiers</a>
        <a href="/regles/competences">Toutes les compétences</a>
      </nav>
      <LibraryShelf
        title="Sommaire"
        sectionTitle={isJob ? 'Fiches métiers' : 'Fiches compétences'}
        bookNavigation={
          <BookNavigation
            books={books}
            current={book}
            readingPath={readingUrl}
            showSheets={false}
            publicReader={visitor}
          />
        }
        entries={links.map((e) => ({ ...e, current: e.href === '/regles/' + group + '/' + slug }))}
      >
        {job && (
          <article className="panel profession-sheet">
            <div className={military?undefined:'portrait-head'} id="role">
              <div>
                <p className="intro">{linked(jobNotes[job.id][1], 'role')}</p>
                <nav className="sheet-sections" aria-label="Dans cette fiche">
                  <a href="#depart">Compétences de départ</a>
                  <a href="#complement">Compléments au choix</a>
                  {military && <a href="#uniformologie">Planches d’uniformologie</a>}
                  {play && (
                    <>
                      <a href="#scene">En rencontre</a>
                      <a href="#entre-rencontres">Entre les rencontres</a>
                      <a href="#bibliotheque">Grande Bibliothèque</a>
                    </>
                  )}
                </nav>
              </div>
              {!military && <JobPortrait id={job.id} priority />}
            </div>
            <RelatedReadings
              links={readings.get(readingUrl)}
              title="Exercer ce métier dans l’Imperium"
            />
            {military&&<section><h2>De la légion à la Garde</h2>
              <p>Choisissez Légionnaire à la création. Dans votre livret militaire, demandez une affectation et faites reconnaître vos services. Au grade de Sergent, après trois missions reconnues, apprenez Protection et Protocole. Votre chef de Maison peut alors vous nommer. Le serment vous engage.</p>
              <p>La Garde impériale exige ensuite une nomination du souverain. Les Gardes déjà en activité conservent leur spécialisation. Les grades ne confèrent aucun droit de commandement.</p>
            </section>}
            {job.id==='GARDE'?<><h2 id="depart">Compétences de la Garde</h2>{skillCards(job.initial,'depart')}
              <h2 id="complement">Poursuivre votre formation</h2>{skillCards(job.options,'complement')}</>:<>
            <h2 id="depart">Vos trois compétences de départ</h2>
            <p>Votre personnage les reçoit dès sa création.</p>
            {skillCards(job.initial, 'depart')}
            <h2 id="complement">Votre quatrième compétence</h2>
            <p>Choisissez l’une des trois compétences suivantes pour compléter votre métier.</p>
            {skillCards(job.options, 'complement')}</>}
            {military && <UniformologyGallery job={job.id}/>}
            {play && (
              <>
                <section className="first-move" id="scene">
                  <h2>En rencontre</h2>
                  <p>{linked(play.rencontre, 'scene')}</p>
                  {play.qr && <p><strong>QR en rencontre.</strong> {linked(play.qr, 'scene')}</p>}
                  <BookIllustration passage={readingUrl} />
                  {job.id === 'CHERCHEUR_ARCHIVISTE' && <JobPortrait id="observer-le-ciel" />}
                  {job.id === 'NAVIGATEUR_PASSEUR' && <JobPortrait id="sur-les-quais" />}
                </section>
                <section id="entre-rencontres">
                  <h2>Entre les rencontres</h2>
                  <p>{linked(play.entreRencontres, 'entre-rencontres')}</p>
                </section>
                <section id="bibliotheque">
                  <h2>Dans la Grande Bibliothèque</h2>
                  <p>{linked(play.bibliotheque, 'bibliotheque')}</p>
                </section>
              </>
            )}
          </article>
        )}
        {visitor && job && <PublicInvitation kind="job"/>}
        {skill && (
          <article className="panel profession-sheet">
            <div
              className={skillArtwork(skill.id) ? 'portrait-head' : undefined}
              id="role"
            >
              <div>
                <h2>Ce que vous pouvez faire</h2>
                <p>{linked(skill.description, 'role')}</p>
                {!visitor && <a href={'/bibliotheque/wiki/' + slug}>Lire la rubrique « {skill.name} » de l’Encyclopédie des compétences</a>}
                {!visitor && skill.id === 'HERALDIQUE' && (
                  <a href={armsRegister}>Consulter l’armorial illustré</a>
                )}
              </div>
              <JobPortrait id={skill.id} priority />
            </div>
            <RelatedReadings
              links={readings.get(readingUrl)}
              title="Situer cette compétence dans l’Imperium"
            />
            <section className="first-move" id="exemple">
              <h2>Un exemple en jeu</h2>
              <p>{linked(skillExample[skill.id], 'exemple')}</p>
              <BookIllustration passage={readingUrl} />
            </section>
            {(['initial', 'options'] as const).map((key) => {
              const jobs = catalogue.jobs.filter((j) => j[key].includes(skill.id))
              return (
                jobs.length > 0 && (
                  <section key={key}>
                    <h2>
                      {key === 'initial'
                        ? 'Métiers qui la reçoivent au départ'
                        : 'Métiers qui peuvent la choisir en complément'}
                    </h2>
                    <ul className="branch-links">
                      {jobs.map((j) => (
                        <li key={j.id}>
                          <a href={entryUrl('metiers', j.id)}>{j.name}</a>
                        </li>
                      ))}
                    </ul>
                  </section>
                )
              )
            })}
            {!catalogue.jobs.some(
              (j) => j.initial.includes(skill.id) || j.options.includes(skill.id),
            ) && (
              <p>
                Cette aptitude suit le parcours chevaleresque.{' '}
                <a href="/regles/regles-vi">Consulter le Livre VI</a>
              </p>
            )}
          </article>
        )}
        {!job && !skill && (
          <section className="panel profession-sheet">
            <div>
              <div>
                <h2>{isJob ? 'Choisir son métier' : 'Comprendre une compétence'}</h2>
                <p>
                  Votre <strong>métier</strong> vous donne une place dans l’Imperium.
                  Vos <strong>compétences</strong> déterminent ce que vous savez faire.
                  Chaque métier vous en confère trois. À la création du personnage, choisissez
                  la quatrième parmi les compléments proposés.
                </p>
                <p>
                  Par exemple, <a href="/regles/metiers/intendant">l’intendant</a> reçoit Gestion,
                  Comptes et Contrats. Pour organiser lui-même un convoi, il peut choisir Logistique
                  en complément.
                </p>
                {isJob && <p>Chaque fiche vous propose une première scène, des pistes à suivre entre les rencontres et une façon de contribuer à la Grande Bibliothèque. Les actions disponibles varient au fil de la campagne.</p>}
              </div>

            </div>
            {sections.map((s) => (
              <section key={s.label}>
                <h3>{s.label}</h3>
                <ul className={isJob ? 'job-directory' : 'job-directory skill-directory'}>
                  {s.links.map((e) => (
                    <li key={e.href}>
                      <a href={e.href}>
                        {e.id && <JobPortrait id={e.id} small />}
                        <span>{e.label}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <p>
              <a href={entryUrl('metiers', 'ECUYER')}>L’Écuyer</a> prépare l’adoubement et conserve
              son métier civil une fois adoubé. <a href="/regles/regles-vi">Lire le parcours chevaleresque</a>
            </p>
            <p>
              <a href={entryUrl('metiers', 'DESSERVANT')}>Le Novice</a> apprend les rites du Souffle auprès
              d’un Desservant.
            </p>
          </section>
        )}
      </LibraryShelf>
    </Page>
  )
}
