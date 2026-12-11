# V5.4 — Oracle : accès explicite et diagnostic Régie

- Dans la bibliothèque des membres, l’onglet L’Oracle et l’entrée Interroger restent présents, que le module soit ouvert ou non. Les Saintes Écritures restent une sous-rubrique distincte et ne remplacent plus l’Oracle.
- La route privée /jeu/oracle affiche une explication et la prochaine démarche en cas d’inéligibilité. Les personnes non authentifiées restent redirigées vers la connexion ; les conditions légales restent obligatoires.
- La même décision serveur protège l’affichage, la consultation, le recueil et les autres opérations. Aucun droit supplémentaire, aucune exception individuelle, aucun accès aux versets, aux données privées ou aux appels Gemini n’est accordé par ce patch.
- Dans Régie > Gestion des inscrits, rechercher le compte ou le nom du personnage affiche le diagnostic Oracle dans sa fiche : module fermé, compte indisponible, adresse à confirmer, conditions, personnage manquant/inactif, appartenance inactive, Maison non reconnue, décès ou accès autorisé. Lecture seule, derrière les autorisations existantes de gestion des comptes.
- Le diagnostic concerne les données effectives de l’instance consultée. Le patch ne modifie aucun compte de production ; aucune attribution de rôle ducal ou validation de majorité n’est automatisée.
- Tests : navigation stable, distinction Écritures/Oracle, motif de blocage, absence du formulaire et du recueil en cas de refus, contrôle serveur maintenu, retour automatique de l’accès pour un joueur ordinaire redevenu admissible.
