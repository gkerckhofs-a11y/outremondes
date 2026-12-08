import source from '../data/books/monde-3.json'
import { searchForm } from './lecture'

export const traditions = [
  { id:'naera', name:'Naëra', book:'Le Livre des Serments', marker:'Le Livre des Serments — Extraits des Écritures' },
  { id:'eren', name:'Éren', book:'Les Veilles d’Éren', marker:'Les Veilles d’Éren — Extraits des Écritures' },
  { id:'ilyr', name:'Ilyr', book:'Les Fragments d’Ilyr', marker:'Fragments d’Ilyr — Extraits des Écritures' },
] as const
export type Tradition = typeof traditions[number]['id']
export type Verse = { id:string; tradition:Tradition; chapter:number; chapterTitle:string;
  number:number; reference:string; text:string }

// Reuse the published source verbatim. Missing or reordered verses fail loudly in recipe.
export function extractScriptures(body: readonly (readonly string[])[]): Verse[] {
  const found:Verse[]=[]
  let tradition:typeof traditions[number] | undefined, chapter=0, title='', count=0
  for (const [kind,line] of body) {
    if (kind==='h') {
      const marker=traditions.find(t=>t.marker===line)
      if (marker) { tradition=marker; chapter=0; title=''; count=0; continue }
      if (tradition && count===16) { tradition=undefined; continue }
      if (tradition) {
        if (chapter && count!==chapter*4) throw new Error('Chapitre des Écritures incomplet.')
        if (chapter===4) throw new Error('Chapitre supplémentaire dans les Écritures.')
        title=line; chapter++
      }
      continue
    }
    if (!tradition || kind!=='p') continue
    const match=/^(?:(I|II|III|IV), )?([1-4])\. /.exec(line)
    if (!match) continue
    const number=Number(match[2])
    if (!chapter || count>=16 || number!==(count%4)+1 ||
        (tradition.id==='naera' ? match[1]!==['I','II','III','IV'][chapter-1] : Boolean(match[1])))
      throw new Error('Numérotation des Écritures incohérente.')
    count++
    const reference=tradition.name+' '+['I','II','III','IV'][chapter-1]+', '+number
    found.push({id:`${tradition.id}-${chapter}-${number}`,tradition:tradition.id,
      chapter,chapterTitle:title,number,reference,text:line})
  }
  for (const tradition of traditions)
    if (found.filter(v=>v.tradition===tradition.id).length!==16)
      throw new Error('Les Écritures doivent contenir seize versets par tradition.')
  return found
}

export const scriptures=extractScriptures(source.body)
export const scriptureHref=(verse:Verse)=>'/bibliotheque/ecritures#'+verse.id
export function scriptureSearchResults(term: string) {
  if (process.env.OUTRECIEL_V51_EDITORIAL !== '1' || !term.trim()) return []
  return findScriptures(term).map((verse) => ({
    href: scriptureHref(verse),
    title: verse.reference + ' · ' + verse.chapterTitle,
    detail: verse.text,
  }))
}

export function findScriptures(query:string,tradition?:Tradition,chapterKey?:string) {
  const needle=searchForm(query.trim().slice(0,120))
  return scriptures.filter(v=>(!tradition||v.tradition===tradition) &&
    (!chapterKey||chapterKey===v.tradition+'-'+v.chapter) &&
    (!needle||searchForm(v.reference+' '+v.chapterTitle+' '+v.text).includes(needle)))
}
