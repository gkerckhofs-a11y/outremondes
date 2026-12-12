# V5.5 — Le Livre des Six Sceaux : archives confidentielles

Le dépôt est public. Aucun texte narratif confidentiel, JSON éditorial, secret ou archive de production ne doit être ajouté au dépôt, à public/, aux assets, au code livré au navigateur, à un index de recherche, aux sources de l’Oracle ou aux journaux. Le lot fournit les outils uniquement. Les données éditoriales sont remises à la Régie par un canal privé séparé.

## Mise en service

1. Vérifier la recette, appliquer la migration 131 et sauvegarder la campagne dans un espace privé.
2. Ouvrir Régie → Maisons et lignages → Livre des Six Sceaux (/regie/six-sceaux).
3. Importer le fichier JSON privé de format outreciel-six-sceaux-v1, remis séparément. 44 entrées obligatoires : six clés maison, 36 références de casting contemporaines et deux annexes. Le digest canonique assure la reprise sans duplication. Aucun rôle n’est créé.
4. Relire les correspondances. Les personnages sont rapprochés par référence de casting approuvée, pas par homonymie. Un écart de nom, une fiche manquante, un décès ou une rectification non attestée bloque la diffusion concernée. Le contrôle familial spécifique à cette édition est vérifié sur les actes existants, sans les réécrire.
5. Diffuser les dossiers admissibles ou un dossier à la fois, après confirmation. Toute nouvelle version doit être relue. Retirer un dossier ou une édition sans effacer les anciennes archives. Les quatre dossiers réservés et les deux annexes ne peuvent être diffusés par ces actions.

## Lecture

- Ma Maison → Archives privées : uniquement les membres actifs de la Maison concernée (pas d’héritage automatique des dossiers d’un suzerain).
- Mon personnage → Chroniques → Mes confidences : uniquement le personnage vivant détenu par le compte authentifié. Mon casting offre aussi une lecture à l’interprète d’une fiche en distribution effectivement attribuée et sans autre propriétaire.
- Régie → Livre des Six Sceaux : toutes les éditions et les annexes, avec session élevée, mandat de Régie et compte admissible.
- Les accès sont calculés côté serveur à chaque lecture. Aucun paramètre de navigation ne choisit une Maison étrangère ou une identité à la place du titulaire. Les textes sont traités comme des chaînes, sans HTML actif ni chargement de ressources.
- Pas de modification des biographies publiques, des actes, des filiations, des titres, des alliances, des ressources ni de la mécanique de jeu. Aucun envoi à Gemini. Les notes anciennes de casting restent distinctes de la chronique privée.

Les sauvegardes contenant ces tables sont désormais elles aussi strictement confidentielles. Ne jamais les joindre à une PR publique ni à un rapport de CI. Les tests emploient des notices synthétiques uniquement. Cette migration ne publie aucun secret et ne réalise aucune importation en production.
