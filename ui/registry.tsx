import { effectiveMandatesSql } from '../lib/house-mandates'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { publicPeople } from '../lib/community'
import { Area, Btn, Form, Input, Page, Panel, Select, Empty } from './shared'
const back = '/jeu/registre'
export async function Registry({ a }: { a: Actor }) {
  const db = pool(),
    staff = await allowed(db, a, 'régie'),
    me = await one(db, 'SELECT id,house FROM people WHERE account=$1', [a.id])
  const houses = await rows(
    db,
    `SELECT h.id,h.name,EXISTS(SELECT FROM ${effectiveMandatesSql} m WHERE m.scope=h.id AND m.role='héraut' AND m.account=$1) herald FROM houses h WHERE EXISTS(SELECT FROM genealogy_delegates d WHERE d.house=h.id AND d.account=$1)`,
    [a.id],
  )
  const scopes = houses.map((h) => h.id)
  const links = await rows(
    db,
    `SELECT f.*,c.secret,coalesce(c.version,1) version,c.approved_a,c.approved_b,c.branch,
 c.union_year,c.transmitted_name,c.transmission_reason,pa.house home_a,pb.house home_b,pa.sheet->>'nom' nom_a,pb.sheet->>'nom' nom_b FROM family f
 JOIN people pa ON pa.id=f.a JOIN people pb ON pb.id=f.b LEFT JOIN family_cases c ON c.link=f.id
 WHERE ($1 OR pa.account=$2 OR pb.account=$2 OR pa.house=ANY($3) OR pb.house=ANY($3)) ORDER BY nom_a,nom_b`,
    [staff, a.id, scopes],
  )
  const ancestors = await rows(
    db,
    `SELECT p.*,h.name maison FROM ancestor_proposals p JOIN houses h ON h.id=p.house WHERE $1 OR author=$2 OR p.house=ANY($3) ORDER BY name`,
    [staff, a.id, scopes],
  )
  const reviewTargets=staff && ancestors.some(item=>item.state==='soumis')
    ? await rows(db,publicPeople+" AND p.historical AND p.state='historique' ORDER BY nom") : []
  const historic = scopes.length
    ? await rows(
        db,
        "SELECT id,sheet->>'nom' nom FROM people WHERE historical AND published AND house=ANY($1) ORDER BY nom",
        [scopes],
      )
    : []
  const targets = historic.length ? await rows(db, publicPeople + ' ORDER BY nom') : []
  const history = await rows(
    db,
    "SELECT link,version,decision,details->>'note' note,created_at FROM family_history WHERE link=ANY($1::uuid[]) ORDER BY created_at",
    [links.map((x) => x.id)],
  )
  return (
    <Page title="Registre généalogique impérial" kicker="Lignages de l’Imperium">
      <nav className="actions"><a href="/bibliotheque/lignages">Consulter les lignages publics</a>
        <a href="/jeu/lignages">Ouvrir l’Atelier des lignages</a></nav>
      <Panel title="Actes qui vous concernent">
        {!links.length && <Empty>Aucun dossier à examiner.</Empty>}
        {links.map((l) => (
          <details key={l.id}>
            <summary>
              {l.nom_a} · {l.kind} · {l.nom_b}
            </summary>
            <p>
              {l.state} · Version {l.version} ·{' '}
              {l.secret ? 'Confidentiel' : 'Publication après reconnaissance'} {l.branch}
            </p>
            <p>{l.source}</p>
            {l.kind==='union' && <p>{l.union_year!=null?'An '+l.union_year:'Année non renseignée'}
              {l.transmitted_name && ' · Nom transmis '+l.transmitted_name+' · '+l.transmission_reason}</p>}
            {['proposé', 'consenti'].includes(l.state) && (
              <>
                {[...new Set([l.home_a, l.home_b])].map((h, i) => (
                  <div key={h}>
                    <p>
                      {h} ·{' '}
                      {(i === 0 ? l.approved_a : l.approved_b) ? 'Accord reçu' : 'Accord attendu'}
                    </p>
                    {scopes.includes(h) && (
                      <Form
                        action="famille"
                        back={back}
                        values={{ id: l.id, version: l.version, maison: h, choix: 'accord-maison' }}
                      >
                        <Btn>Consentir pour cette Maison</Btn>
                      </Form>
                    )}
                  </div>
                ))}
                {(me?.id === l.a || me?.id === l.b) && (
                  <Form action="famille" back={back} values={{ id: l.id, version: l.version }}>
                    <Btn choice="accepter">Consentir au lien personnel</Btn>
                    <Btn choice="refuser" quiet>
                      Refuser le lien
                    </Btn>
                  </Form>
                )}
                {(staff || houses.some((h) => h.herald && [l.home_a, l.home_b].includes(h.id))) && (
                  <Form
                    action="famille"
                    back={back}
                    values={{ id: l.id, version: l.version, choix: 'reconnaître' }}
                  >
                    <Btn>Reconnaître cette version</Btn>
                  </Form>
                )}
              </>
            )}
            {(l.state === 'reconnu' || (staff && l.state === 'contesté')) && (
              <Form action="famille" back={back} values={{ id: l.id, version: l.version }}>
                <Area name="motif" label="Motif du réexamen" required />
                {l.kind==='union' && <details className="record">
                  <summary>Date et transmission dans la nouvelle version</summary>
                  <Input name="annee" label="Année reconnue (facultatif)" value={l.union_year!=null?String(l.union_year):''}/>
                  <Input name="transmission" label="Nom transmis" value={l.transmitted_name || ''} max={100}/>
                  <Area name="motifTransmission" label="Motif documenté" value={l.transmission_reason || ''} max={800}/>
                </details>}
                <label>
                  <input name="secret" type="checkbox" value="oui" defaultChecked={l.secret} />
                  Maintenir le lien confidentiel
                </label>
                {l.state === 'reconnu' && (
                  <Btn choice="contester" quiet>
                    Contester auprès de la régie
                  </Btn>
                )}
                {l.secret && (
                  <Btn choice="révéler" quiet>
                    Proposer une révélation
                  </Btn>
                )}
                <Btn choice="rectifier">Ouvrir une nouvelle version</Btn>
              </Form>
            )}
            <ul>
              {history
                .filter((e) => e.link === l.id)
                .map((e, i) => (
                  <li key={i}>
                    Version {e.version} · {e.decision} {e.note}
                  </li>
                ))}
            </ul>
          </details>
        ))}
      </Panel>
      {historic.length > 0 && (
        <Panel title="Raccorder un ancêtre existant">
          <Form action="famille" back={back} values={{ choix: 'proposer' }}>
            <Select
              name="originePersonne"
              label="Ancêtre de votre Maison"
              items={historic.map((p) => [p.id, p.nom])}
              required
            />
            <Select
              name="personne"
              label="Personnage à raccorder"
              items={targets.map((p) => [p.id, p.nom + ' · ' + p.maison])}
              required
            />
            <Select
              name="lien"
              label="Nature du lien"
              items={['filiation', 'adoption', 'union', ['concubinage','Concubinage']]}
              required
            />
            <Select name="sens" label="Pour une filiation ou une adoption, l’ancêtre sélectionné est…"
              items={[[ 'parent','Le parent' ],[ 'enfant','L’enfant' ]]} value="parent" empty={null}/>
            <Input name="branche" label="Branche cadette éventuelle" />
            <Area name="source" label="Motif et référence de l’acte" max={800}/>
            <details className="record"><summary>Convention d’union</summary>
              <Input name="annee" label="Année attestée (facultatif)"/>
              <Input name="transmission" label="Nom transmis" max={100}/>
              <Area name="motifTransmission" label="Motif de la transmission" max={800}/>
            </details>
            <label>
              <input type="checkbox" name="secret" value="oui" />
              Lien confidentiel
            </label>
            <Btn>Proposer le raccordement</Btn>
          </Form>
        </Panel>
      )}
      {(me?.house || houses.length > 0) && (
        <Panel title="Proposer un ancêtre historique">
          <Form action="famille" back={back} values={{ choix: 'proposer-ancêtre' }}>
            <Select
              name="maison"
              label="Maison de l’ancêtre"
              items={[...new Set([...scopes, ...(me?.house ? [me.house] : [])])]}
              required
            />
            <Input name="nom" label="Nom de l’ancêtre" required />
            <Input name="naissance" label="Année de naissance (facultative)" />
            <Input name="décès" label="Année du décès (facultative)" />
            <label><input type="checkbox" name="naissanceEstimee" value="oui"/> L’année de naissance est estimée</label>
            <label><input type="checkbox" name="decesEstime" value="oui"/> L’année du décès est estimée</label>
            <Area name="présentation" label="Notice historique" required />
            <Input name="lieu" label="Lieu dans l’Imperium" max={140}/>
            <Input name="branche" label="Branche proposée" max={100}/>
            <Area name="source" label="Sources et provenance" max={800}/>
            <Area name="liensProposés" label="Personnes et liens à examiner, génération par génération" max={800}/>
            <Btn>Soumettre l’ancêtre à la régie</Btn>
          </Form>
        </Panel>
      )}
      {ancestors.map((p) => (
        <Panel key={p.id} title={p.name}>
          <p>
            {p.maison} · {p.state}
          </p>
          <p>{p.story}</p>
          {p.dossier.source && <p>Source · {p.dossier.source}</p>}
          {p.dossier.place && <p>Lieu · {p.dossier.place}</p>}
          {p.dossier.branch && <p>Branche proposée · {p.dossier.branch}</p>}
          {p.dossier.proposedLinks && <p>Liens à examiner · {p.dossier.proposedLinks}</p>}
          {p.birth!=null && <p>Naissance · {p.birth}{p.dossier.estimatedBirth?' (estimation)':''}</p>}
          {p.death!=null && <p>Décès · {p.death}{p.dossier.estimatedDeath?' (estimation)':''}</p>}
          {p.person && <a href={'/personnages/'+p.person}>Consulter la fiche reconnue</a>}
          {staff && p.state === 'soumis' && (
            <Form action="famille" back={back} values={{ id: p.id }}>
              <Input name="motif" label="Motif de la décision" required />
              {reviewTargets.length>0 && <Select name="personne" label="Fiche existante à rapprocher" items={reviewTargets.map(x=>[x.id,x.nom+' · '+x.maison])}/>}
              <Btn choice="rapprocher-ancêtre" quiet>Rapprocher de cette fiche</Btn>
              <Btn choice="approuver-ancêtre">Inscrire une nouvelle fiche</Btn>
              <Btn quiet choice="refuser-ancêtre">
                Refuser
              </Btn>
            </Form>
          )}
        </Panel>
      ))}
    </Page>
  )
}
