import {expect,type Page} from '@playwright/test'
import {officeDestination} from '../lib/office-navigation'

function luminance(color:string){
  const [r,g,b]=color.match(/[\d.]+/g)!.map(v=>{
    const c=Number(v)/255
    return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4
  })
  return .2126*r+.7152*g+.0722*b
}

// Mesurer les couleurs réellement appliquées, y compris les arrêts du dégradé du bandeau.
export async function inspectOffice(page:Page){
  const palette=await page.locator('#bureau-metier *, .office-section *').evaluateAll(nodes=>{
    const samples=new Set<string>()
    for(const node of nodes){
      if(!node.getClientRects().length||!Array.from(node.childNodes).some(n=>n.nodeType===3&&n.textContent?.trim()))continue
      const color=getComputedStyle(node).color
      for(let el:Element|null=node;el;el=el.parentElement){
        const {backgroundColor,backgroundImage}=getComputedStyle(el)
        const stops=backgroundImage.match(/rgb\([^)]+\)/g)
        if(stops||backgroundColor.startsWith('rgb(')){
          for(const bg of stops??[backgroundColor])samples.add(color+'|'+bg)
          break
        }
      }
    }
    return [...samples]
  })
  expect(palette.length).toBeGreaterThan(5)
  let min=Infinity
  for(const sample of palette){
    const [a,b]=sample.split('|').map(luminance)
    const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05)
    expect(ratio,sample).toBeGreaterThanOrEqual(4.5)
    min=Math.min(min,ratio)
  }
  const small=await page.locator('#bureau-metier :is(a,summary),.office-section :is(a,summary)').evaluateAll(nodes=>
    nodes.filter(el=>el.getClientRects().length&&el.getBoundingClientRect().height<44).map(el=>el.textContent))
  expect(small).toEqual([])
  const image=await page.locator('.office-art img').evaluate(img=>{
    const r=img.getBoundingClientRect()
    const {naturalHeight,naturalWidth}=img as HTMLImageElement
    return {width:r.width,height:r.height,ratio:r.width*naturalHeight/(r.height*naturalWidth)}
  })
  expect(image.width).toBeGreaterThan(0)
  expect(image.height).toBeGreaterThan(0)
  expect(Math.abs(image.ratio-1)).toBeLessThan(.02)
  return min
}

export async function checkOfficeLinks(page:Page,base:string,mandated:boolean){
  const actions=await page.locator('.office-start,.office-links a,.career-action a,.office-services a').evaluateAll(links=>links.map(a=>a.getAttribute('href')!))
  const unique=new Set(actions.map(officeDestination))
  expect(unique.size,actions.join(' ')).toBe(actions.length)
  for(const path of ['/jeu/convois','/jeu/ma-maison?onglet=intendance'])expect(unique.has(path),path).toBe(mandated)
  const hrefs=await page.locator('#bureau-metier a, .office-section a').evaluateAll(links=>[...new Set(links.map(a=>a.getAttribute('href')!))])
  for(let i=0;i<hrefs.length;i+=4)await Promise.all(hrefs.slice(i,i+4).map(async href=>{
    if(href.startsWith('#')){await expect(page.locator(href)).toHaveCount(1);return}
    const url=new URL(href,base)
    expect(url.origin).toBe(base)
    const response=await page.request.get(url.href,{maxRedirects:0})
    try{
      expect(response.status(),href).toBe(200)
      if(url.hash)expect(await response.text(),href).toContain('id="'+url.hash.slice(1)+'"')
    }finally{await response.dispose()}
  }))
  return hrefs.length
}
