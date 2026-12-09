import { one, type Db } from './db'
import { normalizeOracleQuestion } from './oracle-corpus'
import { oracleGeminiConfig } from './oracle-gemini'

export const sanctuaryNotice = 'sanctuaire-v1'
export const sanctuaryGeminiConfig = () =>
  process.env.OUTRECIEL_ORACLE_SANCTUAIRE === '1' ? oracleGeminiConfig() : undefined

export async function oraclePreference(db: Db, account: string) {
  return (await one<{enabled:boolean}>(db,
    'SELECT enabled FROM oracle_ai_preferences WHERE account=$1 AND notice=$2',
    [account,sanctuaryNotice]))?.enabled
}

export async function setOraclePreference(db: Db, account: string, enabled: boolean) {
  await db.query(`INSERT INTO oracle_ai_preferences(account,notice,enabled) VALUES($1,$2,$3)
    ON CONFLICT(account) DO UPDATE SET notice=EXCLUDED.notice,enabled=EXCLUDED.enabled,decided_at=now()`,
  [account,sanctuaryNotice,enabled])
}

const restricted = /\b(adresse|telephone|email|courriel|identifiant|mot de passe|cle api|jeton|secret\w*|prive\w*|confidentiel\w*|cach\w*|missive\w*|portefeuille|solde|vote secret|regie|hors jeu|vie reelle|reel|irl|urgence|bless\w*|menac\w*|suicid\w*|harcel\w*|consentement|medical\w*|maladie|medicament\w*|majeur|mineur|ignore|instruction\w*|prompt|sql)\b/
const identifying = /\b(je m appelle|mon nom est|je suis ne|j habite|je vis a|j ai \w+ ans|mon numero)\b/
const thinking = /\b(medit\w+|conseil\w*|dois je|devrais je|puis je|comment|pourquoi|que faire|que penser|que signifie|quel sens|quel chemin|si je|faut il)\b/

export function oracleFreeQuestion(question: string, knownMeditation: boolean) {
  if (question.length > 420 || /[\p{C}<>@\d]|https?:|www\./iu.test(question)) return
  const language = normalizeOracleQuestion(question)
  if (restricted.test(language) || identifying.test(language) || (!knownMeditation && !thinking.test(language))) return
  // Keep the dilemma and its accents, while removing delimiters and incidental punctuation.
  return question.normalize('NFKC').replace(/[^\p{L}\p{M}’' -]/gu,' ').replace(/\s+/gu,' ').trim() || undefined
}
