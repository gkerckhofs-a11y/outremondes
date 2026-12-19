import { Appointments } from './institution-register'
import { Chancery } from './honours'
import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { allowed, pool, rows, transaction, type Actor } from '../lib/db'
import { administrativeSovereign, imperialOffices, imperialRecipe } from '../lib/imperial-appointments'
import { imperialDignities, imperialRegiePath, judicialDignities } from '../lib/imperial-regie'
import { launchMode } from '../lib/feudal-v54'
import { memberSql, settlePolitics } from '../lib/politics'
import { activeCommissionOpinions, commissionAgreed, commissionSql, ministersSql, type Commission } from '../lib/imperial-commissions'
import { Area, Btn, Empty, Form, Input, LinkBtn, Page, Panel, Select, type Search } from './shared'

export async function ImperialRegie({a,q}:{a:Actor;q:Search}) {
  const db=pool()
  if(!await allowed(db,a,'régie'))notFound()
  const enabled=await imperialRecipe(db),phase=await launchMode(db)
  if(enabled)await transaction(settlePolitics)
  const crown=enabled?await administrativeSovereign(db):undefined
  const dossiers=enabled?await rows(db,`SELECT n.*,t.state decision,t.version,t.body reason,p.sheet->>'nom' name,h.name house_name
    FROM imperial_appointments n JOIN political_texts t ON t.id=n.document JOIN people p ON p.id=n.nominee
    LEFT JOIN houses h ON h.id=p.house ORDER BY t.created_at DESC`):[]
  const term=(q.q||'').trim().slice(0,120)
  const candidates=enabled?await rows(db,`SELECT m.*,h.name house_name FROM (${memberSql}) m JOIN accounts a ON a.id=m.account JOIN houses h ON h.id=m.house
    WHERE ($1='' OR strpos(lower(m.name),lower($1))>0 OR strpos(lower(a.alias),lower($1))>0 OR strpos(lower(h.name),lower($1))>0)
    AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions death WHERE death.person=m.person) ORDER BY m.name,m.person`,[term]):[]
  const people=candidates.map(p=>[p.account,(p.name||'Personnage sans nom')+' · '+p.house_name] as [string,string])
  const dignities=enabled?await imperialDignities(db):[]
  const commissions=enabled?await rows<Commission>(db,commissionSql+' ORDER BY c.created_at DESC'):[]
  const ministers=enabled?await rows(db,ministersSql+' ORDER BY a.office'):[]
  const houses=enabled?await rows(db,"SELECT id,name FROM houses WHERE state IN ('historique','reconnu') ORDER BY name"):[]
  const ministerLabel=(id:string)=>imperialOffices[id as keyof typeof imperialOffices].title
  const canPublish=ministers.some(m=>m.office==='chancelier')
  const current=dossiers.filter(d=>['proposée','acceptée','en fonction'].includes(d.state))
  const legacy=await rows(db,`SELECT m.account,p.sheet->>'nom' name FROM mandates m LEFT JOIN people p ON p.account=m.account
    WHERE m.role='chancelier' AND m.scope=''`)
  const available=Object.entries(imperialOffices).filter(([id])=>!current.some(d=>d.office===id)).map(([id,o])=>[id,o.title] as [string,string])
  return <Page title="Administration de l’Empereur" kicker="Régie de l’Imperium" intro="Gouvernement, officiers, dignitaires et institutions. Vos décisions sont enregistrées au nom de la Régie, sans modifier votre propre personnage.">
    <nav className="actions" aria-label="Bureaux impériaux"><LinkBtn href="/regie" quiet>Retour à la Régie</LinkBtn><a href="#administrateurs">Administrateurs</a><a href="#ministeres">Ministères</a><a href="#dignitaires">Dignitaires</a><a href="#commissariats">Commissariats</a><a href="#historique">Historique</a></nav>
    <Appointments/>
    <Chancery a={a} staff/>
    <Panel title="La Couronne">
      <p>{crown?<><strong>{crown.name}</strong> · {crown.account?'Personnage rattaché à un compte':'Souverain historique'}</>:'Couronne indisponible ou à vérifier.'}</p>
      <p>Phase : {phase==='legacy'?'Historique':phase==='fondateurs'?'Fondatrice':'Publique'}. Aucune modification automatique de phase.</p>
      <div className="actions"><a href="/regie/politique">Reconnaître le souverain et les représentants des Chambres</a><a href="/regie?vue=campagne#campagne-v54">Désigner les six ducs et régler la phase</a><a href="/regie/casting">Casting des personnages historiques</a></div>
    </Panel>
    {!enabled?<Panel title="Gouvernement fermé"><p>Les nominations impériales ne sont pas ouvertes dans cette campagne.</p></Panel>:<>
      <Panel title="Rechercher un personnage">
        <form className="form registered-account-search" role="search" action={imperialRegiePath}><Input name="q" label="Nom, pseudo ou Maison" value={term} max={120}/><Btn>Rechercher</Btn>{term&&<a href={imperialRegiePath}>Effacer la recherche</a>}</form>
        <p>{people.length} personnage(s) actif(s) trouvé(s). Les conditions d’accès sont vérifiées lors de chaque nomination.</p>
      </Panel>
      <Panel id="ministeres" title="Les cinq grandes charges">
        <div className="regie-court-grid">{Object.entries(imperialOffices).map(([id,o])=>{
          const holder=current.find(d=>d.office===id)
          return <article className="regie-court-office" key={id}><h3>{o.title}</h3>
            <p>Grande Charte · art. {o.articles}{o.confirmation?' · Confirmation des deux Chambres':''}</p>
            <p>{holder?<><strong>{holder.name||'Personnage sans nom'}</strong> · {holder.state} · {holder.decision}</>:id==='chancelier'&&legacy.length?<>Mandat historique · {legacy.map(p=>p.name||'À vérifier').join(', ')}. <a href="/regie/politique">Rapprocher le mandat</a></>:'Vacant'}</p>
            {holder&&<div className="regie-appointment-actions">
              {holder.state==='acceptée'&&holder.decision==='contrôle'&&o.confirmation&&crown&&holder.sovereign===crown.person&&
                <Form action="regie-empereur" back={imperialRegiePath+'#ministeres'} values={{operation:'ouvrir',document:holder.document}}><Btn>Soumettre aux deux Chambres</Btn></Form>}
              {holder.decision!=='vote'&&<details><summary>Clore ou révoquer</summary><Form action="regie-empereur" back={imperialRegiePath+'#ministeres'} values={{operation:'clore',document:holder.document}}>
                <Area name="motif" label="Motif de la décision" max={1000} required/><label><input type="checkbox" name="confirmer" value="oui" required/> Confirmer la clôture du mandat.</label><Btn quiet>Clore le mandat</Btn>
              </Form></details>}
              {holder.decision==='vote'&&<p>Scrutin en cours : les mises d’Aura doivent être réglées avant clôture.</p>}
            </div>}
          </article>})}</div>
        {crown&&available.length>0&&people.length>0&&<>
          <h3>Proposer une nomination</h3>
          <Form action="regie-empereur" back={imperialRegiePath+'#ministeres'} values={{operation:'nommer',document:randomUUID()}}>
            <Select name="office" label="Charge" items={available} required/><Select name="titulaire" label="Personnage" items={people.filter(p=>p[0]!==crown.account)} required/>
            <Area name="motif" label="Motif de la nomination" required max={1000}/><Btn>Nommer avec la procédure normale</Btn>
          </Form>
          <details className="record"><summary>Installer directement un titulaire (acte administratif attesté)</summary>
            <p>Ne fabrique ni vote ni bulletin. Une installation fondatrice est possible avant l’ouverture publique ; sinon, enregistrez un acte réellement reconnu.</p>
            <Form action="regie-empereur" back={imperialRegiePath+'#ministeres'} values={{operation:'installer',document:randomUUID()}}>
              <Select name="office" label="Charge" items={available} required/><Select name="titulaire" label="Personnage" items={people.filter(p=>p[0]!==crown.account)} required/>
              <Select name="source" label="Fondement" items={phase==='public'?[['acte','Acte reconnu hors terminal']]:[['fondatrice','Désignation administrative fondatrice'],['acte','Acte reconnu hors terminal']]} required/>
              <Input name="reference" label="Référence de l’acte ou décision de lancement" max={300} required/><Area name="motif" label="Motif" max={1000} required/>
              <label><input type="checkbox" name="accord" value="oui" required/> L’accord et le serment du personnage sont attestés.</label>
              <label><input type="checkbox" name="confirmations" value="oui"/> Pour un acte hors terminal concernant le Chancelier ou le Grand Argentier : confirmation des deux Chambres attestée.</label>
              <label><input type="checkbox" name="confirmer" value="oui" required/> J’enregistre une prise de fonction effective.</label><Btn>Installer le titulaire</Btn>
            </Form>
          </details>
        </>}
        {!available.length&&<p>Les cinq charges sont déjà pourvues ou réservées par une nomination.</p>}
      </Panel>
      <Panel id="dignitaires" title="Dignitaires, Cour des Sceaux et distinctions">
        <p>Les charges judiciaires sont enregistrées sur un acte conjoint des Chambres (article 56). Les missions et distinctions n’ouvrent aucun droit automatique de commandement, de vote, de noblesse ou d’accès technique.</p>
        {crown&&people.length>0&&<Form action="regie-empereur" back={imperialRegiePath+'#dignitaires'} values={{operation:'dignite',document:randomUUID()}}>
          <Select name="titulaire" label="Personnage" items={people} required/>
          <Select name="kind" label="Catégorie" items={[...Object.entries(judicialDignities),['mission','Officier ou chargé de mission (sans droits automatiques)'],['distinction','Distinction honorifique impériale']]} required/>
          <Input name="label" label="Intitulé (missions et distinctions uniquement)" max={100}/>
          <Input name="reference" label="Référence de l’acte" max={300} required/><Area name="motif" label="Mission ou motif" max={1000} required/>
          <label><input type="checkbox" name="confirmations" value="oui"/> Si charge judiciaire : les deux Chambres ont reconnu le collège ou la charge.</label>
          <label><input type="checkbox" name="confirmer" value="oui" required/> Enregistrer la dignité dans la fiche du personnage.</label>
          <Btn>Attribuer la dignité</Btn>
        </Form>}
        {dignities.filter(d=>!d.ended_at).map(d=><details className="record" key={d.id}><summary>{d.label} · {d.name||'Personnage'} · {d.house_name||'Sans Maison'}</summary>
          <p>{d.basis}</p><Form action="regie-empereur" back={imperialRegiePath+'#dignitaires'} values={{operation:'clore-dignite',document:d.id}}><Area name="motif" label="Motif du retrait" max={1000} required/><label><input type="checkbox" name="confirmer" value="oui" required/> Confirmer la fin de la dignité.</label><Btn quiet>Retirer cette dignité</Btn></Form>
        </details>)}
        <p><a href="/regie/noblesse">Noblesse et actes reconnus</a> · <a href="/regie/guerres">Commandements et autorisations militaires</a> · <a href="/regie/professions">Métiers, guildes et ordres</a></p>
      </Panel>
      <Panel id="commissariats" title="Commissaires impériaux">
        <p>Les affectations exécutoires restent liées aux ministres en exercice, au consentement du candidat et aux signatures prévues. Aucun faux avis n’est créé par la Régie.</p>
        {!commissions.length&&<Empty>Aucun commissariat enregistré.</Empty>}
        {ministers.length>0&&people.length>0&&<details className="record"><summary>Proposer un Commissaire impérial</summary>
          <Form action="regie-empereur" back={imperialRegiePath+'#commissariats'} values={{operation:'commission-proposer',dossier:randomUUID()}}>
            <Select name="ministre" label="Ministre proposant" items={ministers.map(m=>[m.document,ministerLabel(m.office)+' · '+m.name])} required/>
            <Select name="reference" label="Ministre référent" items={ministers.map(m=>[m.office,ministerLabel(m.office)])} required/>
            <Select name="maison" label="Maison d’affectation" items={houses.map(h=>[h.id,h.name])} required/>
            <Select name="titulaire" label="Personnage (extérieur à cette Maison)" items={people} required/>
            <Area name="mission" label="Mission du Commissaire" max={1000} required/><Input name="debut" type="date" label="Date d’effet (facultative)"/><Input name="fin" type="date" label="Fin (facultative)"/>
            <Area name="motif" label="Motif de la Régie" max={1000} required/><label><input type="checkbox" name="confirmer" value="oui" required/> Consigner la proposition au registre, sans signer à la place du ministre.</label><Btn>Proposer le Commissaire</Btn>
          </Form>
        </details>}
        {await Promise.all(commissions.map(async c=>{
          const pending=!c.published_at&&!c.closed_at
          const opinions=pending?await activeCommissionOpinions(db,c.id):[]
          return <details className="record" key={c.id}><summary>{c.house_name} · {c.candidate_name} · {c.closed_at?'Clos':c.active?'En fonction':c.published_at?'Publié':c.accepted_at?'Accepté':'Proposé'}</summary>
            <p>{ministerLabel(c.reference_office)} · {c.mission}</p>
            {pending&&<><p>{c.accepted_at?'Accord du candidat reçu':'Accord du candidat attendu'} · {opinions.filter(o=>o.approved).length} signature(s) favorable(s).</p>
              {canPublish&&c.accepted_at&&commissionAgreed(opinions,c.reference_office)&&<Form action="regie-empereur" back={imperialRegiePath+'#commissariats'} values={{operation:'commission-publier',dossier:c.id}}>
                <Area name="motif" label="Motif de la publication" max={1000} required/><label><input type="checkbox" name="confirmer" value="oui" required/> Publier avec les accords existants.</label><Btn>Publier le commissariat</Btn>
              </Form>}
              <Form action="regie-empereur" back={imperialRegiePath+'#commissariats'} values={{operation:'commission-retirer',dossier:c.id}}><Area name="motif" label="Motif du retrait" max={1000} required/><label><input type="checkbox" name="confirmer" value="oui" required/> Retirer la proposition.</label><Btn quiet>Retirer la proposition</Btn></Form>
            </>}
            {canPublish&&c.deceased&&c.published_at&&!c.closed_at&&<Form action="regie-empereur" back={imperialRegiePath+'#commissariats'} values={{operation:'commission-constater-vacance',dossier:c.id}}><Area name="motif" label="Référence du constat" max={1000} required/><label><input type="checkbox" name="confirmer" value="oui" required/> Constater la vacance après décès reconnu.</label><Btn>Constater la vacance</Btn></Form>}
          </details>
        }))}
        <LinkBtn href="/institutions/gouvernement#commissariats" quiet>Ouvrir le registre des Commissariats</LinkBtn>
        <p><a href="/regie/politique#autorisation-garde">Autorisations de la Garde impériale</a></p>
      </Panel>
      <Panel id="historique" title="Historique des décisions">
        {dossiers.map(d=><details className="record" key={d.document}><summary>{imperialOffices[d.office as keyof typeof imperialOffices].title} · {d.name||'Personnage'} · {d.state} · v{d.version}</summary><p>{d.reason}</p>{d.end_reason&&<p>Fin : {d.end_reason}</p>}<small>Acte : {d.document}</small></details>)}
        {dignities.filter(d=>d.ended_at).map(d=><details className="record" key={d.id}><summary>{d.label} · {d.name} · Terminée</summary><p>{d.basis}</p><p>{d.end_reason}</p></details>)}
      </Panel>
    </>}
  </Page>
}
