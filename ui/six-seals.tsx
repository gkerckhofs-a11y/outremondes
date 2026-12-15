import { portraitDirectory } from './portrait-links'
import { createHash } from 'node:crypto'
import { ArchiveReadingResume } from './archive-reading-resume'
import { notFound } from 'next/navigation'
import { allowed, pool, type Actor } from '../lib/db'
import { accountLegalStatus } from '../lib/legal-access'
import { houseSeal, personalSeal, sixSealsEditions, inspectSixSeals, staffSealText, sixSealsPath, sixSealKeys, type SealText } from '../lib/six-seals'
import { Btn, Empty, Form, LinkBtn, Page, Panel, type Search } from './shared'

// Restricted Markdown subset. React escapes text; no HTML, URLs, scripts, images,
// includes or external links. Only published dynastic profiles are resolved.
async function SealProse({document,staff=false,indexed=false}:{document:SealText;staff?:boolean;indexed?:boolean}) {
  const {link}=await portraitDirectory()
  const blocks=document.body.replace(/\r\n/g,'\n').split(/\n\s*\n/u)
  return <article className="six-seal-prose">
    {blocks.flatMap((block,index)=>{
      const lines=block.split('\n').filter(Boolean)
      if(!lines.length)return []
      if(lines.every(l=>l.startsWith('- ')))return [<ul key={index}>{lines.map((l,i)=><li key={i}>{link(l.slice(2))}</li>)}</ul>]
      return lines.map((line,i)=>{
        const key=index+'-'+i,anchor=indexed?'sceau-'+key:undefined
        if(!staff&&/^\*{0,2}CONFIDENTIEL\s*[—·-]/u.test(line))return null
        if(line.startsWith('### '))return <h4 key={key} id={anchor}>{link(line.slice(4))}</h4>
        if(line.startsWith('## '))return <h3 key={key} id={anchor}>{link(line.slice(3))}</h3>
        if(line.startsWith('# '))return <h2 key={key} id={anchor}>{link(line.slice(2))}</h2>
        if(line.startsWith('> '))return <blockquote key={key}>{link(line.slice(2))}</blockquote>
        if(/^\*\*[^*]+\*\*$/u.test(line))return <p key={key}><strong>{link(line.slice(2,-2))}</strong></p>
        if(/^\*[^*]+\*$/u.test(line))return <p key={key}><em>{link(line.slice(1,-1))}</em></p>
        return <p key={key}>{link(line)}</p>
      })
    })}
  </article>
}
export function sealChapters(body?:string){
  return body?.replace(/\r\n/g,'\n').split(/\n\s*\n/u).flatMap((block,index)=>block.split('\n').filter(Boolean).flatMap((line,i)=>{
    const heading=/^(#{1,3}) (.+)$/u.exec(line)
    return heading?[{id:'sceau-'+index+'-'+i,title:heading[2],level:heading[1].length}]:[]
  }))??[]
}
export async function HouseSeals({a}:{a:Actor}) {
  const document=await houseSeal(pool(),a)
  const chapters=sealChapters(document?.body)
  const storageId=document?createHash('sha256').update(a.id+':'+document.edition).digest('hex'):null
  return <Panel title="Sous le sceau de ma Maison">
    {document?<><div className="palace-archive-cover"><span aria-hidden="true">✦</span><small>LE LIVRE DES SIX SCEAUX</small><h3>{document.title}</h3><p>Archives réservées aux membres actifs de votre Maison.</p></div>
      {storageId&&<ArchiveReadingResume storageId={storageId} anchors={chapters.map(c=>c.id)}/>}
      {chapters.length>0&&<nav className="palace-archive-index" aria-label="Sommaire des archives"><h3>Table des matières</h3><ol>{chapters.map(c=><li key={c.id} data-level={c.level}><a href={'#'+c.id}>{c.title}</a></li>)}</ol></nav>}
      <SealProse document={document} indexed/></>:
      <Empty>Aucune chronique de Maison n’a encore été confiée à votre bannière.</Empty>}
  </Panel>
}
export async function CharacterSeals({a,person,quiet=false}:{a:Actor;person:string;quiet?:boolean}) {
  const document=await personalSeal(pool(),a,person)
  if(!document&&quiet)return null
  return <Panel title="Mes confidences" id="confidences">
    {document?<><p className="notice">Ces pages sont confiées à votre personnage seul. Elles éclairent votre histoire, sans vous imposer de décisions.</p><SealProse document={document}/></>:
      <Empty>Aucune confidence personnelle n’a encore été confiée à ce personnage.</Empty>}
  </Panel>
}
const url=(edition:string,key?:string)=>sixSealsPath+'?edition='+encodeURIComponent(edition)+(key?'&dossier='+encodeURIComponent(key)+'#lecture':'')
export async function SixSealsOffice({a,q}:{a:Actor;q:Search}) {
  const db=pool()
  if(!await allowed(db,a,'régie')||await accountLegalStatus(db,a.id)!=='admis')notFound()
  const editions=await sixSealsEditions(db,a)
  const edition=q.edition?editions.find(e=>e.digest===q.edition):editions[0]
  if(q.edition&&!edition)notFound()
  const reading=edition?await inspectSixSeals(db,a,edition.digest):null
  const selected=reading?.reviews.find(r=>r.doc.doc_key===q.dossier)
  if(q.dossier&&(!selected||!sixSealKeys.includes(q.dossier)))notFound()
  const document=edition&&selected?await staffSealText(db,a,edition.digest,selected.doc.doc_key):undefined
  const publicable=reading?.reviews.filter(r=>r.doc.audience!=='régie'&&!r.issue&&!r.doc.released).length??0
  const blocked=reading?.reviews.filter(r=>r.doc.audience!=='régie'&&r.issue).length??0
  return <Page title="Le Livre des Six Sceaux" kicker="Régie · Archives confidentielles">
    <LinkBtn href="/regie" quiet>Retour à la Régie</LinkBtn>
    <Panel title="Importer une édition privée">
      <p>Importer le fichier JSON fourni séparément par l’équipe éditoriale. Il contient les six chroniques, trente-six confidences et deux annexes. Rien n’est diffusé au moment de l’import.</p>
      <Form action="regie-six-sceaux" back={sixSealsPath} multipart values={{operation:'importer'}}>
        <label>Fichier confidentiel (.json)<input name="archive" type="file" accept=".json,application/json" required/></label>
        <label><input type="checkbox" name="confirmer" value="oui" required/> Je confirme l’import dans les archives privées de la Régie.</label>
        <Btn>Importer et contrôler les correspondances</Btn>
      </Form>
    </Panel>
    {editions.length>0&&<Panel title="Éditions conservées"><ul className="eco-list">{editions.map(e=><li key={e.digest}><a href={url(e.digest)}>Édition {e.edition} · {e.digest.slice(0,12)}</a><span>{e.published} dossier(s) diffusé(s)</span></li>)}</ul></Panel>}
    {edition&&reading&&<>
      <Panel title="Relecture et diffusion">
        <p>Édition {edition.edition} · {publicable} dossier(s) prêt(s) à diffuser · {blocked} à vérifier. Les quatre dossiers de Régie et les deux annexes restent toujours réservés à l’organisation.</p>
        <p>Les identités, liens et titres existants ne sont jamais modifiés. Vérifiez le contenu et les écarts avant diffusion ; les dossiers bloqués restent privés.</p>
        {publicable>0&&<Form action="regie-six-sceaux" back={url(edition.digest)} values={{operation:'diffuser',edition:edition.digest,relecture:reading.fingerprint}}>
          <label><input type="checkbox" name="confirmer" value="oui" required/> J’ai relu cette édition et confirme la diffusion des dossiers admissibles (y compris le remplacement d’une version antérieure).</label><Btn>Diffuser les dossiers admissibles</Btn>
        </Form>}
        {edition.published>0&&<details className="record"><summary>Retirer cette édition des espaces joueurs</summary><Form action="regie-six-sceaux" back={url(edition.digest)} values={{operation:'retirer',edition:edition.digest}}><label><input type="checkbox" name="confirmer" value="oui" required/> Confirmer le retrait de toutes les diffusions de cette édition. Les archives restent conservées.</label><Btn quiet>Retirer l’édition</Btn></Form></details>}
      </Panel>
      <Panel title="Registre des dossiers">
        {(['maison','interprète','régie'] as const).map(audience=><section key={audience}>
          <h3>{audience==='maison'?'Chroniques des Maisons':audience==='interprète'?'Confidences individuelles':'Régie seule'}</h3>
          <ul className="six-seal-index">{reading.reviews.filter(r=>r.doc.audience===audience).map(({doc,issue,binding})=><li key={doc.doc_key}>
            <a href={url(edition.digest,doc.doc_key)}>{doc.expected_name||doc.title}</a>
            <small>{audience==='régie'?'Réservé à la Régie':issue?'À vérifier'+(doc.released?' · accès à contrôler':''):doc.released?'Diffusé':'Prêt à diffuser'}{binding&&' · '+binding.name}</small>
            {issue&&<p>{issue}</p>}
          </li>)}</ul>
        </section>)}
      </Panel>
      {selected&&document&&<Panel id="lecture" title="Lecture confidentielle">
        <p>{selected.doc.audience==='régie'?'Régie seule':selected.doc.audience==='maison'?'Archives de Maison':'Interprète du personnage'}{selected.issue?' · '+selected.issue:''}</p>
        <SealProse document={document} staff/>
        {selected.doc.audience!=='régie'&&!selected.doc.released&&!selected.issue&&<Form action="regie-six-sceaux" back={url(edition.digest,selected.doc.doc_key)} values={{operation:'diffuser',edition:edition.digest,dossier:selected.doc.doc_key,relecture:reading.fingerprint}}>
          <label><input type="checkbox" name="confirmer" value="oui" required/> Diffuser seulement ce dossier à son cercle autorisé.</label><Btn>Diffuser ce dossier</Btn>
        </Form>}
        {selected.doc.released&&<Form action="regie-six-sceaux" back={url(edition.digest,selected.doc.doc_key)} values={{operation:'retirer',edition:edition.digest,dossier:selected.doc.doc_key}}>
          <label><input type="checkbox" name="confirmer" value="oui" required/> Retirer ce dossier des espaces joueurs.</label><Btn quiet>Retirer ce dossier</Btn>
        </Form>}
      </Panel>}
    </>}
  </Page>
}
