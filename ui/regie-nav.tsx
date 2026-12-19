import { lineageRecipe } from '../lib/lineage-workshop'
import { notFound } from 'next/navigation'
import { allowed, audit, one, pool, rows, type Actor } from '../lib/db'
import { rights, cabinet } from '../lib/destinees'
import { economyTest } from '../lib/economy-ledger'
import { oracleEnabled } from '../lib/oracle-recipe'
import { auraEnabled } from '../lib/aura'
import { effectiveMandatesSql } from '../lib/house-mandates'
import { Directory, type Group, type Bureau } from './regie-menu'
import { Page } from './shared'
export async function RegieNav({ a, current }: { a: Actor; current: string }) {
  const db = pool(),
    [r, pilot, mandates, accounts, mod, support, canon, finance, orders, catalog] = await Promise.all([
      rights(db, a),
      economyTest(db),
      rows(db, `SELECT role,scope FROM ${effectiveMandatesSql} rights WHERE account=$1`, [a.id]),
      allowed(db, a, 'comptes'),
      allowed(db, a, 'modération'),
      allowed(db, a, 'support'),
      allowed(db, a, 'canon'),
      allowed(db, a, 'finance'),
      allowed(db, a, 'assistance-achats'),
      allowed(db, a, 'catalogue-marchand'),
    ])
  const reg = r.director,
    edit = mandates.some((m) => m.role === 'éditer'),
    arts = mandates.some((m) => m.role === 'éditer' && m.scope === 'arts')
  const groups: Group[] = []
  function group(label: string, ...items: (Bureau | false)[]) {
    const links = items.filter((x): x is Bureau => !!x)
    if (links.length) groups.push([label, links])
  }
  group(
    'Animation',
    !!r.visible.length && [cabinet, 'Cabinet des Destinées · scénarios et indices QR'],
    reg && [cabinet + '?equipe=1', 'Équipe et accès du Cabinet'],
    reg && pilot && ['/regie/rencontres', 'Rencontres et missions'],
    reg && pilot && ['/regie/rencontres?vue=propositions', 'Propositions de rencontres'],
    reg && ['/regie/secrets', 'Secrets d’Outreciel'],
    reg && pilot && ['/regie/corsaires', 'Piraterie et corsaires'],
  )
  group(
    'Joueurs et personnages',
    (reg || accounts) && ['/regie/inscrits', 'Gestion des inscrits et mandats de Maison'],
    reg && ['/regie?vue=joueurs#fiches', 'Fiches à examiner'],
    reg && ['/regie/casting', 'Personnages canoniques et invitations'],
    (accounts || mod) && ['/regie?vue=joueurs#comptes', 'Comptes et modération'],
    reg && (await auraEnabled(db)) && ['/regie/nexus', 'Décès, Nexus et Aura'],
    reg && pilot && ['/regie/nexus-v1', 'Santé, stases et boucliers'],
  )
  group(
    'Maisons et lignages',
    reg && ['/regie?vue=maisons#fondations', 'Fondations et reconnaissance'],
    reg && ['/regie?vue=maisons#fiefs', 'Fiefs et blasons'],
    (reg || mandates.some((m) => m.role === 'héraut')) && ['/regie/noblesse', 'Registre de la noblesse'],
    reg && (await lineageRecipe(db)) && ['/regie/lignages', 'Recherche généalogique'],
    reg && ['/regie?vue=maisons#familles', 'Liens familiaux'],
    reg && ['/regie/six-sceaux', 'Livre des Six Sceaux'],
  )
  if (reg) {
    group(
      'Imperium',
      ['/regie/empereur', 'Administration de l’Empereur et distinctions'],
      ['/regie/casting?vue=couronne', 'Casting des ducs et de la Couronne'],
      ['/regie/politique', 'Chambres et contrôle des lois'],
      ['/regie?vue=campagne#campagne-v54', 'Phase de lancement et six duchés'],
      ['/regie?vue=archives#actes', 'Registre des actes'],
    )
    if (pilot) {
      group(
        'Stratégie et territoires',
        ['/regie/pilote', 'Suivi des cycles'],
        ['/regie/table-de-guerre', 'Carte stratégique'],
        ['/regie/guerres', 'Guerres et commandements'],
        ['/regie/guerres#manoeuvres-fondatrices', 'Manœuvres des six duchés'],
        ['/regie/exploration', 'Exploration'],
        ['/regie/confins', 'Forces des confins'],
      )
      group(
        'Économie et métiers',
        ['/regie/economie', 'Économie des Maisons'],
        ['/regie/economie-individuelle', 'Économie individuelle et modules'],
        ['/regie/fiscalite', 'Fiscalité'],
        ['/regie/professions', 'Greffe des professions'],
        ['/regie/ateliers', 'Ateliers et médecine'],
        ['/regie/possessions', 'Possessions'],
      )
      group(
        'Comptoirs',
        ['/regie/comptoirs-imperium', 'Catalogue et observatoire'],
        ['/regie/comptoirs-affaires', 'Affaires et patrimoine'],
        ['/regie/comptoirs-creations', 'Créations et inventions'],
        ['/regie/comptoirs-litiges', 'Litiges et arbitrages'],
      )
    }
  }
  const oracle = reg && (await oracleEnabled(db))
  group(
    'Univers et publications',
    (arts || canon) && ['/regie/actualite', 'Actualité et Complaintes'],
    canon && ['/regie/editions', 'Ouvrages publics'],
    mod && ['/regie/rumeurs', 'Modération des rumeurs'],
    edit && ['/bibliotheque/contribuer', 'Relecture éditoriale'],
    oracle && ['/regie/oracle', 'Oracle · budget et diagnostic'],
    oracle && ['/regie/revelations', 'Livre des Révélations'],
  )
  group(
    'Administration',
    reg && ['/regie?vue=technique#mandats', 'Accès techniques et mandats'],
    reg && ['/regie?vue=archives#journal', 'Journal de la campagne'],
    support && ['/regie?vue=support#aide', 'Demandes d’aide'],
    finance && ['/regie/abonnements', 'Abonnements'],
    pilot && (finance || orders || catalog) && ['/regie/commerce', 'Offres commerciales'],
  )
  if (!groups.length) notFound()
  if (current) return <Directory current={current} groups={groups} />
  if (reg || support || mod || accounts) await audit(db, a.id, 'régie.consulter', 'tableau')
  const metrics: [string, string, number][] = []
  if (reg) {
    const counts = await one(
      db,
      `SELECT (SELECT count(*) FROM people WHERE state='soumis') sheets,(SELECT count(*) FROM houses WHERE state='soumis') foundations,(SELECT count(*) FROM destiny_cases WHERE state='review') scenarios,(SELECT count(*) FROM destiny_steps s WHERE followup<>'' AND handled_by IS NULL AND EXISTS (SELECT 1 FROM destiny_finds f WHERE f.dossier=s.dossier AND f.ordinal=s.ordinal)) pending`,
    )
    metrics.push(
      [cabinet + '?etat=review', 'Scénarios à valider', Number(counts!.scenarios)],
      [cabinet + '?etat=live', 'Suites à traiter', Number(counts!.pending)],
      ['/regie?vue=joueurs#fiches', 'Fiches à examiner', Number(counts!.sheets)],
      ['/regie?vue=maisons#fondations', 'Maisons à reconnaître', Number(counts!.foundations)],
    )
  }
  if (support)
    metrics.push([
      '/regie?vue=support#aide',
      'Demandes d’aide',
      Number(
        (await one(
          db,
          "SELECT (SELECT count(*) FROM support WHERE coalesce(reply,'')='')+(SELECT count(*) FROM public_support WHERE coalesce(reply,'')='') n",
        ))!.n,
      ),
    ])
  return (
    <Page title="Régie de l’Imperium" hideBanner>
      <div className="rg-home">
        <header>
          <small>OUTRECIEL　 /　 {reg ? 'DIRECTION DU JEU' : 'ÉQUIPE'}</small>
          <h2>Régie de l’Imperium</h2>
          {!!r.visible.length && <a href={cabinet}>Ouvrir le Cabinet des Destinées →</a>}
        </header>
        {!!metrics.length && (
          <nav className="rg-tasks" aria-label="À traiter">
            {metrics.map(([url, label, n]) => (
              <a key={url} href={url}>
                <strong>{n}</strong>
                {label}
              </a>
            ))}
          </nav>
        )}
        <h2>Les bureaux</h2>
        <Directory current="" groups={groups} />
      </div>
    </Page>
  )
}
