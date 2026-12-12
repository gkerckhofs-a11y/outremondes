import { pool,rows,type Actor } from '../lib/db'
import { fencingArt,fencingRanks,advancedBottes } from '../lib/escrime-catalogue'
import { fencingPlayer,fencingSchoolList,ownFencingGrades,ownFencingDuels,type Duel,type Grade } from '../lib/escrime'
import { missiveContacts } from '../lib/politics'
import { Empty,Panel,Select } from './shared'
import { Act,Decision,Note } from './professional-common'

const gradeLabel=(n:number)=>fencingRanks[n]||'Non inscrit'
export async function FencingDesk({a}:{a:Actor}){
 const db=pool(),p=await fencingPlayer(db,a.id)
 if(!p)return null
 const [schools,grades,duels]=await Promise.all([fencingSchoolList(db),ownFencingGrades(db,p.id),ownFencingDuels(db,p.id)])
 const rank=(id:string)=>Math.max(-1,...grades.filter(g=>g.school===id&&g.state==='reconnu').map(g=>g.grade))
 const pending=grades.some(g=>g.state==='demandé'),skill=p.skills.includes('ESCRIME')
 const candidates=schools.filter(s=>rank(s.id)<2),masters=schools.filter(s=>rank(s.id)>=2)
 const contacts=skill?await missiveContacts(db,a,p.house):[]
 const name=(id:string)=>schools.find(s=>s.id===id)?.name||id
 return <section id="ballet-des-lames">
 <Panel title="Le Ballet des Lames">
 <p>Les six traditions de l’Imperium et les écoles fondées en jeu. Les grades ne confèrent ni noblesse ni chevalerie. Les douze bottes avancées et les mises d’Aura restent fermées jusqu’à validation de leur barème.</p>
 <p><a href="/bibliotheque/monde-4">Livre des Lames</a> · <a href="/bibliotheque/regles-iii">Livre des Métiers</a> · <a href="/bibliotheque/regles-vii">Rencontres grandeur nature</a></p>
 <div className="fencing-schools">{schools.map(s=><article key={s.id} className="record fencing-school">
 {fencingArt[s.id]?<img src={fencingArt[s.id].thumb||fencingArt[s.id].src} alt={fencingArt[s.id].alt} loading="lazy"/>:s.planet&&<img src={'/planche/paysage/'+s.planet} alt="Paysage d’origine — illustration provisoire" loading="lazy"/>}
 <h3>{s.name}</h3><p><strong>{s.virtue}</strong>{s.house?' · '+s.house:''}</p>{s.lore&&<p>{s.lore}</p>}
 <p>Votre rang : {gradeLabel(rank(s.id))}</p>
 <small>{advancedBottes.filter(b=>b.school===s.id).length? 'Deux bottes avancées réservées au référentiel à valider.':''}</small>
 </article>)}</div>
 </Panel>
 <Panel title="Mon école et ma progression">
 {!skill?<p>Acquérez la compétence Escrime pour déposer un dossier d’école.</p>:pending?<p>Une demande est déjà en cours d’examen.</p>:<>
 {candidates.length>0&&<Act op="escrime-grade" view="parcours" label="Déposer ma demande"><Select name="ecole" label="École et prochain grade" items={candidates.map(s=>[s.id,s.name+' · '+gradeLabel(rank(s.id)+1)])} required/><Note name="preuve" label="Justificatif de formation et réalisation" max={1200}/></Act>}
 {masters.length>0&&<details className="record"><summary>Fonder une nouvelle école</summary><Act op="escrime-fondation" view="parcours" label="Proposer la fondation"><Select name="ecole" label="École de maîtrise" items={masters.map(s=>[s.id,s.name])} required/><label>Nom de l’école<input name="nom" maxLength={80} required/></label><Note name="credo" label="Philosophie" max={500}/><Note name="preuve" label="Justificatif de la fondation" max={1200}/></Act></details>}
 </>}
 {grades.length===0&&<Empty>Aucun dossier d’école.</Empty>}
 {grades.map(g=><details className="record" key={g.id}><summary>{g.new_name||name(g.school)} · {gradeLabel(g.grade)} · {g.state}</summary><p>{g.proof}</p>{g.reason&&<p>Décision : {g.reason}</p>}{g.state==='demandé'&&<Act op="escrime-retirer-grade" view="parcours" row={g} label="Retirer ma demande"/>}</details>)}
 </Panel>
 <Panel title="Mes défis et duels">
 <p>Un duel repose sur le consentement révocable des deux participants, le cadre autorisé par l’organisation et un constat indépendant. Le registre ne remplace jamais la validation de la rencontre. Aucun transfert automatique d’Aura, de crédits, de titres ou de biens.</p>
 {skill&&contacts.length>0&&<details className="record"><summary>Proposer un défi</summary><Act op="escrime-defi" view="parcours" label="Inviter le personnage"><Select name="destinataire" label="Personnage invité" items={contacts.map(c=>[c.account,c.name+' · '+c.houseName])} required/><label>Objet<input name="titre" maxLength={140} required/></label><Select name="format" label="Format" items={['symbolique','physique']} required/><Note name="conditions" label="Conditions convenues, rencontre et témoins" max={1500}/><Decision name="accord" label="Je consens à proposer ce défi, sans imposer sa réalisation ni de sanction en cas de refus."/></Act></details>}
 {duels.length===0&&<Empty>Aucun défi enregistré.</Empty>}
 {duels.map(d=><details className="record" key={d.id}><summary>{d.title} · {d.state}</summary><p>{d.proposer_name||'Personnage indisponible'} / {d.invited_name||'Personnage indisponible'} · {d.format}</p><p>{d.terms}</p>{d.authorization&&<p>Cadre attesté : {d.authorization}</p>}{d.resolution&&<p>Constat : {d.resolution} · {d.winner===d.proposer?d.proposer_name||'Proposant':d.winner===d.invited?d.invited_name||'Invité':'Nul'}</p>}
 {d.invited===p.id&&d.state==='proposé'&&<><Act op="escrime-repondre" view="parcours" row={d} values={{choix:'accepter'}} label="Accepter le défi"><Decision name="accord" label="Je consens librement à ce défi et aux conditions présentées."/></Act><Act op="escrime-repondre" view="parcours" row={d} values={{choix:'refuser'}} label="Refuser sans sanction"/></>}
 {['proposé','accepté','autorisé'].includes(d.state)&&<Act op="escrime-retirer-duel" view="parcours" row={d} label="Retirer mon accord"/>}
 </details>)}
 </Panel></section>
}
export async function FencingOffice(){
 const db=pool(),schools=await fencingSchoolList(db)
 const grades=await rows<Grade&{name:string}>(db,"SELECT g.*,p.sheet->>'nom' AS name FROM fencing_grades_v55 g JOIN people p ON p.id=g.person WHERE g.state='demandé' ORDER BY g.created_at")
 const duels=await rows<Duel>(db,"SELECT d.*,p.sheet->>'nom' AS proposer_name,i.sheet->>'nom' AS invited_name FROM fencing_duels_v55 d JOIN people p ON p.id=d.proposer JOIN people i ON i.id=d.invited WHERE d.state IN ('accepté','autorisé') ORDER BY d.created_at")
 return <Panel title="Greffe du Ballet des Lames"><p>Vérifiez les pièces et l’indépendance avant toute reconnaissance. Aucun barème d’Aura ou de botte avancée actif.</p>
 <h3>Demandes de grades et de fondations</h3>{grades.length===0&&<Empty>Aucune demande en attente.</Empty>}
 {grades.map(g=><details className="record" key={g.id}><summary>{g.name} · {g.new_name||schools.find(s=>s.id===g.school)?.name||g.school} · {gradeLabel(g.grade)}</summary><p>{g.proof}</p>{g.credo&&<p>{g.credo}</p>}<Act staff op="escrime-examiner-grade" row={g} label="Consigner la décision"><Select name="choix" label="Décision" items={['reconnaître','refuser']} required/><Note name="motif" label="Justification"/></Act></details>)}
 <h3>Duels consentis</h3>{duels.length===0&&<Empty>Aucun duel à examiner.</Empty>}
 {duels.map(d=><details className="record" key={d.id}><summary>{d.title} · {d.state}</summary><p>{d.proposer_name} / {d.invited_name} · {d.format}</p><p>{d.terms}</p>{d.authorization&&<p>Cadre : {d.authorization}</p>}
 {d.state==='accepté'?<Act staff op="escrime-autoriser-duel" row={d} label="Attester le cadre déjà autorisé"><Note name="source" label="Référence de validation de la rencontre et arbitre"/><Decision name="verifie" label="J’ai vérifié le consentement et l’autorisation préalable de l’organisation."/></Act>:<Act staff op="escrime-constater-duel" row={d} label="Consigner le résultat attesté"><Select name="resultat" label="Résultat" items={['proposant','invité','nul']} required/><Note name="source" label="Référence du constat indépendant"/><Decision name="verifie" label="J’ai vérifié le constat sans conflit d’intérêts."/></Act>}</details>)}
 </Panel>
}
