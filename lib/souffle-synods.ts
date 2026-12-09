import { one, rows, type Db } from './db'

export function diocesanBishop(db: Db, person: string, diocese: string) {
  return one(db,`SELECT 1 FROM souffle_offices_v51
    WHERE holder=$1 AND tradition='naera' AND role='évêque' AND state='active' AND lower(place)=lower($2)`,
    [person,diocese])
}

export function bishopDioceses(db: Db, person: string) {
  return rows<{id:string; place:string}>(db,`SELECT id,place FROM souffle_offices_v51
    WHERE holder=$1 AND tradition='naera' AND role='évêque' AND state='active' ORDER BY place,id`,[person])
}

export function diocesanElectors(db: Db, diocese: string) {
  return rows(db,`SELECT o.id,o.holder,o.tradition FROM souffle_offices_v51 o
    JOIN pro_players p ON p.id=o.holder AND p.profession='DESSERVANT'
    WHERE o.tradition='naera' AND o.role IN ('évêque','desservant') AND o.state='active' AND lower(o.place)=lower($1)
    ORDER BY (o.role='évêque'),o.id`,[diocese])
}
