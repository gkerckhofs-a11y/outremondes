import { SacredBookCover } from './sacred-books'
import { notFound } from 'next/navigation'
import { findScriptures, scriptureHref, traditions, type Tradition } from '../lib/scriptures'
import { Page, Panel, type Search } from './shared'
import { ScriptureCopy, ScripturePrint } from './scripture-copy'

export function Scriptures({ q, revelations=false }: { q:Search;revelations?:boolean }) {
  if (process.env.OUTRECIEL_V51_EDITORIAL!=='1') notFound()
  const print=q.impression==='1'
  const selected=print ? undefined : traditions.find(t=>t.id===q.tradition)?.id as Tradition|undefined
  const chapter=!print && /^(?:naera|eren|ilyr)-[1-4]$/.test(q.chapitre||'') &&
    (!selected||q.chapitre.startsWith(selected+'-')) ? q.chapitre : undefined
  const term=print ? '' : (q.q||'').trim().slice(0,120)
  const verses=findScriptures(term,selected,chapter)
  const chapters=[...new Map(findScriptures('',selected).map(v=>[
    v.tradition+'-'+v.chapter,{key:v.tradition+'-'+v.chapter,label:v.chapterTitle}])).values()]
  return <div className="scriptures"><Page title="Les Saintes Écritures du Souffle" kicker="Grande Bibliothèque impériale"
    intro="Les paroles attribuées à Naëra, Éren et Ilyr, reproduites depuis le Livre du Souffle. Chaque tradition conserve sa propre lecture.">
    <p className="scriptures-tools"><a href="/bibliotheque/monde-3">Lire le Livre du Souffle et ses commentaires historiques</a>
      {' · '}<a href="/bibliotheque/ecritures?impression=1">Édition intégrale imprimable</a>
      {print&&<ScripturePrint/>}</p>
    {!print&&<SacredBookCover volume="scriptures" />}
    {!print&&<nav className="actions" aria-label="Grande Bibliothèque">
      <a href="/bibliotheque">Grande Bibliothèque</a>
      {revelations && <a href="/bibliotheque/revelations">Livre des Révélations</a>}
    </nav>}
    {!print&&<Panel title="Chercher et parcourir">
      <form className="search" role="search" action="/bibliotheque/ecritures">
        <label>Rechercher dans les versets<input type="search" name="q" defaultValue={term} maxLength={120}/></label>
        <label>Tradition<select name="tradition" defaultValue={selected||''}>
          <option value="">Toutes</option>{traditions.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
        </select></label>
        <label>Chapitre<select name="chapitre" defaultValue={chapter||''}>
          <option value="">Tous</option>{chapters.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}
        </select></label>
        <button className="button">Afficher</button>
      </form>
      <nav aria-label="Traditions des Écritures">
        <a href="/bibliotheque/ecritures">Tout lire</a>{traditions.map(t=><a key={t.id}
          href={'/bibliotheque/ecritures?tradition='+t.id}>{t.book}</a>)}
      </nav>
      {term && <p role="status">{verses.length} {verses.length===1?'verset':'versets'} pour « {term} ».</p>}
    </Panel>}
    {traditions.filter(t=>!selected||t.id===selected).map(t=>{
      const own=verses.filter(v=>v.tradition===t.id)
      return own.length>0&&<Panel key={t.id} title={t.book}>
        {[1,2,3,4].map(n=>{
          const chapterVerses=own.filter(v=>v.chapter===n)
          if (!chapterVerses.length) return null
          return <section key={n} aria-label={chapterVerses[0].chapterTitle}>
            <h3>{chapterVerses[0].chapterTitle}</h3>
            {chapterVerses.map(v=><blockquote id={v.id} key={v.id}>
              <p>{v.text}</p>
              <footer>{v.reference} · <a href={scriptureHref(v)}>Lien de citation</a> <ScriptureCopy id={v.id}/></footer>
            </blockquote>)}
          </section>
        })}
      </Panel>
    })}
    {!verses.length&&<p>Aucun verset ne correspond à ces critères.</p>}
  </Page></div>
}
