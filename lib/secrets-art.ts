// Commercial views only. No secret identifiers, clues or solutions in these mappings.
const objectArt:Readonly<Record<string,string>>={
  "Carnet du dernier pilote": "/art/secrets/objets/carnet-du-dernier-pilote.webp",
  "Le Médaillon de l’inconnue": "/art/secrets/objets/medaillon-de-l-inconnue.webp",
  "La Rose de porcelaine": "/art/secrets/objets/rose-de-porcelaine.webp",
  "Le Billet sans destinataire": "/art/secrets/objets/billet-sans-destinataire.webp",
  "Le Cristal des murmures": "/art/secrets/objets/cristal-des-murmures.webp",
  "Le Sceau du marchand oublié": "/art/secrets/objets/sceau-du-marchand-oublie.webp"
}
const shopArt:Readonly<Record<string,string>>={
  "Cabinet des Mondes perdus": "/art/secrets/echoppes/cabinet-des-mondes-perdus.webp",
  "Échoppe des Mille Soleils": "/art/secrets/echoppes/echoppe-des-mille-soleils.webp",
  "Archives oubliées": "/art/secrets/echoppes/archives-oubliees.webp",
  "Bazar des Confins": "/art/secrets/echoppes/bazar-des-confins.webp",
  "Rose des Étoiles": "/art/secrets/echoppes/rose-des-etoiles.webp",
  "Reliquaire du Souffle": "/art/secrets/echoppes/reliquaire-du-souffle.webp",
  "Héritage des Cours": "/art/secrets/echoppes/heritage-des-cours.webp",
  "Vestiges du Voyageur": "/art/secrets/echoppes/vestiges-du-voyageur.webp",
  "Comptoir des Naufragés": "/art/secrets/echoppes/comptoir-des-naufrages.webp",
  "Atelier des Énigmes": "/art/secrets/echoppes/atelier-des-enigmes.webp"
}
const lookup=(catalogue:Readonly<Record<string,string>>,name:string):string|null=>Object.hasOwn(catalogue,name)?catalogue[name]:null
export const secretObjectArt=(name:string)=>lookup(objectArt,name)
export const secretShopArt=(name:string)=>lookup(shopArt,name)
export const secretCommercialIllustrations={objects:objectArt,shops:shopArt} as const
