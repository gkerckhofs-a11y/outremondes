# Nexus — actions en attente
## Périmètre de la première version
Le chiffre de la cloche est le total des décisions non résolues et des missives non lues, pas celui de l'actualité. Les pastilles des Correspondances, du personnage, de la Maison et de la vie impériale ventilent ce même total. La vue Aujourd'hui montre les cinq premières actions, puis renvoie à la rubrique complète; un délai proche (moins de 24 h) est indiqué et les échéances sont triées en premier.

Sources : missives et lectures existantes, électorats et bulletins classiques ou d'Aura, mandats de signature, serments, candidatures à une Maison et réponses attendues du candidat, invitations aux rencontres, missions attribuées, actes de Maison transmis ou à corriger, dossiers d'admission des guildes et institutions, confirmations d'affiliation, commandes professionnelles et formations. Un brouillon ou une attente de validation par un tiers, les annonces, la Gazette, les discussions et nouveautés narratives ne génèrent pas de chiffre. Le fil historique et le récapitulatif d'information préexistent et restent accessibles.

Pas de table d'actions, de stockage de nouveaux événements ou de changement de droits : lecture du dossier source, filtrage selon ses droits, dédoublonnage par référence et état. La lecture d'une missive utilise le mécanisme de lecture explicite déjà existant ; tout marquer comme lu ne résout pas une décision de jeu. L'action elle-même conserve son contrôle serveur.

Compteurs recalculés à chaque navigation et toutes les deux minutes dans une application au premier plan, ainsi qu'au retour de visibilité. L'API ne retourne que les 5 nombres agrégés du compte authentifié; réponse privée non mise en cache. Pas de push, pas de permission supplémentaire ni de titre privé envoyé hors de l'app. Le badge système est mis à jour uniquement sur les appareils dont le navigateur expose l'API Badging. Sur Android le chiffre **dans Outreciel** est disponible; un chiffre sur l'icône du lanceur Android ne peut pas être garanti par cette API (https://developer.chrome.com/docs/capabilities/web-apis/badging-api). Il nécessitera en pratique un chantier de push opt-in séparé et une validation par appareil / lanceur.

## Recette
- `node --import tsx --test tests/nexus-actions.test.ts` sur PostgreSQL fictif.
- `node --import tsx scripts/recette-nexus-actions.ts` après compilation, Chromium installé : navigation 390px, compteurs et séparation des nouveautés, lecture, refus d'une candidature, permission de l'API.
- Des actions spécialisées additionnelles pourront être ajoutées uniquement lorsqu'un état et une autorisation de traitement non ambigus sont identifiés. Ne pas transformer le suivi passif du bureau de métier en compteur.
