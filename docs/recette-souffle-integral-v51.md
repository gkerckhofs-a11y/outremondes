# Saintes Écritures du Souffle · Recette V5.1.09

Le patch part du commit `310fceb8df531e8dd23ce4eec7be745ae5d4fae3`, attesté pour `build-2026-12-10-001`. Le manuscrit fourni et celui du ZIP de patch ont la même empreinte SHA-256 `4ca6f424ab2b5330e81013d18ec8d6375a60e9dbb0d74f40b1ada72ede07bee2`.

## Édition

- 384 lignes dans 42 chapitres et chants. Naëra, Éren et Ilyr comptent chacun 112 versets. Les Trois Lampes comptent 48 lignes liturgiques.
- Les 336 lignes ajoutées correspondent mot pour mot au manuscrit. L’avant-propos et les introductions des quatre recueils sont repris dans le livre intégral. La note éditoriale hors jeu reste hors du lecteur.
- Les 48 versets fondateurs restent extraits du Livre du Souffle historique. Leurs textes, ancres, références et empreintes de citation restent identiques. Le Livre des Révélations conserve ses propres droits et son circuit de publication.
- Le lecteur propose les chapitres, un sommaire par recueil, la recherche sans accents ou par référence et une vue d’impression intégrale. Le livre complet conserve toutes les anciennes ancres. Les chapitres indisponibles orientent vers le sommaire. L’édition imprimable a produit 43 pages A4 dans la recette Chromium.

## Oracle

Les 384 lignes sont indexées lorsque l’édition intégrale est active. Une demande de citation exacte utilise le texte versionné et n’appelle pas Gemini. Les réponses aux questions d’interprétation et de comparaison orientent vers les passages retenus et proposent une lecture du chapitre. Les chants sont cités sous le nom du recueil commun. Les passages transmis et les versets fondateurs ont des libellés de provenance distincts.

Avec l’accord existant, l’Oracle peut développer une interprétation ou une méditation en s’appuyant sur un maximum de trois passages publics. Le serveur fixe les citations et sépare les phrases composées de leurs sources. Les méditations issues des Écritures restent dans le recueil privé. La recette vérifie les contrôles d’accès, de consentement, de retrait de sources et de réservation. Les tarifs, quotas et paramètres de confidentialité existants sont conservés.

## Vérifications

- TypeScript et build Next.js.
- Tests des Écritures, de la Bibliothèque et de l’Oracle sur PostgreSQL isolé. Comparaison exacte des 48 citations historiques et résolution de chaque référence nouvelle. Cas de comparaison, interprétation, renvoi liturgique et retrait de l’édition.
- Chromium à 360, 768 et 1440 px, puis 390 px en édition fondatrice. Connexion requise, ancien fragment, sommaire, recherche, chapitre adjacent, colonnes et impression. Contrôle du PDF A4 du premier au dernier recueil.
- Tests de composition sur transport Gemini simulé. La qualité littéraire des générations réelles reste à observer.

## Activation et retour arrière

Le concepteur a homologué le corpus le 10 décembre 2026. La configuration du build active `OUTRECIEL_SOUFFLE_INTEGRAL=1` pour ouvrir l’édition et ses références dans l’Oracle. La version fondatrice reste accessible avec le réglage désactivé. Les chapitres complémentaires retirés affichent un état d’indisponibilité, et le rapprochement des sources de l’Oracle empêche leur réutilisation comme sources actives. Firebase permet aussi de rétablir le build précédent `build-2026-12-10-002`.
