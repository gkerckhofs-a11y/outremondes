import { notFound } from 'next/navigation'
import { apercu } from '../../lib/apercu'
import { Btn, Page, Panel } from '../../ui/shared'
export default function Apercu() {
  if (!apercu()) notFound()
  return (
    <Page
      title="Essayer le lot 1"
      kicker="Les Complaintes d’Outreciel"
      intro="Explorez le jeu avec deux profils fictifs réservés à votre navigateur. Les essais sont effacés au redémarrage du serveur."
    >
      <div className="cols">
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
            Commencez avec un personnage libre. Choisissez un suzerain, composez
            vos armes et préparez votre dossier de fondation.
          </p>
          <form action="/apercu/entrer" method="post">
            <input type="hidden" name="profil" value="fondation" />
            <Btn>Fonder ma Maison</Btn>
          </form>
        </Panel>
      </div>
      <p>
        <a href="/">Explorer le portail public</a>
      </p>
    </Page>
  )
}
