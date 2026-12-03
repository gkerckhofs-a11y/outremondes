import { field, one, requireThat, rows, type Db, type Fields } from './db'

export type EditionImage = { position: number; afterParagraph: number | null; caption: string; credit: string; alt: string }
export type ImageUpload = { slot: number; decode: () => Promise<Buffer> }
export const editionImageList = `COALESCE((SELECT jsonb_agg(jsonb_build_object(
  'position',i.position,'afterParagraph',i.after_paragraph,'caption',i.caption,'credit',i.credit,'alt',i.alt) ORDER BY i.position)
  FROM edition_images i WHERE i.work=e.work AND i.version=e.version),'[]'::jsonb) AS illustrations`

export async function saveEditionImages(db: Db, work: string, version: number, account: string,
  mandate: boolean, base: number, f: Fields, uploads: ImageUpload[]) {
  requireThat(uploads.length <= 4 && uploads.every(u => Number.isInteger(u.slot) && u.slot >= 0 && u.slot < 4)
    && new Set(uploads.map(u => u.slot)).size === uploads.length, 'illustrations', 'Ajoutez jusqu’à quatre images par envoi.')
  const source = f.illustrationsDepuis ? Number(f.illustrationsDepuis) : base
  let position = 1
  const paragraph = (raw?: string) => {
    if (!raw) return null
    requireThat(/^[1-9]\d{0,4}$/.test(raw),'placement','Choisissez un numéro de paragraphe positif ou laissez le champ vide.')
    return Number(raw)
  }
  const add = (image: string, caption: string, credit: string, alt: string, after: number | null) => db.query(
    'INSERT INTO edition_images(work,version,position,image,caption,credit,alt,after_paragraph) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
    [work, version, position++, image, caption, credit, alt, after])
  if (source) {
    requireThat(Number.isSafeInteger(source) && source > 0 && source < version && await one(db,
      "SELECT 1 FROM editions WHERE work=$1 AND version=$2 AND (author=$3 OR state='publié' OR $4::boolean)",
      [work,source,account,mandate]), 'illustrations', 'La version de départ des images est indisponible.')
    for (const i of await rows(db, 'SELECT * FROM edition_images WHERE work=$1 AND version=$2 ORDER BY position', [work,source])) {
      if (f['retirer_' + i.position] === 'oui') continue
      const value = (key: string, old: string, max: number) => f[key] === undefined ? old : field(f,key,max)
      await add(i.image,value('legende_'+i.position,i.caption,300),value('credit_'+i.position,i.credit,200),value('alt_'+i.position,i.alt,400),
        f['apres_'+i.position] === undefined ? i.after_paragraph : paragraph(f['apres_'+i.position]))
    }
  }
  for (const u of uploads) {
    const caption = field(f,'nouvelleLegende_' + u.slot,300), credit = field(f,'nouveauCredit_' + u.slot,200)
    const alt = field(f,'nouvelAlt_' + u.slot,400,false) || caption
    const saved = await one(db, 'INSERT INTO library_images(bytes) VALUES($1) RETURNING id', [await u.decode()])
    await add(saved!.id,caption,credit,alt,paragraph(f['nouveauParagraphe_' + u.slot]))
  }
}
export async function editionImageBytes(db: Db, work: string, version: number, position: number,
  account: string | null, reviewScopes: Record<string,string>) {
  return one(db, `SELECT b.bytes FROM edition_images i JOIN library_images b ON b.id=i.image
    JOIN editions e ON e.work=i.work AND e.version=i.version JOIN works w ON w.id=e.work
    WHERE i.work=$1 AND i.version=$2 AND i.position=$3 AND NOT w.hidden AND
      ((e.state='publié' AND w.public_version IS NOT NULL) OR e.author=$4 OR
        EXISTS(SELECT 1 FROM mandates m WHERE m.account=$4 AND m.role='éditer'
          AND m.scope=($5::jsonb ->> w.category)))`,[work,version,position,account,JSON.stringify(reviewScopes)])
}
