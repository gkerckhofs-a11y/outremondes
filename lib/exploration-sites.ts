import { publicWorlds } from './atlas'
import {businessEnabled} from './comptoirs-business-rules'
import { allowed, audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { authority, economyTest } from './economy-ledger'
import { explorationComponent, listExplorationComponents } from './possessions'
import { uuid } from './professional'

type Choice = {
  id: 'a' | 'b'
  label: string
  outcome: string
  model?: { id: string; version: number }
  quantity?: number
}
type Step = { prompt: string; choices: [Choice, Choice] }
type SiteVisibility = 'public' | 'private'
type SiteVersion = {
  version: number
  revision: number
  title: string
  description: string
  visibility: SiteVisibility
  protected: boolean
  capacity: number
  steps: [Step, Step]
}
type PublishedSite = SiteVersion & { id: string; world: string }
type SiteSummary = Omit<PublishedSite, 'steps' | 'revision' | 'visibility'> & { mayEnter: boolean }
type OfficeSite = {
  id: string
  world: string
  retired: boolean
  draft: SiteVersion | null
  published: (Omit<SiteVersion, 'steps'> & { steps?: [Step, Step] }) | null
  mayAuthorize: boolean
}

const latestPublication = `JOIN LATERAL (
  SELECT * FROM exploration_site_versions p WHERE p.site=s.id AND p.published_at IS NOT NULL
  ORDER BY version DESC LIMIT 1
) current ON true`

const permission = {
  know: `EXISTS(SELECT 1 FROM exploration_site_access a WHERE a.site=s.id AND a.person=p.id
    AND a.kind='knowledge' AND a.revoked_at IS NULL)`,
  enter: ()=>`((EXISTS(SELECT 1 FROM exploration_site_access a WHERE a.site=s.id AND a.person=p.id
    AND a.kind='permit' AND a.revoked_at IS NULL AND a.issuer_house=w.controller)${businessEnabled()?` OR EXISTS(SELECT 1 FROM comptoir_concessions c WHERE c.site=s.id AND c.explorer=p.id AND c.state='active' AND c.valid_until>statement_timestamp() AND c.house=w.controller AND c.house=w.holder)`:''})${businessEnabled()?` AND NOT EXISTS(SELECT 1 FROM comptoir_concessions c WHERE c.site=s.id AND c.explorer<>p.id AND c.exclusive AND c.state='active' AND c.valid_until>statement_timestamp() AND c.house=w.controller AND c.house=w.holder)`:''})`,
}

export async function listExplorationSites(db: Db, actor: Actor, world?: string) {
  if (!await economyTest(db)) return []
  const visibleWorlds = (await publicWorlds(db, world)).map(({ id }) => id)
  if (!visibleWorlds.length) return []
  return rows<SiteSummary>(db, `SELECT s.id,s.fief AS world,current.version,current.title,current.description,
    current.capacity,current.protected,(NOT current.protected OR ${permission.enter()}) AS "mayEnter"
    FROM exploration_sites s JOIN fiefs w ON w.id=s.fief JOIN civil_players p ON p.account=$1
    ${latestPublication}
    WHERE s.retired_at IS NULL AND s.fief=ANY($2::text[])
      AND (current.visibility='public' OR ${permission.know})
    ORDER BY current.title,s.id`, [actor.id, visibleWorlds])
}

// The engine passes a pinned version only after looking up an expedition owned by this actor.
export async function explorationSiteForActor(db: Db, actor: Actor, siteId: string, version?: number) {
  if (!await economyTest(db)) return null
  const site = await one<PublishedSite>(db, `SELECT s.id,s.fief AS world,v.version,v.revision,v.title,v.description,
    v.visibility,v.protected,v.capacity,v.steps
    FROM exploration_sites s JOIN fiefs w ON w.id=s.fief JOIN civil_players p ON p.account=$1
    ${latestPublication}
    JOIN exploration_site_versions v ON v.site=s.id AND v.version=COALESCE($3::int,current.version)
      AND v.published_at IS NOT NULL
    WHERE s.id=$2 AND (s.retired_at IS NULL OR $3::int IS NOT NULL)
      AND ((current.visibility='public' AND v.visibility='public') OR ${permission.know})
      AND ((NOT current.protected AND NOT v.protected) OR ${permission.enter()})`,
  [actor.id, uuid(siteId), version ?? null])
  if (!site || (version === undefined && !(await publicWorlds(db, site.world)).length)) return null
  return site
}

async function controllerForActor(db: Db, actor: Actor) {
  const person = await one<{ house: string }>(db, 'SELECT house FROM pro_players WHERE account=$1', [actor.id])
  return person && (await authority(db, actor, person.house)).manage ? person.house : null
}

export async function explorationSiteOffice(db: Db, actor: Actor) {
  if (!await economyTest(db)) return null
  const [staff, controller] = await Promise.all([allowed(db, actor, 'régie'), controllerForActor(db, actor)])
  if (!staff && !controller) return null
  const sites = await rows<OfficeSite>(db, `SELECT s.id,s.fief AS world,s.retired_at IS NOT NULL AS retired,
    CASE WHEN $1::boolean THEN to_jsonb(draft) ELSE NULL END AS draft,
    CASE WHEN $1::boolean THEN to_jsonb(published)
      ELSE (to_jsonb(published) - 'steps') || jsonb_build_object('description','') END AS published,
    COALESCE(w.controller=$2 AND published.protected,false) AS "mayAuthorize"
    FROM exploration_sites s JOIN fiefs w ON w.id=s.fief
    LEFT JOIN exploration_site_versions draft ON draft.site=s.id AND draft.published_at IS NULL AND $1
    LEFT JOIN LATERAL (SELECT * FROM exploration_site_versions p
      WHERE p.site=s.id AND p.published_at IS NOT NULL ORDER BY version DESC LIMIT 1) published ON true
    WHERE $1 OR (w.controller=$2 AND published.protected AND s.retired_at IS NULL)
    ORDER BY COALESCE(draft.title,published.title),s.id`, [staff, controller])
  if (!staff && !sites.length) return null
  const [worlds, models, people, grants] = await Promise.all([
    staff ? publicWorlds(db) : [],
    staff ? listExplorationComponents(db) : [],
    rows<{ id: string; name: string }>(db, 'SELECT id,name FROM civil_players WHERE $1 OR published OR house=$2 ORDER BY name,id', [staff, controller]),
    rows<{ site: string; person: string; name: string; kind: 'knowledge' | 'permit'; active: boolean }>(db,
      `SELECT a.site,a.person,COALESCE(NULLIF(p.sheet->>'nom',''),'Personnage') AS name,a.kind,
        (a.revoked_at IS NULL AND (a.kind='knowledge' OR a.issuer_house=w.controller)) AS active
       FROM exploration_site_access a JOIN people p ON p.id=a.person
       JOIN exploration_sites s ON s.id=a.site JOIN fiefs w ON w.id=s.fief
       WHERE a.site=ANY($1::uuid[]) AND ($2 OR (a.kind='permit' AND a.issuer_house=$3))
       ORDER BY a.site,a.kind,name,a.person`, [sites.map(site => site.id), staff, controller]),
  ])
  return { staff, sites, worlds: worlds.map(({ id, name }) => ({ id, name })), models, people, grants }
}

function whole(value: string | undefined, min: number, max: number) {
  const number = Number(value)
  requireThat(value && /^\d+$/.test(value) && Number.isSafeInteger(number) && number >= min && number <= max,
    'exploration-paramètre', 'Choisissez un entier entre ' + min + ' et ' + max + '.')
  return number
}

function normal(value: string) {
  return value.toLocaleLowerCase('fr').replace(/\s+/gu, ' ')
}

async function readStep(db: Db, form: Fields, stage: 1 | 2): Promise<Step> {
  async function readChoice(id: Choice['id']): Promise<Choice> {
    const suffix = `${stage}${id}`
    const choice: Choice = { id, label: field(form, 'choix' + suffix, 140), outcome: field(form, 'issue' + suffix, 1400) }
    const model = field(form, 'modele' + suffix, 50, false)
    if (model) {
      requireThat(stage === 2, 'exploration-gain', 'Choisissez un résultat d’inventaire à la seconde étape.')
      const [reference, version, ...extra] = model.split('/')
      requireThat(!extra.length, 'exploration-gain', 'Choisissez une version de composant publiée.')
      const modelId = uuid(reference), modelVersion = whole(version, 1, 2147483647)
      await explorationComponent(db, modelId, modelVersion)
      choice.model = { id: modelId, version: modelVersion }
      choice.quantity = whole(form['quantite' + suffix], 1, 10)
    }
    return choice
  }
  const choices = await Promise.all([readChoice('a'), readChoice('b')])
  requireThat(normal(choices[0].label) !== normal(choices[1].label) && normal(choices[0].outcome) !== normal(choices[1].outcome),
    'exploration-choix', 'Chaque étape doit proposer deux décisions et deux conséquences distinctes.')
  return { prompt: field(form, 'etape' + stage, 1400), choices }
}

async function prepareSite(db: Db, actor: Actor, f: Fields, id: string, existing?: { fief: string }) {
  const world = field(f, 'monde', 130)
  requireThat(!existing || existing.fief === world, 'exploration-monde', 'Un site reste rattaché à son monde d’origine.')
  requireThat((await publicWorlds(db, world)).length === 1, 'exploration-monde', 'Choisissez un monde publié dans l’Atlas.')
  requireThat(['public', 'private'].includes(f.visibilite) && ['oui', 'non'].includes(f.protege),
    'exploration-visibilité', 'Indiquez les conditions de connaissance et le régime de prospection.')
  const draft = await one<{ version: number; revision: number }>(db, `SELECT version,revision FROM exploration_site_versions
    WHERE site=$1 AND published_at IS NULL FOR UPDATE`, [id])
  const maxRevision = 2147483647
  requireThat((draft?.version || 0) === whole(f.version ?? '0', 0, maxRevision) &&
    (draft?.revision || 0) === whole(f.revision ?? '0', 0, maxRevision), 'exploration-version', 'Rechargez le dernier brouillon du site.')
  const [first, second] = await Promise.all([readStep(db, f, 1), readStep(db, f, 2)])
  requireThat(normal(first.prompt) !== normal(second.prompt), 'exploration-étapes', 'Préparez deux étapes distinctes.')
  const content = [field(f, 'titre', 160), field(f, 'description', 1000), f.visibilite, f.protege === 'oui',
    whole(f.capacite, 1, 40), JSON.stringify([first, second])]
  if (!existing) await db.query('INSERT INTO exploration_sites(id,fief,created_by) VALUES($1,$2,$3)', [id, world, actor.id])
  if (draft) {
    await db.query(`UPDATE exploration_site_versions SET title=$3,description=$4,visibility=$5,protected=$6,
      capacity=$7,steps=$8,revision=revision+1 WHERE site=$1 AND version=$2`, [id, draft.version, ...content])
  } else {
    await db.query(`INSERT INTO exploration_site_versions(site,version,title,description,visibility,protected,capacity,steps)
      SELECT $1,COALESCE(max(version),0)+1,$2,$3,$4,$5,$6,$7 FROM exploration_site_versions WHERE site=$1`,
    [id, ...content])
  }
  await audit(db, actor.id, 'exploration-site.préparer', id)
}

async function siteGrant(db: Db, actor: Actor, f: Fields, site: string, controller: string | null, kind: 'knowledge' | 'permit') {
  const person = uuid(f.personne)
  const revoke = ['révoquer', 'retirer-autorisation'].includes(f.operation)
  if (revoke) {
    const changed = await db.query(`UPDATE exploration_site_access SET revoked_at=statement_timestamp()
      WHERE site=$1 AND person=$2 AND kind=$3 AND revoked_at IS NULL AND ($4::text IS NULL OR issuer_house=$4)`,
    [site, person, kind, controller])
    if (!changed.rowCount) return
  } else {
    if(kind==='permit'&&businessEnabled())requireThat(!await one(db,"SELECT 1 FROM comptoir_concessions WHERE site=$1 AND house=$2 AND explorer<>$3 AND exclusive AND state='active' AND valid_until>statement_timestamp()",[site,controller,person]),'concession-exclusivite','Ce site est réservé par une concession exclusive active.')
    requireThat(await one(db, 'SELECT 1 FROM civil_players WHERE id=$1 AND ($2::text IS NULL OR published OR house=$2)',
      [person, controller]), 'exploration-personnage', 'Choisissez un personnage disponible.')
    const changed = await db.query(`INSERT INTO exploration_site_access(site,person,kind,granted_by,issuer_house)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(site,person,kind) DO UPDATE SET granted_by=excluded.granted_by,
      issuer_house=excluded.issuer_house,granted_at=excluded.granted_at,revoked_at=NULL
      WHERE exploration_site_access.revoked_at IS NOT NULL OR exploration_site_access.issuer_house IS DISTINCT FROM excluded.issuer_house`,
    [site, person, kind, actor.id, controller])
    if (!changed.rowCount) return
  }
  await audit(db, actor.id, 'exploration-site.' + f.operation, site, person)
}

export async function explorationSiteAction(db: Db, actor: Actor, f: Fields) {
  requireThat(await economyTest(db), 'campagne', 'Les sites d’exploration sont réservés à l’essai.')
  const id = uuid(f.site)
  const permitting = ['autoriser', 'retirer-autorisation'].includes(f.operation)
  if (!permitting) await permit(db, actor, 'régie')
  const site = await one<{ fief: string; controller: string | null; retired_at: Date | null }>(db,
    `SELECT s.fief,s.retired_at,w.controller FROM exploration_sites s JOIN fiefs w ON w.id=s.fief WHERE s.id=$1 FOR UPDATE OF s`, [id])
  if (f.operation === 'préparer') return prepareSite(db, actor, f, id, site)

  if (permitting) {
    const controller = await controllerForActor(db, actor)
    requireThat(controller && site && controller === site.controller,
      'exploration-permis', 'La prospection protégée demande le mandat du contrôleur actuel.')
    if (f.operation === 'autoriser') {
      const published = await one<{ protected: boolean }>(db,
        'SELECT protected FROM exploration_site_versions WHERE site=$1 AND published_at IS NOT NULL ORDER BY version DESC LIMIT 1', [id])
      requireThat(published?.protected && !site.retired_at, 'exploration-permis', 'Ce site ne reçoit plus de nouveaux permis.')
    }
    return siteGrant(db, actor, f, id, controller, 'permit')
  }
  requireThat(site, 'exploration-site', 'Ce site est indisponible.')
  if (['confier', 'révoquer'].includes(f.operation)) return siteGrant(db, actor, f, id, null, 'knowledge')

  const version = whole(f.version, 1, 2147483647), revision = whole(f.revision, 1, 2147483647)
  if (f.operation === 'publier') {
    const changed = await db.query(`UPDATE exploration_site_versions SET published_at=statement_timestamp()
      WHERE site=$1 AND version=$2 AND revision=$3 AND published_at IS NULL`, [id, version, revision])
    requireThat(changed.rowCount, 'exploration-version', 'Ce brouillon a changé ou a déjà été publié.')
    await db.query('UPDATE exploration_sites SET retired_at=NULL WHERE id=$1', [id])
  } else {
    requireThat(f.operation === 'retirer', 'exploration-opération', 'Choisissez une action de régie autorisée.')
    const current = await one<{ version: number; revision: number }>(db, `SELECT version,revision FROM exploration_site_versions
      WHERE site=$1 AND published_at IS NOT NULL ORDER BY version DESC LIMIT 1`, [id])
    requireThat(current?.version === version && current.revision === revision, 'exploration-version', 'Rechargez la publication courante.')
    if (site.retired_at) return
    await db.query('UPDATE exploration_sites SET retired_at=statement_timestamp() WHERE id=$1', [id])
  }
  await audit(db, actor.id, 'exploration-site.' + f.operation, id)
}
