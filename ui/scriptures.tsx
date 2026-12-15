import { OracleSky } from './oracle-sky'
import { SacredBookCover } from './sacred-books'
import { notFound } from 'next/navigation'
import { findSacredLines, sacredLines, sacredVolumes, sacredChapters, sacredChapterHref, sacredChapterKey, sacredDisplayText, integralSouffleEnabled, sacredForeword, sacredVolumeIntroduction } from '../lib/sacred-edition'
import { Page, type Search } from './shared'
import { ScripturePrint } from './scripture-copy'

export function Scriptures({q,revelations=false}:{q:Search;revelations?:boolean}){
  if(process.env.OUTRECIEL_V51_EDITORIAL!=='1') notFound()
  const print=q.impression==='1'
  const integral=integralSouffleEnabled()
  const all=sacredLines()
  const volumes=sacredVolumes.filter(t=>all.some(v=>v.tradition===t.id))
  const selected=print?undefined:volumes.find(t=>t.id===q.tradition)?.id
  const chapters=sacredChapters()
  const chapter=print?undefined:chapters.find(c=>c.key===q.chapitre&&(!selected||c.tradition===selected))
  const term=print?'':(q.q||'').trim().slice(0,120)
  const unmatchedChapter=!print && Boolean(q.chapitre) && !chapter
  const lines=unmatchedChapter ? [] : findSacredLines(term,selected,chapter?.key)
  const shown=chapters.filter(c=>lines.some(v=>sacredChapterKey(v)===c.key))
  const position=chapter?chapters.findIndex(c=>c.key===chapter.key):-1
  const previous=position>0?chapters[position-1]:undefined
  const next=position>=0?chapters[position+1]:undefined
  const filterChapters=selected?sacredChapters(selected):chapters
  return <div className="scriptures souffle-reader"><Page title="Les Saintes Écritures du Souffle" kicker="Grande Bibliothèque impériale" hideBanner={!print}
    intro="Trois voix, une lumière, nul ne possède le silence.">
    {!print&&<OracleSky compact title="Les Saintes Écritures du Souffle" caption="Trois voix, une lumière, nul ne possède le silence."/>}
    {!print&&<div className="souffle-intro">
      <SacredBookCover volume="scriptures"/>
      <div><p className="souffle-lead">{integral?'Les paroles transmises par les trois traditions, les chants et les prières de leurs communautés.':'Les paroles attribuées à Naëra, Éren et Ilyr.'}</p>
        <p>{integral?'Trois recueils, trois chemins, et des paroles que les mondes choisissent de prononcer ensemble.':'Chaque tradition conserve sa propre lecture.'}</p>
        <p className="souffle-small">{all.length} versets et lignes · {chapters.length} chapitres et chants</p>
        <nav className="souffle-tools" aria-label="Éditions et bibliothèque">
          <a href={sacredChapterHref(chapters[0])}>Commencer la lecture</a>
          <a href="/bibliotheque/monde-3">Histoire et traditions du Souffle</a>
          <a href="/bibliotheque/ecritures?impression=1">Édition imprimable</a>
          <a href="/bibliotheque">Grande Bibliothèque</a>
          {revelations&&<a href="/bibliotheque/revelations">Livre des Révélations</a>}
        </nav>
      </div>
    </div>}
    {print&&<div className="scriptures-tools"><ScripturePrint/></div>}
    {!print&&<details className="souffle-index" open={!chapter&&!term}>
      <summary>Table des livres et des chapitres</summary>
      <nav aria-label="Sommaire des Écritures">
        <a href="/bibliotheque/ecritures">Tout lire</a>
        {volumes.map(t=><div key={t.id} className="souffle-index-volume">
          <h3><a href={'/bibliotheque/ecritures?tradition='+t.id}>{t.book}</a></h3>
          <p>{t.note}</p>
          <ol>{chapters.filter(c=>c.tradition===t.id).map(c=><li key={c.key}>
            <a href={sacredChapterHref(c)} aria-current={chapter?.key===c.key?'page':undefined}>{c.title}</a>
          </li>)}</ol>
        </div>)}
      </nav>
    </details>}
    {!print&&<details className="souffle-index souffle-search" open={Boolean(term)}>
      <summary>Rechercher dans les Écritures</summary>
      <form className="search" role="search" action="/bibliotheque/ecritures">
        <label>Rechercher un mot ou une référence<input type="search" name="q" defaultValue={term} maxLength={120}/></label>
        <label>Recueil<select name="tradition" defaultValue={selected||''}>
          <option value="">Tous</option>{volumes.map(t=><option key={t.id} value={t.id}>{t.book}</option>)}
        </select></label>
        <label>Chapitre<select name="chapitre" defaultValue={chapter?.key||''}>
          <option value="">Tous</option>{filterChapters.map(c=><option key={c.key} value={c.key}>{c.title}</option>)}
        </select></label><button className="button">Afficher</button>
      </form>
      {term&&<p role="status">{lines.length} {lines.length===1?'verset':'versets'} pour « {term} ».</p>}
    </details>}
    {chapter&&!print&&<nav className="souffle-turn" aria-label="Tourner la page">
      {previous?<a rel="prev" href={sacredChapterHref(previous)}>← Chapitre précédent</a>:<span/>}
      <span>{position+1} / {chapters.length}</span>
      {next?<a rel="next" href={sacredChapterHref(next)}>Chapitre suivant →</a>:<span/>}
    </nav>}
    <div className="souffle-paper">
      {integral && !chapter && !term && !selected && !unmatchedChapter && <section className="souffle-foreword">
        <h2>{sacredForeword.title}</h2>
        {sacredForeword.paragraphs.map(paragraph=><p key={paragraph}>{paragraph}</p>)}
      </section>}
      {volumes.map(volume=>{
        const own=shown.filter(c=>c.tradition===volume.id)
        if(!own.length)return null
        const introduction=integral && !chapter && !term ? sacredVolumeIntroduction(volume.id) : undefined
        return <div key={volume.id} className="souffle-volume">
          <header className="souffle-volume-heading"><p>{introduction?.subtitle ?? volume.note}</p><h2>{volume.book}</h2><span aria-hidden="true">✦</span></header>
          {introduction && <div className="souffle-volume-intro">
            {introduction.paragraphs.map(paragraph=><p key={paragraph}>{paragraph}</p>)}
          </div>}
          {own.map(c=><article key={c.key} className="souffle-chapter" aria-label={volume.name+' · '+c.title}>
            <header><h3>{c.title}</h3></header>
            <div className="souffle-verses">
              {lines.filter(v=>sacredChapterKey(v)===c.key).map(v=><p className="souffle-verse" key={v.id} id={v.id}>
                <sup aria-hidden="true">{v.number}</sup> <span className="souffle-sr-only">{v.reference}. </span>{sacredDisplayText(v)}
              </p>)}
            </div>
            <div className="souffle-ornament" aria-hidden="true">✧</div>
          </article>)}
        </div>
      })}
      {!lines.length&&<p className="souffle-empty">{unmatchedChapter
        ? <>Ce chapitre n’est pas disponible dans ce recueil. <a href="/bibliotheque/ecritures">Revenir au sommaire</a></>
        : 'Aucun passage ne correspond à cette recherche.'}</p>}
    </div>
    {chapter&&!print&&<nav className="souffle-turn" aria-label="Continuer la lecture">
      {previous?<a rel="prev" href={sacredChapterHref(previous)}>← Chapitre précédent</a>:<span/>}
      <a href="/bibliotheque/ecritures">Livre complet</a>
      {next?<a rel="next" href={sacredChapterHref(next)}>Chapitre suivant →</a>:<span/>}
    </nav>}
  </Page></div>
}
