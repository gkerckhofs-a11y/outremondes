'use client'
import {useEffect,useState} from 'react'

/** Ne conserve qu'un repère de lecture, jamais le titre ni le texte confidentiel. */
export function ArchiveReadingResume({storageId,anchors}:{storageId:string;anchors:string[]}){
 const [saved,setSaved]=useState('')
 useEffect(()=>{
  const key='outreciel:lecture:'+storageId
  const allowed=new Set(anchors)
  try{const prior=sessionStorage.getItem(key);if(prior&&allowed.has(prior))setSaved(prior)}catch{}
  const save=(id:string)=>{if(!allowed.has(id))return;setSaved(id);try{sessionStorage.setItem(key,id)}catch{}}
  function remember(){save(location.hash.slice(1))}
  function click(e:MouseEvent){const target=e.target instanceof Element?e.target.closest('a[href^="#sceau-"]'):null;if(target)save(target.getAttribute('href')!.slice(1))}
  remember()
  window.addEventListener('hashchange',remember);document.addEventListener('click',click)
  return()=>{window.removeEventListener('hashchange',remember);document.removeEventListener('click',click)}
 },[storageId,anchors])
 return saved?<p><a className="button secondary" href={'#'+saved}>Reprendre au dernier chapitre consulté</a></p>:null
}
