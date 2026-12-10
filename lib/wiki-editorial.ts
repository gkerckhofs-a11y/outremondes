import { audit, field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import type { ImageUpload } from './edition-images'
import { canIllustrateWiki, requireWikiProfession, wikiByCategory } from './wiki'

export const wikiCoauthorList = `COALESCE((SELECT jsonb_agg(jsonb_build_object(
  'account',c.account,'person',p.id,'name',COALESCE(c.signer_name,p.sheet->>'nom'),'accepted',c.accepted_at IS NOT NULL)
  ORDER BY COALESCE(c.signer_name,p.sheet->>'nom'),c.account)
  FROM edition_coauthors c JOIN people p ON p.account=c.account
  WHERE c.work=e.work AND c.version=e.version),'[]'::jsonb) AS coauteurs`

export const wikiPublishedCoauthors = `COALESCE((SELECT jsonb_agg(jsonb_build_object('name',c.signer_name)
  ORDER BY c.signer_name,c.account) FROM edition_coauthors c
  WHERE c.work=e.work AND c.version=e.version AND c.accepted_at IS NOT NULL),'[]'::jsonb) AS coauteurs`

export const wikiIllustratorList = `COALESCE((SELECT jsonb_agg(jsonb_build_object(
  'account',i.account,'person',p.id,'name',p.sheet->>'nom') ORDER BY p.sheet->>'nom',i.account)
  FROM edition_illustrators i JOIN people p ON p.account=i.account
  WHERE i.work=e.work AND i.version=e.version),'[]'::jsonb) AS illustrateurs`

export async function copyWikiCollaborators(db: Db, work: string, previous: number, version: number) {
  const params = [work, previous, version]
  await db.query(`INSERT INTO edition_coauthors(work,version,account)
    SELECT c.work,$3,c.account FROM edition_coauthors c JOIN editions e ON e.work=c.work AND e.version=$3
    WHERE c.work=$1 AND c.version=$2 AND c.account<>e.author`, params)
  await db.query(`INSERT INTO edition_illustrators(work,version,account)
    SELECT work,$3,account FROM edition_illustrators WHERE work=$1 AND version=$2`, params)
}

export async function requireWikiAgreements(db: Db, work: string, version: number, reviewer?: string) {
  const document = await one<{ category: string; author: string }>(db, `SELECT w.category,e.author
    FROM works w JOIN editions e ON e.work=w.id WHERE w.id=$1 AND e.version=$2`, [work, version])
  if (!document || !wikiByCategory.has(document.category)) return

  const coauthors = await rows<{ account: string; accepted: boolean }>(db,
    'SELECT account,accepted_at IS NOT NULL AS accepted FROM edition_coauthors WHERE work=$1 AND version=$2',
    [work, version])
  requireThat(coauthors.every(c => c.accepted), 'coauthors_pending',
    'Chaque coauteur doit signer cette version avant sa soumission.')
  if (reviewer) await requireIndependentWikiReviewer(db, work, version, reviewer)
  for (const coauthor of coauthors) await requireWikiProfession(db, coauthor.account, document.category)
}

export async function requireIndependentWikiReviewer(db: Db, work: string, version: number, reviewer: string) {
  const contributor = await one(db, `SELECT 1 FROM editions WHERE work=$1 AND version=$2 AND author=$3
    UNION ALL SELECT 1 FROM edition_coauthors WHERE work=$1 AND version=$2 AND account=$3
    UNION ALL SELECT 1 FROM edition_images WHERE work=$1 AND version=$2 AND illustrator=$3 LIMIT 1`,
    [work, version, reviewer])
  requireThat(!contributor, 'reviewer_conflict',
    'Une personne mandatée qui n’a contribué ni au texte ni aux illustrations doit assurer la relecture.')
}

type Draft = { author: string; title: string; state: string; base_version: number | null; wiki_revision: number }
type WikiWork = { category: string; hidden: boolean; public_version: number | null }

const choices = new Set([
  'inviter-coauteur', 'retirer-coauteur', 'signer-coauteur', 'inviter-illustrateur',
  'retirer-illustrateur', 'déposer-fresques', 'retirer-fresque',
])

function identifier(f: Fields, key: string) {
  const raw = field(f, key, 36)
  requireThat(/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(raw),
    'wiki_identifier', 'Sélectionnez une fiche valide.')
  return raw
}

function integer(f: Fields, key: string, min: number) {
  const raw = field(f, key, 10)
  const value = Number(raw)
  requireThat(/^\d+$/.test(raw) && value >= min && value <= 2147483647,
    'wiki_version', 'Rechargez le brouillon pour sélectionner une version valide.')
  return value
}

async function signerName(db: Db, account: string) {
  const p = await one<{ name: string | null }>(db, "SELECT sheet->>'nom' AS name FROM people WHERE account=$1", [account])
  const name = p?.name?.trim()
  requireThat(name, 'wiki_signature', 'Pour signer, ouvrez une fiche active et renseignez votre nom.')
  return name
}

async function appendFrescos(db: Db, work: string, version: number, actor: string, f: Fields, uploads: ImageUpload[]) {
  requireThat(uploads.length > 0 && uploads.length <= 4 &&
    uploads.every(u => Number.isInteger(u.slot) && u.slot >= 0 && u.slot < 4) &&
    new Set(uploads.map(u => u.slot)).size === uploads.length, 'illustrations', 'Ajoutez une à quatre fresques par envoi.')
  const name = await signerName(db, actor)
  const index = await one<{ position: number }>(db,
    'SELECT COALESCE(max(position),0)+1 AS position FROM edition_images WHERE work=$1 AND version=$2', [work, version])
  let position = index!.position
  for (const upload of uploads) {
    const suffix = upload.slot
    const caption = field(f, 'nouvelleLegende_' + suffix, 300)
    const credit = field(f, 'nouveauCredit_' + suffix, 200)
    const alt = field(f, 'nouvelAlt_' + suffix, 400, false) || caption
    const after = field(f, 'nouveauParagraphe_' + suffix, 5, false)
    requireThat(!after || /^[1-9]\d{0,4}$/.test(after), 'placement',
      'Choisissez un numéro de paragraphe positif ou laissez le champ vide.')
    const image = await one<{ id: string }>(db, 'INSERT INTO library_images(bytes) VALUES($1) RETURNING id', [await upload.decode()])
    await db.query(`INSERT INTO edition_images(work,version,position,image,caption,credit,alt,after_paragraph,illustrator,illustrator_name)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [work, version, position, image!.id, caption, credit, alt, after ? Number(after) : null, actor, name])
    position++
  }
}

export async function wikiEditorialAction(db: Db, a: Actor, f: Fields, uploads: ImageUpload[]): Promise<boolean> {
  if (!choices.has(f.choix)) return false
  const work = identifier(f, 'ouvrage')
  const version = integer(f, 'version', 1)
  const revision = integer(f, 'revision', 0)
  const w = await one<WikiWork>(db, 'SELECT category,hidden,public_version FROM works WHERE id=$1 FOR UPDATE', [work])
  requireThat(w && !w.hidden && wikiByCategory.has(w.category), 'wiki_article', 'Ouvrez un brouillon de l’encyclopédie.')
  const edition = await one<Draft>(db, `SELECT author,title,state,base_version,wiki_revision
    FROM editions WHERE work=$1 AND version=$2 FOR UPDATE`, [work, version])
  requireThat(edition?.state === 'brouillon' && edition.base_version === w.public_version,
    'wiki_draft', 'Cette version n’est plus un brouillon modifiable.')
  requireThat(edition.wiki_revision === revision, 'wiki_revision',
    'Le brouillon a changé. Rechargez la version avant de confirmer l’action.')

  const isAuthor = edition.author === a.id
  if (isAuthor) await requireWikiProfession(db, a.id, w.category)
  if (f.choix === 'signer-coauteur') {
    await requireWikiProfession(db, a.id, w.category)
    const member = await one<{ accepted: boolean }>(db, `SELECT accepted_at IS NOT NULL AS accepted
      FROM edition_coauthors WHERE work=$1 AND version=$2 AND account=$3`, [work, version, a.id])
    requireThat(member, 'wiki_coauthor', 'Seul un coauteur invité peut signer cette version.')
    if (!member.accepted) {
      await db.query(`UPDATE edition_coauthors SET accepted_at=now(),signer_name=$4
        WHERE work=$1 AND version=$2 AND account=$3`, [work, version, a.id, await signerName(db, a.id)])
      await audit(db, a.id, 'édition.signer-coauteur', work)
    }
    return true
  }

  let changed = false
  if (f.choix === 'déposer-fresques') {
    requireThat(await canIllustrateWiki(db, a.id), 'wiki_illustrator', 'Le dépôt de fresques est réservé aux illustrateurs de la Guilde des Arts.')
    requireThat(isAuthor || await one(db, 'SELECT 1 FROM edition_illustrators WHERE work=$1 AND version=$2 AND account=$3', [work, version, a.id]),
      'wiki_illustrator_invitation', 'L’illustrateur doit être invité sur ce brouillon.')
    await appendFrescos(db, work, version, a.id, f, uploads)
    changed = true
  } else {
    requireThat(isAuthor, 'wiki_author', 'Seul l’auteur du brouillon peut gérer les invitations et les fresques.')
    if (f.choix === 'retirer-fresque') {
      const position = integer(f, 'position', 1)
      const removed = await one<{ image: string }>(db,
        'DELETE FROM edition_images WHERE work=$1 AND version=$2 AND position=$3 RETURNING image',
        [work, version, position])
      if (removed) {
        await db.query('DELETE FROM library_images b WHERE b.id=$1 AND NOT EXISTS (SELECT 1 FROM edition_images i WHERE i.image=b.id)', [removed.image])
        changed = true
      }
    } else {
      const coauthor = f.choix.endsWith('coauteur')
      const recipient = await one<{ account: string | null }>(db, 'SELECT account FROM people WHERE id=$1',
        [identifier(f, coauthor ? 'coauteur' : 'illustrateur')])
      requireThat(recipient?.account && recipient.account !== a.id, 'wiki_collaborator', 'Choisissez une autre personne.')

      const table = coauthor ? 'edition_coauthors' : 'edition_illustrators'
      if (f.choix.startsWith('inviter-')) {
        if (coauthor) await requireWikiProfession(db, recipient.account, w.category)
        else requireThat(await canIllustrateWiki(db, recipient.account), 'wiki_illustrator',
          'Choisissez un illustrateur de la Guilde des Arts.')
        const inserted = await one(db, `INSERT INTO ${table}(work,version,account) VALUES($1,$2,$3)
          ON CONFLICT DO NOTHING RETURNING account`, [work, version, recipient.account])
        if (inserted) {
          await notify(db, recipient.account, `Vous êtes invité ${coauthor ? 'à cosigner' : 'à illustrer'} « ${edition.title} ».`)
          changed = true
        }
      } else {
        changed = !!(await one(db, `DELETE FROM ${table} WHERE work=$1 AND version=$2 AND account=$3 RETURNING account`,
          [work, version, recipient.account]))
      }
    }
  }

  if (changed) {
    await db.query('UPDATE editions SET wiki_revision=wiki_revision+1 WHERE work=$1 AND version=$2', [work, version])
    await db.query(`UPDATE edition_coauthors SET accepted_at=NULL,signer_name=NULL
      WHERE work=$1 AND version=$2 AND accepted_at IS NOT NULL`, [work, version])
    await audit(db, a.id, 'édition.' + f.choix, work)
  }
  return true
}
