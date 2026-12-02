import { rooms } from '../../lib/court'
import { notFound } from 'next/navigation'
import { apercu } from '../../lib/apercu'
import { Btn, Page, Panel } from '../../ui/shared'
export default function Apercu() {
  if (!apercu()) notFound()
  return (
    <Page
      title="Essayer Outreciel"
      room={rooms.imperial}
      kicker="Les Complaintes d’Outreciel"
      intro="Explorez le jeu avec deux profils fictifs réservés à votre navigateur. Les essais sont effacés au redémarrage du serveur."
    >
      <div className="cols">
        <Panel title="Entrer dans la vie politique">
          <p>Avec votre personnage de Valdrenn, proposez une alliance, invitez un autre personnage à un banquet ou déposez une pétition devant les chambres.</p>
          <form action="/apercu/entrer" method="post">
            <input type="hidden" name="profil" value="terminal" />
            <input type="hidden" name="destination" value="politique" />
            <Btn>Rejoindre le Conseil</Btn>
          </form>
        </Panel>
        <Panel title="Jouer un personnage">
          <p>
            Entrez dans le terminal d’un diplomate de la Maison Valdrenn.
            Retrouvez sa fiche, son patrimoine et les membres de sa Maison.
          </p>
          <form action="/apercu/entrer" method="post">
            <input type="hidden" name="profil" value="terminal" />
            <Btn>Ouvrir mon terminal</Btn>
          </form>
        </Panel>
        <Panel title="Fonder une Maison">
          <p>
            Choisissez votre bannière ducale et votre monde fondateur, puis composez
            les armes de votre Maison et préparez son lignage.
          </p>
          <form action="/apercu/entrer" method="post">
            <input type="hidden" name="profil" value="fondation" />
            <Btn>Fonder ma Maison</Btn>
          </form>
        </Panel>
      </div>
      <nav className="actions" aria-label="Explorer Outreciel">
        <a href="/bibliotheque">Grande Bibliothèque</a>
        <a href="/institutions">Impérium</a>
        <a href="/atlas">Explorer l’Atlas impérial</a>
        <a href="/">Ouvrir le portail public</a>
      </nav>
    </Page>
  )
}
