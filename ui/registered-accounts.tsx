import {CampaignHealth} from './campaign-health'
import {sheetStatus} from '../lib/activation'
import {launchEnabled} from '../lib/feudal-v54'
import { notFound } from 'next/navigation'
import { allowed, pool, rows, type Actor } from '../lib/db'
import { foundingHouse } from '../lib/feudal-v54'
import {houseAdministrationMandate,houseCastingMandate,inheritedHouseMandates,mandateTitle} from '../lib/house-mandates'
import { oracleAccess, oracleAccessNotices } from '../lib/oracle-recipe'
import { houseMandateLabels, listRegisteredAccounts, registeredAccountsPageSize, registeredAccountsPath } from '../lib/registered-accounts'
import { Btn, Empty, Form, Input, Page, Panel, Select, type Search } from './shared'

const views = [
  ['inscrits','Inscriptions en cours et comptes ouverts'],
  ['attente','Adresse à confirmer'],
  ['retires','Comptes retirés'],
  ['tous','Tous les comptes'],
] satisfies [string,string][]
const date = new Intl.DateTimeFormat('fr-BE',{dateStyle:'medium',timeZone:'Europe/Brussels'})

export async function RegisteredAccounts({a,q}:{a:Actor;q:Search}) {
  const db = pool(), reg = await allowed(db,a,'régie')
  if (!reg && !await allowed(db,a,'comptes')) notFound()
  const progress=new Map<string,number>()
  if(reg){
    const modern=await launchEnabled(db)
    const players=await rows(db,`SELECT a.verified,p.state,CASE WHEN p.state IN ('brouillon','correction','refusé') THEN p.sheet END sheet,
      EXISTS(SELECT 1 FROM applications x WHERE x.account=a.id AND x.state IN ('envoyée','précision','proposée')) pending
      FROM accounts a LEFT JOIN people p ON p.account=a.id
      WHERE a.kind='player' AND NOT a.suspended`)
    for(const p of players){
      const label=!p.verified?'Adresse à confirmer':p.state?sheetStatus({state:p.state,sheet:p.sheet??{}},modern).title:
        p.pending?'Candidature en cours':'Sans personnage'
      progress.set(label,1+(progress.get(label)??0))
    }
  }
  const term = (q.q || '').trim().slice(0,120)
  const view = views.some(([id])=>id===q.vue) ? q.vue : 'inscrits'
  const page = Math.max(1,Math.min(10000,Number.parseInt(q.page,10)||1))
  const matches = await listRegisteredAccounts(db,term,view,(page-1)*registeredAccountsPageSize)
  const reservations=new Map((reg?await rows(db,`SELECT a.id account,i.id,p.sheet->>'nom' name,i.canonical_accepted_at
    FROM accounts a JOIN invitations i ON i.email=a.email JOIN dynasty_roles d ON d.candidate=i.canonical_role
    JOIN people p ON p.id=d.person WHERE a.id=ANY($1::uuid[]) AND NOT i.revoked AND i.used_by IS NULL AND i.expires>now()`,
    [matches.map(x=>x.id)]):[]).map(i=>[i.account,i]))
  // Diagnostic en lecture seule, accessible uniquement à la Régie ou aux
  // personnes déjà habilitées à gérer les comptes. Ne révèle aucun verset.
  const diagnostics=term ? new Map(await Promise.all(matches.slice(0,registeredAccountsPageSize).map(async account=>
    [account.id,(await oracleAccess(db,{id:account.id,elevated:false})).status] as const))) : undefined
  const pagePath = (n:number) => registeredAccountsPath+'?'+new URLSearchParams({q:term,vue:view,page:String(n)})
  const back = pagePath(page)
  return <Page title="Gestion des inscrits" kicker="Régie de l’Imperium">
    <p><a href="/regie">Retour à la Régie</a></p>
    {reg&&<CampaignHealth a={a}/>}
    {reg&&<Panel title="Progression des inscriptions">
      <p>Ensemble des comptes joueurs non suspendus, indépendamment de la recherche. Un seul état par compte.</p>
      <ul>{Array.from(progress,([label,count])=><li key={label}>{label} · <strong>{count}</strong></li>)}</ul>
    </Panel>}
    <form className="form registered-account-search" role="search" action={registeredAccountsPath}>
      <label>Rechercher un inscrit <input type="search" name="q" defaultValue={term} maxLength={120} placeholder="Pseudo, adresse ou personnage"/></label>
      <Select label="État du compte" name="vue" items={views} value={view} empty={null}/>
      <Btn>Rechercher</Btn>
    </form>
    <Panel title="Comptes joueurs">
      {reg&&!term&&<p>Pour désigner l’administrateur d’une Maison, recherchez un membre actif et accordez-lui le mandat « Administration de la Maison ».</p>}
      {!term && <p>Recherchez un inscrit pour consulter également son diagnostic d’accès à l’Oracle.</p>}
      {!matches.length && <Empty>Aucun compte pour cette recherche.</Empty>}
      {matches.slice(0,registeredAccountsPageSize).map(account=>{
        const editable = reg && account.id!==a.id && !account.admin
        const oracleStatus=diagnostics?.get(account.id)
        const direct=account.house_roles.filter(m=>m.house===account.house)
        const administration=account.active_member&&(account.founder_admin||direct.some(m=>m.role===houseAdministrationMandate))
        const inherited=administration?inheritedHouseMandates.filter(r=>r!==houseCastingMandate||foundingHouse(account.house??'')):[]
        const remaining=direct.filter(m=>m.role!==houseAdministrationMandate).map(m=>mandateTitle(m.role))
        const available = administration?[]:Object.entries(houseMandateLabels).filter(([role])=>(role!==houseCastingMandate||foundingHouse(account.house??'')) && !account.house_roles.some(m=>m.house===account.house&&m.role===role))
        return <details className="record registered-account" key={account.id}>
          <summary>{account.alias} · {account.suspended?'Retiré':account.verified?'Adresse confirmée':'Adresse à confirmer'}</summary>
          <p>Adresse du compte <strong>{account.email}</strong> · Inscrit le {date.format(account.created_at)}</p>
          <p>{account.character_name || 'Personnage à compléter'} · {account.house_name || 'Sans Maison'}</p>
          {oracleStatus && <section className="record" aria-label="Diagnostic d’accès à l’Oracle">
            <h3>Accès à l’Oracle</h3>
            <p><strong>{oracleAccessNotices[oracleStatus].title}</strong></p>
            <p>{oracleAccessNotices[oracleStatus].text}</p>
            <p>L’accès résulte des conditions du compte et du personnage, pas d’un mandat individuel.</p>
          </section>}
          {reg && reservations.has(account.id) ? <p><a className="button" href={'/regie/casting?compte='+encodeURIComponent(account.id)+'#reservation-'+reservations.get(account.id)!.id}>
            {reservations.get(account.id)!.canonical_accepted_at?'Finaliser le rattachement de ':'Suivre l’invitation de '}{reservations.get(account.id)!.name}
          </a></p> : reg && account.verified && !account.suspended && <p><a className="button secondary" href={'/regie/casting?compte='+encodeURIComponent(account.id)+'#attribution-directe'}>Attribuer un personnage canonique</a></p>}
          <h3>Mandats de Maison</h3>
          {administration&&<p><strong>Administration · {account.founder_admin?'droit du titulaire fondateur':'mandat direct'}</strong><br/>Droits inclus sous réserve des conditions de chaque bureau · {inherited.map(mandateTitle).join(', ')}.</p>}
          {!account.house_roles.length && !administration && <p>Aucun mandat direct de gestion.</p>}
          {account.house_roles.map(mandate=><details className="record" key={mandate.house+'/'+mandate.role}>
            <summary>{houseMandateLabels[mandate.role]} · {mandate.house_name} · Mandat direct</summary>
            {administration&&mandate.house===account.house&&(mandate.role!==houseAdministrationMandate||account.founder_admin
              ?<p>Le retrait du mandat direct conserve les droits liés à {account.founder_admin?'la fondation de la Maison':'l’administration'}.</p>
              :<p>Le retrait met fin aux droits hérités. {remaining.length?'Mandats directs conservés · '+remaining.join(', ')+'.':'Aucun autre mandat direct géré ici.'} Vérifiez séparément le titre et les délégations spécialisées.</p>)}
            {editable && <Form action="régie-inscrits" back={back} values={{compte:account.id,operation:'revoquer-mandat',maison:mandate.house,role:mandate.role}}>
              <Input name="motif" label="Motif de la révocation (facultatif)" max={1000}/><Btn quiet>Révoquer ce mandat</Btn>
            </Form>}
          </details>)}
          {editable && account.house && account.active_member && account.verified && !account.suspended && available.length>0 &&
            <Form action="régie-inscrits" back={back} values={{compte:account.id,operation:'accorder-mandat',maison:account.house}}>
              <Select name="role" label={'Mandat à accorder · '+account.house_name} items={available} required/>
              <Input name="motif" label="Motif de l’attribution (facultatif)" max={1000}/><p>Administration de la Maison inclut le recrutement, les hommages, le conseil, l’intendance, la fiscalité, les lettres de course, le lignage et la noblesse, ainsi que le casting dans les six Maisons fondatrices.</p><Btn>Accorder le mandat</Btn>
            </Form>}
          {editable && !account.suspended && (!account.verified || !account.active_member) && <p>Les mandats exigent une adresse confirmée et un personnage actif dans sa Maison.</p>}
          {editable && <details className="record">
            <summary>{account.suspended?'Rétablir l’accès':'Retirer des inscrits'}</summary>
            <Form action="régie-inscrits" back={back} values={{compte:account.id,operation:account.suspended?'restaurer':'retirer'}}>
              <Input name="motif" label="Motif de la décision" max={1000} required/>
              {!account.suspended && <label className="check"><input type="checkbox" name="confirmer" value="oui" required/> Couper l’accès et fermer les sessions. Le personnage et son historique sont conservés.</label>}
              <Btn quiet>{account.suspended?'Rétablir le compte':'Retirer le compte'}</Btn>
            </Form>
          </details>}
        </details>
      })}
      {(page>1 || matches.length>registeredAccountsPageSize) && <nav className="actions" aria-label="Pages des inscrits">
        {page>1 && <a href={pagePath(page-1)}>Page précédente</a>}
        {page<10000 && matches.length>registeredAccountsPageSize && <a href={pagePath(page+1)}>Page suivante</a>}
      </nav>}
    </Panel>
  </Page>
}
