const books = {
  scriptures: {
    href:'/bibliotheque/ecritures',
    title:'Saintes Écritures du Souffle',
    illustration:'/art/chroniques/ilyr-sous-l-arche.webp',
  },
  revelations: {
    href:'/bibliotheque/revelations',
    title:'Livre des Révélations',
    illustration:'/art/nexus/oracle.webp',
  },
}

export function SacredBookCover({ volume }: { volume:keyof typeof books }) {
  const { illustration } = books[volume]
  return <div className={'sacred-book-cover '+volume} aria-hidden="true">
    <img src={illustration} alt="" width="360" height="240" loading="lazy" />
  </div>
}

export function SacredBooks({ revelations, covers = true }: { revelations:boolean; covers?:boolean }) {
  const volumes = revelations ? ['scriptures','revelations'] as const : ['scriptures'] as const
  return <section className="sacred-books" aria-labelledby="sacred-books-title">
    <h3 id="sacred-books-title">Les livres sacrés</h3>
    <div>{volumes.map(volume => <a key={volume} href={books[volume].href}>
      {covers && <SacredBookCover volume={volume} />}
      <span>{books[volume].title}</span>
    </a>)}</div>
  </section>
}
