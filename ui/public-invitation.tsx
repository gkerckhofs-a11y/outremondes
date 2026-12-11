import { extraArt } from '../lib/editorial-art'
import { EditorialImage } from './editorial-art'
import { LinkBtn } from './shared'

export function PublicInvitation({ kind, house, open = false }: {
  kind: 'house' | 'job' | 'world'
  house?: string
  open?: boolean
}) {
  const copy = kind === 'house'
    ? { title:'Vous avez trouvé votre Maison ?', body:open?'Prêtez allégeance et entrez dans l’histoire de l’Imperium.':'Les candidatures de cette Maison sont fermées pour le moment. Vous pouvez néanmoins rejoindre l’aventure et découvrir les autres bannières.', art:extraArt.maisons, label:open?'Rejoindre cette Maison':'Rejoindre l’aventure' }
    : kind === 'job'
      ? { title:'Quel sera votre destin ?', body:'Choisissez votre métier et créez votre personnage.', art:extraArt.destinees, label:'Créer mon personnage' }
      : { title:'L’histoire reste à écrire.', body:'Ne soyez plus seulement lecteur des Complaintes d’Outreciel. Devenez-en l’un des protagonistes.', art:extraArt.appel, label:'Rejoindre l’aventure' }
  const suite = kind==='house' && open && house ? '?suite='+encodeURIComponent('/maisons/'+house) : ''
  return <section className="public-reading-invitation" aria-label={copy.title}>
    <EditorialImage art={copy.art} alt="" />
    <div>
      <h2>{copy.title}</h2>
      <p>{copy.body}</p>
      <div className="actions">
        <LinkBtn href={'/inscription'+suite}>{copy.label}</LinkBtn>
        {kind==='house' && open && <LinkBtn quiet href={'/connexion'+suite}>J’ai déjà un compte</LinkBtn>}
      </div>
    </div>
  </section>
}
