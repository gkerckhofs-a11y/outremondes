# Intendance et commandement orbital V1.2.1

Le correctif repose sur la préversion `b3500fd5930a29e539ec4c9cf856c2196d9fd553`. Il ne requiert aucune migration supplémentaire.

## Lecture du budget

Le module serveur contrôle le mandat avant de lire les données de la Maison. Il produit les lignes du journal et du prévisionnel, sans exécuter de clôture. La trésorerie actuelle inclut déjà les mouvements réalisés. Un séquestre débité n’entraîne pas un deuxième débit lors de son emploi. Une restitution possible reste conditionnelle. Les chiffres fermes et conditionnels, les brouillons personnels et les ressources matérielles sont lisibles séparément.

Sont raccordés les fiefs, l’administration, la fiscalité et les tributs, les projets, l’entretien des forces et renforts, les ordres scellés, les frais de passage, les convois locaux et alliés, les prêts et les commandes signées. Pour le prêt d’une formation, le propriétaire reste le payeur conformément au moteur actuel. Les prélèvements restent une échéance, même si la recette effective dépend du débiteur.

Une prévision est partielle lorsque le registre ne permet pas de dater ou chiffrer une restitution, notamment pour certains séquestres professionnels, ou de déterminer l’effet de financements déjà versés pour un établissement. La projection conserve le contrôle territorial et distingue les engagements conditionnels. L’effectif chiffré est un besoin avant pertes, dissolutions et nouvelles décisions. Les vivres sont présentés avant rations locales. Le volet des brouillons affiche une incidence isolée et ne modifie aucun registre.

## Ordres sur la carte

Le serveur construit les choix pour la formation et le commandant habilité. La sélection conserve l’origine lors des changements de système. Les destinations orbitales sont identifiées par leur ID stable et existent aussi sans flottille en station. La sélection de planètes sert au transport, à l’embarquement et au blocus. Les replis et paramètres restent accessibles au clavier dans le formulaire. Le tracé d’intention reste privé. Les routes de scellement, les révisions et le moteur de résolution continuent de décider des effets.

## Recette

`npm run typecheck`, `npm test` et `npm run build`. Après compilation, `OUTRECIEL_V121_BROWSER=1 node --import tsx --test tests/operations-orbitales.test.ts` teste la navigation et la confidentialité. Avec `OUTRECIEL_V121_CAPTURES` défini, la recette enregistre deux captures sur une campagne synthétique.
