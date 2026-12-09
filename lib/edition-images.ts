import { one, type Db } from './db'

export type EditionImage = { position: number; afterParagraph: number | null; caption: string; credit: string; alt: string; illustratorName?: string | null }
export type ImageUpload = { slot: number; decode: () => Promise<Buffer> }
export const editionImageList = `COALESCE((SELECT jsonb_agg(jsonb_build_object(
  'position',i.position,'afterParagraph',i.after_paragraph,'caption',i.caption,'credit',i.credit,'alt',i.alt,
  'illustratorName',i.illustrator_name) ORDER BY i.position)
  FROM edition_images i WHERE i.work=e.work AND i.version=e.version),'[]'::jsonb) AS illustrations`

export async function copyEditionImages(db: Db, work: string, previous: number, version: number) {
  await db.query(`INSERT INTO edition_images(work,version,position,image,caption,credit,alt,after_paragraph,illustrator,illustrator_name)
    SELECT work,$3,position,image,caption,credit,alt,after_paragraph,illustrator,illustrator_name
    FROM edition_images WHERE work=$1 AND version=$2`, [work, previous, version])
}
export async function editionImageBytes(db: Db, work: string, version: number, position: number,
  account: string | null, reviewScopes: Record<string,string>, mayReview = true) {
  return one(db, `SELECT b.bytes FROM edition_images i JOIN library_images b ON b.id=i.image
    JOIN editions e ON e.work=i.work AND e.version=i.version JOIN works w ON w.id=e.work
    WHERE i.work=$1 AND i.version=$2 AND i.position=$3 AND NOT w.hidden AND
      ((e.state='publié' AND w.public_version IS NOT NULL) OR e.author=$4 OR
        EXISTS(SELECT 1 FROM edition_coauthors c WHERE c.work=e.work AND c.version=e.version AND c.account=$4) OR
        EXISTS(SELECT 1 FROM edition_illustrators d WHERE d.work=e.work AND d.version=e.version AND d.account=$4) OR
        ($6 AND EXISTS(SELECT 1 FROM mandates m WHERE m.account=$4 AND m.role='éditer'
          AND m.scope=($5::jsonb ->> w.category))))`,[work,version,position,account,JSON.stringify(reviewScopes),mayReview])
}
