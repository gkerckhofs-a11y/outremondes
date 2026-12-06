import { notFound } from 'next/navigation'
import { allowed, pool, type Actor } from '../lib/db'
import { warTable } from '../lib/war-table'
import { Page } from './shared'
import { WarTable } from './war-table'
export async function WarAtlas({a,staff=false,presentation=false}:{a:Actor;staff?:boolean;presentation?:boolean}) {
  if(staff && !await allowed(pool(),a,'régie')) notFound()
  const data=await warTable(pool(),a,staff,presentation)
  return <Page title="Table de guerre" kicker={staff?'Atlas du greffe':presentation?'Projection publique':'Atlas impérial'}>
    <nav className="subnav"><a href="/jeu/guide-pilote-v3">Guide du pilote</a><a href="/jeu/chroniques-militaires">Livre des Gloires et renseignement</a><a href="/jeu/armees">Conseil de guerre</a><a href="/jeu/table-de-guerre?vue=projection">Projection publique</a><a href="/atlas/reseau">Portes du Ciel</a></nav>
    <WarTable {...data}/></Page>
}
