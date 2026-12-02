# Lot 7 · Le Pass stratégique de Maison

Le pilote permet à une Maison de choisir son mode, à un volontaire de simuler une souscription mensuelle et à l’intendance de publier les droits du cycle. Le tarif de travail est de **9 € par Maison et par mois**. Les recettes réelles du pilote sont de 0 €.

## Parcours à essayer

| Depuis | Action |
| --- | --- |
| Les offres, `/offres` | Comparer Conservation et Expansion et rejoindre gratuitement le jeu. |
| Maison → Conseil → Mode stratégique | Proposer Conservation ou Expansion et voter pendant trois jours. La liste des votants est figée à la convocation. |
| Pass de Maison, `/jeu/pass` | Consulter le vote, le mode de ce cycle et la prochaine ouverture. Après une décision d’Expansion, un volontaire peut accepter le devis d’essai. |
| Mon compte → Mes achats privés | Relire les conditions acceptées, les dates et les avis confirmés, arrêter le renouvellement ou écrire à l’assistance. |
| Mon compte → Administration des offres | Avec le mandat correspondant, ouvrir ou suspendre les simulations, rapprocher une échéance, traiter l’assistance ou préparer une fiche partenaire. |

L’ouverture du cycle vérifie la décision et la couverture de la Maison. Une souscription initiée en cours de cycle indique sa première date de service avant le consentement. Un paiement d’essai n’octroie aucun titre, sceau, bien, grade ou voix. Le mois court de date à date à l’heure de Bruxelles. Par exemple, avec une couverture du 1er janvier au 1er février exclu, les cycles ouverts les 1er, 15 et 29 janvier restent en Expansion jusqu’à leur clôture. Le cycle du 12 février s’ouvre en Conservation en l’absence de renouvellement.

## Exploiter le pilote

Sur une base de campagne **test** migrée, utiliser des comptes de recette vérifiés. Pour attribuer un mandat commercial dédié, lancer `npm run db:commerce -- adresse-fixture finance`. Les autres mandats sont `assistance-achats` et `catalogue-marchand`. Une première attribution crée la configuration du second facteur dans le répertoire privé local de l’exploitant. Les sessions privilégiées utilisent le second facteur. Les mandats de jeu et de commerce sont attribués séparément.

Ouvrir les simulations dans l’administration des offres, puis ouvrir le premier cycle via la régie économique. À partir de l’inscription de la campagne au pilote commercial, le Conseil et la couverture déterminent le mode aux ouvertures suivantes. Les scénarios autonomes des lots précédents gardent leurs propres modes de départ. Suspendre les simulations ferme les sessions de souscription en attente et bloque les nouvelles confirmations. Les périodes acquises et les modes publiés restent consultables. Pour un essai à durée déterminée, attribuer un droit pilote dans l’administration. Il ne crée aucune reconduction.

Le rapprochement se teste par le formulaire Finance ou via `POST /api/commerce/essai`. Les deux entrées utilisent le même traitement transactionnel. L’endpoint attend une clé d’essai d’au moins 32 caractères dans `PASS_TEST_WEBHOOK_SECRET`, un horodatage Unix en secondes dans `x-essai-date` et la signature HMAC-SHA256 hexadécimale de `date + "." + corpsBrut` dans `x-essai-signature`. La fenêtre est de cinq minutes. Le parcours navigateur génère sa propre clé à usage éphémère. Le système rapproche les avis par référence, commande, Maison, montant, devise, rang et échéance. Une séquence manquante est visible en finance et peut être rejouée une fois l’avis précédent reçu.

## Recette et limites

Lancer `npm test`, `npm run build`, puis `npm run test:commerce`. La recette navigateur crée une base PostgreSQL éphémère, utilise de vraies sessions et fait passer le cycle suivant par la régie économique. Seules les échéances de la campagne fictive sont accélérées. La suite générale vérifie aussi la création gratuite d’un personnage. Il s’agit de deux scénarios de recette distincts.

| Cas du cahier | Éléments vérifiés ou à recevoir |
| --- | --- |
| M01–M07, M26–M28, M67–M68 | Les parcours gratuits, la guerre, l’intendance, la vie professionnelle et les rencontres conservent leurs validations des lots précédents. Le lot 7 alimente le même registre du mode. Le paiement ne donne aucun ordre de jeu. |
| M08–M17, M45, M74 | Tests PostgreSQL et navigateur pour le scrutin, le devis, le consentement, les volontaires concurrents et le retour navigateur. L’éligibilité juridique et les conditions réelles restent à établir avant la vente. |
| M18–M25, M29–M30, M32–M33 | Essais d’échéance tardive, mois calendaire, quorum, changement de Conseil, départ du payeur, absence de chevauchement, arrêt, incident, droit pilote et maintien du cycle ouvert. En cas de pause générale, les modalités commerciales réelles restent à décider. |
| M31 | Les droits utilisent l’identifiant stable de la Maison. Le transfert à une nouvelle Maison n’est pas proposé. Une recette dédiée de dissolution reste à réaliser si ce parcours est introduit. |
| M34–M44, M69–M70, M73 | Signature, relecture, incohérences, ordre des avis, remboursement, reprise de sauvegarde et séparation des accès dans le pilote. La recette du prestataire retenu reste à faire. |
| M46–M51, M54–M59 | Publication et retrait d’une fiche dans le catalogue d’essai, lien public direct, vendeur, prix à vérifier et assistance. Aucun vendeur signé, précommande, attribution de commission ou circuit logistique renseigné. Une vente partenaire reste à recevoir avec le vendeur. |
| M52–M53 | Aucune collecte de personnalisation ni export de lignage ou de portrait. Toute prestation personnalisée dépend d’un contrat et d’un parcours de consentement à recevoir. |
| M60–M66 | Billetterie officielle fermée. Les réservations payantes, admissions, remboursements et contrôles de billets restent conditionnels à un événement officiel et à ses règles. L’agenda communautaire du lot 6 reste utilisable. |
| M71–M72 | Le tableau distingue abonnements actifs, échéances confirmées, périodes remboursées et droits pilotes. Les recettes réelles excluent tout l’essai. L’hypothèse du cahier, 50 Maisons × 9 € = 450 € bruts mensuels, ne constitue pas un revenu observé. |
| M75–M76 | Ventes réelles fermées. Le parcours navigateur vérifie la proposition, le vote, le volontariat, la confirmation serveur, l’activation réelle dans le registre du cycle, puis la résiliation. |

[Vue mobile des offres](recette-lot-7/offres-mobile.webp) · [Vote sur le mode de la Maison](recette-lot-7/vote-du-conseil.webp)

Le prix réel, le prestataire, les conditions commerciales et les modalités de facturation et de remboursement restent à valider. La mise en service publique, les fiches de vendeurs réels et une billetterie officielle demandent chacune leur propre réception.

Source de conception · Le Ludificateur, « Outreciel — Lot 7 — Monétisation, Pass stratégique et offres commerciales », cahier V0.1, 30 novembre 2026. [Cahier de référence](https://docs.google.com/document/d/1xjHdImXN3jhdhKb93PVz_CnScBO-Z8kKJs5RIdghO-U/edit)
