// The private Atlas builds native POST forms. All costs, permissions, arrivals
// and credits are recalculated by the existing voyage-civil server action.
export function mountTravelControls(root, travel, chooseWorld, showNetwork) {
  const panel=root.getElementById('travel-panel'), preview=root.getElementById('route-preview')
  const el=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n}
  const link=(href,label)=>{const a=el('a','btn',label);a.href=href;return a}
  const button=(label,fn)=>{const b=el('button','btn',label);b.type='button';b.onclick=fn;return b}
  const money=n=>n+' C'
  const duration=n=>n>=60?Math.floor(n/60)+' h '+(n%60?n%60+' min':''):n+' min'
  const date=v=>v?new Date(v).toLocaleString('fr-BE',{timeZone:'Europe/Brussels',dateStyle:'short',timeStyle:'short'}):''
  const mapUrl=(world,quote)=>'/jeu/voyages?'+new URLSearchParams({vue:'atlas',...(world?{monde:world}:{}),...(quote?{billet:quote}:{})})
  const form=(operation,values,back,children,label,filled=true)=>{
    const f=el('form','travel-form')
    f.method='post';f.action='/action/voyage-civil'
    for(const [name,value] of Object.entries({operation,cycle:travel.cycle,retour:back,...values})){
      const input=document.createElement('input');input.type='hidden';input.name=name;input.value=String(value);f.append(input)
    }
    for(const child of children||[]) f.append(child)
    const b=el('button','btn'+(filled?' filled':''),label);b.type='submit';f.append(b)
    // Browser-level duplicate click guard only. Server idempotency is authoritative.
    f.addEventListener('submit',()=>{b.disabled=true})
    return f
  }
  const routeText=r=>r.kind==='local'?'Liaison locale · '+r.systems[0].name:'Portes du Ciel · '+r.systems.map(s=>s.name).join(' → ')
  const dialog=el('dialog','travel-dialog')
  dialog.setAttribute('aria-label','Mes billets et voyages')
  const dialogTitle=el('div','row')
  dialogTitle.append(el('h2','','Mes billets'),button('Fermer',()=>dialog.close()))
  const content=el('div','travel-tickets')
  dialog.append(dialogTitle,content);root.append(dialog)
  const ticket=(j,active=false)=>{
    const card=el('article','travel-ticket')
    const state=j.state==='devis'?(j.canConfirm?'Devis à confirmer':'Devis indisponible'):j.state==='arrivé'?'Arrivée enregistrée':j.state==='annulé'?'Annulé':'En voyage'
    card.append(el('h3','',j.originName+' → '+j.destinationName),el('p','travel-meta',state+' · '+money(j.fare)+' · '+duration(j.minutes)),el('p','',j.routeLabels.join(' → ')),el('p','','Paiement · '+j.payer))
    if(j.state==='devis'&&j.canConfirm){
      card.append(el('p','','Devis valable jusqu’au '+date(j.quoteExpiresAt)+'. Les crédits sont réservés au départ et réglés à l’arrivée.'))
      const fields=[]
      if(travel.corsairs&&j.route.length>1){
        const label=el('label','travel-consent');const c=document.createElement('input');c.type=travel.sales?'hidden':'checkbox';c.name='corsaires';c.value=travel.sales?'chambre':'oui'
        label.append(c,document.createTextNode(travel.sales?'Risque de capture · Nom et Maison révélés aux enchères (24 h, prolongation maximale de 30 min). Garde possible pendant 72 h supplémentaires. Seules les missives et votre rachat restent accessibles.':' Accepter une éventuelle scène corsaire facultative (48 h maximum, retrait possible).'))
        if(travel.sales){
          const box=el('label','','Protection · Hors contrats corsaires')
          const select=document.createElement('select')
          select.name='protection'
          j.protections.forEach((name,i)=>select.add(new Option(name,String(i),i===1,i===1)))
          box.append(select)
          fields.push(box)
        }
        fields.push(label,link('/jeu/corsaires','Conditions des scènes corsaires'))
      }
      card.append(form('confirmer',{id:j.id},mapUrl(undefined)+'&animation=1',fields,'Confirmer et partir'))
    }
    if(j.state==='en cours'){
      card.append(el('p','','Arrivée prévue · '+date(j.arriveAt)))
      if(j.readyToArrive)card.append(el('p','','L’arrivée doit être confirmée par le registre. Consultez les éventuels incidents.'))
      card.append(form('actualiser',{id:j.id},mapUrl(),[],'Actualiser le suivi',false))
    }
    if(j.canCancel){
      const f=form('annuler',{id:j.id},mapUrl(j.destination),[],j.state==='devis'?'Annuler le devis':'Annuler le voyage',false)
      if(active)card.append(el('p','','L’annulation avant l’arrivée restitue la réserve, sous réserve d’un incident en cours.'))
      card.append(f)
    }
    if(j.settledAt)card.append(el('p','travel-meta','Enregistré le '+date(j.settledAt)))
    return card
  }
  const openTickets=(id)=>{
    content.replaceChildren()
    const quotes=travel.quotes.filter(q=>q.canCancel||q.canConfirm).sort((a,b)=>Number(b.id===id)-Number(a.id===id))
    if(travel.current)content.append(ticket(travel.current,true))
    if(quotes.length){content.append(el('h3','','Devis'));for(const q of quotes)content.append(ticket(q))}
    const archived=[...travel.history,...travel.quotes.filter(q=>!q.canCancel&&!q.canConfirm)]
    if(archived.length){
      const history=el('details');history.append(el('summary','','Historique ('+archived.length+')'))
      for(const q of archived)history.append(ticket(q))
      content.append(history)
    }
    if(!content.children.length)content.append(el('p','','Aucun voyage enregistré.'))
    dialog.showModal()
  }
  const caption=el('div','travel-caption')
  caption.append(el('strong','',travel.current?'Voyage en cours':travel.origin?'Ma position':'Premier monde'))
  const status=el('p','departure',travel.current?travel.current.originName+' → '+travel.current.destinationName:travel.origin?travel.origin.name+' · '+travel.origin.system:'Choisissez le monde où commence votre histoire.')
  caption.append(status)
  if(travel.current)caption.append(el('p','travel-meta','Arrivée prévue · '+date(travel.current.arriveAt)))
  else if(travel.expeditionActive)caption.append(el('p','','Terminez votre expédition avant de voyager.'))
  else if(!travel.enabled)caption.append(el('p','',travel.cycle===0?'Aucun cycle économique ouvert. Les réservations sont fermées.':'Les réservations sont fermées pour ce cycle.'))
  else if(!travel.canBook)caption.append(el('p','','Aucun départ disponible depuis votre position actuelle.'))
  const actions=el('div','travel-actions')
  if(travel.origin&&!travel.current)actions.append(button('Voir ma position',()=>chooseWorld(travel.origin.id)))
  if(travel.current){actions.append(button('Suivre l’itinéraire',showNetwork),button('Voir la destination',()=>chooseWorld(travel.current.destination)))}
  const listLink=link('/jeu/voyages?vue=liste','Voyager sans la carte')
  actions.append(listLink,button('Mes billets',()=>openTickets()),link('/jeu/voyages?vue=passeurs','Bureau des Passeurs'))
  if(travel.corsairs||travel.corsairHistory)actions.append(link('/jeu/corsaires','Incidents'))
  panel.hidden=false;panel.append(caption,el('span','legend','Monde non desservi'),actions)
  const choices=new Map(travel.worlds.map(w=>[w.id,w.routes]))
  function showPassage(world){
    listLink.href='/jeu/voyages?vue=liste'+(world?'&monde='+encodeURIComponent(world.id):'')
    preview.replaceChildren();preview.hidden=!world
    if(!world)return
    if(travel.current){
      if(world.id===travel.current.destination)preview.append(el('strong','','Destination du voyage'),el('p','','L’arrivée sera enregistrée par le registre des Passeurs.'))
      else preview.append(el('p','','Vous êtes en voyage. Aucun nouveau départ n’est possible.'))
      return
    }
    if(travel.origin?.id===world.id){
      preview.append(el('strong','','Vous êtes ici'))
      if(travel.canSurvey)preview.append(link('/jeu/exploration','Explorer ce monde'))
      return
    }
    if(!choices.has(world.id)){
      preview.append(el('strong','','Monde non desservi'),el('p','','Aucun passage homologué par les Passeurs.'));return
    }
    if(!travel.canBook){preview.append(el('p','','Les réservations sont indisponibles pour le moment.'));return}
    if(!travel.origin){
      preview.append(el('strong','','Premier monde · '+world.name),el('p','','Ce choix est définitif. Les prochains déplacements nécessiteront un voyage.'))
      preview.append(form('se-localiser',{monde:world.id},mapUrl(world.id),[],'Établir ma position'))
      return
    }
    const routes=choices.get(world.id)||[]
    if(!routes.length){preview.append(el('strong','','Monde non desservi'),el('p','','Aucune liaison civile accessible.'));return}
    preview.append(el('strong','',travel.origin.name+' → '+world.name))
    for(const route of routes){
      const entry=el('div','travel-route');entry.append(el('p','',routeText(route)),el('b','',money(route.fare)+' · '+duration(route.minutes)))
      const eligible=travel.finance.filter(p=>Number(p.available)>=route.fare)
      if(!eligible.length){entry.append(el('p','','Aucun compte habilité ne couvre ce tarif.'));preview.append(entry);continue}
      const label=el('label','travel-account','Compte de paiement')
      const select=document.createElement('select');select.name='compte';select.required=true
      for(const p of eligible){const option=el('option','',p.name+' · '+p.available+' C');option.value=p.id;select.append(option)}
      label.append(select)
      const id=crypto.randomUUID()
      const request=form('préparer',{id,destination:world.id,itineraire:route.systems.map(s=>s.id).join(',')},mapUrl(world.id,id),[label],'Préparer le devis')
      entry.append(request);preview.append(entry)
    }
    preview.append(el('p','travel-meta','Préparer un devis est gratuit. Le départ exige votre confirmation.'))
  }
  let timer=0,progress=0
  if(travel.current){
    const j=travel.current
    const clock=el('p','travel-clock');clock.setAttribute('role','timer')
    const meter=el('progress','travel-progress');meter.max=100;meter.setAttribute('aria-label','Progression temporelle du voyage')
    const updateForm=form('actualiser',{id:j.id},mapUrl(),[],'Actualiser le suivi',false)
    const start=performance.now(),from=Date.parse(j.departedAt),until=Date.parse(j.arriveAt)
    let triggered=false
    const tick=()=>{
      const now=travel.serverNow+performance.now()-start
      progress=Math.min(1,Math.max(0,(now-from)/Math.max(1,until-from)))
      meter.value=progress*100
      const seconds=Math.max(0,Math.ceil((until-now)/1000))
      clock.textContent=seconds?'Temps restant estimé · '+Math.floor(seconds/60)+' min '+String(seconds%60).padStart(2,'0')+' s':'Heure d’arrivée atteinte · vérification du registre'
      if(!seconds){
        window.clearInterval(timer)
        if(!j.readyToArrive&&!triggered){triggered=true;updateForm.requestSubmit()}
      }
    }
    caption.append(clock,meter);actions.append(updateForm)
    timer=window.setInterval(tick,1000);tick()
  }
  const query=new URLSearchParams(location.search)
  if(travel.current&&query.has('animation')){
    // A non-blocking illustration of the confirmed departure. The timer and
    // authoritative arrival never depend on this animation.
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&!navigator.connection?.saveData){
      const cinema=el('div','travel-cinema')
      cinema.setAttribute('role','status')
      const portal=el('div','travel-portal');portal.setAttribute('aria-hidden','true')
      const title=el('strong','',travel.current.route.length>1?'Franchissement des Portes du Ciel':'Départ orbital')
      const destination=el('p','',travel.current.originName+' → '+travel.current.destinationName)
      const close=button('Passer l’animation',()=>cinema.remove())
      cinema.append(portal,title,destination,close);root.append(cinema)
      cinema.addEventListener('animationend',e=>{if(e.target===cinema)cinema.remove()})
    }
    const clean=new URL(location.href);clean.searchParams.delete('animation');history.replaceState(null,'',clean)
  }
  const q=query.get('billet')
  if(q&&travel.quotes.some(j=>j.id===q&&j.canConfirm))openTickets(q)
  return {showPassage,progress:()=>progress,dispose:()=>window.clearInterval(timer)}
}
