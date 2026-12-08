'use client'
import { useEffect, useState } from 'react'
import type { Action, Order } from '../lib/war-resolver'

type Place = { id: string; name: string; holder: string; controller: string; fort?:boolean }
const labels: Record<Action, string> = { tenir: 'Tenir', défendre: 'Défendre', marcher: 'Marcher', attaquer: 'Attaquer', soutenir: 'Soutenir', assiéger:'Assiéger le bastion', réorganiser:'Réorganiser les cohortes' }
export function OrderForm({ cycle, army, house, mode, origin, sites, initial, depot, revision, priority, back = '/jeu/armees', v2=false, units=[],loan=false,mapTarget,onTargets,draft }: {
  cycle: number; army: string; house: string; mode: string; origin: string; sites: Place[]; initial: Order; depot: string; revision: number; priority: number; back?:string; v2?:boolean; units?:string[];loan?:boolean; draft?:boolean; mapTarget?:string;onTargets?:(ids:string[])=>void
}) {
  const [action, setAction] = useState<Action>(initial.action), [target, setTarget] = useState(initial.target || '')
  const [r1, setR1] = useState(initial.retreats?.[0] || ''), [r2, setR2] = useState(initial.retreats?.[1] || '')
  const [picked,setPicked]=useState<string[]>(initial.detach??[])
  const siege=action==='assiéger',reorganize=action==='réorganiser'
  const support = action === 'soutenir', attack = action === 'attaquer', needsTarget = siege || reorganize || support || attack || action === 'marcher'
  const targets = sites.filter(s => siege ? s.id!==origin && s.fort && s.controller!==house && (mode==='Expansion'||s.holder===house) : reorganize ? s.id!==origin && s.holder===house && s.controller===house : support || (s.id !== origin && (attack ? s.controller !== house && (mode === 'Expansion' || s.holder === house) : s.controller === house)))
  const friends = sites.filter(s => s.id !== origin && s.controller === house)
  const depots = sites.filter(s => s.controller === house && (s.holder === house || !s.holder && s.id === origin))
  const options = (xs: Place[]) => xs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)
  useEffect(()=>{if(mapTarget)setTarget(mapTarget)},[mapTarget])
  const occupation = attack && Boolean(target) && sites.find(s => s.id === target)?.holder !== house
  return <form className="form" action="/action/guerre" method="post">
    {Object.entries({ retour: back, cycle, groupe: army, version: revision }).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
    <label>Ordre du groupe<select name="ordre" value={action} onChange={e => { setAction(e.target.value as Action); setTarget(''); onTargets?.([]) }}>
      {Object.entries(labels).filter(([a])=>(v2||!['assiéger','réorganiser'].includes(a))&&(!loan||['tenir','défendre','soutenir'].includes(a))).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
    {needsTarget && onTargets && targets.length>0 && <button type="button" onClick={()=>onTargets(targets.map(s=>s.id))}>Choisir sur la carte</button>}
    {needsTarget && <label>Fief visé<select name="cible" required value={target} onChange={e => setTarget(e.target.value)}>
      <option value="">Choisir un fief</option>{options(targets)}</select></label>}
    {reorganize && <fieldset><legend>Cohortes à détacher ou à accueillir</legend>
      <input type="hidden" name="detacher" value={picked.join(',')}/>{units.map((id,i)=><label key={id}><input type="checkbox" checked={picked.includes(id)} onChange={e=>setPicked(e.target.checked?[...picked,id]:picked.filter(k=>k!==id))}/> Cohorte {i+1}</label>)}
      <small>Laissez toutes les cases vides pour accepter les cohortes d’une légion qui vous désigne. Sur un fief vacant, une cohorte au moins doit rester au départ.</small></fieldset>}
    {support && <><label>Référence du groupe soutenu<input name="principal" required maxLength={200} defaultValue={initial.principal}
      placeholder="Référence communiquée par son officier" /></label>
      <label>Opération soutenue<select name="operation_principale" defaultValue={initial.side || 'défense'}><option value="défense">Défense du fief</option><option value="attaque">Attaque de ce fief</option></select></label></>}
    <label>Dépôt de vivres<select name="depot" defaultValue={depots.some(s => s.id === depot) ? depot : depots[0]?.id || ''}>
      {!depots.length && <option value="">Aucun dépôt accessible</option>}{options(depots)}</select></label>
    {friends.length > 0 && <fieldset><legend>Repli en cas de défaite</legend>
      <label>Premier choix<select name="repli1" value={r1} onChange={e => { setR1(e.target.value); if (!e.target.value || e.target.value === r2) setR2('') }}>
        <option value="">Aucun repli prévu</option>{options(friends)}</select></label>
      {r1 && <label>Second choix<select name="repli2" value={r2} onChange={e => setR2(e.target.value)}>
        <option value="">Aucun second choix</option>{options(friends.filter(s => s.id !== r1))}</select></label>}</fieldset>}
    <details className="record"><summary>Priorité et soutiens souhaités</summary>
      <label>Priorité budgétaire (1 en premier)<input type="number" min="1" max="999" name="priorite" defaultValue={priority} /></label>
      <label>Groupes de soutien par ordre de préférence<input name="classement" defaultValue={initial.ranking?.join(', ')} maxLength={2000}
        placeholder="Références séparées par une virgule" /></label></details>
    <div className="notice" role="status"><strong>{labels[action]}</strong>
      {action === 'tenir' && <p>La garnison garde sa position.</p>}
      {action === 'défendre' && <p>Une garnison entretenue ajoute un point à la défense du fief.</p>}
      {attack && <p>1 crédit de mobilisation pour un assaut valide.{occupation && ' 1 crédit supplémentaire réservé pour une occupation effective.'}</p>}
      {support && <p>1 crédit de mobilisation pour un soutien valide. Le groupe reste sur place.</p>}
      {siege && <p>2 crédits et 1 alliage pour neutraliser un bastion. Le siège occupe le cycle et le défenseur conserve son titre.</p>}
      {reorganize && <p>Un mouvement exécuté coûte 1 crédit. Les deux légions restent sous le même commandement de Maison.</p>}
      {action === 'marcher' && <p>1 crédit si la marche a lieu. Une place déjà occupée ou disputée suspend le déplacement.</p>}
      {r1 && <p>1 crédit réservé pour les deux choix de repli, débité si le groupe se replie.</p>}
      <small>L’entretien passe avant les ordres. La résolution prend en compte les ordres adverses au gel.</small></div>
    {draft && <p className="notice">Brouillon personnel enregistré.</p>}
    <button className="button" type="submit" name="operation" value="brouillon">Enregistrer le brouillon</button>
    <button className="button" type="submit" name="operation" value="ordre">{revision ? 'Remplacer l’ordre scellé' : 'Sceller mon ordre'}</button>
  </form>
}
