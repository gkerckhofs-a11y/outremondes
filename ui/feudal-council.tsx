import { FiscalForecast } from './fiscal-forecast'
import { notFound } from 'next/navigation'
import { allowed, pool, rows, type Actor } from '../lib/db'
import { economyTest, latestCycle } from '../lib/economy-ledger'
import { fiscalScope } from '../lib/feudal-tax'
import { Area, Btn, Empty, Form, Input, Page, Panel, Select } from './shared'

export async function FeudalCouncil({a,staff=false}:{a:Actor;staff?:boolean}) {
  const db=pool(), back=staff?'/regie/fiscalite':'/jeu/fiscalite'
  if(!await economyTest(db) || (staff && !await allowed(db,a,'régie'))) notFound()
  const scope=await fiscalScope(db,a)
  if(!staff && !scope) return <Page title="Conseil féodal"><Panel>La consultation des actes fiscaux demande un mandat au sein de votre Maison.</Panel></Page>
  const home=scope?.house??'', next=((await latestCycle(db))?.number??0)+1
  const pacts=await rows(db,`SELECT o.house,o.overlord,o.version,o.clauses,h.name,l.name AS suzerain,r.ceiling,r.basis,
    COALESCE((SELECT max(revision) FROM fiscal_policies p WHERE p.vassal=o.house AND p.homage=o.version),0) revision
    FROM homages o JOIN houses h ON h.id=o.house AND h.overlord=o.overlord JOIN houses l ON l.id=o.overlord
    LEFT JOIN fiscal_current_rights r ON r.vassal=o.house AND r.homage=o.version
    WHERE o.decision='accepté' AND h.state IN ('historique','reconnu') AND l.state IN ('historique','reconnu')
    AND ($1 OR $2 IN (o.house,o.overlord)) AND NOT EXISTS(SELECT FROM homages n WHERE n.house=o.house AND n.version>o.version)
    ORDER BY l.name,h.name`,[staff,home])
  const policies=await rows(db,`SELECT p.*,h.name,l.name AS suzerain FROM fiscal_policies p JOIN fiscal_rights r USING(vassal,homage)
    JOIN houses h ON h.id=p.vassal JOIN houses l ON l.id=r.liege WHERE $1 OR $2 IN (p.vassal,r.liege)
    ORDER BY p.created_at DESC,p.vassal,p.revision DESC`,[staff,home])
  const entries=await rows(db,`SELECT t.*,f.name,h.name AS payeur,l.name AS bénéficiaire FROM fiscal_assessments t
    JOIN fiefs f ON f.id=t.fief JOIN houses h ON h.id=t.vassal JOIN houses l ON l.id=t.liege
    WHERE $1 OR $2 IN (t.vassal,t.liege) ORDER BY cycle DESC,h.name,f.name`,[staff,home])
  const laws=staff?await rows(db,"SELECT id,title FROM political_texts WHERE kind='loi' AND state='publié' AND id NOT IN(SELECT document FROM fiscal_imperial_terms) ORDER BY title,id"):[]
  const common=await rows(db,"SELECT p.*,t.title FROM fiscal_imperial_terms p JOIN political_texts t ON t.id=p.document ORDER BY p.first_cycle DESC")
  const tributes=await rows(db,`SELECT r.*,v.name AS payer,l.name AS receiver FROM fiscal_tribute_receipts r JOIN houses v ON v.id=r.vassal JOIN houses l ON l.id=r.liege
    WHERE $1 OR $2 IN(r.vassal,r.liege) ORDER BY cycle DESC,r.vassal,r.clause`,[staff,home])
  const delegates=scope?.lord&&!staff?await rows(db,`SELECT id,name FROM pro_players WHERE house=$1 AND profession='BANQUIER_COURTIER' ORDER BY name,id`,[home]):[]
  return <Page title="Fiscalité féodale" kicker={staff?'Greffe impérial':'Conseil de Maison'}>
    <nav className="subnav"><a href="/jeu/guide-pilote-v3">Guide du cycle</a><a href={staff?'/regie/economie-individuelle':'/jeu/intendance?vue=argentier'}>{staff?'Activation des modules':'Bureau de l’Argentier'}</a><a href="/jeu/politique?vue=lettre">Adresser une demande de remise</a></nav>
    <p>Le forfait féodal s’applique aux fiefs productifs que la Maison vassale détient et contrôle. Il ne peut dépasser ni le plafond fixé par l’hommage ni les recettes du fief. Lorsqu’il est en vigueur, le prélèvement a lieu à l’ouverture du cycle.</p>
    {!staff && <FiscalForecast a={a}/>}
    <Panel title="Hommages directs">{!pacts.length && <Empty>Aucun hommage direct n’a encore été accepté.</Empty>}
    {pacts.map(p=><article className="article" key={p.house}><h3>{p.name} · vassale de {p.suzerain}</h3>
      <p>Hommage n° {p.version} · {p.basis||'Clause fiscale à reconnaître au greffe.'}</p>
      {p.ceiling!=null && <p>Plafond reconnu · {p.ceiling} C par fief et par cycle.</p>}
      {staff && p.ceiling==null && <details><summary>Reconnaître une clause signée</summary><blockquote>{p.clauses}</blockquote>
        <Form action="fiscalité" back={back} values={{operation:'reconnaître',vassal:p.house,hommage:p.version}}>
          <Area name="motif" label="Citation exacte de la clause fiscale reconnue" required/><Select name="plafond" label="Plafond signé" items={[[ '0','0 C'],['1','1 C']]} required/><Btn>Enregistrer le droit</Btn></Form></details>}
      {staff && <details><summary>Qualifier un tribut déjà signé</summary><blockquote>{p.clauses}</blockquote>
        <Form action="fiscalité" back={back} values={{operation:'qualifier-tribut',vassal:p.house,hommage:p.version}}>
          <Area name="motif" label="Clause de tribut, telle que signée" required/>
          <Select name="portee" label="Lien avec le forfait féodal" items={[[ 'même','Même obligation, déduire le forfait déjà perçu'],['distincte','Obligation distincte, expressément cumulable']]} required/>
          <Input name="montant" label="Tribut dû par cycle (C)" type="number" required/><Input name="debut" label="Premier cycle" type="number" value={String(next)} required/>
          <Input name="fin" label="Dernier cycle" type="number" required/><Btn>Enregistrer cette obligation</Btn></Form></details>}
      {!staff && scope?.write && home===p.overlord && p.ceiling!=null && <details><summary>Fixer le forfait, le suspendre ou accorder une exonération</summary>
        <Form action="fiscalité" back={back} values={{operation:'politique',vassal:p.house,hommage:p.version,version:p.revision}}>
          <Select name="taux" label="Forfait par fief productif" items={p.ceiling===0?[['0','0 C']]:[['0','0 C'],['1','1 C']]} required/>
          <Input name="debut" label="Premier cycle" type="number" value={String(next)} required/><Input name="fin" label="Dernier cycle inclus (facultatif)" type="number"/>
          <Input name="exemption" label="Exonérer jusqu’au cycle inclus (facultatif)" type="number"/><Area name="motif" label="Décision et motif communiqués au vassal" required/>
          <Btn>Signer et notifier</Btn></Form></details>}</article>)}</Panel>
    {!!delegates.length && <Panel title="Mandat fiscal"><Form action="fiscalité" back={back} values={{operation:'mandat'}}>
      <Select name="person" label="Argentier" items={delegates.map(p=>[p.id,p.name])} required/><Select name="mode" label="Mandat" items={[[ 'accorder','Accorder'],['retirer','Révoquer']]} required/><Btn>Consigner</Btn></Form></Panel>}
    <Panel title="Actes annoncés">{!policies.length && <Empty>Aucun forfait annoncé.</Empty>}{policies.map(p=><p key={[p.vassal,p.homage,p.revision].join('-')}>
      {p.name} → {p.suzerain} · version {p.revision} · {p.rate} C dès le cycle {p.first_cycle}{p.last_cycle && ' jusqu’au '+p.last_cycle}{p.exempt_until && ' · exonération jusqu’au '+p.exempt_until}. {p.reason}</p>)}</Panel>
    <Panel title="Contributions impériales sur les fiefs">{common.map(t=><p key={t.document}>{t.title} · {t.rate} % dès le cycle {t.first_cycle}{t.last_cycle?' jusqu’au '+t.last_cycle:''}. {t.clause}</p>)}{!common.length && <Empty>Aucun taux impérial enregistré sur les recettes.</Empty>}
      {staff && !!laws.length && <details><summary>Rattacher un taux à une loi publiée</summary><Form action="fiscalité" back={back} values={{operation:'loi-impériale'}}>
        <Select name="document" label="Loi impériale promulguée" items={laws.map(l=>[l.id,l.title])} required/><Area name="motif" label="Citation fixant le pourcentage sur les recettes des fiefs titrés et contrôlés" required/>
        <Input name="taux" label="Taux voté de 0 à 20 %" type="number" required/><Input name="debut" label="Premier cycle" type="number" value={String(next)} required/>
        <Input name="fin" label="Dernier cycle inclus (facultatif)" type="number"/><Btn>Enregistrer le taux publié</Btn></Form></details>}</Panel>
    {!!tributes.length && <Panel title="Quittances de tribut">{tributes.map(t=><p key={t.operation}>Cycle {t.cycle} · {t.payer} → {t.receiver} · {t.clause} · {t.due} C dus, {t.matched} C déjà couverts par l’impôt, {t.paid} C versés en plus, {t.shortfall} C non couverts.</p>)}</Panel>}
    <Panel title="Avis d’imposition">{!entries.length && <Empty>Aucune perception enregistrée.</Empty>}{entries.map(v=><p key={v.cycle+v.fief}>
      Cycle {v.cycle} · {v.name} · {v.payeur} → {v.bénéficiaire} · {v.gross} C bruts, {v.admin} C d’administration, {v.imperial} C impériaux,
      {' '}{v.levy} C féodaux. Recette disponible du fief · {v.net-v.levy} C.</p>)}</Panel>
  </Page>
}
