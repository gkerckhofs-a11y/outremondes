import { one, pool } from '../lib/db'
import { authority } from '../lib/economy-ledger'
import { bodies } from '../lib/institution-life'
import { boardPath, missionBoard, representedInstitutions } from '../lib/mission-board'
import { civilSkills, skillName } from '../lib/professional'
import { Empty, Panel, Select, type Search } from './shared'
import { Act, at, Note, type Desk, type Options } from './professional-common'

export async function MissionBoard({p,a,cycle,q}:Desk & {q:Search}){
  const db=pool(), filter=q.filtre||'', open=Boolean(cycle?.trading)
  const {offers,applications}=cycle?await missionBoard(db,p,cycle.number):{offers:[],applications:[]}
  const skills:Options=civilSkills.map(s=>[s.id,s.name])
  const sponsors:Options=[['personnel','En mon nom · ma bourse']]
  if(p.house&&(await authority(db,a,p.house)).manage)sponsors.push(['maison','Ma Maison · trésorerie de la Maison'])
  for(const id of await representedInstitutions(db,p.id))sponsors.push(['institution/'+id,bodies[id]+' · ma bourse personnelle'])
  const soldier=await one(db,'SELECT guard FROM military_roster WHERE id=$1',[p.id])
  const eligible=(m:(typeof offers)[number])=>p.skills.includes(m.skill)&&(!m.corps||Boolean(soldier&&(m.corps==='legion'||soldier.guard)))
  const visible=offers.filter(m=>filter==='suivi'?m.mine||m.my_note:
    !m.assigned&&!m.withdrawn&&(!filter||(filter==='compatibles'?!m.mine&&eligible(m):filter===m.skill)))
  const values={cycle:cycle?.number}
  const eligibleCount=offers.filter(m=>!m.mine&&!m.assigned&&!m.withdrawn&&eligible(m)).length
  const tracking=boardPath+'&filtre=suivi'
  return <>
    <nav className="actions" aria-label="Services professionnels">
      <a href={at('annuaire')}>Annuaire des services</a>
      <a href={at('commandes')}>Mes commandes</a>
    </nav>
    <Panel title="Bourse impériale des missions">
      <p>Un travail à confier avant la clôture du cycle ? Annoncez le résultat attendu et le prix. Les personnages sans Maison peuvent aussi publier et postuler.</p>
      <details className="record"><summary>Comment fonctionne le contrat ?</summary>
        <ol>
          <li>Le commanditaire choisit une candidature privée. Une commande ordinaire apparaît dans « Mes commandes ».</li>
          <li>Le prestataire signe. Les crédits sont alors réservés. Attendez la signature avant de commencer.</li>
          <li>Le prestataire remet son travail en privé. La confirmation du commanditaire déclenche le paiement.</li>
        </ol>
        <p>Pour une livraison régulière de marchandises, utilisez les contrats de fourniture des Comptoirs. Pour une tâche interne sans rémunération, utilisez le registre de votre Maison.</p>
        <p>Chaque partie peut annuler avant règlement. À la clôture, les offres expirent et les sommes réservées sans réception confirmée sont rendues. Le contrat ne donne aucun mandat.</p>
      </details>
      {open?<details className="record"><summary>Publier une mission rémunérée</summary>
        <Act op="bourse-publier" values={values} back={tracking} label="Publier la mission">
          <label>Titre de la mission<input name="titre" maxLength={90} required placeholder="Escorter une délégation à Ronce"/></label>
          <Select name="competence" label="Compétence requise" items={skills} required/>
          <Select name="corps" label="Condition militaire" empty="Aucune restriction de corps" items={[['legion','Légion · Combat conventionnel'],['garde','Garde assermentée ou historique · Protection']]}/>
          <Note name="travail"  label="Travail attendu et preuve à remettre" max={800}/>
          <label>Rémunération en crédits<input type="number" name="prix" min={1} max={1000000} required/></label>
          <Select name="emetteur" label="Commanditaire et financement" items={sponsors} empty={null}/>
          <small>Votre nom et le texte de la mission seront visibles dans la Bourse. Gardez les consignes confidentielles pour les missives. Les fonds restent disponibles jusqu’à la signature.</small>
        </Act>
      </details>:<p className="notice">Les dépôts et candidatures reprendront à l’ouverture d’un cycle.</p>}
    </Panel>
    <Panel title={'Missions du cycle'+(cycle?' '+cycle.number:'')}>
      <nav className="actions" aria-label="Filtrer les missions">
        <a href={boardPath} aria-current={!filter?'page':undefined}>Toutes les offres</a>
        <a href={boardPath+'&filtre=compatibles'} aria-current={filter==='compatibles'?'page':undefined}>Selon mes compétences ({eligibleCount})</a>
        <a href={tracking} aria-current={filter==='suivi'?'page':undefined}>Mes annonces et candidatures{open&&applications.length>0?' · '+applications.length+' à examiner':''}</a>
      </nav>
      <form className="form pro-filter" method="get" action="/jeu/professions">
        <input type="hidden" name="vue" value="annuaire"/><input type="hidden" name="onglet" value="missions"/>
        <Select name="filtre" label="Rechercher par compétence" empty="Toutes les compétences" items={skills} value={filter}/>
        <button type="submit" className="button secondary">Filtrer les missions</button>
      </form>
      {!visible.length&&<Empty>Aucune mission pour cette sélection. <a href={at('annuaire')+'#mes-services'}>Proposer mes services dans l’annuaire</a></Empty>}
      <div className="pro-directory">{visible.map(m=>{
        const bids=applications.filter(b=>b.mission===m.id)
        return <article className="pro-card" key={m.id}>
          <small>{m.corps==='garde'?'Garde · ':m.corps==='legion'?'Légion · ':''}{skillName(m.skill)} · {m.price} crédit{m.price>1?'s':''}</small>
          <h3>{m.title}</h3>
          <p>{m.author}{m.house_name?' · Maison '+m.house_name:m.institution?' · '+bodies[m.institution]+' (financement personnel)':''}</p>
          <p>{m.terms}</p>
          {m.contract?<a href={at('commandes')+'#commande-'+m.contract}>Suivre la commande</a>:
           m.withdrawn?<p>Offre retirée.</p>:m.assigned?<p>Une autre candidature a été retenue.</p>:!open?<p>Offre expirée.</p>:
           m.mine?<>
             <h4>Candidatures privées ({bids.length})</h4>
             {bids.map(b=><div key={b.candidate}><p><strong>{b.name}</strong> · {b.note}</p>
               <Act op="bourse-choisir" row={m} values={{...values,candidat:b.candidate}} back={at('commandes')} label={'Confier la mission à '+b.name}/>
             </div>)}
             <Act op="bourse-retirer" row={m} values={values} back={tracking} label="Retirer la mission"/>
           </>:m.my_note?<><p>Votre candidature est transmise. {m.my_note}</p>
             <Act op="bourse-renoncer" row={m} values={values} back={tracking} label="Retirer ma candidature"/></>:
           eligible(m)?<details className="record"><summary>Postuler</summary>
             <Act op="bourse-postuler" row={m} values={values} back={tracking} label="Envoyer ma candidature">
               <Note name="motivation" label="Disponibilités et proposition au commanditaire" max={450}/>
               <small>Seul le commanditaire reçoit votre nom et votre proposition. Vous devrez encore signer la commande.</small>
             </Act>
           </details>:<p>{p.skills.includes(m.skill)?'Vous ne remplissez pas la condition militaire.':'Il vous manque la compétence '+skillName(m.skill)+'.'}</p>}
        </article>
      })}</div>
    </Panel>
  </>
}
