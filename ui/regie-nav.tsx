import { notFound } from 'next/navigation'
import { one, rows, pool, audit, type Actor } from '../lib/db'
import { effectiveMandatesSql } from '../lib/house-mandates'
import { cabinet, storyMembership, storyList, storyRights, stages } from '../lib/destinees'
import { oracleEnabled } from '../lib/oracle-recipe'
import { lineageRecipe } from '../lib/lineage-workshop'
import { economyTest, latestCycle } from '../lib/economy-ledger'
import { auraEnabled } from '../lib/aura'
import { businessEnabled } from '../lib/comptoirs-business-rules'
import { Offices, Switcher, OldSection, type Section } from './regie-menu'

export async function directory(a: Actor) {
  const db = pool()
  const [roles, invited, pilot] = await Promise.all([
    rows(db, `SELECT role,scope FROM ${effectiveMandatesSql} rights WHERE account=$1`, [a.id]),
    one(db, storyMembership, [a.id]),
    economyTest(db),
  ])
  const has = (role: string) => a.elevated && roles.some((r) => r.role === role && !r.scope)
  const reg = has('régie'),
    canon = has('canon'),
    mod = has('modération'),
    accounts = has('comptes'),
    support = has('support')
  const editorial = roles.some((r) => r.role === 'éditer'),
    herald = roles.some((r) => r.role === 'héraut')
  const [aura, oracle, lineage] = await Promise.all([
    reg && auraEnabled(db),
    (reg || canon) && oracleEnabled(db),
    reg && lineageRecipe(db),
  ])
  const sections: Section[] = []
  function add(name: string, ...links: (Section['links'][number] | false)[]) {
    const visible = links.filter((l): l is Section['links'][number] => !!l)
    if (visible.length) sections.push({ name, links: visible })
  }
  const stories = reg || !!invited
  add(
    'Animation et rencontres',
    stories && ['Cabinet des Destinées', cabinet, 'scénarios indices intrigues qr étapes plis'],
    reg && pilot && ['Rencontres et missions', '/regie/rencontres', 'gn aventures'],
    reg && pilot && ['Propositions de rencontre', '/regie/rencontres?vue=propositions'],
    reg && ['Registre des Secrets', '/regie/secrets', 'mystères indices'],
    reg && ['Équipe du Cabinet', cabinet + '?equipe=1', 'co-organisateurs droits délégation'],
  )
  add(
    'Joueurs et personnages',
    reg && ['Santé de la campagne', '/regie/inscrits#sante-campagne', 'activité présence métiers mandats vacants'],
    (reg || accounts) && ['Gestion des inscrits', '/regie/inscrits', 'mandats administrateurs de maison'],
    reg && ['Casting des personnages', '/regie/casting', 'canoniques invitation'],
    reg && ['Fiches à examiner', '/regie?vue=joueurs#fiches'],
    (accounts || mod) && ['Comptes et modération', '/regie?vue=joueurs#comptes', 'suspension'],
    reg && aura && ['Décès et Aura', '/regie/nexus', 'nexus'],
    reg && aura && pilot && ['Attribuer de l’Aura', '/regie/nexus?vue=attribution#attribution'],
  )
  add(
    'Cour et institutions',
    reg && ['Administration de l’Empereur', '/regie/empereur', 'ministres dignitaires commissariats'],
    reg && ['Chancellerie des Honneurs', '/regie/empereur#chancellerie', 'distinctions médailles décrets'],
    reg && ['Casting de la Couronne', '/regie/casting?vue=couronne', 'duc duchesse'],
    reg && ['Chambres et lois', '/regie/politique'],
    reg && ['Registre des actes', '/regie?vue=archives#actes'],
  )
  add(
    'Maisons et lignages',
    reg && ['Fondations et reconnaissance', '/regie?vue=maisons#fondations'],
    reg && ['Fiefs et blasons', '/regie?vue=maisons#fiefs'],
    reg && ['Liens familiaux', '/regie?vue=maisons#familles'],
    (reg || herald) && ['Registre de la noblesse', '/regie/noblesse', 'héraut'],
    lineage && ['Recherche généalogique', '/regie/lignages'],
    reg && ['Livre des Six Sceaux', '/regie/six-sceaux', 'archives privées'],
  )
  if (reg && pilot) {
    add(
      'Campagne et stratégie',
      ['Suivi des cycles', '/regie/pilote'],
      ['Carte stratégique', '/regie/table-de-guerre'],
      ['Guerres et commandements', '/regie/guerres'],
      ['Manœuvres des duchés', '/regie/guerres#manoeuvres-fondatrices'],
      ['Corsaires et rançons', '/regie/corsaires', 'piraterie captifs enchères'],
      ['Exploration', '/regie/exploration'],
      ['Forces des confins', '/regie/confins'],
    )
    add(
      'Santé et métiers',
      [
        'Collège et scènes de santé',
        '/regie/ateliers#sante',
        'médecine maladies secours épidémies quarantaine codex médical',
      ],
      ['Nexus, stases et boucliers', '/regie/nexus-v1'],
      ['Greffe des professions', '/regie/professions'],
      ['Ateliers et recettes', '/regie/ateliers'],
      ['Possessions', '/regie/possessions'],
    )
    add(
      'Économie et Comptoirs',
      ['Économie des Maisons', '/regie/economie'],
      ['Économie individuelle', '/regie/economie-individuelle'],
      ['Fiscalité', '/regie/fiscalite'],
      ['Catalogue et observatoire', '/regie/comptoirs-imperium', 'boutiques'],
      businessEnabled() && ['Successions et testaments', '/regie/comptoirs-affaires'],
      businessEnabled() && ['Créations', '/regie/comptoirs-creations'],
      businessEnabled() && ['Litiges', '/regie/comptoirs-litiges'],
    )
  }
  add(
    'Univers et publications',
    (canon || roles.some((r) => r.role === 'éditer' && r.scope === 'arts')) && [
      'Actualité et Complaintes',
      '/regie/actualite',
    ],
    canon && ['Ouvrages publics', '/regie/editions'],
    editorial && ['Relecture éditoriale', '/bibliotheque/contribuer'],
    mod && ['Modération des rumeurs', '/regie/rumeurs'],
    reg && oracle && ['Oracle et budget', '/regie/oracle'],
    canon && oracle && ['Livre des Révélations', '/regie/revelations', 'oracle'],
  )
  add(
    'Administration',
    reg && ['Lancement et six duchés', '/regie?vue=campagne#campagne-v54', 'prélancement'],
    reg && ['Accès et mandats', '/regie?vue=technique#mandats', 'administrateurs inscriptions'],
    reg && ['Journal de campagne', '/regie?vue=archives#journal', 'historique archives'],
    reg && ['Demandes d’effacement', '/regie/effacement', 'données personnelles suppression compte'],
    support && ['Aide et retours', '/regie?vue=support#aide', 'support'],
    has('finance') && ['Abonnements', '/regie/abonnements'],
    pilot &&
      (has('finance') || has('assistance-achats') || has('catalogue-marchand')) && [
        'Gestion des offres',
        '/regie/commerce',
      ],
  )
  return { sections, reg, stories, support, pilot }
}

export async function RegieNav({ a }: { a: Actor }) {
  const { sections, stories } = await directory(a)
  if (!sections.length) return null
  return (
    <nav className="wrap ri-bar" aria-label="Régie impériale">
      <a href="/regie">← Tableau de bord</a>
      {stories && <a href={cabinet}>Scénarios</a>}
      <Switcher sections={sections} />
    </nav>
  )
}

export async function RegieHome({ a }: { a: Actor }) {
  const db = pool()
  const { sections, reg, stories, support, pilot } = await directory(a)
  if (!sections.length) notFound()
  await audit(db, a.id, 'régie.consulter', 'tableau')
  const [counts, tickets, list, cycle] = await Promise.all([
    reg
      ? one(
          db,
          `SELECT (SELECT count(*)::int FROM people WHERE state='soumis') sheets,
    (SELECT count(*)::int FROM houses WHERE state='soumis') houses,
    (SELECT count(*)::int FROM imperial_honours WHERE status='pending') honours`,
        )
      : null,
    support
      ? one(
          db,
          `SELECT (SELECT count(*) FROM support WHERE coalesce(reply,'')='')+
    (SELECT count(*) FROM public_support WHERE coalesce(reply,'')='') AS n`,
        )
      : null,
    stories ? storyList(db, a, await storyRights(db, a)) : [],
    reg && pilot ? latestCycle(db) : null,
  ])
  const queue: [number, string, string][] = []
  if (reg && counts)
    queue.push(
      [list.reduce((n, s) => n + s.pending, 0), 'Suites à traiter', cabinet + '?etat=suites'],
      [list.filter((s) => s.stage === 'review').length, 'Scénarios à valider', cabinet + '?etat=review'],
      [counts.sheets, 'Fiches à examiner', '/regie?vue=joueurs#fiches'],
      [counts.houses, 'Fondations à reconnaître', '/regie?vue=maisons#fondations'],
      [counts.honours, 'Distinctions à instruire', '/regie/empereur#chancellerie'],
    )
  if (tickets) queue.push([Number(tickets.n), 'Demandes d’aide', '/regie?vue=support#aide'])
  const waiting = queue.filter(([n]) => n)
  const current = list.filter((s) => s.stage !== 'closed').slice(0, 4)
  return (
    <main className="wrap ri-home" id="contenu">
      <OldSection />
      <header className="ri-hero">
        <small>
          {reg ? 'Direction du jeu' : stories ? 'Co-organisation' : 'Bureaux habilités'}
          {cycle && '   ·   Cycle ' + cycle.number + ' ' + cycle.state}
        </small>
        <h1>Régie impériale</h1>
        <div>
          {stories && <a href={cabinet}>Cabinet des Destinées</a>}
          {reg && (
            <>
              <a href="/regie/casting">Casting</a>
              {pilot && <a href="/regie/rencontres">Rencontres</a>}
              <a href={cabinet + '?equipe=1'}>Équipe</a>
            </>
          )}
        </div>
      </header>
      {(!!queue.length || stories) && (
        <div className="ri-today">
          {!!queue.length && (
            <section>
              <h2>À traiter</h2>
              {!waiting.length && <p>Aucune demande en attente dans vos files de validation.</p>}
              {waiting.map(([n, label, url]) => (
                <a key={url} href={url}>
                  <strong>{n}</strong>
                  {label}
                </a>
              ))}
            </section>
          )}
          {stories && (
            <section>
              <h2>Scénarios en cours</h2>
              {!current.length && <p>Aucun scénario en cours dans vos domaines.</p>}
              {current.map((s) => (
                <a key={s.id} href={cabinet + '?dossier=' + s.id}>
                  <span>{s.title}</span>
                  <small>{s.pending ? 'Suite en attente' : stages[s.stage]}</small>
                </a>
              ))}
              <a className="ri-more" href={cabinet}>
                Voir les scénarios →
              </a>
            </section>
          )}
        </div>
      )}
      <Offices sections={sections} />
    </main>
  )
}
