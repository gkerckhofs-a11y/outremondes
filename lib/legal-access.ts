import { createHash } from 'node:crypto'
import documents from '../data/mentions-v51-1.2.json'
import { audit, field, one, permit, requireThat, safePath, type Actor, type Db, type Fields } from './db'

export const legalVersion = '1.2'
export const legalDesk = '/compte/conditions'
export const legalOrganization = {
  adresse:'Trou Lina 8, 4130 Esneux, Belgique',
  bce:'0652.591.452', tva:'BE0652.591.452',
  telephone:'+32 472 95 03 45', contact:'orga@outreciel.be',
}
export const legalEdition = (slug: keyof typeof documents) => {
  const { title, body } = documents[slug]
  return { title, body: body.replace(/\{\{(adresse|bce|tva|telephone|contact)\}\}/g,
    (_, key: keyof typeof legalOrganization)=>legalOrganization[key]) }
}
export const legalFingerprint = createHash('sha256')
  .update(JSON.stringify(legalEdition('conditions'))).digest('hex')

export const legalRecipe = () => process.env.OUTRECIEL_V51_LEGAL==='1' && process.env.CAMPAIGN_KIND==='test'

export async function accountLegalStatus(db: Db, account: string) {
  if (!legalRecipe()) return 'admis'
  const state = await one(db,`SELECT
    EXISTS(SELECT FROM account_age_reviews_v51 WHERE account=$1 AND restricted) AS restricted,
    EXISTS(SELECT FROM account_legal_acceptances_v51 WHERE account=$1 AND version=$2 AND fingerprint=$3) AS accepted`,
    [account,legalVersion,legalFingerprint])
  return state?.restricted ? 'restreint' : state?.accepted ? 'admis' : 'à-mettre-à-jour'
}
export async function personMayReceiveAura(db: Db, person: string) {
  if (!legalRecipe()) return true
  const record=await one(db,'SELECT account FROM people WHERE id=$1',[person])
  return Boolean(record?.account && await accountLegalStatus(db,record.account)==='admis')
}

export function requireLegalForm(f: Fields) {
  requireThat(f.majeur==='oui','majorité','Confirmez avoir 18 ans révolus.')
  requireThat(f.conditions==='oui' && f.edition===legalFingerprint,'conditions',
    'Lisez et acceptez la version actuelle des conditions d’utilisation. Rechargez la page si nécessaire.')
}

export async function acceptLegalTerms(db: Db, account: string, f: Fields, method:'inscription'|'reprise') {
  requireThat(legalRecipe(),'campagne','Cette édition est réservée à la recette.')
  requireLegalForm(f)
  requireThat(await accountLegalStatus(db,account)!=='restreint','majorité','L’accès au jeu est restreint. Contactez l’organisation.')
  const {title,body}=legalEdition('conditions')
  await db.query(`INSERT INTO legal_documents_v51(version,fingerprint,title,body) VALUES($1,$2,$3,$4)
    ON CONFLICT DO NOTHING`,[legalVersion,legalFingerprint,title,body])
  await db.query(`INSERT INTO account_legal_acceptances_v51(account,version,fingerprint,method)
    VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,[account,legalVersion,legalFingerprint,method])
  await db.query(`INSERT INTO rp_adult_attestations_v51(account,version) VALUES($1,'V5.1.01-18ans')
    ON CONFLICT(account) DO NOTHING`,[account])
}

export function legalResume(next: string) {
  const path = safePath(next)
  return path.startsWith(legalDesk) ? '/accueil' : path
}

export async function reviewAccountAge(db:Db, actor:Actor, f:Fields) {
  await permit(db,actor,'comptes')
  requireThat(legalRecipe(),'campagne','Ce parcours est réservé à la recette.')
  const reason=field(f,'motif',1000)
  requireThat(['restreindre','lever'].includes(f.operation),'majorité','Choisissez une décision.')
  const account=await one(db,'SELECT id FROM accounts WHERE id::text=$1 AND kind<>\'npc\'',[f.compte])
  requireThat(account && account.id!==actor.id,'compte','Choisissez un autre compte.')
  if(f.operation==='lever') requireThat(await one(db,
    'SELECT 1 FROM account_age_reviews_v51 WHERE account=$1 AND restricted',[account.id]),
    'majorité','Ce compte ne fait pas l’objet d’une restriction de majorité.')
  await db.query(`INSERT INTO account_age_reviews_v51(account,reviewed_by,restricted,reason) VALUES($1,$2,$3,$4)
    ON CONFLICT(account) DO UPDATE SET reviewed_by=EXCLUDED.reviewed_by,restricted=EXCLUDED.restricted,
      reason=EXCLUDED.reason,reviewed_at=now()`,[account.id,actor.id,f.operation==='restreindre',reason])
  await audit(db,actor.id,'majorité.'+f.operation,account.id)
}
