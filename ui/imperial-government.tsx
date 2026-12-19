import {CrestLink} from './institution-arms'
import { InstitutionLife } from './institution-life'
import { institutionArt } from '../lib/institution-art'
import { randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { auraEnabled } from '../lib/aura'
import { ownAuraBallot } from '../lib/aura-votes'
import { allowed, pool, rows, transaction, type Actor } from '../lib/db'
import { governmentPath, imperialOffices, imperialRecipe } from '../lib/imperial-appointments'
import { member, memberSql, settlePolitics } from '../lib/politics'
import { Area, Btn, Form, Input, Page, Panel, Select } from './shared'
import { CommissionerDesk } from './imperial-commissions'
import { publicImperialDignities } from '../lib/imperial-regie'

type Office = keyof typeof imperialOffices
type Dossier = {
  document: string; office: Office; nominee: string; nominee_account: string; sovereign: string;
  state: string; decision: string; version: number; author: string; name: string | null;
  reason: string; end_reason: string | null; holder_active: boolean
}

function Command({ operation, id, fields, children }: {
  operation: string; id: string; fields?: Record<string,string>; children: ReactNode
}) {
  return <Form action="nomination-impériale" back={governmentPath} values={{ operation, document: id, ...fields }}>
    {children}
  </Form>
}

export async function ImperialGovernment({ a }: { a: Actor }) {
  const db = pool()
  const recipe = await imperialRecipe(db)
  const me = await member(db,a.id)
  const crown = recipe && await allowed(db,a,'souverain')
  if (recipe) await transaction(settlePolitics)
  const dossiers = recipe ? await rows<Dossier>(db,
    `SELECT n.*,t.author,t.version,t.state decision,t.body reason,
      CASE WHEN p.published OR n.nominee_account=$1 OR t.author=$1 OR EXISTS(
        SELECT 1 FROM political_polls poll JOIN political_voters v ON v.poll=poll.id
        WHERE poll.document=n.document AND v.account=$1) THEN p.sheet->>'nom' END AS name,
      active.person IS NOT NULL AS holder_active
     FROM imperial_appointments n JOIN political_texts t ON t.id=n.document
     JOIN people p ON p.id=n.nominee
     LEFT JOIN (${memberSql}) active ON active.person=n.nominee AND active.account=n.nominee_account
     WHERE n.state='en fonction' OR (n.nominee_account=$1 AND n.nominee=$2)
       OR (t.author=$1 AND n.sovereign=$2) OR EXISTS(
        SELECT 1 FROM political_polls poll JOIN political_voters v ON v.poll=poll.id
        WHERE poll.document=n.document AND v.account=$1)
     ORDER BY t.created_at DESC`, [a.id,me?.person ?? null]) : []
  const active = new Map(dossiers.filter(d => d.state==='en fonction').map(d => [d.office,d]))
  const legacy = active.has('chancelier') ? [] : await rows<{ name: string | null }>(db,
    `SELECT CASE WHEN p.published THEN active.name END AS name
     FROM mandates m JOIN (${memberSql}) active ON active.account=m.account JOIN people p ON p.id=active.person
     WHERE m.scope='' AND m.role='chancelier'`)
  const candidates = crown ? await rows<{ account: string; name: string }>(db,
    memberSql+" AND p.account<>$1 AND nullif(p.sheet->>'nom','') IS NOT NULL ORDER BY name",[a.id]) : []
  const auraReady = recipe && await auraEnabled(db)
  const dignities=recipe?await publicImperialDignities(db):[]
  return (
    <Page badge={<CrestLink id="gouvernement"/>} title="Gouvernement impérial" kicker="Vie impériale" room={{art:institutionArt('gouvernement')}}>
      <InstitutionLife id="gouvernement" a={a}/>
      <Panel title="Registre des grandes charges">
        <p>L’Empereur nomme les ministres. Ceux-ci désignent les Commissaires impériaux auprès des Maisons.</p>
        <div className="pro-grid">
          {Object.entries(imperialOffices).map(([key,office]) => {
            const holder = active.get(key as Office)
            return <article className="pro-card" key={key}>
              <h3>{office.title}</h3>
              <p>Grande Charte · art. {office.articles}</p>
              {office.confirmation && <p>Les deux Chambres doivent confirmer cette nomination.</p>}
              <p>{holder ? holder.holder_active ? holder.name || 'La fiche du titulaire est privée.' : 'Titulaire indisponible.'
                : key==='chancelier' && legacy.length>1 ? 'Plusieurs mandats actifs à vérifier.'
                : key==='chancelier' && legacy.length===1 ? legacy[0].name || 'La fiche du titulaire est privée.'
                : recipe || key==='chancelier' ? 'Aucun mandat actif enregistré.' : 'Le greffe doit encore vérifier le mandat du titulaire.'}</p>
            </article>
          })}
        </div>
      </Panel>
      {crown && <Panel title="Nommer un ministre">
        {candidates.length ? <Command operation="nommer" id={randomUUID()}>
          <Select name="office" label="Grande charge" items={Object.entries(imperialOffices).map(([key,office]) => [key,office.title])} required/>
          <Select name="titulaire" label="Personnage désigné" items={candidates.map(p => [p.account,p.name])} required/>
          <Area name="motif" label="Motif de la nomination" max={1000} required/>
          <Btn>Proposer la nomination</Btn>
        </Command> : <p>Le registre ne compte aucun autre candidat en activité.</p>}
      </Panel>}
      {recipe && dossiers.length > 0 && <Panel title="Dossiers de nomination">
        {await Promise.all(dossiers.map(async d => {
          const office = imperialOffices[d.office]
          const own = d.nominee===me?.person && d.nominee_account===a.id
          const author = crown && d.author===a.id && d.sovereign===me?.person
          const polls = office.confirmation ? await rows(db,`SELECT p.*,v.seat,now()<p.closes_at AS open
            FROM political_polls p LEFT JOIN political_voters v ON v.poll=p.id AND v.account=$2
            WHERE p.document=$1 ORDER BY p.constituency`,[d.document,a.id]) : []
          return <article className="record" key={d.document}>
            <h3>{office.title} · v{d.version}</h3>
            <p>{d.name || 'Fiche non publiée'} · {d.state}{d.decision==='ratifié' && ' · Confirmée par les deux Chambres'}</p>
            {(own || author || polls.some(p => p.seat)) && <p>{d.reason}</p>}
            {d.end_reason && (own || author) && <p>{d.end_reason}</p>}
            {own && d.state==='proposée' && <>
              <Command operation="accepter" id={d.document}>
                <label><input name="serment" type="checkbox" value="oui" required/> Je prête serment de respecter la Grande Charte des Sceaux.</label>
                <Btn>Accepter la nomination</Btn>
              </Command>
              <Command operation="refuser" id={d.document}><Btn quiet>Refuser la nomination</Btn></Command>
            </>}
            {author && ['proposée','acceptée'].includes(d.state) && d.decision==='contrôle' &&
              <Command operation="retirer" id={d.document}>
                <Area name="motif" label="Motif du retrait" max={1000} required/><Btn quiet>Retirer la nomination</Btn>
              </Command>}
            {author && office.confirmation && d.state==='acceptée' && d.decision==='contrôle' && (
              auraReady ? <Command operation="ouvrir" id={d.document}><Btn>Soumettre aux deux Chambres</Btn></Command>
                : <p>Les deux Chambres pourront se prononcer dès l’ouverture des scrutins à l’Aura.</p>
            )}
            {await Promise.all(polls.map(async p => {
              const ballot = p.seat ? await ownAuraBallot(db,a,p.id) : null
              return <section key={p.id} aria-label={p.constituency==='lords'?'Chambre des Lords':'Chambre des Guildes'}>
                <h4>{p.constituency==='lords'?'Chambre des Lords':'Chambre des Guildes'}</h4>
                <p>{p.result || 'Vote en cours'} · Clôture le {new Date(p.closes_at).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})}</p>
                {ballot && <p>Votre bulletin privé · {ballot.choice} · {ballot.units} points d’Aura.</p>}
                {p.seat && p.open && !p.result && d.decision==='vote' && <Command operation="voter" id={d.document}
                  fields={{ scrutin:p.id,mise_ref:randomUUID() }}>
                  <Select name="choix" label="Votre voix" items={['pour','contre','abstention']} required/>
                  <Input name="mise" type="number" label="Mise d’Aura (0 pour une abstention)"/>
                  <Btn>Enregistrer mon bulletin</Btn>
                </Command>}
              </section>
            }))}
            {own && d.state==='acceptée' && (office.confirmation ? d.decision==='ratifié' : d.decision==='contrôle') &&
              <Command operation="prendre-charge" id={d.document}><Btn>Prendre la charge</Btn></Command>}
            {own && d.state==='en fonction' && <Command operation="demissionner" id={d.document}>
              <Area name="motif" label="Motif de la démission" max={1000} required/><Btn quiet>Démissionner</Btn>
            </Command>}
          </article>
        }))}
      </Panel>}
      {dignities.length>0&&<Panel title="Autres dignitaires et missions impériales"><ul>{dignities.map(d=><li key={d.id}><strong>{d.label}</strong> · {d.name}{d.kind==='distinction'?' (distinction honorifique)':d.kind==='mission'?' (mission)': ' (Cour des Sceaux)'}</li>)}</ul></Panel>}
      <CommissionerDesk a={a}/>
    </Page>
  )
}
