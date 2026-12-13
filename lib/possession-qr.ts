import { randomBytes } from 'node:crypto'
import { audit, field, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activeMember, economyTest } from './economy-ledger'
import { requireIndividualModule } from './individual-modules'
import { possessionCategories, possessionForOwner } from './possessions'
import { uuid } from './professional'

const scopes = ['privé', 'joueurs', 'public'] as const
type LabelScope = typeof scopes[number]
const tokenFormat = /^[A-Za-z0-9_-]{43}$/

type Identity = {
  id: string
  owner: string
  ownership_revision: number
  identified: boolean
  status: 'active' | 'consumed' | 'destroyed'
}

type Label = {
  id: string
  possession: string
  token: string
  consent_owner: string
  consent_revision: number
  consent_identified: boolean
  scope: LabelScope
  profile: boolean
  designation: string
  revoked_at: Date | null
}

type PossessionQrCard = {
  name: string
  description: string | null
  image: string | null
  category: string | null
  rarity: string | null
}

const unknown: PossessionQrCard = {
  name: 'Objet non identifié', description: null, image: null, category: null, rarity: null,
}

const consentCurrent = (item: Pick<Identity, 'owner' | 'ownership_revision'>, label: Label) =>
  item.owner === label.consent_owner && item.ownership_revision === label.consent_revision

type LabelDetails = Label & Omit<Identity, 'id'>
type OwnedView = NonNullable<Awaited<ReturnType<typeof possessionForOwner>>>

function cardFrom(item: OwnedView): PossessionQrCard {
  const image = item.illustration && /^\/art\/[a-z\d][a-z\d/_-]*\.(?:png|webp|jpe?g|avif)$/iu.test(item.illustration)
    ? item.illustration : null
  return {
    name: item.name, description: item.description ?? null, image,
    category: item.category ? possessionCategories[item.category] : null, rarity: item.rarity ?? null,
  }
}

export async function possessionQrAction(db: Db, a: Actor, f: Fields) {
  requireThat(await economyTest(db), 'campagne', 'Cette campagne ne dispose pas des possessions d’essai.')
  const actor = await activeMember(db, a.id)
  requireThat(actor, 'personnage', 'Un personnage actif est nécessaire.')
  const id = uuid(f.possession).toLowerCase()
  const item = await one<Identity>(db, `SELECT id,owner,ownership_revision,identified,status
    FROM possessions p WHERE id=$1 AND owner=$2 AND NOT EXISTS(SELECT 1 FROM comptoir_company_assets a WHERE a.item=p.id AND a.state IN ('held','listed')) FOR UPDATE`, [id, actor.id])
  requireThat(item, 'possession', 'Cette possession est indisponible.')
  const label = await one<Label>(db, `SELECT * FROM possession_qr_labels
    WHERE possession=$1 AND revoked_at IS NULL FOR UPDATE`, [id])

  if (f.operation === 'révoquer') {
    if (label) {
      await db.query('UPDATE possession_qr_labels SET revoked_at=statement_timestamp() WHERE id=$1', [label.id])
      await audit(db, a.id, 'possession-qr.révoquer', id)
    }
    return
  }

  await requireIndividualModule(db, 'possessions')
  requireThat(item.status === 'active' && (f.operation === 'émettre' || f.operation === 'régler' && label),
    'étiquette', 'Cette étiquette est indisponible.')
  const scope = f.portée as LabelScope
  const profile = f.profil === 'oui'
  requireThat(scopes.includes(scope) && (!profile || scope === 'public' && item.identified),
    'portée', 'Choisissez le public du QR. Pour exposer dans le profil, ouvrez le QR public d’un objet identifié.')
  const designation = item.identified ? field(f, 'désignation', 100, false) : ''
  if (label && consentCurrent(item, label) && label.scope === scope && label.profile === profile &&
    label.designation === designation && label.consent_identified === item.identified) return

  if (label) {
    await db.query(`UPDATE possession_qr_labels
      SET consent_owner=$2,consent_revision=$3,consent_identified=$4,scope=$5,profile=$6,designation=$7
      WHERE id=$1`, [label.id, actor.id, item.ownership_revision, item.identified, scope, profile, designation])
  } else {
    await db.query(`INSERT INTO possession_qr_labels
      (possession,token,consent_owner,consent_revision,consent_identified,scope,profile,designation)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, randomBytes(32).toString('base64url'), actor.id, item.ownership_revision, item.identified, scope, profile, designation])
  }
  await audit(db, a.id, label ? 'possession-qr.régler' : 'possession-qr.émettre', id)
}

export async function possessionQrLabels(db: Db, a: Actor) {
  if (!await economyTest(db)) return []
  const actor = await activeMember(db, a.id)
  if (!actor) return []
  const labels = await rows<LabelDetails>(db, `SELECT l.*,p.owner,p.ownership_revision,p.identified,p.status
    FROM possession_qr_labels l JOIN possessions p ON p.id=l.possession
    WHERE p.owner=$1 AND l.revoked_at IS NULL ORDER BY l.created_at,l.id`, [actor.id])
  return labels.map((label) => {
    const current = consentCurrent(label, label)
    return {
      possession: label.possession, token: label.token, scope: current ? label.scope : 'privé' as const,
      profile: current && label.profile, designation: current ? label.designation : '', consentCurrent: current,
    }
  })
}

export type PossessionQrProjection =
  | {
    status: 'active'
    card: PossessionQrCard
    canPrint: boolean
    designation: string | null
    estimate?: NonNullable<OwnedView['estimate']>
  }
  | { status: 'revoked' | 'consumed' | 'destroyed' }

export async function readPossessionQr(db: Db, token: string, a: Actor | null): Promise<PossessionQrProjection | null> {
  if (!tokenFormat.test(token) || !await economyTest(db)) return null
  const label = await one<LabelDetails>(db, `SELECT l.*,p.owner,p.ownership_revision,p.identified,p.status
    FROM possession_qr_labels l JOIN possessions p ON p.id=l.possession WHERE l.token=$1`, [token])
  if (!label) return null
  const current = consentCurrent(label, label)
  const actor = a ? await activeMember(db, a.id) : undefined
  const canPrint = actor?.id === label.owner
  if (!canPrint && !(current && (label.scope === 'public' || label.scope === 'joueurs' && actor))) return null
  if (label.revoked_at) return { status: 'revoked' }
  if (label.status !== 'active') return { status: label.status }

  const mayIdentify = label.identified && (canPrint || current && label.consent_identified)
  if (!mayIdentify) return { status: 'active', card: unknown, canPrint, designation: null }
  const view = await possessionForOwner(db, label.owner, label.possession)
  if (!view || view.ownershipRevision !== label.ownership_revision || view.status !== 'active') return null
  if (!view.identified) return { status: 'active', card: unknown, canPrint, designation: null }
  return {
    status: 'active', card: cardFrom(view), canPrint,
    designation: canPrint && current ? label.designation : null,
    ...(view.estimate && { estimate: view.estimate }),
  }
}

export async function publicPossessionExhibits(db: Db, person: string) {
  if (!await economyTest(db)) return []
  const labels = await rows<{ token: string; possession: string; ownership_revision: number }>(db, `
    SELECT l.token,l.possession,p.ownership_revision FROM possession_qr_labels l
    JOIN possessions p ON p.id=l.possession AND p.owner=l.consent_owner
    JOIN pro_players owner ON owner.id=p.owner JOIN houses h ON h.id=owner.house
    WHERE p.owner=$1 AND p.identified AND p.status='active' AND p.ownership_revision=l.consent_revision
      AND l.scope='public' AND l.profile AND l.consent_identified AND l.revoked_at IS NULL
      AND owner.published AND h.listed ORDER BY l.created_at,l.id`, [person])
  const cards: (PossessionQrCard & { token: string })[] = []
  for (const label of labels) {
    const view = await possessionForOwner(db, person, label.possession)
    if (view?.identified && view.status === 'active' && view.ownershipRevision === label.ownership_revision)
      cards.push({ token: label.token, ...cardFrom(view) })
  }
  return cards
}
