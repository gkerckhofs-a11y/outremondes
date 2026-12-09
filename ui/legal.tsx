import { one, pool, rows, type Actor } from '../lib/db'
import { notFound } from 'next/navigation'
import { accountLegalStatus, legalDesk, legalEdition, legalFingerprint, legalOrganization, legalResume, legalVersion } from '../lib/legal-access'
import { Btn, Form, Page, Panel } from './shared'
import { PrintReading } from './professional-print'
import { LegalAgeDialog } from './legal-age-dialog'

export function LegalCheckboxes() {
  return <>
    <input type="hidden" name="edition" value={legalFingerprint}/>
    <LegalAgeDialog/>
    <label className="check"><input type="checkbox" name="conditions" value="oui" required/>
      <span>J’ai lu et j’accepte les <a href="/conditions" target="_blank" rel="noopener">Conditions générales d’utilisation et de participation d’Outreciel</a>.</span></label>
    <p>Vos données sont traitées par Le Ludificateur pour gérer votre compte et le jeu. Consultez la <a href="/confidentialite">Politique de confidentialité</a> pour connaître les traitements et vos droits.</p>
  </>
}

const inlinePattern = /(\[[^\]\n]+\]\((?:https:\/\/|mailto:|\/)[^\s)]+\)|\*\*[^*\n]+\*\*|`[^`\n]+`)/g
function Inline({text}:{text:string}) {
  return text.split(inlinePattern).map((part,i)=>{
    const link=/^\[([^\]]+)\]\(([^)]+)\)$/.exec(part)
    if(link && /^(?:https:\/\/|mailto:|\/(?!\/))/u.test(link[2])) return <a key={i} href={link[2]}>{link[1]}</a>
    if(part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2,-2)}</strong>
    if(part.startsWith('`') && part.endsWith('`')) return <code key={i}>{part.slice(1,-1)}</code>
    return part
  })
}

export function LegalDocument({slug}:{slug:'conditions'|'confidentialite'}) {
  return <EditionDocument {...legalEdition(slug)} version={legalVersion}/>
}

function EditionDocument({title,body,version}:{title:string;body:string;version:string}) {
  const [intro,...sections]=body.split(/^### /m)
  const sectionsWithTitles=sections.map((s,i)=>{
    const newline=s.indexOf('\n')
    return {heading:s.slice(0,newline).trim(),body:s.slice(newline+1).trim(),id:'article-'+(i+1)}
  })
  return <Page title={title} kicker={'Outreciel · Édition '+version+' de recette'}>
    <p>Version candidate présentée pour la recette fermée. Les durées et paramètres proposés attendent leur validation.</p>
    <div className="actions no-print"><PrintReading/><a href="/contact">Contacter l’organisation</a></div>
    <nav aria-label="Sommaire du document"><ol>{sectionsWithTitles.map(s=>
      <li key={s.id}><a href={'#'+s.id}>{s.heading.replace(/^\d+\. /,'')}</a></li>)}</ol></nav>
    <p><Inline text={intro.trim()}/></p>
    {sectionsWithTitles.map(s=><Panel key={s.id} id={s.id} title={s.heading}>
      {s.body.split(/\n\s*\n/).map((block,i)=>{
        const lines=block.trim().split('\n')
        if(lines.every(l=>l.startsWith('|'))) {
          const values=lines.map(line=>line.slice(1,-1).split('|').map(cell=>cell.trim()))
          return <div key={i} style={{overflowX:'auto'}}><table>
            <thead><tr>{values[0].map((cell,j)=><th key={j} scope="col"><Inline text={cell}/></th>)}</tr></thead>
            <tbody>{values.slice(2).map((row,j)=><tr key={j}>{row.map((cell,k)=><td key={k}><Inline text={cell}/></td>)}</tr>)}</tbody>
          </table></div>
        }
        if(lines.every(l=>l.startsWith('- '))) return <ul key={i}>
          {lines.map((l,j)=><li key={j}><Inline text={l.slice(2)}/></li>)}
        </ul>
        return <p key={i}><Inline text={lines.join(' ')}/></p>
      })}
    </Panel>)}
  </Page>
}

export async function LegalAccount({actor,next,fingerprint}:{actor:Actor;next:string;fingerprint?:string}) {
  const db=pool(),status=await accountLegalStatus(db,actor.id)
  if (fingerprint) {
    if(!/^[a-f0-9]{64}$/.test(fingerprint))notFound()
    const stored=await one<{title:string;body:string;version:string}>(db,`SELECT d.title,d.body,d.version
      FROM legal_documents_v51 d JOIN account_legal_acceptances_v51 a USING(version,fingerprint)
      WHERE a.account=$1 AND d.fingerprint=$2`,[actor.id,fingerprint])
    if(!stored)notFound()
    return <EditionDocument {...stored}/>
  }
  const history=await one(db,`SELECT a.terms,v.accepted_at FROM accounts a
    LEFT JOIN account_legal_acceptances_v51 v ON v.account=a.id AND v.fingerprint=$2 WHERE a.id=$1`,
    [actor.id,legalFingerprint])
  const editions=await rows(db,`SELECT version,fingerprint,accepted_at FROM account_legal_acceptances_v51
    WHERE account=$1 ORDER BY accepted_at DESC`,[actor.id])
  return <Page title="Conditions d’accès à votre compte">
    <Panel title="Accès au jeu en ligne">
      {status==='restreint' ? <p>L’accès au jeu est restreint. Vous pouvez contacter l’organisation pour demander une révision.</p> :
      status==='admis' ? <>
        <p>Édition {legalVersion} acceptée le {new Date(history!.accepted_at).toLocaleDateString('fr-BE',{timeZone:'Europe/Brussels'})}.</p>
        <a href={legalResume(next)}>Reprendre le jeu</a>
      </> :
      <Form action="conditions-v51" back={legalDesk+'?suite='+encodeURIComponent(legalResume(next))} values={{suite:legalResume(next)}}>
        <LegalCheckboxes/><Btn>Enregistrer et reprendre le jeu</Btn>
      </Form>}
      {history?.terms && <p>Version historique inscrite au compte · {history.terms}</p>}
      {editions.length>0 && <ul>{editions.map(edition=><li key={edition.fingerprint}>
        <a href={legalDesk+'?edition='+edition.fingerprint}>Édition {edition.version} acceptée le {new Date(edition.accepted_at).toLocaleDateString('fr-BE',{timeZone:'Europe/Brussels'})}</a>
      </li>)}</ul>}
      <p><a href="/conditions">Consulter ou imprimer les conditions</a> · <a href="/confidentialite">Confidentialité</a></p>
    </Panel>
    <Panel title="Aide et données personnelles">
      <p><a href="/aide?vue=donnees">Faire une demande relative à mes données</a> · <a href="/contact">Contacter l’organisation</a></p>
      <p>Pour demander l’accès à vos données, leur rectification ou la fermeture de votre compte, écrivez à <a href={'mailto:'+legalOrganization.contact}>{legalOrganization.contact}</a>.</p>
      <Form action="déconnexion" back="/"><Btn quiet>Me déconnecter</Btn></Form>
    </Panel>
  </Page>
}
