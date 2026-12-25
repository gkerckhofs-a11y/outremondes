import {reportHref} from '../lib/content-safety'
import { OracleSky } from './oracle-sky'
import { SacredBookCover } from './sacred-books'
import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { pool, type Actor } from '../lib/db'
import {
  editorialRevelations, privateRevelations, publishedRevelations, revelationAccess, revelationDetail,
  revelationReference, revelationsOffice, revelationsPath, revelationThemes,
} from '../lib/oracle-revelations'
import { oracleOwnedVerse } from '../lib/oracle-recipe'
import { souffleEnabled, souffleTraditions } from '../lib/souffle-offices'
import { OracleVerse } from './oracle-verse'
import { ScripturePrint } from './scripture-copy'
import { Area, Btn, Form, Input, Page, Panel, Select, type Search } from './shared'

const traditions = Object.entries(souffleTraditions).map(([id,t]):[string,string]=>[id,t.name])
const faith = (key: string) => traditions.find(t=>t[0]===key)?.[1] ?? key
const themes = revelationThemes.map((theme):[string,string]=>[theme,theme[0].toUpperCase()+theme.slice(1)])
const day = (date: Date) => new Date(date).toLocaleDateString('fr-BE',{timeZone:'Europe/Brussels'})

export async function OracleRevelations({ a, q, reference='', staff=false }: {a:Actor;q:Search;reference?:string;staff?:boolean}) {
  const db = pool(), access = await revelationAccess(db,a)
  if (!access || (staff ? !access.editor : !access.reader)) notFound()
  const path = staff ? revelationsOffice : revelationsPath
  const editing = Boolean(reference || q.dossier)
  const detail = editing ? await revelationDetail(db,access,reference,q.dossier||'') : undefined
  if (editing && !detail) notFound()
  const ownVerse = !staff && q.verset ? await oracleOwnedVerse(db,a,q.verset) : undefined
  const institutionOptions = await souffleEnabled(db) ? traditions : []
  const privateEntries = !staff && !editing && q.vue==='dossiers' ? await privateRevelations(db,access) : []
  const listing = editing || q.verset || (!staff && q.vue==='dossiers') ? [] :
    staff ? await editorialRevelations(db) : await publishedRevelations(db,q.q||'',q.theme||'',q.tradition||'',q.interpretation||'',a.id)
  const qpath = path+(q.dossier ? '?dossier='+q.dossier : reference ? '/'+reference : '')
  if (q.impression==='1' && detail && !detail.withdrawn && detail.published) {
    return <div className="scriptures"><Page title="Livre des Révélations" kicker={revelationReference(detail.entry.number!)}>
      <p>Verset de l’Oracle · {day(detail.entry.published_at!)} · {detail.entry.theme}
        {detail.entry.signature ? ' · recueilli par '+detail.entry.signature : ' · dépôt anonyme'}</p>
      <OracleVerse {...detail.verse}/>
      <div className="scriptures-tools"><ScripturePrint/> <a href={path+'/'+revelationReference(detail.entry.number!)}>Retour à la révélation</a></div>
    </Page></div>
  }
  const dossiers = q.vue==='dossiers' || Boolean(q.dossier)
  const heading = staff ? 'Relecture des Révélations' : dossiers ? 'Mes dossiers' : 'Livre des Révélations'
  return <Page title={heading} kicker="Grande Bibliothèque impériale" hideBanner={!staff}>
    {!staff && <OracleSky compact title={heading} caption={dossiers?'L’Oracle · Mes révélations':'Grande Bibliothèque impériale'}/>}
    {staff && <p><a href={path}>Dossiers à la Régie</a></p>}
    {!staff && (editing || q.verset) && <p><a href={path}>Revenir aux Révélations publiées</a></p>}
    {!staff && !editing && !dossiers && !q.verset && <SacredBookCover volume="revelations" />}
    {q.verset && <Panel title="Soumettre un verset">{ownVerse ? <>
      <OracleVerse {...ownVerse}/>
      <Form action="révélation-oracle" back={path+'?verset='+q.verset} values={{operation:'soumettre',id:randomUUID(),verset:q.verset}}>
        <Select name="theme" label="Thème" items={themes} required/>
        {institutionOptions.length>0 && <Select name="tradition" label="Institution à consulter" items={institutionOptions} empty="S’adresser directement à la Bibliothèque"/>}
        <Select name="attribution" label="Attribution si le verset est publié" items={[['anonyme','Dépôt anonyme'],['personnage','Nom de mon personnage']]} value="anonyme" empty={null}/>
        <label><input type="checkbox" name="accord" value="oui" required/> Je soumets ce verset à la relecture et j’autorise sa publication après validation.</label>
        <Btn>Soumettre le verset</Btn>
      </Form>
    </> : <p>Ce verset est indisponible.</p>}</Panel>}
    {!editing && !q.verset && !staff && q.vue!=='dossiers' && <Panel>
      <form className="form" action={path} method="get">
        <Input name="q" label="Rechercher dans les Révélations" value={q.q} max={120}/>
        <Select name="theme" label="Thème" items={themes} value={q.theme} empty="Tous les thèmes"/>
        <Select name="tradition" label="Tradition consultée" items={traditions} value={q.tradition} empty="Toutes les traditions"/>
        <Select name="interpretation" label="Interprétations" items={[['avec','Avec interprétation publiée'],['sans','Sans interprétation publiée']]} value={q.interpretation} empty="Toutes les entrées"/>
        <Btn>Rechercher</Btn>
      </form>
    </Panel>}
    {!editing && !q.verset && <Panel title={staff ? 'Dossiers à relire' : q.vue==='dossiers' ? 'Dossiers déposés ou confiés à votre tradition' : 'Sommaire'}>
      {!(q.vue==='dossiers' ? privateEntries : listing).length && <p>Aucune entrée à afficher.</p>}
      <ul>{(q.vue==='dossiers' ? privateEntries : listing).map(e=><li key={e.id}>
        <a href={staff || !e.number ? path+'?dossier='+e.id : path+'/'+revelationReference(e.number)}>
          {e.number ? revelationReference(e.number)+' · ' : ''}{e.verse.title}
        </a> · {e.state} · {e.theme}
      </li>)}</ul>
    </Panel>}
    {detail && (detail.withdrawn ? <Panel title="Révélation retirée"><p>{reference}</p></Panel> : <>
      <Panel title={detail.entry.number ? revelationReference(detail.entry.number) : 'Dossier de révélation'}>
        {detail.published ? <p>Verset de l’Oracle · {day(detail.entry.published_at!)} · {detail.entry.theme}
          {detail.entry.signature ? ' · recueilli par '+detail.entry.signature : ' · dépôt anonyme'}</p>
          : <p>État du dossier · {detail.entry.state}</p>}
        {detail.entry.tradition && <p>Tradition consultée · {faith(detail.entry.tradition)}</p>}
        <OracleVerse {...detail.verse}/>
        {!detail.published && detail.entry.reason && <p>Motif · {detail.entry.reason}</p>}
        {staff && detail.entry.depositor_account!==a.id && detail.entry.state==='soumis' &&
          <Decision back={qpath} id={detail.entry.id} op="examiner" label="Ouvrir la relecture"/>}
        {staff && detail.entry.depositor_account!==a.id && detail.entry.state==='examen' && <>
          <Decision back={qpath} id={detail.entry.id} op="publier" label="Publier la révélation"/>
          <Decision back={qpath} id={detail.entry.id} op="refuser" label="Refuser le dossier" reason="Motif du refus"/>
        </>}
        {detail.published&&!staff&&<details><summary>Signalement et protection</summary><a href={reportHref(revelationsPath+'?dossier='+detail.entry.id)}>Signaler cette révélation</a>{!detail.owner&&<Form action="social" back={qpath} values={{operation:'bloquer-revelation',id:detail.entry.id}}><Btn quiet>Masquer cette signature dans le Livre</Btn></Form>}</details>}
        {detail.published && !staff && <p><a href={path+'/'+revelationReference(detail.entry.number!)+'?impression=1'}>Version imprimable</a></p>}
        {detail.owner && ['soumis','examen'].includes(detail.entry.state) &&
          <Decision back={qpath} id={detail.entry.id} op="annuler" label="Annuler ma soumission"/>}
        {detail.published && (detail.owner || staff) &&
          <Decision back={qpath} id={detail.entry.id} op="retirer" label="Retirer la révélation" reason="Motif du retrait"/>}
      </Panel>
      <Panel title="Interprétations">
        {!detail.comments.length && <p>Aucune interprétation dans ce dossier.</p>}
        {detail.comments.map(comment=><article key={comment.id} id={'commentaire-'+comment.id} className="record">
          <h3>{comment.signature} · {faith(comment.tradition)}</h3>
          <p className="political-prose">{comment.body}</p>
          {!staff&&detail.published&&comment.state==='publié'&&<details><summary>Signalement et protection</summary><a href={reportHref(revelationsPath+'?dossier='+detail.entry.id+'#commentaire-'+comment.id)}>Signaler cette interprétation</a>{comment.author_account!==a.id&&<Form action="social" back={qpath} values={{operation:'bloquer-commentaire',id:comment.id}}><Btn quiet>Masquer cette signature</Btn></Form>}</details>}
          {comment.state!=='publié'  && <p>{comment.state}{comment.reason ? ' · '+comment.reason : ''}</p>}
          {staff && comment.state==='soumis' && comment.author_account!==a.id && <>
            {detail.published && <Decision back={qpath} id={detail.entry.id} reference={comment.id} op="publier-commentaire" label="Publier l’interprétation"/>}
            <Decision back={qpath} id={detail.entry.id} reference={comment.id} op="refuser-commentaire" label="Refuser l’interprétation" reason="Motif du refus de l’interprétation"/>
          </>}
        </article>)}
        {!staff && access.offices.some(o=>detail.published || ['soumis','examen'].includes(detail.entry.state) && o.tradition===detail.entry.tradition) &&
          <Form action="révélation-oracle" back={qpath} values={{operation:'commenter',id:detail.entry.id,reference:randomUUID()}}>
            <Select name="charge" label="Votre charge religieuse" items={access.offices
              .filter(o=>detail.published || o.tradition===detail.entry.tradition)
              .map(o=>[o.id,faith(o.tradition)+' · '+o.role])} required/>
            <Area name="commentaire" label="Votre interprétation signée" max={2200} required/>
            <Btn>Soumettre l’interprétation</Btn>
          </Form>}
      </Panel>
    </>)}
  </Page>
}

function Decision({back,id,op,label,reason,reference}: {
  back:string;id:string;op:string;label:string;reason?:string;reference?:string
}) {
  return <Form action="révélation-oracle" back={back} values={{id,operation:op,...(reference ? {reference} : {})}}>
    {reason && <Area name="motif" label={reason} max={1000} required/>}
    <Btn quiet>{label}</Btn>
  </Form>
}
