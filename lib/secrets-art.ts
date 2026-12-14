// Commercial views only. No secret identifiers, clues or solutions in these mappings.
const objectArt:Readonly<Record<string,string>>={
  "Disque aux sept soleils": "/art/secrets/objets/disque-aux-sept-soleils.webp",
  "Fragment du ciel perdu": "/art/secrets/objets/fragment-du-ciel-perdu.webp",
  "Prisme de l’Oubli": "/art/secrets/objets/prisme-de-l-oubli.webp",
  "Pellicule de l’observateur": "/art/secrets/objets/pellicule-de-l-observateur.webp",
  "Lettre au destinataire inconnu": "/art/secrets/objets/lettre-au-destinataire-inconnu.webp",
  "Billet de passage périmé": "/art/secrets/objets/billet-de-passage-perime.webp",
  "Plaque du dernier courrier": "/art/secrets/objets/plaque-du-dernier-courrier.webp",
  "Roue à trois couronnes": "/art/secrets/objets/roue-a-trois-couronnes.webp",
  "Sceau d’étain aux armes inconnues": "/art/secrets/objets/sceau-d-etain-aux-armes-inconnues.webp",
  "Agrafe aux quatre emblèmes": "/art/secrets/objets/agrafe-aux-quatre-emblemes.webp",
  "Émail des pèlerins": "/art/secrets/objets/email-des-pelerins.webp",
  "Feuillet des douze figures": "/art/secrets/objets/feuillet-des-douze-figures.webp",
  "Facture d’une navette disparue": "/art/secrets/objets/facture-d-une-navette-disparue.webp",
  "Abaque d’un intendant": "/art/secrets/objets/abaque-d-un-intendant.webp",
  "Table des rations du voyageur": "/art/secrets/objets/table-des-rations-du-voyageur.webp",
  "Manuel d’apurement des routes": "/art/secrets/objets/manuel-d-apurement-des-routes.webp",
  "Billet froissé du voyageur": "/art/secrets/objets/billet-froisse-du-voyageur.webp",
  "Jeton aux trois escales": "/art/secrets/objets/jeton-aux-trois-escales.webp",
  "Missive d’un pèlerin": "/art/secrets/objets/missive-d-un-pelerin.webp",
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
const merchantArt:Readonly<Record<string,string>>={
  "Marek Sovan": "/art/secrets/portraits/marek-sovan.webp",
  "Isadora Nérac": "/art/secrets/portraits/isadora-nerac.webp",
  "Célestin d’Auberval": "/art/secrets/portraits/celestin-d-auberval.webp",
  "Adélaïde de Verson": "/art/secrets/portraits/adelaide-de-verson.webp",
  "Silas d’Orme": "/art/secrets/portraits/silas-d-orme.webp",
  "Roderick Sarn": "/art/secrets/portraits/roderick-sarn.webp",
  "Mathilde Kessler": "/art/secrets/portraits/mathilde-kessler.webp",
}
export const secretBannerArt={
  "astrolabe": "/art/secrets/bannieres/astrolabe.webp",
  "secrets": "/art/secrets/bannieres/secrets-outreciel.webp",
} as const

const lookup=(catalogue:Readonly<Record<string,string>>,name:string):string|null=>Object.hasOwn(catalogue,name)?catalogue[name]:null
export const secretObjectArt=(name:string)=>lookup(objectArt,name)
export const secretShopArt=(name:string)=>lookup(shopArt,name)
export function secretMerchantArt(name: string) {
  return lookup(merchantArt, name.replace(/^Comtesse douairière /, ''))
}
export const secretCommercialIllustrations={
  objects:objectArt,
  shops:shopArt,
  merchants:merchantArt,
  banners:secretBannerArt,
} as const
