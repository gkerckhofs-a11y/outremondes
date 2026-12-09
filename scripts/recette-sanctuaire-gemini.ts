import { execFileSync } from 'node:child_process'
import { composeSanctuaryGemini } from '../lib/oracle-gemini'
import { oracleFreeQuestion } from '../lib/oracle-sanctuary'

if (process.argv[2] !== '--quatre-essais-eu') throw new Error('Choisir explicitement les quatre essais européens.')
const project = 'outreciel-4dd0d'
const questions = [
  'Quel est le sens de ma vie ?',
  'Comment parler à un allié qui choisit la gloire pendant que je préfère la paix ?',
  'Que faire quand mon serment de servir ma Maison heurte mon devoir envers un étranger ?',
  'Comment relier chevalerie, expédition, maison, compétence, atelier et musique ?',
]
const accessToken = execFileSync('gcloud',['auth','print-access-token'],{encoding:'utf8'}).trim()
let accepted = 0
for (const question of questions) {
  const minimized = oracleFreeQuestion(question,true)
  if (!minimized) throw new Error('Question fictive refusée par le filtre.')
  const result = await composeSanctuaryGemini({
    project, model:'gemini-3.1-flash-lite', inputRate:0, outputRate:0,
  },minimized,fetch,async()=>accessToken)
  const usage = 'usage' in result ? result.usage : undefined
  const answer = 'answer' in result ? result.answer : undefined
  if (answer) accepted++
  console.log(JSON.stringify({question, usage, answer}))
}
if (accepted!==questions.length) process.exitCode = 1
