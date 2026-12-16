import { randomUUID } from 'node:crypto'
import { CharacterSeals } from './six-seals'
import { characterActs, chronologyPage, chronologyPageSize, journalEntries, type CharacterAct } from '../lib/character-chronicles'
import { characterHref } from '../lib/character-routes'
import { SectionTabs } from './section-tabs'
import { circleLabel } from '../lib/characters'
import { memberSql } from '../lib/politics'
import { pool, rows, type Actor } from '../lib/db'
import { Area, Btn, Empty, Form, Input, Panel, Select, type R, type Search } from './shared'

const history = characterHref('chroniques')
const journal = characterHref('chroniques', 'journal')
const confidences = characterHref('chroniques','confidences') + '#chroniques'
const date = new Intl.DateTimeFormat('fr-BE', { dateStyle: 'medium', timeZone: 'Europe/Brussels' })
const actName = (act: CharacterAct) => act.key.startsWith('activation:')
  ? act.category
  : act.category + ' · ' + act.label
const journalAnchor = '#journal'

function Pages({ page, more, href, anchor = '' }: { page: number; more: boolean; href: string; anchor?: string }) {
  if (page === 1 && !more) return null
  return <nav className="actions" aria-label="Pagination">
    {page > 1 && <a href={href + '&page=' + (page - 1) + anchor}>Précédent</a>}
    <span>Page {page}</span>
    {more && <a href={href + '&page=' + (page + 1) + anchor}>Suivant</a>}
  </nav>
}

export async function CharacterChronicles({ a, p, q, editable }: { a: Actor; p: R; q: Search; editable: boolean }) {
  const db = pool()
  const page = chronologyPage(q.page)
  const writing = q.vue === 'journal'
  const privateLore=editable&&q.vue==='confidences'
  const controls = <SectionTabs level={3} label="Dans mes chroniques" current={privateLore?'confidences':writing?'journal':'parcours'} items={[{id:'parcours',label:'Parcours',href:history+'#chroniques'},{id:'journal',label:'Journal personnel',href:journal + journalAnchor},...(editable?[{id:'confidences',label:'Mes confidences',href:confidences}]:[])]}/>
  if(privateLore)return <>{controls}<CharacterSeals a={a} person={p.id}/></>
  if (!writing) {
    const acts = await characterActs(db, a, p.id, page)
    const rumours = [1,2,3].filter(i => p.sheet['rumeur' + i])
    return <>
      {controls}
      <Panel title="Mon histoire">
        {p.sheet.histoire ? <p className="personal-prose">{p.sheet.histoire}</p> : <Empty>Aucun récit consigné.</Empty>}
        {p.sheet.ambition && <><h3>Mes ambitions</h3><p className="personal-prose">{p.sheet.ambition}</p></>}
        {p.sheet.prétention && <><h3>Prétention examinée</h3><p className="personal-prose">{p.sheet.prétention}</p></>}
        {rumours.length > 0 && <details><summary>Ce qui se murmure à mon sujet</summary><ul>{rumours.map(i =>
          <li key={i}><strong>{circleLabel(p.sheet['cercle' + i]) || 'Cercle non renseigné'}</strong> · {p.sheet['rumeur' + i]}</li>)}</ul></details>}
      </Panel>
      <Panel title="Mes actes reconnus">
        {acts.length ? <ol className="personal-timeline">
          {acts.slice(0, chronologyPageSize).map(act => <li key={act.key}>
            <small>{act.recorded && <time dateTime={act.recorded.toISOString()}>{date.format(act.recorded)}</time>}
              {act.cycle !== null && <> {act.recorded && '· '}Cycle {act.cycle}</>}
              {!act.recorded && act.cycle === null && 'Date non renseignée'}
            </small>
            <h3>{actName(act)}</h3>{!act.key.startsWith('rencontre:') && !act.key.startsWith('activation:') && <p>{act.state}</p>}
          </li>)}
        </ol> : <Empty>Aucun acte reconnu sur cette page.</Empty>}
        <Pages page={page} more={acts.length > chronologyPageSize} href={history}/>
      </Panel>
    </>
  }

  const [entries, acts, recipients] = await Promise.all([
    journalEntries(db, a, p.id, page),
    editable ? characterActs(db, a, p.id) : [],
    editable ? rows(db, memberSql + ` AND (p.published OR p.house=$1) AND p.account<>$2
      AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE (b.owner=$2 AND b.contact=p.account) OR (b.contact=$2 AND b.owner=p.account))
      ORDER BY name,p.account`, [p.house, a.id]) : [],
  ])
  const shown = entries.slice(0, chronologyPageSize)
  const visibleActs = new Map(acts.slice(0, chronologyPageSize).map(act => [act.key, actName(act)]))
  const associated = [...new Set(shown.flatMap(entry =>
    entry.act_key && !visibleActs.has(entry.act_key) ? [entry.act_key] : []))]
  if (associated.length) {
    for (const act of await characterActs(db, a, p.id, 1, associated))
      visibleActs.set(act.key, actName(act))
  }
  const actOptions = [...visibleActs.entries()]
  const back = journal + '&page=' + page + journalAnchor

  return <>
    {controls}
    <Panel title="Journal personnel" id="journal">
      <p>Votre journal est privé.{editable && recipients.length > 0 && ' Vous pouvez confier une copie d’un souvenir à l’un de vos correspondants par missive.'}</p>
      {editable && <details className="record" open={!shown.length}>
        <summary>Écrire un souvenir</summary>
        <Form action="journal-personnage" back={back} values={{ operation: 'créer', souvenir: randomUUID() }}>
          <JournalFields acts={actOptions}/>
          <Btn>Enregistrer le souvenir</Btn>
        </Form>
      </details>}
      {!shown.length && <Empty>Aucun souvenir sur cette page.</Empty>}
      <ol className="personal-journal">
        {shown.map(entry => <li key={entry.id} className="article">
          <small>Souvenir personnel · <time dateTime={entry.created_at.toISOString()}>{date.format(entry.created_at)}</time></small>
          <h3>{entry.title}</h3>
          {entry.rp_date && <p>Date du souvenir · {entry.rp_date}</p>}
          <p className="personal-prose">{entry.body}</p>
          {entry.act_key && <p>Acte associé · {visibleActs.get(entry.act_key) || 'Indisponible'}</p>}
          {editable && <div className="personal-journal-actions">
            <details><summary>Modifier</summary>
              <Form action="journal-personnage" back={back} values={{ operation: 'modifier', souvenir: entry.id, revision: entry.revision }}>
                <JournalFields entry={entry} acts={actOptions}/>
                <Btn>Enregistrer les modifications</Btn>
              </Form>
            </details>
            {recipients.length > 0 && <details><summary>Partager par missive</summary>
              <p>La missive reprendra le titre{entry.rp_date && ', la date'} et le texte du souvenir.{entry.act_key && ' L’acte associé restera dans votre journal.'}</p>
              <Form action="journal-personnage" back={back} values={{ operation: 'partager', souvenir: entry.id, revision: entry.revision, document: randomUUID() }}>
                <Select name="destinataire" label="Destinataire" items={recipients.map(r => [r.account, r.name])} required/>
                <label><input type="checkbox" name="confirmation" value="oui" required/> Je confirme l’envoi de cette copie privée.</label>
                <Btn>Envoyer le souvenir</Btn>
              </Form>
            </details>}
            <details><summary>Supprimer</summary>
              <Form action="journal-personnage" back={back} values={{ operation: 'supprimer', souvenir: entry.id, revision: entry.revision }}>
                <label><input type="checkbox" name="confirmation" value="oui" required/> Je confirme la suppression du souvenir dans mon journal.</label>
                <Btn quiet>Supprimer le souvenir</Btn>
              </Form>
            </details>
          </div>}
        </li>)}
      </ol>
      <Pages page={page} more={entries.length > chronologyPageSize} href={journal} anchor={journalAnchor}/>
    </Panel>
  </>
}

function JournalFields({ entry, acts }: { entry?: R; acts: [string, string][] }) {
  const choices = entry?.act_key && !acts.some(([key]) => key === entry.act_key) ?
    [...acts, [entry.act_key, 'Acte associé indisponible'] as [string,string]] : acts
  return <>
    <Input name="titre" label="Titre du souvenir" max={120} value={entry?.title} required/>
    <Input name="dateRp" label="Date du souvenir (facultative)" max={60} value={entry?.rp_date ?? undefined}/>
    <Area name="texte" label="Texte du souvenir" max={3500} value={entry?.body} rows={6} required/>
    {choices.length > 0 && <Select name="acte" label="Acte reconnu associé (facultatif)" items={choices} value={entry?.act_key ?? undefined} empty="Sans acte associé"/>}
  </>
}
