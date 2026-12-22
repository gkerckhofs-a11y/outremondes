import { rows,type Db } from './db'
import type {Material} from './economy-rules'

export type Quote={resource:Material;cycle:number;units:number;credits:number;sales:number}
export async function marketHistory(db:Db,known:string[]){
  // Agrégats uniquement. Aucun identifiant de compte ou prix d'annonce dans les cours.
  return rows<Quote>(db,`WITH periods AS (
    SELECT resource,cycle,sum(quantity)::float8 units,sum(price)::float8 credits,count(*)::int sales,
      row_number() OVER(PARTITION BY resource ORDER BY cycle DESC) AS position
    FROM eco_offers o WHERE state='vendue' AND NOT EXISTS (SELECT FROM eco_private_deals d WHERE d.sale=o.id) AND fief=ANY($1::text[]) GROUP BY resource,cycle
  ) SELECT resource,cycle,units,credits,sales FROM periods WHERE position<=8 ORDER BY cycle DESC,resource`,[known])
}

// Les ordres exécutés figurent déjà dans eco_offers. Le carnet public ne montre que les besoins ouverts.
export async function orderBook(db:Db,cycle:number,known:string[],managedHouse:string|null){
  return rows(db,`SELECT b.id,b.house,b.actor,b.fief,b.resource,b.quantity,b.price,b.state,
    CASE WHEN h.listed OR b.house=$3 THEN h.name END AS buyer,
    CASE WHEN b.fief=ANY($2::text[]) THEN f.name END AS depot
    FROM eco_buy_orders b JOIN fiefs f ON f.id=b.fief JOIN houses h ON h.id=b.house
    WHERE b.cycle=$1 AND ((b.state='ouvert' AND b.fief=ANY($2::text[])) OR b.house=$3)
    ORDER BY (b.state='ouvert') DESC,b.price::numeric/b.quantity DESC,b.created_at,b.id`,
    [cycle,known,managedHouse])
}
