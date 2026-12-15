# Atlas des Marches

La migration de schéma crée des tables vides. Le réseau fondateur reste actif tant que la bascule séparée n’a pas abouti. Conserver le manifeste privé hors Git et hors du navigateur.

## Contrôle et activation

1. Vérifier la version servie et sa provenance, puis la recette du pilote sur une base isolée. Vérifier que les sauvegardes de la base hébergée sont disponibles.
2. En lecture seule, exécuter scripts/controle-marches.sql avec le texte du manifeste JSON en paramètre $1. Toute ligne interdit la bascule.
3. Une fois la version compatible en service, reprendre le contrôle en transaction avec scripts/activer-marches.sql. Remplacer __CONTROL_SQL__ par la requête de contrôle dont le paramètre $1 devient la variable input. Remplacer __PRIVATE_PLAN__ par le texte exact du manifeste échappé comme contenu d’une chaîne SQL, en doublant les apostrophes. Ne jamais journaliser la requête assemblée. Le bloc vérifie l’empreinte, prend le verrou de campagne et refuse une seconde installation.
4. Avant validation, vérifier les 145 rattachements, 73 mondes visibles, 12 systèmes publics et 19 liaisons ouvertes. En cas d’écart, annuler la transaction. Après validation, contrôler les deux Atlas et les trajets. Une découverte publiée ne suffit pas à ouvrir un passage. Les Passeurs ou la Régie doivent homologuer la liaison.

Ne pas revenir à un ancien serveur après activation sans vérifier les engagements pris sur le nouveau réseau.
