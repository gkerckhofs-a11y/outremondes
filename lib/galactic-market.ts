import { rows,type Db } from './db'
import type {Material} from './economy-rules'

export type Quote={resource:Material;cycle:number;units:number;credits:number;sales:number}
export async function marketHistory(db:Db,known:string[]){
  // Agrégats uniquement. Aucun identifiant de compte ou prix d'annonce dans les cours.
  return rows<Quote>(db,`WITH periods AS (
    SELECT resource,cycle,sum(quantity)::float8 units,sum(price)::float8 credits,count(*)::int sales,
      row_number() OVER(PARTITION BY resource ORDER BY cycle DESC) AS position
    FROM eco_offers WHERE state='vendue' AND fief=ANY($1::text[]) GROUP BY resource,cycle
  ) SELECT resource,cycle,units,credits,sales FROM periods WHERE position<=8 ORDER BY cycle DESC,resource`,[known])
}
