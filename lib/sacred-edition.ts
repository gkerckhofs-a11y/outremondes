import extension from '../data/scriptures-extension.json'
import { searchForm } from './lecture'
import { scriptures, traditions, type Tradition, type Verse } from './scriptures'

export type SacredTradition = Tradition | 'commun'
export type SacredLine = Omit<Verse, 'tradition'> & {
  tradition: SacredTradition
  foundational: boolean
}
export const sacredVolumes = [
  { ...traditions[0], note:'La Première Parole · Garde, devoir et justice' },
  { ...traditions[1], note:'La Voie intérieure · Conscience, hospitalité et mémoire' },
  { ...traditions[2], note:'L’Ascension · Savoir, création et devenir' },
  { id:'commun', name:'Trois Lampes', book:'Chants et prières des Trois Lampes', note:'Paroles des communautés, distinctes des écrits prophétiques' },
] as const
export const sacredForeword=extension.foreword
export function sacredVolumeIntroduction(id:SacredTradition) {
  return extension.volumes.find(volume=>volume.id===id)?.introduction
}
const roman = ['','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII']
export const integralSouffleEnabled = () => process.env.OUTRECIEL_SOUFFLE_INTEGRAL === '1'
export const foundationalLines: SacredLine[] = scriptures.map(v=>({...v,foundational:true}))

// The original 48 lines are still obtained from monde-3.json by the existing extractor.
// This separate, versioned edition cannot change their spelling, IDs, chapter numbers or hashes.
export function extractExtension(): SacredLine[] {
  if (extension.edition!=='souffle-integral-v1') throw new Error('Édition du Souffle inconnue.')
  const out: SacredLine[]=[]
  const seen=new Set<string>()
  for(const volume of extension.volumes){
    const info=sacredVolumes.find(v=>v.id===volume.id)
    if(!info || seen.has(volume.id) || info.book!==volume.title) throw new Error('Recueil du Souffle incohérent.')
    seen.add(volume.id)
    const common=info.id==='commun'
    if(volume.chapters.length!==(common?6:8)) throw new Error('Chapitres du Souffle incomplets.')
    volume.chapters.forEach((c,i)=>{
      if(c.chapter!==i+(common?1:5) || !c.title.trim() || c.verses.length!==(common?8:12))
        throw new Error('Numérotation du Souffle incohérente.')
      c.verses.forEach((text,j)=>{
        if(typeof text!=='string' || !text.trim() || text!==text.trim()) throw new Error('Verset du Souffle vide ou incorrect.')
        out.push({id:`${info.id}-${c.chapter}-${j+1}`,tradition:info.id,chapter:c.chapter,chapterTitle:c.title,
          number:j+1,reference:`${info.name} ${roman[c.chapter]}, ${j+1}`,text,foundational:false})
      })
    })
  }
  if(seen.size!==4 || out.length!==336 || new Set(out.map(v=>v.id)).size!==out.length ||
    out.some(v=>foundationalLines.some(b=>b.id===v.id))) throw new Error('Corpus du Souffle incomplet ou identifiant en double.')
  return out
}
export const supplementaryLines = extractExtension()
export function sacredLines() {
  const lines=integralSouffleEnabled() ? [...foundationalLines,...supplementaryLines] : [...foundationalLines]
  return lines.sort((a,b)=>sacredVolumes.findIndex(v=>v.id===a.tradition)-sacredVolumes.findIndex(v=>v.id===b.tradition)
    || a.chapter-b.chapter || a.number-b.number)
}
export function sacredChapterKey(line: SacredLine) { return `${line.tradition}-${line.chapter}` }
export function sacredChapters(selected?:SacredTradition) {
  return [...new Map(sacredLines().filter(v=>!selected||v.tradition===selected).map(v=>[
    sacredChapterKey(v),{key:sacredChapterKey(v),title:v.chapterTitle,tradition:v.tradition,chapter:v.chapter,firstId:`${v.tradition}-${v.chapter}-1`,foundational:v.foundational},
  ])).values()]
}
export function sacredChapterHref(c: {key:string;tradition:SacredTradition;firstId:string}) {
  return `/bibliotheque/ecritures?tradition=${c.tradition}&chapitre=${c.key}#${c.firstId}`
}
export function sacredLineHref(v:SacredLine){
  // Historical direct links MUST still work on the complete default reader.
  return v.foundational ? `/bibliotheque/ecritures#${v.id}` :
    `/bibliotheque/ecritures?tradition=${v.tradition}&chapitre=${sacredChapterKey(v)}#${v.id}`
}
export function sacredDisplayText(v:SacredLine) {
  // Presentation only; original canonical strings and references are unchanged.
  return v.foundational ? v.text.replace(/^(?:(?:I|II|III|IV), )?[1-4]\. /,'') : v.text
}
// The normalized input keeps reference recognition identical in the reader and the Oracle.
const referencePattern = /\b(naera|eren|ilyr|trois lampes|chant(?: des trois lampes)?) +([0-9]+|[ivxlcdm]+) +([0-9]+)\b/gu
export function sacredReferenceKeys(normalized:string) {
  return [...normalized.matchAll(referencePattern)].map(([,name,chapter,number])=>{
    const volume=name==='naera' || name==='eren' || name==='ilyr' ? name : 'commun'
    const chapterNumber=/^\d+$/u.test(chapter) ? Number(chapter) : roman.indexOf(chapter.toUpperCase())
    return volume+'-'+chapterNumber+'-'+Number(number)
  })
}

export function findSacredLines(query:string,tradition?:SacredTradition,chapter?:string){
  const needle=searchForm(query.trim().slice(0,120))
  const references=sacredReferenceKeys(needle.replace(/[^a-z0-9]+/gu,' ').trim())
  return sacredLines().filter(v=>(!tradition||v.tradition===tradition)&&(!chapter||sacredChapterKey(v)===chapter)&&
    (!needle || (references.length ? references.includes(v.id)
      : searchForm([v.reference,v.chapterTitle,sacredDisplayText(v)].join(' ')).includes(needle))))
}
export function expandedScriptureSearchResults(query:string){
  if(process.env.OUTRECIEL_V51_EDITORIAL!=='1'||!query.trim())return []
  return findSacredLines(query).map(v=>({href:sacredLineHref(v),title:v.reference+' · '+v.chapterTitle,detail:v.text}))
}
