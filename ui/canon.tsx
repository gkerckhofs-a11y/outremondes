import { oracleEnabled } from '../lib/oracle-recipe'
import { revelationsOffice } from '../lib/oracle-revelations'
import { notFound } from 'next/navigation'
import { publicRuleEdition } from '../lib/rulebook'
import { books } from '../lib/catalogue'
import { allowed, pool, rows, type Actor } from '../lib/db'
import { Page, Panel, Form, Input, Area, Btn, Listing } from './shared'
export async function Canon({ a, slug }: { a: Actor; slug?: string }) {
  if (!(await allowed(pool(), a, 'canon'))) notFound()
  const all = await books(),
    book = all.find((b) => b.slug === slug)
  if (!book)
    return (
      <Page title="Éditions publiques">
        {await oracleEnabled(pool()) && <p><a href={revelationsOffice}>Relire le Livre des Révélations</a></p>}
        <Listing items={all.map((b) => ({ title: b.title, href: '/regie/editions/' + b.slug }))} />
      </Page>
    )
  const edits = await rows(
    pool(),
    'SELECT * FROM canon_editions WHERE slug=$1 ORDER BY version DESC',
    [slug],
  )
  const current = edits.find((e) => e.state === 'publié'),
    displayed =
      current &&
      (book.category === 'guide' ? publicRuleEdition(book, current.title, current.body) : current),
    back = '/regie/editions/' + slug
  return (
    <Page title={book.title} kicker="Éditions publiques">
      <Panel title="Proposer une rédaction">
        <Form action="canon" back={back} values={{ livre: slug!, base: current?.version || 0 }}>
          <Input
            name="titre"
            label="Titre public"
            value={displayed?.title || book.title}
            required
          />
          <Area
            name="texte"
            label="Texte public. Commencer un intertitre par # suivi d’une espace."
            rows={12}
            value={(displayed?.body || book.body)
              .map(([type, text]: string[]) => (type === 'h' ? '# ' : '') + text)
              .join('\n')}
            required
          />
          <Btn choice="proposer">Soumettre à un autre éditeur habilité</Btn>
        </Form>
      </Panel>
      <Panel title="Historique éditorial">
        {edits.map((e) => (
          <details className="record" key={e.version}>
            <summary>
              Version {e.version} · {e.state}
            </summary>
            <p>{e.title}</p>
            <div className="prose">{e.body.map(([, t]: string[]) => t).join('\n\n')}</div>
            {e.state === 'soumis' && e.author !== a.id && (
              <Form action="canon" back={back} values={{ livre: slug!, version: e.version }}>
                <Area name="sections_oracle" label="Intertitres approuvés pour l’Oracle, un par ligne. Sélectionnez les passages utilisables tels quels pour répondre aux joueurs." max={12000}/>
                <div className="actions">
                  <Btn choice="publier">Publier cette version</Btn>
                  <Btn choice="refuser" quiet>
                    Refuser
                  </Btn>
                </div>
              </Form>
            )}
          </details>
        ))}
      </Panel>
    </Page>
  )
}
