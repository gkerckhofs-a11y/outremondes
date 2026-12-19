import { InstitutionLife } from './institution-life'
import { institutionArt } from '../lib/institution-art'
import { Register } from './institution-register'
import { Institution, institutions } from './institutions'
import type { CSSProperties } from 'react'
import { notFound } from 'next/navigation'
import { books } from '../lib/catalogue'
import { societies } from '../lib/court'
import { one, pool, rows, type Actor } from '../lib/db'
import { Page, Panel } from './shared'

export function SocietyDirectory({ guilds }: { guilds: boolean }) {
  return (
    <section className="society-directory">
      <h2>{guilds ? 'Les grandes guildes' : 'Les ordres de chevalerie'}</h2>
      <div className="salon-cards">
        {Object.entries(societies).filter(([, s]) => s.guild === guilds).map(([id, s]) => (
          <a key={id} href={'/institutions/' + id} className="salon-card"
            style={{ '--cloth': s.room.field, '--trim': s.room.trim } as CSSProperties}>
            <img src={institutionArt(id)} alt="" loading="lazy" />
            <strong>{s.name}</strong><span aria-hidden="true">→</span>
          </a>
        ))}
      </div>
    </section>
  )
}

export async function SocietySalon({ id, a }: { id: string; a: Actor | null }) {
  if(id.startsWith('registre-'))return <Register id={id.slice(9)} a={a}/>
  if (Object.hasOwn(institutions,id)) return <Institution id={id as keyof typeof institutions} a={a}/>
  if (!Object.hasOwn(societies, id)) notFound()
  const s = societies[id]
  const book = (await books()).find(b => b.slug === s.book)!
  const url = '/bibliotheque/' + s.book + '/p'
  const seat = s.guild ? await one(pool(), `SELECT s.holder IS NOT NULL AS occupied,
    s.holder=$2::uuid AS mine, CASE WHEN p.published OR p.account=$2::uuid THEN p.sheet->>'nom' END AS name
    FROM political_seats s LEFT JOIN people p ON p.account=s.holder AND p.state='actif'
    WHERE s.chamber='guildes' AND seat=$1`, [id, a?.id || null]) : undefined
  const ballots = a && seat?.mine ? await rows(pool(), `SELECT t.id,t.title,v.ballot
    FROM political_voters v JOIN political_polls p ON p.id=v.poll
    JOIN political_texts t ON t.id=p.document
    WHERE v.account=$1 AND v.seat=$2 AND p.constituency='guildes' AND t.kind='loi'
      AND t.state='vote' AND p.result IS NULL AND p.closes_at>now() ORDER BY p.closes_at,t.title`, [a.id, id]) : []
  return (
    <Page title={s.name} kicker={s.guild ? 'Salon de guilde' : 'Chapitre de chevalerie'} room={{...s.room,art:institutionArt(id)}} intro={'« ' + s.motto + ' »'}>
      <nav className="reader-crumb" aria-label="Retour aux institutions">
        <a href="/institutions">← Imperium</a>
        <a href={'/institutions#' + (s.guild ? 'guildes' : 'ordres')}>{s.guild ? 'Toutes les guildes' : 'Tous les ordres'}</a>
      </nav>
      {id==='sciences' && <nav className="actions"><a href="/institutions/medecine">Collège impérial de médecine</a></nav>}
      <div className="cols">
        <Panel title={s.guild ? 'La guilde et ses métiers' : 'La vie du chapitre'}>
          <p>{book.body[s.chapter + 1][1].split('Devise :')[0].trim()}</p>
          <div className="listing">{s.readings.map(i => <a href={url + i} key={i}>{book.body[i][1]}<span aria-hidden="true">→</span></a>)}</div>
        </Panel>
        {s.guild ? <Panel title="À la Chambre des Guildes">
          <p>{seat?.mine ? 'Vous occupez le siège de cette guilde.' : seat?.name ? 'Le siège est occupé par ' + seat.name + '.' : seat?.occupied ? 'Le siège est pourvu.' : 'Le siège est vacant.'}</p>
          {seat?.mine && (ballots.length ? <div className="listing">
            {ballots.map(b => <a key={b.id} href={'/jeu/politique?dossier=' + b.id}>
              <span>{b.title}<small>{b.ballot ? 'Bulletin déposé' : 'Votre voix est attendue'}</small></span>
            </a>)}
          </div> : <p>Aucun scrutin ouvert pour votre siège.</p>)}
          <div className="actions">
            <a className="button" href={a ? '/jeu/politique?vue=lois&chambre=guildes' : '/institutions#chambres'}>
              {seat?.mine ? 'Reprendre mes dossiers' : 'Consulter la Chambre des Guildes'}
            </a>
            <a href={url + s.chapter}>Lire le chapitre de la guilde</a>
          </div>
        </Panel> : <Panel title="Le Livre des Lames">
          <p>{book.body[s.readings[0] + 1][1]}</p>
          <a className="button" href={url + s.chapter}>Lire le chapitre de l’ordre</a>
        </Panel>}
      </div>
    <InstitutionLife id={id} a={a}/>
    </Page>
  )
}
