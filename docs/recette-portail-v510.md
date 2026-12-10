# Recette du portail public V5.1.10

Le 10 décembre 2026. La refonte part du commit [310fceb](https://github.com/gkerckhofs-a11y/outremondes/commit/310fceb8df531e8dd23ce4eec7be745ae5d4fae3) de `publication-pilote-firebase`, associé au build de référence `build-2026-12-10-001`. La recette utilise une base PostgreSQL temporaire et des comptes fictifs.

## Illustrations

| Page et emplacement | Image fournie par Guillaume |
| --- | --- |
| Accueil, ouverture | Cour impériale au-delà des étoiles |
| Accueil, rencontres grandeur nature | Salon impérial sous les étoiles |
| Accueil, récit de l’an 612 | Conseil impérial sous les anneaux célestes |
| Accueil, Maisons | Assemblée impériale sous les étoiles |
| Découvrir, introduction | Salle de guerre impériale holographique |

Le texte du bandeau passe à droite sur ordinateur pour dégager les personnages de la fresque, puis sous l’image sur mobile. Les tableaux arrivent en WebP, avec une largeur adaptée à l’écran. Le diptyque associe une illustration de l’univers et la capture du Nexus créée sur un personnage de démonstration. La galerie reprend trois portraits du site. Les six écus proviennent de l’armorial en vigueur.

L’accueil comporte les six sections demandées. Les deux appels principaux mènent à l’inscription pour les visiteurs et à l’espace membre pour les comptes admis. La disponibilité stratégique reste calculée par le serveur. La refonte porte sur la présentation publique et ne requiert aucune migration.

## Captures

| Écran | Référence | V5.1.10 |
| --- | --- | --- |
| Ordinateur, 1 440 px | [Avant](portail-v510/avant-ordinateur.webp) | [Après](portail-v510/apres-ordinateur.webp) |
| Mobile, 375 px | [Avant](portail-v510/avant-mobile.webp) | [Après](portail-v510/apres-mobile.webp) |

[Vue complète du nouvel accueil sur ordinateur](portail-v510/accueil-complet-ordinateur.webp)

## Mesures locales

Chromium sans limitation réseau, trois chargements avec cache navigateur neuf par profil, échelle 1×, fenêtre de 900 px de haut. Les poids mesurent les seuls transferts d’images, en ko décimaux. Le premier relevé s’arrête au repos réseau, avant défilement. Le second suit le parcours jusqu’en bas de l’accueil. Les temps indiquent la médiane du Largest Contentful Paint.

| Largeur | Images au premier chargement, avant → après | Images après défilement, avant → après | LCP avant → après |
| --- | --- | --- | --- |
| 375 px | 865 → 429 ko | 1 140 → 932 ko | 160 → 152 ms |
| 1 440 px | 1 334 → 842 ko | 1 334 → 1 321 ko | 208 → 188 ms |

Le contraste calculé atteint 12,4:1 pour le texte courant sur ivoire, 15,4:1 sur bleu et 10,1:1 pour le bouton doré. Les mesures de temps comparent des versions locales. Les performances sur le domaine public restent à mesurer après publication.

## Vérifications

La compilation Next.js et la recette du portail ont réussi. La recette couvre les largeurs de 320, 375, 768, 1 024 et 1 440 px, le clavier, un affichage simulant 200 % de zoom, l’inscription, l’accès membre avec et sans personnage, les destinations publiques, le refus des routes réservées, le contact, les blasons et les deux états de disponibilité stratégique.

La recette générale de bout en bout a également réussi, y compris le redémarrage avec contrôle de la session, du personnage et du palais publié.

## Publication et retour arrière

La branche de recette attend l’homologation du concepteur. Lors de la publication, relever à nouveau le build recevant le trafic et vérifier les parcours publics. Si une régression impose un retour, redéployer le build précédent d’App Hosting depuis la console Firebase et contrôler l’accueil sur outreciel.be. L’archive du build de référence est associée au [tag de publication](https://github.com/gkerckhofs-a11y/outremondes/tree/firebase/build-2026-12-10-001).
