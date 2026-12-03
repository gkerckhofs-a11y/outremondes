# Les Complaintes d’Outreciel

## Pilote de l’économie individuelle

Le socle de l’économie individuelle prolonge le grand livre et les cycles du pilote. Le cahier des charges V1.1 décrit l’ensemble du programme. Le rapport du pilote indique le périmètre couvert, les paramètres d’essai, les résultats et les procédures de vérification.

[Cahier des charges V1.1](docs/economie-individuelle-v11/cahier-des-charges.md) · [Audit, simulation et recette](docs/economie-individuelle-v11.md)

Le lot B ajoute le registre des possessions du personnage, les échanges de biens et de crédits par missive, la consultation d’objets au QR et la livraison de possessions dans les commandes compatibles du pilote. [Possessions et échanges · audit et recette](docs/economie-individuelle-lot-b.md)

Le lot C relie le réseau des Portes au carnet de voyage privé, puis les expéditions sur les sites publiés à l’inventaire. [Voyages et exploration · audit et recette](docs/economie-individuelle-lot-c.md)

Application web du jeu de rôle grandeur nature de space opera féodal conçu par Le Ludificateur. Un joueur découvre l’Imperium sur le portail, retrouve son personnage entre les rencontres et l’utilise sur smartphone pendant les événements.

## Premier jalon

Le [pilote gratuit — Première Maison](https://github.com/gkerckhofs-a11y/outremondes/milestone/1) réunit les travaux à réaliser en environnement de test. Deux parcours servent de référence.

- Un joueur arrive seul, rejoint une Maison qui recrute, crée son personnage et entre dans son terminal.
- Le fondateur choisit une bannière ducale puis réserve un monde de cette bannière. Il compose ses armes, renseigne le lignage et réunit cinq compagnons vérifiés. À l’issue de l’hommage, la régie investit le groupe sur le monde présenté.

La régie doit pouvoir retrouver l’acte de fondation, vérifier qu’une seconde validation n’a pas doublé la dotation et restaurer le même état à partir d’une sauvegarde.

## Monde fondateur et Atlas · lot 1 V1.1

La carte publique relie neuf systèmes et douze correspondances. Chaque monde a une adresse partageable. Le catalogue de préparation comprend 120 notices supplémentaires, dont 96 proposées à l’ouverture du pilote et 24 en réserve. La régie examine chaque planche avant son ouverture au public. La taille liée du générateur s’applique aux figures principales et secondaires. [Recette, captures et simulation](docs/recette-v11/rapport.md)

## Identité RP et titres

À la première étape de création du personnage, le genre, les pronoms et la forme d’adresse sont facultatifs. Une fiche active permet de les modifier. Le joueur choisit séparément de partager ses pronoms et son genre, ou la forme de ses titres. Un titre privé dans sa forme reste présenté aux autres par sa désignation neutre. Seule la reconnaissance en jeu attribue le rang.

La migration `006-identite-rp.sql` conserve les fiches et versions existantes. Les anciens pronoms restent privés. Les instantanés antérieurs du pilote restent restaurables selon le [guide du pilote](docs/pilote.md).

[Le Ludificateur, cahier des charges du lot 1, correctif CHR-02 du 1ᵉʳ décembre 2026](https://docs.google.com/document/d/1_qDeXvvghSY_RmQoxm3a7w-UKPCCsR1TT6_roaehMPc/edit)

## Lancer le pilote

La branche du lot 1 contient l’application Next.js et TypeScript, sa base PostgreSQL, les contenus publics et les scénarios de recette. Le compte joueur utilise une adresse électronique vérifiée. La régie dispose d’un second facteur.

```sh
git clone https://github.com/gkerckhofs-a11y/outremondes.git
cd outremondes
git switch lot-1-portail-et-maisons
npm ci
```

Le [guide du pilote](docs/pilote.md) explique comment démarrer PostgreSQL, charger les comptes d’essai, essayer les deux parcours et vérifier la restauration. Le [jalon GitHub](https://github.com/gkerckhofs-a11y/outremondes/milestone/1) rassemble les six tickets.

![Portail du pilote sur ordinateur](docs/apercu-portail.webp)

Le [compte rendu du correctif V0.5](docs/recette-correctif-lot-1.md) présente la migration, les cas de noblesse et les parcours vérifiés.

## Rencontres grandeur nature · lot 6

La Saison mondaine accueille le bal, l’enquête de salon et les missions sur cartes de la campagne d’essai. Le guide présente le parcours de l’hôte, les supports imprimables et la démonstration privée. [Guide des rencontres et de la régie mobile](docs/lot-6-rencontres.md)

## Pass stratégique de Maison · lot 7

Le Conseil choisit le mode de jeu et un volontaire souscrit pour la Maison dans la campagne d’essai. [Parcours, réception du lot et conditions d’ouverture](docs/lot-7-pass-strategique.md).

## Pilote de quatre cycles

Depuis la régie, sélectionner trois à six nouvelles Maisons et suivre leur situation à chaque ouverture et clôture. [Essayer le suivi et lire les indicateurs](docs/pilote-quatre-cycles.md).

## Documents de conception

Le Ludificateur, dossier des 29 et 30 novembre 2026. Les documents de travail sont conservés dans le [dossier Développement](https://drive.google.com/drive/folders/1mxvuC9M85gGQXKEe2dWw7gufd6jUe9gu).

- [Cahier des charges général V0.2](https://docs.google.com/document/d/1OmssP_hMEOXy9hFOynpBfOYtlewLS7XnofI8HxkwzSw/edit?usp=drivesdk) et [audit des sept lots et conditions de lancement V1.0](https://docs.google.com/document/d/1nmSSd7uFtQeFHFA-5K12w10Hrr0yyNFUb7l-fVemt4s/edit?usp=drivesdk).
- [Bible de l’univers V0.1](https://docs.google.com/document/d/1XM1lBUBqrlJIetW8wUGhmMlSwd5AbEMvogPQ1dVORv8/edit?usp=drivesdk) et [Livre des Règles V0.5](https://docs.google.com/document/d/1v_nLsFoU7dffPXm92QPy143L9ICt5N8pKdMFyZy8eOA/edit?usp=drivesdk).
- [Référentiel des compétences et interactions RP V0.1](https://docs.google.com/document/d/1gxhPMNF4dVfR6tcseDYrzWu5ZIVR9gglGuvJNIA8T7M/edit?usp=drivesdk) et [proposition de charte graphique V0.2](https://drive.google.com/file/d/1ftN93R9eqJtjeA2wQ-8CG8hFdtJM_vRB/view?usp=drivesdk).

| Lot | Cahier des charges |
| --- | --- |
| 1 | [Portail, recrutement et personnages](https://docs.google.com/document/d/1_qDeXvvghSY_RmQoxm3a7w-UKPCCsR1TT6_roaehMPc/edit?usp=drivesdk) |
| 2 | [Vie sociale et pouvoir](https://docs.google.com/document/d/1dXcbjQwaRfmpDV7bpriaO7yDb8OO3H5fJ1jo7UcoA1s/edit?usp=drivesdk) |
| 3 | [Les Mondes et l’économie](https://docs.google.com/document/d/17Q2YR5xR4zp6XNeOLGfrwocjntdE6_I8H-EHcT3MjhY/edit?usp=drivesdk) |
| 4 | [Les Guerres de l’Imperium](https://docs.google.com/document/d/1CkkEJid2CNHYsgKhhmxK9czJLu8MR4eK8sxqrD6MVJc/edit?usp=drivesdk) |
| 5 | [Professions, guildes, Ordres et exploration](https://docs.google.com/document/d/1dLTlQTG2pyOs5rcnRntOInyoXWBtNw-MpsBV2fDJUtg/edit?usp=drivesdk) |
| 6 | [Rencontres grandeur nature et régie mobile](https://docs.google.com/document/d/1wOvcC-hQXYp8ics1YJkfE8fubV-wQyrhBcT3JlosiX8/edit?usp=drivesdk) |
| 7 | [Monétisation, Pass stratégique et offres commerciales](https://docs.google.com/document/d/1xjHdImXN3jhdhKb93PVz_CnScBO-Z8kKJs5RIdghO-U/edit?usp=drivesdk) |
