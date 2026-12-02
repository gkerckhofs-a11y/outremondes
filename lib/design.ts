import sharp from 'sharp'
import { validArms, contrast } from './armorial'
import { shieldSvg } from './armorial-server'
import { one, field, requireThat, type Fields, type Actor, type Db } from './db'
export async function saveDesign(db: Db, a: Actor, house: string, f: Fields) {
  if (f.composition) {
    let v: unknown
    try {
      v = JSON.parse(f.composition)
    } catch {}
    requireThat(
      validArms(v) && contrast(v) >= 3,
      'blason',
      'Choisissez une composition lisible avec des couleurs contrastées.',
    )
    if (
      !(await one(db, 'SELECT 1 FROM founding_designs WHERE house=$1 AND composition=$2::jsonb', [
        house,
        v,
      ]))
    ) {
      const bytes = await sharp(Buffer.from(shieldSvg(v)))
        .webp()
        .toBuffer()
      const m = await one(db, 'INSERT INTO media(owner,bytes) VALUES($1,$2) RETURNING id', [
        a.id,
        bytes,
      ])
      await db.query(
        'INSERT INTO founding_designs(house,composition) VALUES($1,$2) ON CONFLICT(house) DO UPDATE SET composition=excluded.composition,pending_image=NULL',
        [house, v],
      )
      await db.query('UPDATE houses SET image=$2 WHERE id=$1', [house, m!.id])
    }
  }
  if ('origines' in f)
    await db.query(
      `INSERT INTO founding_designs(house,lineage,branch,origins) VALUES($1,$2,$3,$4)
    ON CONFLICT(house) DO UPDATE SET lineage=excluded.lineage,branch=excluded.branch,origins=excluded.origins`,
      [
        house,
        field(f, 'lignage', 100, false),
        field(f, 'branche', 100, false),
        field(f, 'origines', 2000, false),
      ],
    )
}
