import { notFound } from 'next/navigation'
import { pool, type Actor } from '../lib/db'
import { verifyCreditLetter } from '../lib/individual-credit'
import { Page, Panel } from './shared'

export async function CreditVerification({ a, token }: { a: Actor; token: string }) {
  const covered = await verifyCreditLetter(pool(), a, token)
  if (covered === null) notFound()
  return <Page title="Vérification d’une lettre de crédit">
    <Panel>
      <p>{covered ? 'Cette lettre couvre l’opération enregistrée.' : 'Cette lettre ne couvre pas l’opération enregistrée.'}</p>
      <p>Le contrôle consulte la couverture de l’opération. Le paiement fait l’objet d’un acte distinct.</p>
    </Panel>
  </Page>
}
