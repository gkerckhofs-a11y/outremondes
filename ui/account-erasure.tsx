import {notFound} from 'next/navigation'
import {allowed,pool,rows,one,type Actor} from '../lib/db'
import {erasureInventory,erasurePath} from '../lib/account-erasure'
import {Btn,Form,Page,Panel,Empty,type Search} from './shared'
export async function ErasureDesk({a,q}:{a:Actor;q:Search}){
  const db=pool()
  if(!await allowed(db,a,'régie'))notFound()
  const cases=await rows(db,`SELECT c.id,c.stage,c.requested_at,c.closed_at,c.account,
      coalesce(a.email,s.email) email,a.alias
    FROM account_erasure_cases c LEFT JOIN accounts a ON a.id=c.account
    LEFT JOIN public_support s ON s.id=c.public_ticket
    ORDER BY c.stage IN ('traitée','annulée'),c.requested_at DESC LIMIT 200`)
  const c=cases.find(x=>x.id===q.dossier)
  const p=c?.account?await one(db,'SELECT id FROM people WHERE account=$1',[c.account]):null
  const refs=c?.account?await erasureInventory(db,c.account,p?.id):[]
  const action=(operation:string)=>({id:c!.id,operation})
  return <Page title="Demandes d’effacement" kicker="Régie · données personnelles">
    <p><a href="/regie?vue=support#aide">Retour aux demandes privées</a></p>
    <Panel title="Suivi"><p>Vérifiez l’identité sans demander de mot de passe. La fermeture coupe les sessions mais ne constitue pas un effacement. Le lien privé du demandeur reste utilisable après la suppression.</p>
      {!cases.length&&<Empty>Aucune demande enregistrée.</Empty>}
      <ul>{cases.map(x=><li key={x.id}><a href={erasurePath+'?dossier='+x.id}>{x.email??'Dossier '+x.id.slice(0,8)} · {x.stage}</a> · {new Date(x.requested_at).toLocaleDateString('fr-BE')}</li>)}</ul>
    </Panel>
    {c&&<Panel title={'Dossier '+c.id.slice(0,8)}><p>État : <strong>{c.stage}</strong>{c.email&&<> · {c.email}</>}</p>
      {c.stage==='demandée'&&<Form action="régie-effacement" back={erasurePath+'?dossier='+c.id} values={action('vérifier')}>
        <label><input type="checkbox" name="identite" value="oui" required/> L’identité et l’intention du demandeur ont été vérifiées par un canal fiable, indépendamment de l’adresse saisie.</label>
        <Btn>Valider la demande</Btn>
      </Form>}
      {['demandée','vérifiée'].includes(c.stage)&&<Form action="régie-effacement" back={erasurePath+'?dossier='+c.id} values={action('annuler')}>
        <label><input type="checkbox" name="confirmer" value="oui" required/> Demande retirée ou identité non vérifiée ; aucun compte ne sera fermé.</label><Btn quiet>Classer sans effacement</Btn>
      </Form>}
      {c.stage==='vérifiée'&&<Form action="régie-effacement" back={erasurePath+'?dossier='+c.id} values={action('fermer')}>
        <label><input type="checkbox" name="confirmer" value="oui" required/> Fermer l’accès du demandeur et révoquer ses sessions et jetons. Cette étape ne modifie pas les archives de jeu.</label><Btn>Fermer les accès</Btn>
      </Form>}
      {c.account&&<details><summary>Inventaire direct · {refs.length} relations non vides</summary><p>Nombres uniquement. Les relations indirectes, JSON, textes et prestataires doivent être contrôlés séparément. Ne pas supprimer un acte collectif ou une archive d’autrui.</p>
        <ul>{refs.map(r=><li key={r.schema+r.table_name+r.column_name}>{r.table_name}.{r.column_name} : {r.linked}</li>)}</ul>
      </details>}
      {c.stage==='accès fermé'&&<Form action="régie-effacement" back={erasurePath+'?dossier='+c.id} values={action('effacer')}>
        <p>Le traitement efface physiquement le compte et ses données privées prises en charge. Toute dépendance restante arrête et annule l’opération ; le dossier reste ouvert. Pour un personnage lié à des actes, faire traiter les dépendances sur une copie d’abord.</p>
        <label><input type="checkbox" name="archives" value="oui" required/> J’ai contrôlé les références indirectes (textes, JSON, médias, versions, réseaux de jeu) et les éventuelles obligations de conservation.</label>
        <label><input type="checkbox" name="externes" value="oui" required/> Les prestataires, copies résiduelles et procédure de restauration ont été contrôlés ; les données à effacer sont traitées selon la procédure documentée.</label>
        <label><input type="checkbox" name="confirmer" value="oui" required/> Je confirme l’effacement définitif de ce compte vérifié.</label>
        <Btn>Exécuter l’effacement contrôlé</Btn>
      </Form>}
      {c.stage==='traitée'&&<p>Compte supprimé ; preuve minimale du traitement conservée sans liaison au compte.</p>}
    </Panel>}
  </Page>
}
