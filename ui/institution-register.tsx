import { notFound } from 'next/navigation'
import { pool, rows, one, type Actor } from '../lib/db'
import { member, memberSql } from '../lib/politics'
import { appointmentPath,bodies,isGuild,registerPath } from '../lib/institution-register'
import { Btn, Form, Page, Panel, Select } from './shared'

const candidates=async()=>rows(pool(),`SELECT m.person,m.name,h.name house FROM (${memberSql}) m JOIN houses h ON h.id=m.house ORDER BY m.name`)
const options=(players:Awaited<ReturnType<typeof candidates>>)=>players.map(p=>[p.person,p.name+' · '+p.house] as [string,string])

export async function Appointments(){
  const seats=await rows(pool(),`SELECT a.*,p.sheet->>'nom' name FROM institution_admins a LEFT JOIN people p ON p.id=a.person`)
  const players=await candidates()
  return <Panel title="Administrateurs des institutions" id="administrateurs">
    <p>Un joueur par registre. Une nouvelle nomination remplace immédiatement la précédente. Le mandat de gestion ne confère ni titre, ni siège, ni pouvoir de commandement.</p>
    <details><summary>Consulter les {Object.keys(bodies).length} mandats et nommer un joueur</summary>
    {Object.entries(bodies).map(([institution,name])=>{
      const seat=seats.find(s=>s.institution===institution)
      const values={institution,version:seat?.revision??0}
      return <details className="record" key={institution}><summary>{name} · {seat?.person?(seat.name||'Indisponible'):'Vacant'}</summary>
        <Form action="institution" back={appointmentPath} values={values}>
          <Select name="personne" label="Joueur administrateur" required items={options(players.filter(p=>p.person!==seat?.person))}/>
          <Btn choice="nommer">{seat?.person?'Remplacer l’administrateur':'Nommer'}</Btn>
        </Form>
        {seat?.person&&<Form action="institution" back={appointmentPath} values={values}><Btn quiet choice="revoquer">Révoquer le mandat de {seat.name}</Btn></Form>}
      </details>
    })}</details>
  </Panel>
}

export async function MyRegisters({a}:{a:Actor|null}){
  if(!a)return null
  const mine=await rows(pool(),`SELECT institution FROM institution_admins a JOIN (${memberSql}) m ON m.person=a.person WHERE m.account=$1 ORDER BY institution`,[a.id])
  return mine.length?<Panel title="Mes registres de membres"><div className="listing">{mine.map(r=>
    <a key={r.institution} href={registerPath(r.institution)}>{bodies[r.institution]} →</a>)}</div></Panel>:null
}

export async function Register({id,a}:{id:string;a:Actor|null}){
  if(!a||!Object.hasOwn(bodies,id))notFound()
  const db=pool(),me=await member(db,a.id)
  if(!me)notFound()
  const seat=await one(db,'SELECT revision FROM institution_admins WHERE institution=$1 AND person=$2',[id,me.person])
  if(!seat)notFound()
  const guild=isGuild(id),back=registerPath(id),values={institution:id,version:seat.revision}
  const roster=await rows(db,`SELECT r.*,p.sheet->>'nom' name,h.name house FROM (${guild?
    "SELECT person,state,revision FROM pro_affiliations WHERE guild=$1 AND state IN ('active','admise','demandée')":
    "SELECT person,'active' state,0 revision FROM institution_members WHERE institution=$1"}) r
    JOIN people p ON p.id=r.person LEFT JOIN houses h ON h.id=p.house ORDER BY r.state DESC,name`,[id])
  const available=guild?[]:(await candidates()).filter(p=>p.person!==me.person&&!roster.some(r=>r.person===p.person))
  return <Page title={bodies[id]} kicker="Registre des membres">
    <nav className="actions"><a href="/institutions">← Institutions impériales</a></nav>
    {guild?<p>Les candidatures se déposent dans « Mes guildes ». Après votre accord, le joueur confirme son affiliation et choisit sa guilde principale.</p>:
      <Panel title="Inscrire un membre">
        <p>Ce registre ne modifie ni les droits de vote, ni les fonctions, ni les compétences, ni les adoubements.</p>
        <Form action="institution" back={back} values={values}>
          <Select name="personne" required label="Personnage actif" items={options(available)}/><Btn choice="ajouter">Inscrire</Btn>
        </Form>
      </Panel>}
    <Panel title={guild?'Candidatures et affiliations':'Membres inscrits'}>
      {!roster.length&&<p>Le registre est vide.</p>}
      {roster.map(r=><details key={r.person} className="record">
        <summary>{r.name} · {r.house}{guild?' · '+r.state:''}</summary>
        {me.person===r.person?<p>Vous ne pouvez pas statuer sur votre propre dossier.</p>:
          <Form action="institution" back={back} values={{...values,personne:r.person,dossier:r.revision}}>
            {r.state==='demandée'?<><Btn choice="accepter">Admettre</Btn><Btn quiet choice="refuser">Refuser</Btn></>:<Btn quiet choice="retirer">Confirmer la sortie de {r.name}</Btn>}
          </Form>}
      </details>)}
    </Panel>
  </Page>
}
