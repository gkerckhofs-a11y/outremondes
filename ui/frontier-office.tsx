import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { allowed, pool, type Actor } from '../lib/db'
import { frontierFamilies, frontierGroups } from '../lib/frontier-groups'
import { Area, Btn, Empty, Form, Input, Page, Panel, Select } from './shared'

const back = '/regie/confins'
type Group = Awaited<ReturnType<typeof frontierGroups>>[0][number]
type Company = Awaited<ReturnType<typeof frontierGroups>>[1][number]

function GroupFields({ companies, group }: { companies: Company[]; group?: Group }) {
  return <>
    <Input name="nom" label="Nom du groupe" value={group?.name} max={100} required/>
    <Select name="famille" label="Famille narrative" items={[...frontierFamilies]} value={group?.family} required/>
    <Select name="compagnie" label="Compagnie corsaire existante" items={companies.map(c=>[c.id,c.name])}
      value={group?.corsair_company ?? ''} empty="Aucune compagnie liée"/>
    <Area name="profil" label="Identité, chefs et motivations" value={group?.profile} max={4000}/>
    <Area name="situation" label="Situation, relations, ressources et lieux" value={group?.circumstances} max={4000}/>
    <Area name="historique" label="Historique, scénarios et conditions de contact" value={group?.history} max={4000}/>
  </>
}

export async function FrontierOffice({ a }: { a: Actor }) {
  const db = pool()
  if (!await allowed(db, a, 'régie')) notFound()
  const [groups,companies] = await frontierGroups(db,a)
  return <Page title="Forces des confins" kicker="Régie · Dossiers privés">
    <nav className="subnav"><a href="/regie">Régie</a><a href="/regie/corsaires">Greffe des compagnies corsaires</a></nav>
    <Panel title="Nouveau dossier">
      <p>Les notes de ce registre sont réservées à la Régie. Une compagnie corsaire liée conserve ses mandats et ses lettres de course au greffe.</p>
      <Form action="régie-confins" back={back} values={{operation:'créer',id:randomUUID()}}>
        <GroupFields companies={companies}/>
        <Btn>Inscrire le dossier</Btn>
      </Form>
    </Panel>
    <Panel title="Groupes enregistrés">
      {!groups.length && <Empty>Aucun dossier dans le registre.</Empty>}
      {groups.map(group=><details key={group.id} className="article">
        <summary>{group.name} · {group.family}{group.archived && ' · archivé'}</summary>
        <p>Révision {group.revision} · {group.updated_at.toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})}</p>
        {group.archived ? <dl>
          <dt>Compagnie liée</dt><dd>{companies.find(c=>c.id===group.corsair_company)?.name ?? 'Aucune'}</dd>
          <dt>Identité, chefs et motivations</dt><dd>{group.profile || '—'}</dd>
          <dt>Situation, relations, ressources et lieux</dt><dd>{group.circumstances || '—'}</dd>
          <dt>Historique, scénarios et conditions de contact</dt><dd>{group.history || '—'}</dd>
        </dl> : <Form action="régie-confins" back={back} values={{operation:'modifier',id:group.id,revision:group.revision}}>
          <GroupFields companies={companies} group={group}/>
          <Btn>Mettre à jour le dossier</Btn>
        </Form>}
        <Form action="régie-confins" back={back} values={{operation:group.archived?'rouvrir':'archiver',id:group.id,revision:group.revision}}>
          <Btn quiet>{group.archived?'Rouvrir le dossier':'Archiver le dossier'}</Btn>
        </Form>
      </details>)}
    </Panel>
  </Page>
}
