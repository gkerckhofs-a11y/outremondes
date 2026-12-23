import { CourtPortrait,portraitDirectory } from './portrait-links'
import { recognizedHouseTitle } from '../lib/recognized-ranks'
import { CollectionCard, EditorialListing } from './editorial-art'
import { collectionCover, extraArt, libraryArt, volumeArt } from '../lib/editorial-art'
import { PublicProfileFacts, PublicProfileProvenance } from './public-profile-facts'
import { libraryCollections, libraryTabs } from '../lib/section-navigation'
import { revelationAccess } from '../lib/oracle-revelations'
import { publishedBookEditions } from '../lib/library-editions'
import { PortalHome } from './portal'
import { PublicInvitation } from './public-invitation'
import { publicWorldBook } from '../lib/portal-access'
import { publicWorlds } from '../lib/atlas'
import { ofPlace } from '../lib/gate-network'
import { searchForm as foldSearch } from '../lib/lecture'
import { ChantNotes, RelatedChants } from './imperial-news'
import { houseRoom, rooms } from '../lib/court'
import { ImperialArmorial, ImperialArms } from './imperial-armorial'
import { armsRegister } from '../lib/figures'
import { LineageDirectory, relativesUrl } from './lineage-explorer'
import {
  BookNavigation,
  LibraryShelf,
  collectionEntries,
  type ShelfEntry,
} from './library-navigation'
import {
  chapterHeading,
  endOfSection,
  headingLabel,
  currentRules,
} from '../lib/rulebook'
import { Glossary } from './glossary'
import { findBookPassages } from '../lib/library-search'
import {Supplements} from './world-supplements'
import {searchMedicine} from '../lib/medical-readings'
import {Codex} from './medical-codex'
import {Confins} from './confins'
import {searchConfins} from '../lib/confins'
import { BookBody } from './book-body'
import {bookIllustrationPlan,illustrationAssetKey} from '../lib/book-illustration-plan'
import { relatedReadings } from '../lib/related-readings'
import { IllustratedWorldBooks } from './book-illustrations'
import { ProfessionGuide } from './profession-guide'
import { jobNotes } from '../lib/profession-guide'
import { RuleRegister } from './rule-register'
import practicalNotes from '../data/consignes-rencontres.json'
import { publicCousins } from '../lib/genealogy'
import { rankLabel } from '../lib/identity'
import { notFound } from 'next/navigation'
import { books, catalogue } from '../lib/catalogue'
import { one, pool, rows, type Actor } from '../lib/db'
import { editionImageList } from '../lib/edition-images'
import { IllustratedText, imageUrl } from './edition-gallery'
import { locatePassage, wikiPassages } from '../lib/wiki-passages'
import { findWikiSections, wikiByCategory, wikiRights, wikiSections } from '../lib/wiki'
import { wikiPublishedCoauthors } from '../lib/wiki-editorial'
import {reportHref,publicationBlocked} from '../lib/content-safety'
import {publicBlockTarget} from '../lib/social'
import { publicFamily, publicPeople, publicWorks, publicWorksFor } from '../lib/community'
import { mayDraftGazette } from '../lib/profession-rights'
import { publicPossessionExhibits } from '../lib/possession-qr'
import { visibleAuraRadiance, visibleAuraRadiances } from '../lib/aura-radiance'
import { Scriptures } from './scriptures'
import { expandedScriptureSearchResults as scriptureSearchResults } from '../lib/sacred-edition'
import {
  Form,
  Area,
  Btn,
  Emblem,
  Empty,
  FamilyList,
  LinkBtn,
  Listing,
  Page,
  Panel,
  Portrait,
  type Search,
} from './shared'

export function Home({ a }: { a: Actor | null }) {
  return <PortalHome actor={a}/>
}
export async function Houses({ id, a, q = {} }: { id?: string; a: Actor | null; q?: Search }) {
  const db = pool()
  if (!id) {
    const hs = await rows(
      db,
      "SELECT id,name,description,motto,image,open,state,overlord,preferences FROM houses WHERE listed AND state IN ('historique','reconnu','projet','correction','soumis') ORDER BY CASE state WHEN 'historique' THEN 0 WHEN 'reconnu' THEN 1 ELSE 2 END,name",
    )
    const selected = hs.filter(
      (h) =>
        (!q.duc || h.overlord === q.duc || h.id === q.duc) &&
        (!q.ouvert || h.open) &&
        (!q.langue ||
          String(h.preferences.langue || '')
            .toLowerCase()
            .includes(q.langue.toLowerCase())) &&
        (!q.metier ||
          String(h.preferences.métiers || '')
            .toLowerCase()
            .includes(q.metier.toLowerCase())) &&
        (!q.style ||
          String(h.preferences.orientation || '')
            .toLowerCase()
            .includes(q.style.toLowerCase())) &&
        (!q.debutants || h.preferences.débutants) &&
        (!q.gn || h.preferences.rencontres),
    )
    return (
      <Page
        title="Les Maisons de l’Imperium"
        kicker="Armorial"
        room={rooms.salle}
        intro="Chaque blason porte une histoire. Choisissez une bannière pour découvrir sa devise, ses terres et celles et ceux qui la servent."
      >
        {a && <p>
          <a href={armsRegister + '#maisons-ducales'}>
            Voir l’armorial illustré des six Maisons ducales
          </a>
        </p>}
        <details className="record">
          <summary>Filtrer les Maisons</summary>
          <form className="form">
            <label>
              Maison ducale
              <select name="duc" defaultValue={q.duc || ''}>
                <option value="">Toutes</option>
                {catalogue.houses.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Langue
              <input name="langue" defaultValue={q.langue} />
            </label>
            <label>
              Métier recherché
              <input name="metier" list="catalogue-metiers" defaultValue={q.metier} />
              <datalist id="catalogue-metiers">
                {catalogue.jobs.map((j) => (
                  <option key={j.id} value={j.name} />
                ))}
              </datalist>
            </label>
            <label>
              Vie de la Maison
              <input name="style" defaultValue={q.style} />
            </label>
            {[
              ['ouvert', 'Candidatures ouvertes'],
              ['debutants', 'Débutants bienvenus'],
              ['gn', 'Rencontres facultatives'],
            ].map(([k, l]) => (
              <label className="check" key={k}>
                <input name={k} type="checkbox" defaultChecked={!!q[k]} />
                {l}
              </label>
            ))}
            <Btn>Filtrer</Btn>
          </form>
        </details>
        {!selected.length && <Empty>Aucune Maison ne correspond à ces critères.</Empty>}
        <div className="tiles heraldic-directory">
          {selected.map((h) => (
            <a className="tile" key={h.id} href={'/maisons/' + h.id}>
              <div className={'house-catalogue-visual'+(catalogue.houses.some(ducal=>ducal.id===h.id)?' has-portrait':'')}>
                {catalogue.houses.some(ducal=>ducal.id===h.id) && <img className="house-catalogue-portrait" src={'/art/portraits-ducaux/'+h.id+'-768.webp'} alt="" width={768} height={512} loading="lazy" decoding="async"/>}
                <Emblem id={h.id} name={h.name} image={h.image} />
              </div>
              <h2>{h.name}</h2>
              {h.motto && <p>« {h.motto} »</p>}
              <small>
                {h.state==='historique'?'Maison ducale · ':h.state==='reconnu'?'Maison reconnue · ':'Maison en formation · '}
                {h.open ? 'Candidatures ouvertes' : 'Candidatures fermées'}
              </small>
            </a>
          ))}
        </div>
      </Page>
    )
  }
  const h = await one(
    db,
    "SELECT id,name,description,motto,image,arms,colors,open,state,preferences FROM houses WHERE listed AND id=$1 AND state IN ('historique','reconnu','projet','correction','soumis')",
    [id],
  )
  if (!h) notFound()
  const original = catalogue.houses.find((x) => x.id === id)
  const portrait = original && '/art/portraits-ducaux/' + original.id
  const room = await houseRoom(db, h.id)
  const portraitWidth = id === 'ordan' ? 1448 : 1536
  const portraitHeight = id === 'ordan' ? 1086 : 1024
  const people = a ? await rows(db, publicPeople + ' AND p.house=$1 ORDER BY nom', [id]) : []
  const radiances = await visibleAuraRadiances(db,a,people.map(p=>p.id))
  return (
    <Page
      title={'Maison ' + h.name}
      room={room && portrait ? { ...room, art: '' } : room}
      kicker={original ? 'Maison ducale · '+original.tag : (h.state === 'reconnu' ? 'Maison reconnue' : 'Maison en formation')}
      intro={h.motto ? '« ' + h.motto + ' »' : undefined}
    >
      <div className={portrait ? 'ducal-profile' : 'cols'}>
        {portrait && (
          <figure className="house-portrait">
            <a href={portrait + '.webp'} aria-label={'Agrandir le portrait de la Maison ' + h.name}>
              <img
                src={portrait + '.webp'}
                srcSet={`${portrait}-768.webp 768w, ${portrait}.webp ${portraitWidth}w`}
                sizes="(max-width: 860px) 94vw, (max-width: 1360px) 49vw, 670px"
                alt={'La famille ducale ' + h.name + ' en grand costume'}
                width={portraitWidth}
                height={portraitHeight}
                decoding="async"
                fetchPriority="high"
              />
            </a>
            <figcaption>La famille ducale en grand costume · {h.name}</figcaption>
          </figure>
        )}
        <Panel title="Sous sa bannière">
          <p>{original && original.description === h.description ? original.history : h.description}</p>
          {h.preferences?.orientation && <p>Vie de la Maison · {h.preferences.orientation}</p>}
          {original?.about && <p>{original.about}</p>}
          {(h.arms || h.colors) && <p className="house-colours">{[h.arms, h.colors].filter(Boolean).join(' · ')}</p>}
          {original && (
            <a
              href={
                '/atlas/systemes/' +
                original.home.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
              }
            >
              Explorer le système {ofPlace(original.home)} <span aria-hidden="true" className="link-arrow" />
            </a>
          )}
          {a && original && (
            <details className="livery">
              <summary>Signe de livrée et version monochrome</summary>
              <div>
                {['', '-monochrome'].map((ext) => (
                  <a key={ext} href={'/art/livrees/' + original.id + ext + '.svg'} download>
                    <img
                      width={64}
                      height={69}
                      alt={'Livrée de ' + original.name + (ext ? ' en monochrome' : ' en couleurs')}
                      src={'/art/livrees/' + original.id + ext + '.svg'}
                    />
                    {ext ? 'Monochrome' : 'Couleurs'}
                  </a>
                ))}
              </div>
            </details>
          )}
          {(original || h.image) && (
            <a
              href={original ? '/art/' + id + '.png' : '/media/' + h.image}
              download={original ? 'blason-' + id + '.png' : 'blason.webp'}
            >
              Télécharger le blason
            </a>
          )}
        </Panel>
        {a && <Panel title="Rejoindre cette Maison">
          {h.open ? (
            <><p>Vous pouvez déjà <a href="/personnage">créer votre personnage</a>. Votre brouillon reste privé. Pour partager votre profil avec les recruteurs, activez « Je recherche une Maison » dans votre accueil.</p>
            <Form action="candidater" back={'/maisons/' + id} values={{ maison: id }}>
              <Area name="message" label="Votre message à la Maison (facultatif)" />
              <Btn>Déposer ma candidature</Btn>
            </Form></>
          ) : (
            <Empty>Les candidatures sont fermées pour le moment.</Empty>
          )}
        </Panel>}
      </div>
      {a && <><RelatedChants reference={h.id}/>
      <Panel title="Lignage et membres">
        <a href={'/maisons/' + id + '/lignage'}>Explorer l’arbre de la Maison</a>
        {people.length ? (
          <Listing
            items={people.map((p) => ({
              href: '/personnages/' + p.id,
              title: p.nom,
              detail: (p.historical
                ? 'Figure historique'
                : p.lord
                  ? recognizedHouseTitle(p.title_house||p.house,p.title_act,p.title_rank,p.identity.formeAdresse) + ' de la Maison'
                  : catalogue.jobs.find((j) => j.id === p.profession)?.name || 'Membre') +
                (radiances.has(p.id) ? ' · Rayonnement : ' + radiances.get(p.id) : ''),
            }))}
          />
        ) : (
          <Empty>Aucun membre n’a encore rendu sa fiche publique.</Empty>
        )}
        <p>L’arbre dynastique retrace les unions et les filiations que la Maison a rendues publiques.</p>
      </Panel></>}
      {!a && <PublicInvitation kind="house" house={h.id} open={h.open}/>}
    </Page>
  )
}
export { Lineage } from './lineage-explorer'
export async function Profile({ id, a }: { id: string; a: Actor | null }) {
  const db = pool(),
    p = await one(db, publicPeople + ' AND p.id::text=$1', [id])
  if (!p) notFound()
  const cousins = await publicCousins(db, id)
  const {link}=await portraitDirectory()
  const related = await rows(db, publicWorksFor(2) + ' AND $1=ANY(e.refs)', [id,a?.id??null])
  const exhibits = p.historical ? [] : await publicPossessionExhibits(db, id)
  const radiance = await visibleAuraRadiance(db, a, id)
  const blockTarget=a?await publicBlockTarget(db,a.id,p.id):null
  return (
    <Page
      title={p.nom}
      kicker={p.dyn_ref ? 'Dynasties de l’an 612' : p.historical ? 'Figure historique' : 'Personnage de l’Imperium'}
      intro={p.présentation?link(p.présentation,p.id):undefined}
    >
      <PublicProfileFacts p={p} mention={line=>link(line,p.id)}/>
      {p.dyn_ref&&<CourtPortrait code={p.dyn_ref}/>}
      {radiance && <p>Rayonnement de l’Aura : <strong>{radiance.tier}</strong> ·
        relevé du {new Date(radiance.published_at).toLocaleDateString('fr-BE')}.
      </p>}
      <PublicProfileProvenance p={p}/>
      <details><summary>Signalement et protection</summary>
        <p><a href={'/aide?vue=signalement&ref='+encodeURIComponent('/personnages/'+p.id)+'#retour'}>Signaler ce profil à la régie</a></p>
        {blockTarget&&(blockTarget.blocked?<a href="/compte">Gérer ce contact bloqué</a>:<Form action="social" back={'/personnages/'+p.id} values={{operation:'bloquer-profil',id:p.id}}><Btn quiet>Bloquer ce contact</Btn></Form>)}
      </details>
      {exhibits.length > 0 && <Panel title="Possessions exposées">
        <div className="pro-directory">{exhibits.map(item => (
          <article className="pro-card" key={item.token}>
            {item.image && <img className="possession-picture" src={item.image} alt={'Illustration · ' + item.name} loading="lazy" />}
            <h3><a href={'/possessions/q/' + encodeURIComponent(item.token)}>{item.name}</a></h3>
            {item.rarity && <p>{item.rarity}</p>}
            {item.description && <p className="prose">{item.description}</p>}
          </article>
        ))}</div>
      </Panel>}
      <RelatedChants reference={id}/>
      <Panel title="Liens reconnus">
        <FamilyList items={await publicFamily(db, id, true)} />
        {cousins.length > 0 && (
          <>
            <h3>Cousinage attesté</h3>
            <Listing items={cousins.map((p) => ({ href: '/personnages/' + p.id, title: p.nom }))} />
          </>
        )}
      </Panel>
      <a href={relativesUrl(p.house, p.id)}>
        Situer {p.nom} dans le lignage de la Maison {p.maison}
      </a>
      {related.length > 0 && (
        <Listing
          items={related.map((w) => ({ href: '/bibliotheque/articles/' + w.id, title: w.title }))}
        />
      )}
    </Page>
  )
}
export { Atlas } from './world-atlas'
function publicationAuthors(author: string | null, coauthors: { name: string }[] = []) {
  return [...(author ? [author] : []), ...coauthors.map(({ name }) => name)]
}
export async function Library({ path, q, a, global = false }: { global?: boolean; path: string[]; q: Search; a: Actor | null }) {
  if(path[0]==='regles'&&path[1]==='piraterie'&&path.length===2)return <Page title="Piraterie et lettres de course" kicker="Livre des règles">
    <article className="panel">
      <img alt="Abordage dans les Confins" src="/art/course/abordage.webp" style={{width:'100%',borderRadius:8}}/>
      <h2>Avant de franchir une Porte</h2>
      <p>Consultez le régime en vigueur dans la Chambre des Rançons. En mode facultatif, vous choisissez de participer à la scène. Lorsque les enchères sont ouvertes, prévoyez du temps avant votre prochaine rencontre et gardez de quoi payer votre liberté.</p>
      <p>Le risque pirate de base est de 5 % pour un ou deux systèmes, 10 % pour trois et 15 % au-delà. Au cycle suivant une bataille orbitale, il atteint 20 % dans le système concerné et 25 % après un blocus. Seul le taux le plus élevé du trajet s’applique.</p>
      <p>Comparez les cinq passages proposés au départ. Une patrouille réduit le risque d’un quart, une seule fois. Une escadre active sur la route peut appartenir à votre Maison, à son suzerain direct, à un vassal direct ou à un allié qui vous a engagé cette escadre par un accord d’appui ou de prêt en vigueur.</p>
      <h2>Ce que le devis ne révèle pas</h2>
      <p>Une Maison peut financer une compagnie contre une autre, même alliée ou suzeraine. Jusqu’à deux lettres de course peuvent accroître le risque annoncé. Une couverture active divise par deux chaque menace ciblée. Une capture révèle votre identité et votre Maison. Le risque final d’un passage exposé reste compris entre 1 et 40 %.</p>
      <p>En régime d’enchères, vous êtes protégé pendant les sept premiers jours après activation et les 72 heures suivant une libération. Vous ne pouvez être capturé qu’une fois par cycle.</p>
      <h2>Retrouver sa liberté</h2>
      <p>Prisonnier, vous pouvez envoyer des missives et enchérir pour votre propre liberté. Prévenez votre Conseil. Les enchères durent 24 heures avec des prolongations de cinq minutes, dans la limite de trente minutes. Les fonds engagés sont placés sous séquestre.</p>
      <p>Vous êtes libre si vous remportez la vente, si votre Maison l’emporte ou si personne ne se porte acquéreur. Une autre Maison peut vous garder en geôle jusqu’à 72 heures supplémentaires. Elle peut vous libérer à tout moment. Les Conseils peuvent négocier une rançon privée ou un échange de prisonniers sans repousser l’échéance.</p>
      <h2>Expédier des marchandises</h2>
      <p>Le fret exposé part de 10 % de risque naturel. Les conflits aux deux extrémités, les patrouilles et les lettres visant le fret peuvent le modifier. La protection limite aussi la perte en cas de pillage, de 40 à 80 % en économique et de 5 à 20 % en blindé, avant arrondi. Une prise coûte au moins une unité. Sur un lot de plusieurs unités, il en reste toujours au moins une.</p>
      <a href="/bibliotheque/confins">Reconnaître les douze pavillons</a> · <a href="/bibliotheque/monde-1/p176">Les pirates, enfants de la route</a> · <a href="/regles">Revenir aux règles</a>
    </article>
  </Page>
  if(path.length===2&&path[0]==='bibliotheque'&&path[1]==='medecine'){
    const doctor=!!a&&!!await one(pool(),"SELECT 1 FROM pro_players WHERE account=$1 AND profession='MEDECIN'",[a.id])
    return <Codex query={q.q||''} doctor={doctor} signedIn={!!a}/>
  }
  if(path[0]==='bibliotheque'&&path[1]==='confins'){
    if(path.length>3)notFound()
    return <Confins slug={path[2]}/>
  }
  if (path[0] === 'bibliotheque' && path[1] === 'ecritures') {
    if (path.length!==2) notFound()
    return <Scriptures q={q} revelations={Boolean(a && (await revelationAccess(pool(),a))?.reader)}/>
  }
  if (path[0] === 'bibliotheque' && path[1] === 'lignages')
    return <LineageDirectory search={q.q || ''} />
  if (path[0] === 'bibliotheque' && path[1] === 'armorial') {
    if (path.length > 3 || (path[2] && path[2] !== 'atelier')) notFound()
    return <ImperialArmorial books={await books()} atelier={path[2] === 'atelier'} />
  }
  const term = (q.q || '').trim().slice(0, 120)
  const db = pool(),
    rules = path[0] === 'regles',
    baseBooks = (await books()).filter(b => a || b.category==='guide' || publicWorldBook(b.slug)),
    list = await publishedBookEditions(db,baseBooks)
  if (rules && (path[1] === 'metiers' || path[1] === 'competences')) {
    return (
      <ProfessionGuide
        readings={relatedReadings(list, currentRules(baseBooks, list))}
        group={path[1]}
        slug={path[2]}
        books={list}
        book={list.find((b) => b.slug === 'regles-iii')!}
        visitor={!a}
      />
    )
  }
  if (rules && (path[1] === 'numeros' || path[1] === 'lexique')) {
    if (path.length > 3) notFound()
    const register = currentRules(baseBooks, list)
    if (path[1] === 'lexique')
      return <Glossary books={list} rules={register} id={path[2]} q={q.q} back={q.retour} />
    return (
      <RuleRegister
        books={list}
        rules={register}
        readings={relatedReadings(list, register)}
        id={path[2]}
        jump={q.numero}
        searchTerm={term}
      />
    )
  }
  if (path[1] === 'articles' && path[2]) {
    const w = await one(db, publicWorks + ' AND w.id::text=$1', [path[2]])
    if (!w) notFound()
    if(a&&await publicationBlocked(db,a.id,w.id))return <Page title="Publication masquée"><Panel><p>Vous avez masqué les publications de cette signature.</p><a href="/compte">Gérer mes contacts et publications masqués</a></Panel></Page>
    const section = wikiByCategory.get(w.category)
    const writable = section ? Boolean(a && (await wikiRights(db, a.id)).has(section.id)) : w.category==='Gazette' ? Boolean(a&&await mayDraftGazette(db,a)) : !section
    const history = await rows(
      db,
      `SELECT e.version,e.published_at,e.title,e.body,e.sources,e.wiki_author_name,${editionImageList},${wikiPublishedCoauthors} FROM editions e WHERE e.work=$1 AND e.state='publié' ORDER BY e.version DESC`,
      [w.id],
    )
    const authors = publicationAuthors(w.auteur, w.coauteurs)
    return (
      <Page title={w.title} kicker={section ? section.section : w.category}>
        <LibraryShelf
          catalogue entries={collectionEntries(w.category === 'Complainte' ? 'complaintes' : 'articles')}
        >
          <article className="panel book">
            <p className="meta">
              {authors.length > 0 && authors.join(', ') + ' · '}Édition {w.version} ·{' '}
              {new Date(w.published_at).toLocaleDateString('fr-BE')}
            </p>
            {section && <nav className="reader-crumb"><a href={section.href}>{section.section}</a><a href="/bibliotheque/wiki">Encyclopédie des compétences</a></nav>}
            {w.category === 'Complainte' && <ChantNotes id={w.id}/>}
            <IllustratedText work={w.id} version={w.version} text={w.body} images={w.illustrations}/>
            <details><summary>Signalement et protection</summary><p><a href={reportHref('/bibliotheque/articles/'+w.id)}>Signaler cette publication ou illustration</a></p>{a&&<Form action="social" back={'/bibliotheque/articles/'+w.id} values={{operation:'bloquer-article',id:w.id}}><Btn quiet>Masquer les publications de cette signature</Btn></Form>}</details>
            {w.sources && <p>Sources et nature du récit · {w.sources}</p>}
            {w.refs.length > 0 && (
              <Listing
                items={await Promise.all(
                  w.refs.map(async (ref: string) => {
                    const p = await one(db, publicPeople + ' AND p.id::text=$1', [ref])
                    if (p) return { href: '/personnages/' + ref, title: p.nom }
                    const h = await one(
                      db,
                      "SELECT name FROM houses WHERE listed AND id=$1 AND state IN ('historique','reconnu','projet','correction','soumis')",
                      [ref],
                    )
                    return h
                      ? { href: '/maisons/' + ref, title: h.name }
                      : {
                          href: '/atlas/' + ref,
                          title: catalogue.planets.find((x) => x.id === ref)?.name || '',
                        }
                  }),
                ).then((items) => items.filter((item) => item.title))}
              />
            )}
            <details>
              <summary>Historique des éditions</summary>
              {wikiPassages.filter(p => p.id === w.id).map(p =>
                <details key={p.id}><summary>Texte de référence · {p.heading}</summary><p>{p.original}</p></details>)}
              {history.map((e) => {
                if ((section || e.illustrations.length > 0) && e.version !== w.version) {
                  const signedBy = publicationAuthors(e.wiki_author_name, e.coauteurs)
                  return (
                    <details key={e.version}>
                      <summary>Édition {e.version} · {e.title}</summary>
                      {signedBy.length > 0 && <p className="meta">Signé par {signedBy.join(', ')}</p>}
                      <IllustratedText work={w.id} version={e.version} text={e.body} images={e.illustrations}/>
                      <p>Sources · {e.sources}</p>
                    </details>
                  )
                }
                return (
                  <p key={e.version}>
                    {e.version} · {e.title} · {new Date(e.published_at).toLocaleDateString('fr-BE')}
                  </p>
                )
              })}
            </details>
            {writable ? (
              <a href={'/bibliotheque/contribuer?ouvrage=' + w.id}>Proposer une modification</a>
            ) : section && (
              <p>
                <>Rédaction · compétence {section.name} acquise. </>
                <a href={section.href}>Consulter les droits de la rubrique</a>
              </p>
            )}
          </article>
        </LibraryShelf>
      </Page>
    )
  }
  const filter = path[1] || ''
  const collections = ['mondes', 'lignages', 'articles', 'complaintes']
  // Reconstruct return links from a known collection, never from an arbitrary URL.
  const fromWorldShelf = filter === 'mondes' || q.rayon === 'mondes'
  const params = new URLSearchParams({ q: term })
  if (global || q.origine==='recherche') params.set('origine','recherche')
  if (fromWorldShelf) params.set('rayon', 'mondes')
  const context = term ? '?' + params.toString() : ''
  const searchHome = !a ? '/bibliotheque/mondes' : q.origine==='recherche' ? '/jeu/recherche' : '/bibliotheque' + (fromWorldShelf ? '/mondes' : '')
  if (filter && !collections.includes(filter)) {
    const book = list.find((b) => b.slug === filter && b.category === (rules ? 'guide' : 'monde'))
    if (!book) notFound()
    const index = book.body
      .map(([type, text], i) => ({ type, text, i }))
      .filter((x) => x.type === 'h')
    const chapter = path[2] ? Number(path[2].replace(/^p/, '')) : null
    if (chapter !== null && !index.some((x) => x.i === chapter)) notFound()
    const until = chapter === null ? book.body.length : endOfSection(book, chapter)
    const bookUrl = '/' + path[0] + '/' + book.slug
    const readingPath = bookUrl + (chapter === null ? '' : '/p' + chapter)
    const chapterTitle =
      rules && chapter !== null && chapterHeading(book.body[chapter][1])
        ? headingLabel(book.body[chapter][1])
        : undefined
    const reference = baseBooks.find((b) => b.slug === book.slug)!
    // Les éditions officielles sont communes à tous. Les contributions de jeu
    // et leurs signatures restent dans la bibliothèque réservée aux membres.
    const passages = a ? wikiPassages.map(p => ({ p, index: locatePassage(book,p) }))
      .filter(({index}) => index >= (chapter ?? 0) && index < until) : []
    const published = passages.length ? await rows(db, publicWorksFor(2) + ' AND w.id=ANY($1::uuid[])', [passages.map(({p}) => p.id),a?.id??null]) : []
    const rights = a && passages.length ? await wikiRights(db, a.id) : new Set<string>()
    const wiki = Object.fromEntries(passages.map(({p,index}) => {
      const edition = published.find(w => w.id === p.id)
      return [index, { href: p.section.href, label: p.section.section,
        work: p.id, images: edition?.illustrations, body: edition?.body, version: edition?.version,
        authors: edition && publicationAuthors(edition.auteur, edition.coauteurs),
        article: edition && '/bibliotheque/articles/' + p.id,
        edit: rights.has(p.skill) ? '/bibliotheque/contribuer?passage=' + p.id : undefined }]
    }))
    const reviewed =
      book.edition === 0 || JSON.stringify(reference.body) === JSON.stringify(book.body)
    const chapters: ShelfEntry[] = []
    let group: ShelfEntry | undefined
    const jobHeadings = new Set(Object.values(jobNotes).map((v) => v[0]))
    for (const x of index) {
      if (book.slug === 'regles-iii' && jobHeadings.has(x.text)) continue
      const entry: ShelfEntry = {
        href: chapter === null ? '#p' + x.i : bookUrl + '/p' + x.i + context,
        label: rules ? headingLabel(x.text) : x.text,
        current: chapter === x.i,
      }
      if (rules && chapterHeading(x.text)) {
        group = { ...entry, children: [] }
        chapters.push(group)
      } else if (group) group.children!.push(entry)
      else chapters.push(entry)
    }
    const sections = rules && chapter !== null && chapterHeading(book.body[chapter][1])
      ? index.filter((x) => chapterHeading(x.text))
      : index
    const cover=chapter===null ? volumeArt[book.slug] : undefined
    const redundantCover=cover && bookIllustrationPlan(book,0,until).has(illustrationAssetKey(cover.src))
    const previous = sections.findLast((x) => chapter !== null && x.i < chapter)
    const next = sections.find((x) => x.i >= until)
    return (
      <Page
        title={chapterTitle || book.title}
        cover={redundantCover?undefined:cover}
        kicker={
          chapterTitle
            ? book.title
            : rules
              ? 'Règles de l’Imperium · V0.5'
              : 'Grande Bibliothèque impériale'
        }
      >
        <LibraryShelf
          reading
          bookNavigation={
            <BookNavigation
              books={list}
              current={book}
              readingPath={rules ? readingPath : undefined}
              publicReader={!a}
            />
          }
          entries={[
            { href: bookUrl + context, label: 'Lire le livre entier', current: chapter === null },
            ...chapters,
          ]}
        >
          <article className="panel book">
            <nav className="reader-actions" aria-label="Retour au catalogue">
              {term && <a href={searchHome + '?q=' + encodeURIComponent(term)}>← Résultats pour « {term} »</a>}
              <a href={rules ? '/regles' : '/bibliotheque/mondes'}>{rules ? 'Guides des règles' : 'Livres du Monde'}</a>
              {a && <a href="/bibliotheque">Grande Bibliothèque</a>}
            </nav>
            {['monde-1', 'monde-6'].includes(book.slug) &&
              (chapter === null ||
                book.body[chapter][1].startsWith('Prologue') ||
                book.body[chapter][1] === 'Article 1 — L’Imperium') && <ImperialArms />}
            {book.slug === 'regles-iii' && (
              <nav className="rule-entry" aria-label="Métiers et compétences">
                <LinkBtn href="/regles/metiers">Choisir un métier</LinkBtn>
                <a href="/regles/competences">Consulter une compétence</a>
              </nav>
            )}
            {a && book.slug === 'monde-3' && process.env.OUTRECIEL_V51_EDITORIAL === '1' && (
              <p><a href="/bibliotheque/ecritures">Rechercher un verset dans les Saintes Écritures</a></p>
            )}
            {(!rules || book.edition > 0) && (
              <p className="meta">
                {book.edition ? 'Révision ' + book.edition : 'Édition de référence'} · {book.date}
              </p>
            )}
            <BookBody
              signedIn={!!a}
              wiki={wiki}
              readings={relatedReadings(list, currentRules(baseBooks, list))}
              book={book}
              reviewed={reviewed}
              chapter={chapter}
              until={until}
              url={bookUrl}
            />
            {a && chapter === null && wikiSections.some(s => s.book === book.slug) && <section>
              <h2>Rubriques contributives de cet ouvrage</h2>
              <ul>{wikiSections.filter(s => s.book === book.slug).map(s =>
                <li key={s.id}><a href={s.href}>{s.section}</a> · {s.name}</li>)}</ul>
            </section>}
          </article>
          {!a && !rules && chapter === null && <PublicInvitation kind="world"/>}
          {chapter !== null && (
            <nav className="rule-pager" aria-label="Poursuivre la lecture">
              {previous && <a rel="prev" href={bookUrl + '/p' + previous.i + context}>← {headingLabel(previous.text)}</a>}
              {next && <a rel="next" href={bookUrl + '/p' + next.i + context}>{headingLabel(next.text)} →</a>}
            </nav>
          )}
        </LibraryShelf>
      </Page>
    )
  }
  const guides = list.filter((b) => b.category === 'guide')
  if (rules)
    return (
      <Page
        title="Les règles du jeu"
        cover={libraryArt.regles}
        kicker="Règles de l’Imperium · V0.5"
        intro="Pour débuter, choisissez un métier et faites connaissance avec votre Maison. Les guides vous accompagnent ensuite au fil de vos décisions."
      >
        <LibraryShelf catalogue entries={collectionEntries('regles','',!a)}>
          <div className="rule-entry">
            <a href="/regles/piraterie">Piraterie et lettres de course</a>
            <LinkBtn href="/regles/regles-i/p4">Faire mes premiers pas</LinkBtn>
            <a href="/premiers-pas">Découvrir Outreciel en huit étapes</a>
            <a href="/regles/lexique">Lexique de l’Imperium</a>
            <a href="/regles/numeros/1">Lire les règles dans l’ordre</a>
            <a href="/regles/numeros">Sommaire des 114 règles</a>
          </div>
          <p>
            <a href="/regles/metiers">Choisir un métier et découvrir ses compétences</a>
          </p>
          <h2>Les sept guides thématiques</h2>
          <a href="/regles/regles-i">Lire le guide pour débuter</a>
          <IllustratedWorldBooks books={guides} />
        </LibraryShelf>
      </Page>
    )
  if (!a) {
    // Une étagère publique ne lance aucune recherche dans les personnages,
    // les lignages, les articles, les Complaintes ou les dossiers du Nexus.
    if (filter !== 'mondes' || global) notFound()
    const world = list.filter(b=>b.category==='monde')
    const results = term ? [...searchConfins(term),...searchMedicine(term),...findBookPassages(world,term,'?'+new URLSearchParams({q:term,rayon:'mondes'}).toString())] : []
    return <Page title="Les Livres du Monde" cover={collectionCover('mondes')} kicker="Grande Bibliothèque impériale"
      intro="Explorez l’histoire, les peuples, les institutions et les croyances d’Outreciel.">
      <LibraryShelf catalogue entries={collectionEntries('mondes',term,true)} title="Collections et outils">
        <form className="search" role="search" action="/bibliotheque/mondes">
          <input type="search" name="q" defaultValue={term} maxLength={120} aria-label="Rechercher dans les Livres du Monde" placeholder="Rechercher dans les Livres du Monde…"/>
          <button className="button">Rechercher</button>
        </form>
        {term ? <>
          <p role="status">{results.length ? results.length+' résultat'+(results.length===1?'':'s') : 'Aucun résultat'} pour « {term} ». <a href="/bibliotheque/mondes">Effacer la recherche</a></p>
          <Listing items={results}/>
        </> : <><ImperialArms/><Supplements/><IllustratedWorldBooks books={world}/></>}
      </LibraryShelf>
    </Page>
  }
  if (global && !term) return <Page title="Recherche globale"><form className="search" role="search" action="/jeu/recherche">
    <input type="search" name="q" maxLength={120} required aria-label="Rechercher dans Outreciel" placeholder="Personnage, Maison, planète, règle…"/><button className="button">Rechercher</button></form></Page>
  const world = list.filter((b) => b.category === 'monde')
  const worldItems = term
    ? [...searchConfins(term),...searchMedicine(term),...findBookPassages(world, term, context)]
    : world.map((b) => ({ href: '/bibliotheque/' + b.slug, title: b.title }))
  const guideItems = !filter && term ? findBookPassages(guides, term, context) : []
  const numberQuery = !filter && /^(?:r[eè]gle\s*|n[°º]\s*)?(\d+)$/iu.exec(term)
  const exactRule = numberQuery &&
    currentRules(baseBooks, list).find((rule) => rule.number === Number(numberQuery[1]))
  const people = await rows(
    db,
    publicPeople + " AND (p.sheet->>'nom' ILIKE $1 OR h.name ILIKE $1) ORDER BY nom LIMIT 150",
    ['%' + term + '%'],
  )
  const hs = await rows(
    db,
    "SELECT id,name FROM houses WHERE listed AND state IN ('historique','reconnu') AND name ILIKE $1 ORDER BY name",
    ['%' + term + '%'],
  )
  const works = await rows(
    db,
    publicWorksFor(2) +
      ` AND (e.title ILIKE $1 OR e.body ILIKE $1 OR w.category ILIKE $1 OR p.sheet->>'nom' ILIKE $1 OR EXISTS(SELECT 1 FROM (${publicPeople}) rp WHERE rp.id::text=ANY(e.refs) AND rp.nom ILIKE $1)) ORDER BY e.published_at DESC`,
    ['%' + term + '%',a?.id??null],
  )
  const groups = [
    [
      'numero',
      'Règle par numéro',
      exactRule ? [{
        href: '/regles/numeros/' + exactRule.number + context,
        title: 'Règle ' + exactRule.number + ' · ' + exactRule.title,
      }] : [],
    ],
    ['planetes','Planètes de l’Atlas', global && term ? (await publicWorlds(db)).filter(w=>foldSearch([w.name,w.system,w.biome].join(' ')).includes(foldSearch(term))).map(w=>({href:'/atlas/'+w.id,title:w.name,detail:[w.system,w.biome].filter(Boolean).join(' · ')})) : []],
    ['maisons','Maisons', global && term ? hs.map(h=>({href:'/maisons/'+h.id,title:h.name})) : []],
    ['mondes', 'Livres du Monde', worldItems],
    ['ecritures', 'Saintes Écritures du Souffle', filter ? [] : scriptureSearchResults(term)],
    ['guides', 'Guides des règles', guideItems],
    ['wiki', 'Rubriques de l’encyclopédie', term ? findWikiSections(term, new Map(list.map(b => [b.slug,b.title])))
      .map(s => ({href: s.href, title: s.section + ' · ' + s.name})) : []],
    [
      'lignages',
      'Lignages de l’Imperium',
      [
        ...hs.map((h) => ({ href: '/maisons/' + h.id + '/lignage', title: 'Maison ' + h.name })),
        ...people.map((p) => ({
          href: '/personnages/' + p.id,
          title: p.nom,
          detail: p.lord ? recognizedHouseTitle(p.title_house||p.house,p.title_act,p.title_rank,p.identity.formeAdresse) : undefined,
        })),
      ],
    ],
    [
      'articles',
      'Articles du Monde',
      works
        .filter((w) => w.category.startsWith('Article') || wikiByCategory.has(w.category))
        .map((w) => ({ href: '/bibliotheque/articles/' + w.id, title: w.title, detail: global ? w.body.slice(0,145) : undefined })),
    ],
    [
      'complaintes',
      'Complaintes',
      works
        .filter((w) => w.category === 'Complainte')
        .map((w) => ({ href: '/bibliotheque/articles/' + w.id + '?collection=complaintes', title: w.title, detail: global ? w.body.slice(0,145) : undefined })),
    ],
  ] as const
  const scoped = groups.filter(([key]) =>
    ['planetes','maisons'].includes(key) ? global : filter ? key === filter :
      !!term || !['guides', 'numero', 'wiki', 'ecritures'].includes(key),
  )
  const visible = term ? scoped.filter(([, , items]) => items.length > 0) : scoped
  const total = visible.reduce((count, [, , items]) => count + items.length, 0)
  const shelfName = groups.find(([key]) => key === filter)?.[1]
  const catalogueUrl = global ? '/jeu/recherche' : '/bibliotheque' + (filter ? '/' + filter : '')
  const libraryHome = !global && !filter && !term
  const catalogueTabs = libraryHome ? libraryTabs({oracle:Boolean(a && (await revelationAccess(db,a))?.reader),scriptures:process.env.OUTRECIEL_V51_EDITORIAL==='1'}).filter(tab=>tab.id!=='accueil') : []
  return (
    <Page
      title={global ? 'Recherche globale' : shelfName || 'La Grande Bibliothèque impériale'}
      cover={libraryHome ? libraryArt.accueil : !global && !term && filter ? collectionCover(filter) : undefined}
      kicker={filter ? 'Grande Bibliothèque impériale' : 'Archives de Solance'}
    >
      {global&&term&&<p><a href={'/jeu?vue=guide&q='+encodeURIComponent(term)}>Trouver une action pour « {term} » avec le Précepteur (tutoriel)</a></p>}
      <LibraryShelf catalogue entries={collectionEntries(filter, term)} title="Collections et outils">
        <form className="search" role="search" action={catalogueUrl}>
          <input
            type="search"
            aria-label={shelfName ? 'Rechercher dans ' + shelfName : 'Rechercher dans la bibliothèque'}
            name="q"
            defaultValue={term}
            maxLength={120}
            placeholder={shelfName ? 'Rechercher dans cette collection…' : 'Livre, règle, personnage, récit…'}
          />
          <button className="button">Rechercher</button>
        </form>
        {term ? (
          <p className="library-search-feedback" role="status">
            {total ? total + (total === 1 ? ' résultat' : ' résultats') : 'Aucun résultat'} pour « {term} ».
            {!total && ' Essayez un autre mot.'}
            <a href={catalogueUrl}>Effacer la recherche</a>
            {filter && <a href={'/bibliotheque?q=' + encodeURIComponent(term)}>Chercher dans toute la bibliothèque</a>}
          </p>
        ) : null}
        {filter === 'mondes' && !term && <ImperialArms />}
        {libraryHome && <div className="section-collections">
          {catalogueTabs.map(tab=>{
            const collection=libraryCollections.find(c=>c.id===tab.id)!
            return <CollectionCard key={tab.id} href={tab.href} label={tab.label} description={collection.description} art={libraryArt[tab.id]}/>
          })}
        </div>}
        {!global && a && !term && <p className="actions"><a href="/bibliotheque/contribuer">Proposer une contribution</a></p>}
        <div className={filter ? 'library-collection' : 'library-collections'}>
          {!libraryHome && visible.map(([k, title, items]) => (
            <section className="panel library-section" key={k}>
              {!filter && <h2>{title}</h2>}
              {items.length ? (
                <>
                  {k === 'mondes' && filter === 'mondes' && !term ? (
                    <><Supplements/><IllustratedWorldBooks books={world} /></>
                  ) : !term && !global && (k === 'articles' || k === 'complaintes') ? (
                    <EditorialListing items={items.map(item=>{
                      const work=works.find(w=>item.href.split('?')[0]==='/bibliotheque/articles/'+w.id)
                      const image=work?.illustrations?.[0]
                      const art=work&&image?{src:imageUrl(work.id,work.version,image.position),alt:image.alt}:extraArt[k]
                      return {...item,art}
                    })}/>
                  ) : (
                    <Listing
                      items={global ? items.map(item=>{
                        const target=new URL(item.href,'https://outreciel.invalid')
                        target.searchParams.set('recherche',term)
                        return {...item,href:target.pathname+target.search+target.hash}
                      }) : k === 'lignages' && !term ? items.slice(0, hs.length) : [...items]}
                    />
                  )}
                  {k === 'lignages' && (
                    <a
                      className="collection-more"
                      href={
                        '/bibliotheque/lignages' + (term ? '?q=' + encodeURIComponent(term) : '')
                      }
                    >
                      Explorer le registre des lignages →
                    </a>
                  )}
                </>
              ) : (
                <Empty>Cette collection ne contient encore aucun ouvrage.</Empty>
              )}
            </section>
          ))}
        </div>
      </LibraryShelf>
    </Page>
  )
}
export async function Info({ path, encounterDesk = false, commercialDesk=false, a }: { path: string; encounterDesk?: boolean; commercialDesk?: boolean; a?:Actor|null }) {
  const titles: Record<string, string> = {
    gazette: 'La Gazette impériale',
    rencontres: 'Les rencontres',
    conditions: 'Conditions de participation',
    confidentialite: 'Confidentialité',
    securite: 'Sécurité et retrait',
  }
  const title = titles[path]
  if (!title) notFound()
  const text: Record<string, string> = {
    conditions:
      'Cette phase de test se déroule avec des identités et des récits fictifs. Le harcèlement, les discriminations, les menaces réelles, les atteintes à la vie privée et les contenus illicites sont interdits, même dans un contexte de jeu. Tout contenu peut être signalé à la Régie ; des mesures proportionnées de retrait ou d’exclusion peuvent être appliquées. L’organisation doit encore valider les conditions de la campagne publique.',
    confidentialite:
      'Le compte utilise une adresse électronique. La fiche publique présente les informations du personnage. Les rumeurs de la fiche personnage suivent leurs cercles de diffusion. Dans le Livre des rumeurs, les feuillets modérés sont lisibles par les personnages actifs sous le pseudonyme du Courtisan. Pour demander un retrait, contactez la Régie depuis la rubrique Aide.',
    securite:
      'Vous pouvez interrompre une scène, vous retirer et contacter la Régie à tout moment. Le signal « STOP JEU » suspend immédiatement la scène.',
  }
  const cat = path === 'gazette' ? 'Gazette' : path === 'rencontres' ? 'Rencontre' : 'Information'
  const works = await rows(
    pool(),
    publicWorksFor(2) + ' AND w.category=$1 ORDER BY e.published_at DESC',
    [cat,a?.id??null],
  )
  return (
    <Page title={title}>
      {path==='gazette'&&a&&await mayDraftGazette(pool(),a)&&<Panel title="À la plume des chroniqueurs"><p>Les témoignages recueillis au fil de vos voyages et de vos rencontres peuvent devenir les nouvelles de l'Imperium. La rédaction relit chaque article avant sa parution.</p><a className="button" href="/bibliotheque/contribuer?collection=gazette">Soumettre un article à la Gazette</a></Panel>}
      {commercialDesk&&path==='gazette'&&<Panel title="Gazette commerciale"><p>Les annonces et recherches de fournisseurs des personnages sont accessibles dans les Comptoirs.</p><a href="/jeu/comptoirs-affaires?vue=gazette">Lire la Gazette commerciale</a></Panel>}
      {encounterDesk && <nav className="player-local" aria-label="Rencontres en jeu"><a href="/jeu/rencontres">Calendrier et inscriptions</a><a href="/jeu/politique?vue=saison">Mes invitations</a></nav>}
      <Panel>
        {text[path] && <p>{text[path]}</p>}
        {path === 'securite' &&
          Object.entries(practicalNotes).map(([title, notes]) => (
            <details className="record" key={title}>
              <summary>{title}</summary>
              {notes.map((note) => (
                <p key={note}>{note}</p>
              ))}
            </details>
          ))}
        {works.length ? (
          <Listing
            items={works.map((w) => ({ href: '/bibliotheque/articles/' + w.id, title: w.title }))}
          />
        ) : (
          !text[path] && (
            <Empty>
              {path === 'gazette' ? 'Le prochain numéro de la Gazette paraîtra ici.' : 'Aucune rencontre n’est annoncée pour le moment.'}
            </Empty>
          )
        )}
      </Panel>
    </Page>
  )
}
