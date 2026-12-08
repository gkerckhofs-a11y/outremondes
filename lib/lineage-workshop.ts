import { publicPeople } from './community'
import { one, rows, type Db } from './db'
import type { Professional } from './professional'

export const workshopPath='/jeu/lignages'
export const lineageOfficePath='/regie/lignages'
export const lineageSkills=['ARCHIVES','HERALDIQUE','CHRONIQUE','CONTRATS','RENSEIGNEMENTS','PROTOCOLE']
export const lineagePractitioner=(person: Professional) => person.profession==='HERAUT'
  && person.skills.some(skill=>skill==='ARCHIVES'||skill==='HERALDIQUE')

export const lineageRecipe=(db: Db) => process.env.OUTRECIEL_LIGNAGES_RECETTE==='1'
  && process.env.CAMPAIGN_KIND==='test'
  ? one(db,"SELECT 1 FROM campaign WHERE kind='test'").then(Boolean) : Promise.resolve(false)

export function visibleLineagePeople(db:Db) {
  return rows<{id:string;nom:string;house:string;maison:string;historical:boolean;aliases:string[]}>(db,`
    SELECT DISTINCT ON (id) person.id,person.nom,person.house,person.maison,person.historical,
      ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(people.sheet->'aliasPublics')='array'
        THEN people.sheet->'aliasPublics' ELSE '[]'::jsonb END)) aliases
    FROM (${publicPeople}) person JOIN people ON people.id=person.id ORDER BY person.id`)
}
