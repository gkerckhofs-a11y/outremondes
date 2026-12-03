# Outreciel · voyages civils et exploration du pilote

Le lot C prolonge le socle économique et le registre des possessions. Le personnage voyage entre les mondes déjà connus, peut reprendre l’exploration d’un site et retrouve sa récolte dans l’inventaire. [Cahier des charges, §§8 et 13](economie-individuelle-v11/cahier-des-charges.md) · [Lot B dans le pilote](https://github.com/gkerckhofs-a11y/outremondes/commit/812bb99af76302c61c8d7130eca3d5694f4ff0e2)

## Code réutilisé et choix du pilote

| Parcours | Service existant | Choix du lot C |
| --- | --- | --- |
| Destination et itinéraire | Identifiants de mondes, visibilité de l’Atlas et réseau des Portes | Choix du premier point de présence une fois. Le devis indique le chemin, le coût et la durée. La prospection d’un site protégé conserve sa propre autorisation. |
| Réservation et arrivée | Grand livre des crédits, comptes personnels, mandats et séquestres du pilote | Fonds réservés à la confirmation. Le paiement arrive au compte des Passeurs après la traversée. Une annulation avant l’arrivée restitue la réserve. Le traitement des trajets échus se rejoue. |
| Prospection | Métier Explorateur, budget de PA, droits liés aux fiefs et modèles d’objets publiés | La régie publie des sites à étapes. Le joueur engagé reprend les choix et la progression enregistrés. Le carnet et les autorisations de lecture sont privés. |
| Récolte et revente | Lots de possessions, provenance et offres rattachées aux missives | La récolte d’un composant ordinaire alimente l’inventaire avec une référence d’expédition. Le propriétaire peut ensuite proposer le bien par le circuit commercial du lot B. |

Les nouveaux trajets et expéditions s’ouvrent à la discrétion de la régie au prochain cycle d’essai. Un trajet civil utilise les liaisons reconnues. Le pilote représente la consommation individuelle de Nacre de manière abstraite. États en orbite, unités, cargaisons et stocks stratégiques relèvent des autres registres.

## Barème d’essai à valider

Le devis compte 1 C dans un même système, ou 1 C par Porte. La durée est de 10 minutes, plus 15 minutes par Porte. La régie peut régler les quatre paramètres du prochain cycle. Le départ d’une expédition coûte 2 PA par défaut et le prix est annoncé avant l’engagement. Un personnage peut commencer une expédition par site et par cycle, dans la limite du quota fixé pour le site. Les choix enregistrés et la version du site persistent entre cycles.

`npm run simuler:voyages` utilise le catalogue du dépôt et le même calcul que le devis. Les 25 mondes historiques donnent 600 paires orientées. La simulation donne le même poids à chaque paire et suppose que toute demande finançable est exécutée, sans abandon ni attente. Les 48 trajets locaux comptent pour un voyage et zéro traversée de Porte.

| Prix par Porte | Bourse | Trajets accessibles | Crédits aux Passeurs pour 100 demandes | Traversées pour 100 demandes | Durée moyenne des voyages financés |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 C | 3 C | 576 / 600 (96 %) | 166 C | 158 | 34,69 min |
| 1 C | 2 C | 496 / 600 (82,67 %) | 126 C | 118 | 31,41 min |
| 2 C | 3 C | 236 / 600 (39,33 %) | 70,67 C | 31,33 | 21,95 min |
| 2 C | 2 C | 236 / 600 (39,33 %) | 70,67 C | 31,33 | 21,95 min |

Au barème proposé, les 24 trajets à quatre Portes exigent 4 C à l’aller. L’accessibilité calculée est celle d’un aller, avant de financer le retour. Le chiffre de traversées donne un volume théorique à comparer ultérieurement aux données d’une partie. Aucun coefficient de Nacre collective n’est appliqué à ces traversées civiles dans cet essai.

## Exploitation et périmètre de la recette

- La régie configure les modules `voyages`, `exploration`, `pa` et `possessions` avant l’ouverture d’un cycle d’essai. Elle publie d’abord un modèle de composant ordinaire puis la version du site dans `/regie/exploration`. Le contrôleur du fief peut gérer les permis de prospection depuis Ma Maison. Une piste confidentielle exige son propre droit de connaissance.
- Le joueur prépare son trajet depuis l’Atlas ou `/jeu/voyages`. L’heure d’arrivée est déterminée par le serveur. Le voyageur peut demander l’actualisation à l’échéance. Le traitement des trajets échus est aussi disponible via `npm run db:expire` et intervient à l’ouverture et à la clôture du cycle. Un hébergement du pilote peut programmer la commande pour traiter les arrivées en l’absence du voyageur. Les règlements entre deux cycles restent dans le journal sans réécrire un rapport déjà publié.
- Le parcours pilote propose des expéditions individuelles à deux étapes, des observations et des récoltes ordinaires. Les compagnons, effets d’équipement et contrats de relevés relèvent d’extensions. Les découvertes officielles suivent la procédure Atlas existante. Les incidents de traversée et le mécénat par un tiers sans mandat sur le compte financeur restent hors de ce parcours.
- Les modules sont désactivés par défaut sur un nouveau déploiement. La démonstration a lieu dans un bac d’essai PostgreSQL isolé avec données fictives. La preview Firebase publique est indépendante.

## Recette du 3 décembre 2026

Chromium en viewport mobile, avec cinq personnages fictifs répartis dans deux Maisons. Le devis Ilyne → Asterne proposait deux routes à trois Portes pour 3 C et 55 minutes. L’annulation a rendu 3 C au compte financeur. Le second départ a été réglé une seule fois à la Guilde des Passeurs après échéance, sans mouvement de Nacre, de fret ou d’unités. Pour la recette, l’échéance a été avancée dans la base d’essai avant l’exécution de `npm run db:expire`.

La joueuse a effectué le premier choix et repris à la seconde étape après un redémarrage de l’application et de PostgreSQL. Son solde est passé de 14 à 12 PA et deux fibres ont rejoint l’inventaire. La répétition du choix n’a émis aucun lot supplémentaire. Les vérifications avec un Courtisan et un Explorateur non invité sur le même monde ont confirmé l’absence du site dans leur interface. Une fibre a été vendue pour 2 C par missive, de l’autre côté du réseau. La provenance du lot de l’acheteur ne révèle pas le nom du site. La restauration dans une base séparée a conservé le trajet, la localisation, le carnet, les PA, le lot, la transaction et les écritures correspondantes.

| Parcours sur mobile | Capture |
| --- | --- |
| Comparer les routes et le prix | [Devis Ilyne → Asterne](economie-individuelle-v11/voyage-devis-mobile.webp) |
| Reprendre le carnet à la seconde étape | [Choix d’expédition](economie-individuelle-v11/expedition-choix-mobile.webp) |
| Vérifier le transfert du composant | [Fibre vendue par missive](economie-individuelle-v11/fibre-missive-mobile.webp) |

`npm run typecheck`, `npm test` et le workflow GitHub « Recette du pilote » reproduisent les contrôles du dépôt. Les suites ciblées vérifient également la restauration d’une sauvegarde du lot B vers C, le verrouillage pendant un trajet, les limites de prospection, l’autorisation des partages et les rejouages sans double consommation ni double crédit.
