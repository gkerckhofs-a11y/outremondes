import { createHash } from 'node:crypto'
import { chartedWorlds } from './atlas'
import { glossary, glossaryUrl } from './lecture'
import { rows, type Db } from './db'
import { imperialOffices, imperialRecipe, governmentPath } from './imperial-appointments'
import { meetingRules } from './aura-meetings'
import { memberSql } from './politics'
import type { OracleAnswer } from './oracle-corpus'

function publicFact(key: string, href: string, label: string, title: string, lines: string[], revision?: unknown) {
  const version = createHash('sha256').update(JSON.stringify([key,href,lines,revision])).digest('hex')
  const answer: OracleAnswer = { title,lines,kind:'verset',version,sources:[{ key,href,label,fingerprint:version }] }
  return { answer,topics:'' }
}

type Office = keyof typeof imperialOffices
export async function oraclePublicFacts(db: Db) {
  const facts = new Map<string,ReturnType<typeof publicFact>>()
  const meeting = await meetingRules(db)
  if (meeting) facts.set('aura-rencontres',publicFact(
    'aura-rencontres','/jeu/rencontres','Vie impériale · Rencontres',
    'Verset des présences',[
      'Tu peux gagner de l’Aura en participant à une rencontre dont le sceau de présence a été approuvé par la Régie.',
      `Le barème de référence est de ${meeting.reward} points. Le sceau précise la récompense de la rencontre.`,
      `Il faut au moins ${meeting.minimum} présences reconnues. Le nombre de gains par personnage et par cycle est plafonné à ${meeting.maximum_per_cycle}.`,
    ],meeting.version,
  ))
  for (const world of await chartedWorlds(db)) {
    const key = 'atlas-'+world.id
    const lines = [
      world.name+' figure dans l’Atlas impérial, dans le système '+world.system+'.',
      world.noticeOnly ? world.record.geography : 'Ressources répertoriées : '+world.sheet.resources,
      !world.noticeOnly && world.record.geography,
    ].filter((line):line is string=>typeof line==='string' && line.length>0)
    facts.set(key,{...publicFact(key,world.sheet.href,'Atlas impérial · '+world.name,world.name,lines),topics:world.name})
  }
  for (const term of glossary) {
    const key = 'lexique-'+term.id
    const entry = publicFact(key,glossaryUrl(term.id),'Lexique impérial · '+term.term,term.term,
      [term.short,term.definition])
    facts.set(key,{answer:{...entry.answer,kind:'documentaire'},topics:[term.term,...term.aliases].join('|')})
  }
  if (!await imperialRecipe(db)) return facts
  const holders = await rows<{office:Office; document:string; name:string}>(db,`
    SELECT n.office,n.document,p.sheet->>'nom' AS name
    FROM imperial_appointments n
    JOIN political_texts t ON t.id=n.document
    JOIN people p ON p.id=n.nominee AND p.published
    JOIN (${memberSql}) active ON active.person=n.nominee AND active.account=n.nominee_account
    WHERE n.state='en fonction' AND t.state='publié' AND nullif(p.sheet->>'nom','') IS NOT NULL
  `)
  for (const {office,document,name} of holders) {
    const key = 'titulaire-'+office, label = imperialOffices[office].title
    facts.set(key,publicFact(key,governmentPath,'Registre des grandes charges · '+label,'Verset de la grande charge',[
      `Le registre des grandes charges reconnaît ${name} à la charge de ${label}.`,
      'Consulte le registre du Gouvernement impérial pour connaître les fonctions de cette charge.',
    ],document))
  }
  return facts
}
