import { pool,one,type Actor } from '../lib/db'
import { type Professional } from '../lib/professional'
import { duties, militaryDesk, militaryRank, ranks, readyForGuard } from '../lib/military-career'
import { boardPath } from '../lib/mission-board'
import { careerHome,professionHref } from '../lib/career-actions'
import { Act,Decision,Note } from './professional-common'
import { Panel,Select } from './shared'

const back=careerHome+'#militaire'
export async function MilitaryCareer({a}:{a:Actor}){
  const db=pool(),p=await one<Professional>(db,'SELECT * FROM pro_players WHERE account=$1',[a.id])
  if(!p)return null
  const {soldier:s,leader,emperor,cycle,groups,records,nominations,candidates,managed}=await militaryDesk(db,a,p)
  if(!s&&!leader&&!emperor&&!managed.size)return null
  const own=records.filter(r=>r.person===p.id)
  const pending=records.filter(r=>r.person!==p.id&&!r.approved_by)
  const appointments=candidates.filter(c=>c.guard?emperor:leader&&readyForGuard(c)&&c.house===p.house)
    .filter(c=>!nominations.some(o=>o.person===c.id&&o.imperial===c.guard))
  const next=s&&ranks.find(([n])=>n>s.services)
  const values={cycle:cycle?.number}
  return <Panel title={s?'Livret militaire':'Service militaire'} id="militaire">
    {s&&<>
      <div className="career-identity"><div>
        <h3>{militaryRank(s.services)}{s.guard?' · Garde':''}{nominations.some(o=>o.person===p.id&&o.imperial&&o.accepted_at)?' · Service impérial':''}</h3>
        <p>{s.services} mission(s) reconnue(s) en Combat conventionnel ou Protection. {next&&<>Prochain grade · {next[1]} après {next[0]} missions.</>}</p>
        <p>{ranks.map(([n,r])=>r+' ('+n+')').join(' → ')}</p>
      </div></div>
      <details className="record"><summary>Comment servir et rejoindre la Garde ?</summary>
        <p>Demandez une affectation par cycle. Après confirmation, accomplissez la mission et déposez votre rapport. Une personne habilitée et indépendante doit reconnaître la pièce dans Formation.</p>
        <p>Le grade de Sergent, trois services reconnus, Combat conventionnel, Protection et Protocole permettent au chef de Maison de vous nommer. Le serment confirme la fonction. Le souverain peut ensuite vous appeler à la Garde impériale.</p>
        <p>Une affectation ne donne ni solde automatique ni droit de commandement. Pour une mission payée, convenez d’un contrat dans la Bourse. Une escorte se joue entre participants consentants.</p>
      </details>
      {!s.guard&&<p>{readyForGuard(s)?'Vous pouvez solliciter une nomination auprès de votre chef de Maison.':
        'Pour la Garde, il vous manque '+[s.services<3?(3-s.services)+' mission(s) reconnue(s)':'',!s.skills.includes('PROTECTION')?'Protection':'',!s.skills.includes('PROTOCOLE')?'Protocole':'',!s.skills.includes('COMBAT_CONVENTIONNEL')?'Combat conventionnel':''].filter(Boolean).join(' · ')+'.'}</p>}
      <nav className="actions" aria-label="Carrière militaire">
        <a href={boardPath+'&filtre=compatibles'}>Trouver un engagement rémunéré</a>
        <a href={professionHref('parcours')}>Mes preuves et formations</a>
        <a href={professionHref('annuaire')+'&type=formation'}>Chercher un instructeur</a>
      </nav>
      {cycle?.trading&&!own.some(d=>d.cycle===cycle.number)&&(groups.length?
        <details className="record"><summary>Demander une affectation</summary>
          <Act back={back} op="militaire-demander" values={values} label="Proposer mes services à la légion">
            <Select name="armee" label="Formation et garnison" items={groups.map(g=>[g.id,g.name+' · '+g.world])} required/>
            <Select name="service" label="Mission" items={[...duties]} required/>
          </Act>
        </details>:<p>Aucune formation terrestre disponible dans votre Maison.</p>)}
      {own.map(d=><article key={d.id} className="article">
        <h3>Cycle {d.cycle} · {d.formation} · {d.duty}</h3>
        <p>{d.state??(d.cycle!==cycle?.number||!cycle?.trading?'Cycle clos':d.approved_by?'Affectation confirmée':'En attente de confirmation')}</p>
        {cycle?.trading&&d.cycle===cycle.number&&!d.evidence&&(d.approved_by?
          <Act back={back} op="militaire-rapport" row={d} values={values} label="Soumettre mon rapport à un témoin">
            <Note name="preuve" label="Compte rendu et preuve vérifiable" max={1600}/>
          </Act>:<Act back={back} op="militaire-retirer" row={d} values={values} label="Retirer ma demande"/>)}
      </article>)}
    </>}
    {managed.size>0&&<details className="record"><summary>Affectations à examiner ({pending.length})</summary>
      <p>Deux rapports reconnus pour la même formation avant le gel donnent un point de force au combat principal si une cohorte est entretenue. Ce point ne se cumule pas avec celui du champion.</p>
      {records.filter(d=>managed.has(d.army)&&d.cycle===cycle?.number&&d.person!==p.id).map(d=>
        <article className="article" key={d.id}><h3>{d.name} · {d.formation}</h3><p>{d.duty} · {d.state??(d.approved_by?'Confirmée':'Demandée')}</p>
          {!d.approved_by&&<>
            <Act back={back} op="militaire-admettre" row={d} values={values} label="Confirmer l’affectation"/>
            <Act back={back} op="militaire-retirer" row={d} values={values} label="Refuser l’affectation"/>
          </>}
        </article>)}
    </details>}
    {(leader||emperor)&&<details className="record"><summary>Nommer à la Garde ({appointments.length})</summary>
      {!appointments.length&&<p>Aucune candidature éligible en attente de nomination.</p>}
      {appointments.map(c=><Act key={c.id} back={back} op={c.guard?'militaire-imperial':'militaire-nommer'} values={{personne:c.id}}
        label={'Nommer '+c.name+(c.guard?' à la Garde impériale':' à la Garde de Maison')}/>)}
    </details>}
    {nominations.map(o=><article key={o.id} className="article">
      <h3>{o.name} · {o.imperial?'Garde impériale':'Garde de Maison'}</h3>
      <p>{o.accepted_at?'Serment prêté':'Nomination en attente de serment'}</p>
      {o.person===p.id&&!o.accepted_at&&<Act back={back} op="militaire-serment" row={o} label="Prêter serment">
        <Decision name="accord" label={o.imperial?'Je jure de servir la Couronne et de protéger ses émissaires.':'Je jure de servir ma Maison et de protéger ceux qui me sont confiés.'}/>
      </Act>}
      <Act back={back} op="militaire-clore" row={o} label={o.accepted_at?'Mettre fin au service':o.person===p.id?'Décliner la nomination':'Retirer la nomination'}/>
    </article>)}
  </Panel>
}
