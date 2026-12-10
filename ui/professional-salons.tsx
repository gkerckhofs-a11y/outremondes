import { notFound } from 'next/navigation'
import { PrintReading } from './professional-print'
import { pool, rows } from '../lib/db'
import { civilSkills, skillName, type Professional } from '../lib/professional'
import { analysisAuraPrice, salonCard } from '../lib/professional-salons'
import { Act, at, Decision, Note, type Desk, type Options } from './professional-common'
import { Empty, Panel, Select, type Search } from './shared'
function CardFields({ model = false }: { model?: boolean }) {
  return <><label>Titre du support<input name="titre" required maxLength={150} /></label><Note name="description" label="Description commune aux invités" />
    <label>Provenance<input name="source" maxLength={300} required /></label>
    {[1, 2, 3].map(i => <details key={i} className="record"><summary>Note de lecture {i}</summary><Select name={'competence' + i} label="Compétence de lecture" items={civilSkills.map(s => [s.id, s.name])} empty="Aucune note" />
      <label>Note réservée à cette compétence<textarea name={'note' + i} rows={2} maxLength={1000} /></label></details>)}
    {model && <details className="record"><summary>Lecture approfondie facultative</summary><Select name="technique" label="Aptitude nécessaire" items={['ANALYSE', 'RENSEIGNEMENTS'].map(x => [x, skillName(x)])} empty="Lecture simple" />
      <label>Question proposée<textarea name="question" maxLength={500} /></label><label>Révélation au terme du cycle<textarea name="resultat" maxLength={1200} /></label></details>}</>
}
export async function SalonDesk({ p, cycle, paPrices, q }: Desk & { q: Search }) {
  const db = pool(), id = q.support || '', n = cycle?.number || 0
  const price = await analysisAuraPrice(db), terms = price?.terms
  const list = await rows(db, `SELECT c.id,c.title FROM pro_cards c WHERE NOT EXISTS(SELECT FROM gn_editions d WHERE d.card=c.id) AND (c.owner=$1 OR EXISTS(SELECT FROM pro_guests g WHERE g.card=c.id AND g.person=$1 AND g.active))
    ORDER BY c.title,c.id`, [p.id])
  const card = list.some(x => x.id === id) ? await salonCard(db, p.id, id) : undefined
  const hosts = await rows(db, 'SELECT c.id,c.title FROM pro_card_hosts h JOIN pro_cards c ON c.id=h.card WHERE h.person=$1 ORDER BY c.title,c.id', [p.id])
  const canInvite = card?.owner === p.id
  const contacts = canInvite ? await rows(db, 'SELECT id,name FROM pro_players WHERE id<>$1 AND (published OR house=$2) ORDER BY name', [p.id, p.house]) : []
  const guests = canInvite ? await rows(db, 'SELECT p.id,p.name FROM pro_guests g JOIN pro_players p ON p.id=g.person WHERE g.card=$1 AND g.active ORDER BY p.name', [id]) : []
  const pending=cycle?.trading?await rows(db,"SELECT a.id,a.card FROM pro_analyses a JOIN gn_editions d ON d.card=a.card WHERE a.person=$1 AND a.cycle=$2 AND a.state='engagée'",[p.id,n]):[]
  return <><Panel title="Salons et lectures">{price && !terms && <p>Vous pouvez lire et inviter librement. L’analyse approfondie sera disponible dès que le barème d’Aura sera en vigueur.</p>}{pending.map(x=><Act key={x.id} op="retirer-analyse" view="salons" values={{id:x.id,support:x.card,cycle:n}} label="Annuler ma demande d’analyse en rencontre"/>)}{list.length ? <ul>{list.map(v => <li key={v.id}><a href={at('salons') + '&support=' + v.id}>{v.title}</a></li>)}</ul> : <Empty>Aucun support ne vous attend pour l’instant.</Empty>}
    {id && !card && <p>Ce support est indisponible.</p>}
    <details className="record"><summary>Recevoir mes invités dans un salon</summary><Act view="salons" op="créer-salon" label="Préparer le support local"><CardFields /><p>Les invités lisent une présentation commune et les notes destinées à leurs compétences.</p></Act></details>
    {hosts.length > 0 && <details className="record"><summary>Recevoir autour d’un modèle reconnu</summary><Act view="salons" op="ouvrir-modèle" label="Préparer la présentation"><Select name="modele" label="Modèle confié par le greffe" items={hosts.map(m => [m.id, m.title])} required /></Act></details>}</Panel>
    {card && <Panel title={card.title}><p><a href={at('salons') + '&support=' + id + '&fiche=papier'}>Ouvrir ma fiche à imprimer</a></p><p>{card.brief}</p><p>Provenance · {card.source}</p>{card.notes.map(x => <p key={x.skill}><strong>{skillName(x.skill)}</strong> · {x.note}</p>)}
      {card.technique && p.skills.includes(card.technique) && <><p>{card.question}</p>{card.reading?.result && <p>{card.reading.result}</p>}
        {(!price || terms) && cycle?.trading && (!card.reading || ['retirée', 'écartée'].includes(card.reading.state)) && <Act view="salons" op="analyse-support"
          values={{ support: id, cycle: n, ...(terms && { aura_version: terms.version, aura_points: terms.points }) }}
          label={terms ? 'Réserver cette analyse' : paPrices ? `Réserver cette lecture · ${paPrices.analyse} PA` : 'Consacrer mon action à cette lecture'}>
          {terms && <Decision name="aura_accord" label={`Je réserve ${terms.points} points d’Aura pour le résultat de l’analyse.`} />}
        </Act>}
        {cycle?.trading && card.reading?.state === 'engagée' && <Act view="salons" op="retirer-analyse" values={{ id: card.reading.id, support: id, cycle: n }} label="Annuler ma demande d’analyse" />}</>}
      {canInvite && <details className="record"><summary>Invitations du salon</summary>{contacts.length > 0 && <Act view="salons" op="inviter-salon" values={{ support: id }} label="Adresser l’invitation"><Select name="personne" label="Invité du salon" items={contacts.map(x => [x.id, x.name])} required /></Act>}
        {guests.map(g => <Act key={g.id} view="salons" op="retirer-invité" values={{ support: id, personne: g.id }} label={'Retirer l’invitation de ' + g.name} />)}</details>}</Panel>}</>
}
export async function SalonOffice({ people }: { people: Options }) {
  const models = await rows(pool(), 'SELECT id,title FROM pro_cards WHERE registrar IS NOT NULL ORDER BY title,id')
  return <Panel title="Modèles de salon"><details className="record"><summary>Préparer un support reconnu</summary><Act staff op="modèle-salon" label="Signer le modèle"><CardFields model /></Act></details>
    {models.map(m => <details className="record" key={m.id}><summary>{m.title}</summary><Act staff op="confier-modèle" row={m} label="Confier la présentation"><Select name="personne" label="Hôte autorisé" items={people} required /></Act></details>)}</Panel>
}

export async function ReadingSheet({ p, id }: { p: Professional; id: string }) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) notFound()
  const card = await salonCard(pool(), p.id, id)
  if (!card) notFound()
  return <section className="pro-paper"><header><p>Salons de l’Imperium · {p.name}</p><h1>{card.title}</h1></header><p>{card.brief}</p>
    {card.notes.map(x => <section key={x.skill}><h2>{skillName(x.skill)}</h2><p>{x.note}</p></section>)}
    {card.reading?.result && <p>{card.reading.result}</p>}<p>Provenance · {card.source}</p><nav><PrintReading /><a href={at('salons') + '&support=' + id}>Retour au salon</a></nav></section>
}
