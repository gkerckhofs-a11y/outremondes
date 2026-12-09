import { randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { pool, rows, type Actor } from '../lib/db'
import { imperialOffices, imperialRecipe } from '../lib/imperial-appointments'
import { publishedCommissioners, activeCommissionOpinions, commissionAgreed, commissionPath, commissionSql, houseCommissionPath, ministersSql, type Commission } from '../lib/imperial-commissions'
import { member, memberSql } from '../lib/politics'
import { Area, Btn, Form, Input, Panel, Select } from './shared'
import { CommissionDelegations } from './imperial-delegations'

function Command({ id, operation, children, back=commissionPath, extra }: {
  id:string; operation:string; children:ReactNode; back?:string; extra?:Record<string,string>
}) {
  return <Form action="commissaire-impérial" back={back} values={{dossier:id,operation,...extra}}>{children}</Form>
}

function CommissionTerms({ row }: { row: Commission }) {
  const format=(d:Date)=>new Date(d).toLocaleDateString('fr-BE',{timeZone:'Europe/Brussels'})
  const status=row.closure ?? (row.expires_at && row.expires_at<=new Date() ? 'échu'
    : row.active ? 'en fonction' : row.effective_at && row.effective_at>new Date() ? 'prise d’effet prévue'
    : row.published_at ? 'titulaire indisponible' : row.accepted_at ? 'accepté par le candidat' : 'accord du candidat attendu')
  return <>
    <p>{row.candidate_name} · {status}</p>
    <p>{row.mission}</p>
    <p>Ministre référent · {imperialOffices[row.reference_office].title}{row.reference_name && ' · '+row.reference_name}</p>
    {(row.effective_at || row.starts_on || row.ends_on) && <p>
      {row.effective_at ? 'Prise d’effet le '+format(row.effective_at) : row.starts_on ? 'Prise d’effet prévue le '+row.starts_on : 'Prise d’effet à la publication'}
      {row.ends_on && ' · Dernier jour : '+row.ends_on}
    </p>}
  </>
}

export async function HouseCommissioner({ a, house }: { a:Actor; house:string }) {
  const db=pool()
  if(!await imperialRecipe(db)) return null
  const viewer=await member(db,a.id)
  if(viewer?.house!==house) return null
  const assignments=await rows<Commission>(db,commissionSql+
    ' WHERE c.house=$1 AND c.published_at IS NOT NULL AND c.closed_at IS NULL AND (c.expires_at IS NULL OR c.expires_at>now())',[house])
  const dossier=assignments[0]
  if(!dossier) return null
  const reviews=await rows(db,`SELECT id,reason,response FROM imperial_commission_reviews
    WHERE commission=$1 AND author=$2 ORDER BY created_at DESC`,[dossier.id,viewer.person])
  return <Panel id="commissariat-maison" title="Commissaire impérial">
    <CommissionTerms row={dossier}/>
    <p>Mandat de représentation administrative.</p>
    {reviews.map(review=><div key={review.id}><p>Votre demande · {review.reason}</p><p>{review.response ?? 'Réponse de la Chancellerie attendue.'}</p></div>)}
    {!reviews.some(r=>!r.response) && <Command id={dossier.id} operation="demander-réexamen" back={houseCommissionPath}>
      <Area name="motif" label="Motif du réexamen" max={1000} required/><Btn quiet>Demander le réexamen</Btn>
    </Command>}
  </Panel>
}

export async function CommissionerDesk({ a }: { a:Actor }) {
  const db=pool()
  if(!await imperialRecipe(db)) return null
  const viewer=await member(db,a.id)
  if(!viewer) return null
  const posts=await rows<{ office:keyof typeof imperialOffices; name:string }>(db,ministersSql+' AND a.nominee_account=$1',[a.id])
  const minister=posts.length>0, chancellor=posts.some(p=>p.office==='chancelier')
  const dossiers=await rows<Commission>(db,commissionSql+` WHERE $1 OR (c.candidate=$2 AND c.candidate_account=$3)
    ORDER BY c.created_at DESC`,[minister,viewer.person,a.id])
  const houses=minister ? await rows<{ id:string; name:string }>(db,"SELECT id,name FROM houses WHERE state IN ('historique','reconnu') ORDER BY name") : []
  const candidates=minister ? await rows<{ account:string; name:string }>(db,memberSql+" AND nullif(p.sheet->>'nom','') IS NOT NULL ORDER BY name") : []
  const references=minister ? await rows<{ office:keyof typeof imperialOffices; name:string }>(db,ministersSql+" ORDER BY (a.office='chancelier') DESC,a.office") : []
  const published=await publishedCommissioners(db)
  return <Panel id="commissariats" title="Commissariats impériaux">
    <p>La désignation requiert l’accord de deux ministres distincts, dont le référent. Une opposition d’un ministre en exercice bloque la publication tant qu’elle reste en vigueur.</p>
    {published.length>0 && <ul aria-label="Commissaires en exercice">{published.map(row=>
      <li key={row.id} id={'commission-publiee-'+row.id}>{row.house_name} · {row.candidate_name}</li>)}</ul>}
    {minister && houses.length>0 && candidates.length>0 && <Command id={randomUUID()} operation="proposer">
      <Select name="maison" label="Maison d’affectation" items={houses.map(h=>[h.id,h.name])} required/>
      <Select name="titulaire" label="Candidat au commissariat" items={candidates.map(p=>[p.account,p.name])} required/>
      <Select name="reference" label="Ministre référent" items={references.map(p=>[p.office,imperialOffices[p.office].title+' · '+p.name])}
        value={references[0]?.office} required/>
      <Area name="mission" label="Mission auprès de la Maison" max={1000} required/>
      <Input name="debut" type="date" label="Prise d’effet (facultative)"/>
      <Input name="fin" type="date" label="Dernier jour du mandat (facultatif)"/>
      <Btn>Proposer une affectation</Btn>
    </Command>}
    {await Promise.all(dossiers.map(async row=>{
      const pending=!row.published_at && !row.closed_at
      const own=row.candidate===viewer.person && row.candidate_account===a.id
      const opinions=minister ? await activeCommissionOpinions(db,row.id) : []
      const reviews=minister && row.published_at ? await rows(db,`SELECT r.id,r.reason,r.response,p.sheet->>'nom' name
        FROM imperial_commission_reviews r JOIN people p ON p.id=r.author WHERE r.commission=$1 ORDER BY r.created_at`,[row.id]) : []
      return <article className="record" key={row.id}>
        <h3>{row.house_name}</h3>
        <CommissionTerms row={row}/>
        <CommissionDelegations row={row} own={own} argentier={posts.some(p=>p.office==='argentier')} marshal={posts.some(p=>p.office==='marechal')}/>
        {own && pending && !row.accepted_at && <Command id={row.id} operation="accepter"><Btn>Accepter l’affectation</Btn></Command>}
        {own && pending && <Command id={row.id} operation="refuser"><Btn quiet>Refuser l’affectation</Btn></Command>}
        {pending && (chancellor || minister && row.proposer_person===viewer.person) &&
          <Command id={row.id} operation="retirer"><Btn quiet>Retirer la proposition</Btn></Command>}
        {minister && pending && row.accepted_at && <>
          {!commissionAgreed(opinions,row.reference_office) && <p>La publication demande deux signatures, dont celle du référent. Toute opposition en cours doit être levée.</p>}
          <ul>{opinions.map(o=><li key={o.signer}>{o.name} · {o.approved?'accord':'opposition · '+o.reason}</li>)}</ul>
          {!own && <>
            <Command id={row.id} operation="signer"><Btn>Signer la désignation</Btn></Command>
            <Command id={row.id} operation="opposer">
              <Area name="motif" label="Motif de l’opposition" max={1000} required/><Btn quiet>Enregistrer une opposition</Btn>
            </Command>
          </>}
          {chancellor && commissionAgreed(opinions,row.reference_office) &&
            <Command id={row.id} operation="publier"><Btn>Consigner et publier l’acte</Btn></Command>}
        </>}
        {own && row.published_at && !row.closed_at && (!row.expires_at || row.expires_at>new Date()) &&
          <Command id={row.id} operation="démissionner"><Btn quiet>Démissionner du commissariat</Btn></Command>}
        {chancellor && row.published_at && !row.closed_at && row.deceased &&
          <Command id={row.id} operation="constater-vacance"><Btn quiet>Constater la vacance après décès</Btn></Command>}
        {reviews.map(review=><section key={review.id}>
          <h4>Demande de réexamen · {review.name}</h4>
          <p>{review.reason}</p>
          {review.response ? <p>{review.response}</p> : chancellor &&
            <Command id={row.id} operation="répondre-réexamen" extra={{demande:review.id}}>
              <Area name="reponse" label="Réponse de la Chancellerie" max={1000} required/><Btn>Consigner la réponse</Btn>
            </Command>}
        </section>)}
      </article>
    }))}
  </Panel>
}
