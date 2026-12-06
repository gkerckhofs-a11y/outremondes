import { notFound } from 'next/navigation'
import { pool } from '../lib/db'
import { economyTest } from '../lib/economy-ledger'
import { Page,Panel } from './shared'

export async function PilotGuide() {
  if(!await economyTest(pool()))notFound()
  return <Page title="Jouer un cycle du pilote" kicker="Campagne d’essai">
    <Panel title="Avant le gel">
      <p>Votre Conseil prépare son budget. Le titulaire ou l’Argentier mandaté peut répartir des crédits entre les bourses. Votre inventaire et le trésor de la Maison ont chacun leur registre.</p>
      <p>Une Maison suzeraine peut appliquer le forfait prévu par un hommage accepté. La perception se fait à l’ouverture, sur les recettes des fiefs productifs que son vassal direct détient et contrôle. Le Conseil féodal et le Bureau de l’Argentier affichent la prévision par fief et le montant que conserve le vassal. Les sommes reçues des propres vassaux du payeur sont exclues de l’assiette.</p>
      <nav className="subnav"><a href="/jeu/intendance">Intendance</a><a href="/jeu/fiscalite">Conseil féodal et reçus</a><a href="/jeu/possessions">Mes possessions</a></nav>
    </Panel>
    <Panel title="Donner un ordre">
      <p>Dans la Table de guerre, choisissez un système puis une planète. Si le Conseil vous a confié le commandement, ouvrez « Préparer et sceller un ordre ». Vous pouvez remplacer cet ordre jusqu’au gel. Votre adversaire voit le pion et son étendard. Votre commandement connaît le nombre de cohortes.</p>
      <p>Une légion rassemble jusqu’à trois cohortes. Une flottille rassemble jusqu’à trois escadres et sa force est publique. Pour un débarquement, les commandants de la légion et de la flottille désignent la même destination. Une escadre transporte une cohorte. Les Passeurs enregistrent le passage avant le gel.</p>
      <p>Pour détacher ou regrouper des unités, choisissez Réorganiser. Un groupe déjà en station doit accepter l’arrivée avec son propre ordre. Un siège neutralise le bastion pour le cycle suivant. L’occupation militaire et le titre du fief restent enregistrés séparément.</p>
      <p>Un prêt ou un don entre Maisons demande deux signatures. Pour une garnison prêtée, le prêteur assume l’entretien et les pertes. Le bénéficiaire donne ses ordres dans le registre du traité pendant sa durée.</p>
      <p>Un convoi de matières coûte 1 C dans le système ou 3 C pour une Porte directe. Pour traverser, les Passeurs réservent une unité de leur Nacre au départ. L’expéditeur peut rappeler une cargaison qui attend encore son passage.</p>
      <nav className="subnav"><a href="/jeu/table-de-guerre">Table de guerre</a><a href="/jeu/armees">Conseil de guerre</a><a href="/jeu/flottilles">Flottilles</a><a href="/jeu/alliances-militaires">Signer un traité</a></nav>
    </Panel>
    <Panel title="Après la publication">
      <p>Dans « Archives de campagne », choisissez le cycle publié, puis « Relire le cycle ». Suivez une formation à travers les étapes Départ, Engagement et Bilan. Sélectionnez le fief pour voir à qui il appartient et qui le contrôle. La projection publique convient à une salle de jeu. Le Conseil conserve les comptes rendus privés.</p>
      <nav className="subnav"><a href="/decouvrir/campagne-de-ronce">Exercice de Ronce</a><a href="/jeu/table-de-guerre?vue=projection">Projection publique</a><a href="/jeu/chroniques-militaires">Livre des Gloires et renseignement</a></nav>
    </Panel>
    <Panel title="Entre deux assemblées">
      <p>Un voyageur peut explorer les sites accessibles et rapporter des composants. À l’atelier, le personnage qui connaît le plan engage ses composants et ses points d’activité. Il peut vérifier les ressources réservées, annuler sa commande ou retirer l’objet terminé.</p>
      <p>Les recettes alchimiques demandent une formation de médecin et la spécialisation correspondante. Dans une scène de santé, le joueur accepte la scène, choisit son médecin, puis décide séparément du soin. Il peut se retirer depuis sa fiche.</p>
      <p>Lorsqu’une compagnie corsaire est active sur un trajet, le voyageur voit les conditions avant de choisir de participer. Son accord vaut pour ce départ. Une contribution de rançon incomplète revient aux payeurs à l’expiration.</p>
      <nav className="subnav"><a href="/jeu/voyages">Voyages</a><a href="/jeu/exploration">Exploration</a><a href="/jeu/ateliers">Atelier et grimoire</a><a href="/jeu/sante">Scènes de santé</a><a href="/jeu/corsaires">Compagnies corsaires</a></nav>
    </Panel></Page>
}
