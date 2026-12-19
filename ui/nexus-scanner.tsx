'use client'
import {samePortalOrigin} from '../lib/portal-origin'
import {useEffect,useRef,useState,type ChangeEvent,type FormEvent} from 'react'
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
function destination(raw:string){
  const value=raw.trim()
  if(uuid.test(value))return '/personnage?onglet=nexus&cible='+encodeURIComponent(value)
  try {
    const u=new URL(value,location.origin)
    const token=u.searchParams.get('cible')||''
    if(u.pathname==='/personnage'&&uuid.test(token)&&samePortalOrigin(location.origin,u.origin))return '/personnage?onglet=nexus&cible='+encodeURIComponent(token)
    if(u.origin!==location.origin)return null
    if(u.pathname==='/jeu/comptoirs-affaires'&&u.searchParams.get('vue')==='depots'&&uuid.test(u.searchParams.get('depot')||''))return '/jeu/comptoirs-affaires?vue=depots&depot='+u.searchParams.get('depot')
    if(u.pathname==='/jeu/comptoirs-imperium'&&/^(?:[1-9]|[1-4][0-9]|50)$/.test(u.searchParams.get('numero')||''))return '/jeu/comptoirs-imperium?numero='+u.searchParams.get('numero')
    if(u.pathname==='/jeu/possessions'&&u.searchParams.get('vue')==='echanges'&&uuid.test(u.searchParams.get('offre')||''))return '/jeu/possessions?vue=echanges&offre='+u.searchParams.get('offre')
    if(/^\/possessions\/q\/[A-Za-z0-9_-]{43}$/.test(u.pathname))return u.pathname
    if(u.pathname==='/jeu/rencontres'){
      const c=u.searchParams.get('code')||'',s=u.searchParams.get('sceau')||''
      if(/^[a-f0-9]{10}$/i.test(c))return '/jeu/rencontres?code='+c.toUpperCase()
      if(/^[A-Za-z0-9_-]{32}$/.test(s))return '/jeu/rencontres?sceau='+s
    }
  }catch{}
  return null
}
export function NexusScanner(){
  const [message,setMessage]=useState(''),[running,setRunning]=useState(false),[manual,setManual]=useState('')
  const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),frame=useRef(0),cancelled=useRef(false)
  const stop=()=>{cancelled.current=true;cancelAnimationFrame(frame.current);stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;setRunning(false)}
  useEffect(()=>()=>{cancelled.current=true;cancelAnimationFrame(frame.current);stream.current?.getTracks().forEach(t=>t.stop())},[])
  function open(raw:string){
    if(/^OC-[A-F0-9]{24}$/i.test(raw.trim())){
      stop()
      const form=document.createElement('form')
      form.method='post';form.action='/action/destinees'
      for(const [name,value] of Object.entries({operation:'lire',code:raw.trim(),retour:'/personnage?onglet=nexus#indices'})){
        const field=document.createElement('input')
        field.type='hidden';field.name=name;field.value=value;form.append(field)
      }
      document.body.append(form);form.submit();return true
    }
    const path=destination(raw)
    if(!path){setMessage('Ce code n’est pas reconnu par Outreciel.');return false}
    stop();location.assign(path);return true
  }
  async function photo(e:ChangeEvent<HTMLInputElement>){
    const file=e.target.files?.[0];if(!file)return
    let img:ImageBitmap|undefined
    try{
      img=await createImageBitmap(file)
      const scale=Math.min(1,1800/Math.max(img.width,img.height)),canvas=document.createElement('canvas')
      canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale))
      const context=canvas.getContext('2d',{willReadFrequently:true});if(!context)throw Error()
      context.drawImage(img,0,0,canvas.width,canvas.height)
      const pixels=context.getImageData(0,0,canvas.width,canvas.height),decode=(await import('jsqr')).default
      const found=decode(pixels.data,pixels.width,pixels.height)
      if(!found)throw Error()
      open(found.data)
    }catch{setMessage('Lecture impossible. Utilisez le code imprimé ou reprenez la photo.')}
    finally{img?.close();e.target.value=''}
  }
  async function start(){
    if(running)return
    setMessage('');setRunning(true);cancelled.current=false
    try{
      const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false})
      if(cancelled.current){media.getTracks().forEach(t=>t.stop());return}
      stream.current=media
      const element=video.current;if(!element)throw Error()
      element.srcObject=media;await element.play()
      const canvas=document.createElement('canvas'),context=canvas.getContext('2d',{willReadFrequently:true}),decode=(await import('jsqr')).default
      if(!context)throw Error()
      let last=0
      const scan=(t:number)=>{
        if(cancelled.current)return
        if(t-last>180&&element.readyState>=2&&element.videoWidth){
          last=t;const scale=Math.min(1,900/element.videoWidth)
          canvas.width=Math.max(1,Math.round(element.videoWidth*scale));canvas.height=Math.max(1,Math.round(element.videoHeight*scale))
          context.drawImage(element,0,0,canvas.width,canvas.height)
          const px=context.getImageData(0,0,canvas.width,canvas.height),result=decode(px.data,px.width,px.height)
          if(result&&open(result.data))return
        }
        frame.current=requestAnimationFrame(scan)
      }
      frame.current=requestAnimationFrame(scan)
    }catch{stop();setMessage('Caméra indisponible. Prenez une photo ou saisissez le code.')}
  }
  function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();open(manual)}
  return <section className="nexus-scanner">
    <div className="actions"><button type="button" className="button" onClick={running?stop:start}>{running?'Arrêter la caméra':'Scanner un QR code'}</button></div>
    <video ref={video} hidden={!running} muted playsInline aria-label="Caméra de lecture QR"/>
    <details className="record"><summary>Photo ou code manuel</summary>
      <label>Photographier le QR code<input type="file" accept="image/*" capture="environment" onChange={photo}/></label>
      <form className="form" onSubmit={submit}><label>Code du personnage, indice ou lien Outreciel<input value={manual} onChange={e=>setManual(e.target.value)} required autoComplete="off" spellCheck={false}/></label><button className="button">Lire</button></form>
    </details>
    <p role="status">{message}</p>
  </section>
}
