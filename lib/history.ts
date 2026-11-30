import canon from '../data/lignages.json'
import { checkCampaign, type Db } from './db'

export async function historicalReferences(db: Db) {
  await checkCampaign(db)
  for (const p of canon.people) {
    await db.query(
      "INSERT INTO people(id,house,historical,state,published,sheet) VALUES($1,$2,true,'historique',true,$3) ON CONFLICT(id) DO NOTHING",
      [
        p.id,
        p.house,
        { nom: p.name, présentation: p.description, source: p.source.split(' An ')[0] },
      ],
    )
  }
  for (const link of canon.links) {
    await db.query(
      "INSERT INTO family(id,a,b,kind,source,state) VALUES($1,$2,$3,$4,$5,'reconnu') ON CONFLICT(id) DO NOTHING",
      [link.id, link.a, link.b, link.kind, link.source],
    )
  }
}
