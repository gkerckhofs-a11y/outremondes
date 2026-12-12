import { fencingStakesOpen } from '../lib/escrime-aura'
import { pool,rows,type Actor } from '../lib/db'
import { fencingArt,fencingRanks,advancedBottes } from '../lib/escrime-catalogue'
import { fencingPlayer,fencingSchoolList,ownFencingGrades,ownFencingDuels,ownFencingPatronages,ownFencingRealizations,gradeReviewStatus,fencingReviewQueue,availableFencingBottes,type Duel } from '../lib/escrime'
import { missiveContacts } from '../lib/politics'
import { Empty,Panel,Select } from './shared'
import { Act,Decision,Note } from './professional-common'

const gradeLabel=(n:number)=>fencingRanks[n]||'Non inscrit'
const amountItems:[string,string][]=[['0','Aucune'],['1','1 Aura'],['2','2 Aura'],['3','3 Aura']]
function DuelAura({d}:{d:Duel}){
 return <><p>Mise : {d.stake?d.stake+' Aura par duelliste':'sans mise'}{d.prize?' · Dotation : '+d.prize+' Aura par '+(d.patron_name||'le mécène')+(d.patron_accepted_at?' (acceptée)':' (en attente d’accord)'):''}.</p>{d.state==='constaté'&&<p>{d.winner?'Transfert net au vainqueur : '+(d.stake+d.prize)+' Aura.':'Égalité : réserves libérées.'}</p>}{d.cancellation_note&&<p>Annulation : {d.cancellation_note}. Les réserves ont été libérées.</p>}</>
}
const botteLabel=(id:string|null)=>advancedBottes.find(b=>b.id===id)?.name||'Sans botte'
function DuelBottes({d,person,staff=false}:{d:Duel;person?:string;staff?:boolean}){
 if(d.state==='proposé'&&!staff)return <p>Votre choix : {person===d.proposer?botteLabel(d.proposer_botte):'À choisir lors de votre réponse'}. Les deux choix seront visibles après acceptation.</p>
 return <p>Bottes scellées : {d.proposer_name||'Proposant'} — {botteLabel(d.proposer_botte)}{d.state==='constaté'&&d.proposer_botte?' ('+(d.proposer_botte_used?'annoncée':'non utilisée')+')':''} · {d.invited_name||'Invité'} — {botteLabel(d.invited_botte)}{d.state==='constaté'&&d.invited_botte?' ('+(d.invited_botte_used?'annoncée':'non utilisée')+')':''}.</p>
}
type ReviewQueue=Awaited<ReturnType<typeof fencingReviewQueue>>
function SchoolReviews({queue,staff,name}:{queue:ReviewQueue;staff:boolean;name:(id:string)=>string}){
 return <>
 <h3>Réalisations à attester</h3>{queue.realizations.length===0&&<Empty>Aucune réalisation à examiner.</Empty>}
 {queue.realizations.map(r=><details key={r.id} className="record"><summary>{r.name} · {name(r.school)} · {r.kind} · {r.reference}</summary><p>{r.proof}</p>
 {r.canReview?<Act staff={staff} op="escrime-examiner-realisation" view="parcours" row={r} label="Consigner l’attestation"><Select name="choix" label="Décision" items={['attester','refuser']} required/><Note name="motif" label="Vérification de la réalisation"/><Decision label="J’ai vérifié la pièce et suis indépendant du candidat."/></Act>:<p>Un maître admissible doit examiner cette pièce.</p>}</details>)}
 <h3>Demandes de grades et de fondations</h3>{queue.grades.length===0&&<Empty>Aucune demande à examiner.</Empty>}
 {queue.grades.map(g=><details key={g.id} className="record"><summary>{g.name} · {g.new_name||name(g.school)} · {gradeLabel(g.grade)}</summary><p>{g.proof}</p>{g.credo&&<p>{g.credo}</p>}
 {g.grade<3&&<p>{g.approvals}/{g.required} avis favorables de maîtres · {g.masters} maître(s) admissible(s)</p>}
 {g.realizations.length>0&&<ul>{g.realizations.map(r=><li key={r.id}><strong>{r.reference} · {r.kind}</strong><p>{r.proof}</p><small>Attestation : {r.reason}</small></li>)}</ul>}
 {g.canReview?<Act staff={staff} op="escrime-examiner-grade" view="parcours" row={g} label="Consigner la décision"><Select name="choix" label="Décision" items={['reconnaître','refuser']} required/><Note name="motif" label="Justification"/><Decision label="Je suis indépendant du candidat et ai vérifié les conditions du grade."/></Act>:<p>Les avis des maîtres disponibles sont attendus.</p>}</details>)}
 </>
}
export async function FencingDesk({a}:{a:Actor}){
 const db=pool(),p=await fencingPlayer(db,a.id)
 if(!p)return null
 const [schools,grades,duels,realizations,queue,patronages,stakesOpen]=await Promise.all([fencingSchoolList(db),ownFencingGrades(db,p.id),ownFencingDuels(db,p.id),ownFencingRealizations(db,p.id),fencingReviewQueue(db,a),ownFencingPatronages(db,p.id),fencingStakesOpen(db)])
 const rank=(id:string)=>Math.max(-1,...grades.filter(g=>g.school===id&&g.state==='reconnu').map(g=>g.grade))
 const pending=grades.some(g=>g.state==='demandé'),skill=p.skills.includes('ESCRIME')
 const candidates=schools.filter(s=>rank(s.id)<2),masters=schools.filter(s=>rank(s.id)>=2)
 const contacts=skill?await missiveContacts(db,a,p.house):[]
 const availableBottes=await availableFencingBottes(db,p)
 const botteItems=availableBottes.map(b=>[b.id,b.name+' · '+b.requiredRank] as [string,string])
 const name=(id:string)=>schools.find(s=>s.id===id)?.name||id
 const enrolled=schools.filter(s=>rank(s.id)>=0)
 const status=new Map(await Promise.all(grades.filter(g=>g.state==='demandé').map(async g=>[g.id,await gradeReviewStatus(db,g)] as const)))
 return <section id="ballet-des-lames">
 <Panel title="Le Ballet des Lames">
 <p>Les six traditions de l’Imperium et les écoles fondées en jeu. Les grades ne confèrent ni noblesse ni chevalerie. Les douze bottes sont définies pour les duels consentis et arbitrés. Les mises et dotations d’Aura sont facultatives et ne modifient jamais le combat.</p>
 <p><a href="/bibliotheque/monde-4">Livre des Lames</a> · <a href="/regles/regles-iii">Livre des Métiers</a> · <a href="/regles/regles-vii">Rencontres grandeur nature</a></p>
 <div className="fencing-schools">{schools.map(s=><article key={s.id} className="record fencing-school">
 {fencingArt[s.id]?<a className="fencing-art" href={fencingArt[s.id].src} aria-label={'Voir la scène en entier · '+s.name}><img src={fencingArt[s.id].thumb||fencingArt[s.id].src} alt={fencingArt[s.id].alt} width={fencingArt[s.id].thumbWidth??fencingArt[s.id].width} height={fencingArt[s.id].thumbHeight??fencingArt[s.id].height} loading="lazy" decoding="async"/></a>:s.planet&&<img src={'/planche/paysage/'+s.planet} alt="Paysage d’origine" loading="lazy"/>}
 <h3>{s.name}</h3><p><strong>{s.virtue}</strong>{s.house?' · '+s.house:''}</p>{s.weapon&&<p><strong>Arme de prédilection :</strong> {s.weapon}<br/>{s.style}</p>}{s.lore&&<p>{s.lore}</p>}
 <p>Votre rang : {gradeLabel(rank(s.id))}</p>
 {advancedBottes.filter(b=>b.school===s.id).map(b=><details key={b.id} className="record"><summary>{b.name} · {b.requiredRank} · {availableBottes.some(x=>x.id===b.id)?'Accessible':'À acquérir'}</summary><p>{b.effect}</p><small>{b.timing} · 1 usage par duel · 0 Aura</small></details>)}
 </article>)}</div>
 </Panel>
 <Panel title="Mon école et ma progression">
 {!skill?<p>Acquérez la compétence Escrime pour déposer un dossier d’école.</p>:pending?<p>Une demande est déjà en cours d’examen.</p>:<>
 {candidates.map(s=>{
 const next=rank(s.id)+1,n=next===1?2:next===2?3:0
 const pieces=realizations.filter(r=>r.school===s.id&&r.state==='attestée'&&!r.used)
 const ready=pieces.length>=n&&(next!==2||pieces.some(r=>r.kind==='transmission'))
 return <details key={s.id} className="record"><summary>{s.name} · Demander le grade {gradeLabel(next)}</summary>
 {next===0?<p>Admission par un maître.</p>:<p>{n} réalisations distinctes attestées, non utilisées{next===2?' dont une transmission de savoir, et deux avis indépendants de maîtres':' et un avis de maître'}.</p>}
 {ready?<Act op="escrime-grade" view="parcours" values={{ecole:s.id}} label="Déposer ma demande">
 <Note name="preuve" label="Présentation de mon parcours" max={1200}/>
 {Array.from({length:n},(_,i)=><Select key={i} name={'piece'+(i+1)} label={'Réalisation '+(i+1)} items={pieces.map(r=>[r.id,r.reference+' · '+r.kind])} required/>)}
 </Act>:<p>Faites d’abord attester les réalisations nécessaires ci-dessous.</p>}
 </details>})}
 {masters.length>0&&<details className="record"><summary>Fonder une nouvelle école</summary><Act op="escrime-fondation" view="parcours" label="Proposer la fondation"><Select name="ecole" label="École de maîtrise" items={masters.map(s=>[s.id,s.name])} required/><label>Nom de l’école<input name="nom" maxLength={80} required/></label><Note name="credo" label="Philosophie" max={500}/><Note name="preuve" label="Justificatif de la fondation" max={1200}/></Act></details>}
 </>}
 {grades.length===0&&<Empty>Aucun dossier d’école.</Empty>}
 {grades.map(g=><details className="record" key={g.id}><summary>{g.new_name||name(g.school)} · {gradeLabel(g.grade)} · {g.state}</summary><p>{g.proof}</p>{g.reason&&<p>Décision : {g.reason}</p>}
 {g.state==='demandé'&&g.grade<3&&<p>{status.get(g.id)?.peerApprovals||0}/{status.get(g.id)?.required} avis de maîtres{status.get(g.id)?.staffAllowed?' · Suppléance de la Régie disponible.':''}</p>}
 {g.state==='demandé'&&<Act op="escrime-retirer-grade" view="parcours" row={g} label="Retirer ma demande"/>}</details>)}
 </Panel>
 <Panel title="Mes réalisations d’école">
 <p>Consignez vos entraînements, représentations, services et transmissions de savoir. Un maître de l’école atteste chaque pièce ; si aucun n’est disponible, la Régie peut le faire. Une pièce ayant servi à un grade reconnu ne peut être réutilisée.</p>
 {skill&&enrolled.length>0&&<details className="record"><summary>Déposer une réalisation</summary><Act op="escrime-realisation" view="parcours" label="Soumettre pour attestation">
 <Select name="ecole" label="École" items={enrolled.map(s=>[s.id,s.name])} required/>
 <Select name="type" label="Nature de la réalisation" items={[['pratique','Pratique / réalisation'],['transmission','Transmission de savoir']]} required/>
 <label>Référence unique de la réalisation<input name="reference" maxLength={200} required/></label>
 <Note name="preuve" label="Description, date, témoin et preuve vérifiable (pour une transmission : savoir transmis et destinataire)" max={1200}/>
 </Act></details>}
 {!realizations.length&&<Empty>Aucune réalisation déposée.</Empty>}
 {realizations.map(r=><details key={r.id} className="record"><summary>{r.reference} · {name(r.school)} · {r.kind} · {r.state}{r.used?' · Utilisée':''}</summary><p>{r.proof}</p>{r.reason&&<p>{r.reason}</p>}{r.state==='demandée'&&<Act op="escrime-retirer-realisation" view="parcours" row={r} label="Retirer cette réalisation"/>}</details>)}
 </Panel>
 {masters.length>0&&<Panel title="Mes responsabilités de maître"><SchoolReviews queue={queue} staff={false} name={name}/></Panel>}
 <Panel title="Mes défis et duels">
 <p>Un duel repose sur le consentement révocable des deux participants, le cadre autorisé par l’organisation et un constat indépendant. Le registre ne remplace jamais la validation de la rencontre. Un résultat attesté règle uniquement les mises et dotations d’Aura consenties ; aucun crédit, titre ou bien n’est transféré. Chaque participant choisit au maximum une botte admissible avant le duel ; une seule annonce, sans cumul ni chaîne de contre-bottes. L’arbitre applique les effets.</p>
 {skill&&contacts.length>0&&<details className="record"><summary>Proposer un défi</summary><Act op="escrime-defi" view="parcours" label="Inviter le personnage"><Select name="destinataire" label="Personnage invité" items={contacts.map(c=>[c.account,c.name+' · '+c.houseName])} required/><label>Objet<input name="titre" maxLength={140} required/></label><Select name="format" label="Format" items={['symbolique','physique']} required/><Select name="botte" label="Ma botte (choix scellé)" items={botteItems} empty="Sans botte"/>{stakesOpen&&<><Select name="mise" label="Mise égale de chaque duelliste" items={amountItems} value="0" empty={null}/><Select name="mecene" label="Mécène tiers invité (facultatif)" items={contacts.map(c=>[c.account,c.name+' · '+c.houseName])} empty="Sans mécène"/><Select name="dotation" label="Dotation sollicitée du mécène" items={amountItems} value="0" empty={null}/><p>Les deux mises sont réservées à l’acceptation du défi ; le mécène choisit librement d’accepter sa dotation. Sans son accord, aucun duel doté n’est autorisé. En cas de nul ou d’annulation, les réserves sont libérées.</p></>}<Note name="conditions" label="Conditions convenues, rencontre et témoins" max={1500}/><Decision name="accord" label="Je consens à proposer ce défi, sans imposer sa réalisation ni de sanction en cas de refus."/></Act></details>}
 {duels.length===0&&<Empty>Aucun défi enregistré.</Empty>}
 {duels.map(d=><details className="record" key={d.id}><summary>{d.title} · {d.state}</summary><p>{d.proposer_name||'Personnage indisponible'} / {d.invited_name||'Personnage indisponible'} · {d.format}</p><p>{d.terms}</p><DuelBottes d={d} person={p.id}/><DuelAura d={d}/>{d.authorization_note&&<p>Cadre attesté : {d.authorization_note}</p>}{d.resolution&&<p>Constat : {d.resolution} · {d.winner===d.proposer?d.proposer_name||'Proposant':d.winner===d.invited?d.invited_name||'Invité':'Nul'}</p>}
 {d.invited===p.id&&d.state==='proposé'&&<><Act op="escrime-repondre" view="parcours" row={d} values={{choix:'accepter'}} label="Accepter le défi"><Select name="botte" label="Ma botte (choix scellé)" items={botteItems} empty="Sans botte"/><Decision name="accord" label="Je consens librement à ce défi, à la mise affichée et à la dotation éventuelle."/></Act><Act op="escrime-repondre" view="parcours" row={d} values={{choix:'refuser'}} label="Refuser sans sanction"/></>}
 {['proposé','accepté','autorisé'].includes(d.state)&&<Act op="escrime-retirer-duel" view="parcours" row={d} label="Retirer mon accord"/>}
 </details>)}
 </Panel>
 <Panel title="Mes dotations de mécène"><p>Vous pouvez doter un duel, notamment une finale de tournoi, sans que les duellistes soient obligés de miser. La dotation vient de votre Aura existante. Elle revient au vainqueur ou est libérée en cas de nul ou d’annulation. Le refus ou le retrait avant l’autorisation annule le défi doté, qui peut être reproposé sans dotation.</p>
 {patronages.length===0&&<Empty>Aucune dotation sollicitée.</Empty>}
 {patronages.map(d=><details key={d.id} className="record"><summary>{d.title} · {d.state}</summary><p>{d.proposer_name||'Personnage indisponible'} / {d.invited_name||'Personnage indisponible'} · {d.format}</p><p>{d.prize} Aura sollicités de votre portefeuille.</p>{d.cancellation_note&&<p>{d.cancellation_note}</p>}
 {d.state==='accepté'&&!d.patron_accepted_at&&<><Act op="escrime-repondre-dotation" view="parcours" row={d} values={{choix:'accepter'}} label="Accepter et réserver ma dotation"><Decision name="accord" label="J’accepte de réserver ma dotation au profit du vainqueur constaté, sans participer à l’arbitrage."/></Act><Act op="escrime-repondre-dotation" view="parcours" row={d} values={{choix:'refuser'}} label="Refuser la dotation"/></>}
 {d.state==='accepté'&&d.patron_accepted_at&&<Act op="escrime-retirer-dotation" view="parcours" row={d} label="Retirer ma dotation et annuler le défi"/>}
 </details>)}</Panel>
 </section>
}
export async function FencingOffice({a}:{a:Actor}){
 const db=pool(),schools=await fencingSchoolList(db)
 const queue=await fencingReviewQueue(db,a,true)
 const name=(id:string)=>schools.find(s=>s.id===id)?.name||id
 const duels=await rows<Duel>(db,"SELECT d.*,p.sheet->>'nom' AS proposer_name,i.sheet->>'nom' AS invited_name,m.sheet->>'nom' AS patron_name FROM fencing_duels_v55 d JOIN people p ON p.id=d.proposer JOIN people i ON i.id=d.invited LEFT JOIN people m ON m.id=d.patron WHERE d.state IN ('proposé','accepté','autorisé') ORDER BY d.created_at")
 return <Panel title="Greffe du Ballet des Lames"><p>Vérifiez les pièces et l’indépendance avant toute reconnaissance. Les bottes sont définies ; leur utilisation est constatée par l’arbitre. Les mises et dotations sont réglées une seule fois après le constat indépendant ; l’annulation libère les réserves.</p>
 <SchoolReviews queue={queue} staff={true} name={name}/>
 <h3>Duels consentis</h3>{duels.length===0&&<Empty>Aucun duel à examiner.</Empty>}
 {duels.map(d=><details className="record" key={d.id}><summary>{d.title} · {d.state}</summary><p>{d.proposer_name} / {d.invited_name} · {d.format}</p><p>{d.terms}</p><DuelBottes d={d} staff/><DuelAura d={d}/>{d.authorization_note&&<p>Cadre : {d.authorization_note}</p>}
 {d.state==='proposé'?<p>En attente du consentement du deuxième duelliste.</p>:d.state==='accepté'&&d.patron&&!d.patron_accepted_at?<p>En attente de l’acceptation du mécène.</p>:d.state==='accepté'?<Act staff op="escrime-autoriser-duel" row={d} label="Attester le cadre déjà autorisé"><Note name="source" label="Référence de validation de la rencontre et arbitre"/><Decision name="verifie" label="J’ai vérifié le consentement et l’autorisation préalable de l’organisation."/></Act>:<Act staff op="escrime-constater-duel" row={d} label="Consigner le résultat attesté"><Select name="resultat" label="Résultat" items={['proposant','invité','nul']} required/><Note name="source" label="Référence du constat indépendant"/>{d.proposer_botte&&<Select name="botte_proposant" label={botteLabel(d.proposer_botte)+' · annoncée par le proposant ?'} items={[['oui','Oui'],['non','Non']]} required/>}{d.invited_botte&&<Select name="botte_invite" label={botteLabel(d.invited_botte)+' · annoncée par l’invité ?'} items={[['oui','Oui'],['non','Non']]} required/>}<Decision name="verifie" label="J’ai vérifié le constat et l’usage unique des bottes, sans cumul ni conflit d’intérêts."/></Act>}
 <Act staff op="escrime-annuler-duel" row={d} label="Annuler et libérer les réserves"><Note name="source" label="Motif de l’annulation"/><Decision name="verifie" label="J’ai vérifié l’annulation et suis indépendant des parties."/></Act></details>)}
 </Panel>
}
