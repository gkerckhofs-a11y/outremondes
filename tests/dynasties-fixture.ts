import { randomUUID } from 'node:crypto'
import type { PublicDossier, PrivateDossier } from '../lib/dynasty-import'

/** Entirely invented test notices, with only the already registered sovereign UUID reused. */
export function fictionalDossiers() {
  const people: PublicDossier['personnes'] = [],
    edges: PublicDossier['liens_familiaux'] = [],
    roles: PrivateDossier['roles'] = []
  const reserved = ['AE1', 'VA2', 'SE2', 'KR2']
  const codes = {
    aelys: 'AE',
    varkhan: 'VA',
    sereim: 'SE',
    valdrenn: 'VL',
    kryos: 'KR',
    ordan: 'OR',
  }
  for (const [house, code] of Object.entries(codes)) {
    for (let i = 0; i <= (house === 'ordan' ? 7 : 6); i++) {
      const ref = code + i,
        archive = i === 0 || i === 7,
        born = i === 0 ? 500 : i === 7 ? 530 : i <= 3 ? 540 + i : 575 + i
      const p = {
        id:
          ref === 'AE1' ? 'a07824d1-8de5-5445-b96d-69c4b8f04618' : randomUUID(),
        ref,
        maison: house,
        nom: ref === 'AE1' ? 'Élian III Aelys' : 'Témoin ' + ref,
        sexe_rp: i % 2 ? 'H' : 'F',
        naissance: born,
        deces: archive ? 600 : null,
        vie: archive ? 'décédé' : 'vivant',
        age_dans_annee: (archive ? 600 : 612) - born,
        generation: i === 0 ? 0 : i <= 3 || i === 7 ? 1 : 2,
        role_public_propose: 'Fonction témoin ' + ref,
        presentation: 'Biographie fictive ' + ref,
        provenance_nom_role: 'Recette',
        provenance_dates_liens: 'Scénario témoin',
        publication: 'brouillon',
        auto_attribution_droits: false,
      }
      people.push(p)
      if (!archive)
        roles.push({
          id: p.id,
          ref,
          nom: p.nom,
          maison: house,
          casting: reserved.includes(ref) ? 'regie_reservee' : 'ouvert',
          temperament: 'Tempérament de recette ' + ref,
          objectif_de_jeu: 'Objectif privé de recette ' + ref,
          metier_ou_fonction_indicative: 'Suggestion de recette',
          rumeur_proposee: {
            texte: 'Rumeur privée de recette ' + ref,
            veracite: null,
            publication: 'validation_editoriale_requise',
          },
        })
    }
  }
  function connect(refA: string, refB: string, kind: string) {
    const a = people.find((p) => p.ref === refA)!,
      b = people.find((p) => p.ref === refB)!
    edges.push({
      id: randomUUID(),
      a: a.id,
      b: b.id,
      ref_a: refA,
      ref_b: refB,
      kind,
      annee: kind === 'union' ? 585 : null,
      source: 'Registre témoin',
      etat: 'a_valider',
      visibilite_cible: 'public',
    })
  }
  for (const c of Object.values(codes)) {
    for (const [a, b] of [
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 4],
      [2, 5],
      [3, 6],
      [2, 4],
      [3, 5],
    ])
      connect(c + a, c + b, 'filiation')
  }
  for (const [a, b] of [
    ['AE1', 'OR7'],
    ['VA1', 'VL1'],
    ['SE1', 'KR1'],
    ['OR1', 'AE2'],
    ['VL2', 'OR2'],
  ])
    connect(a, b, 'union')
  const pub: PublicDossier = {
    version: '1.0',
    annee_rp: 612,
    personnes: people,
    liens_familiaux: edges,
    relations_de_cour: [
      {
        a: people.find((p) => p.ref === 'AE1')!.id,
        b: people.find((p) => p.ref === 'VA2')!.id,
        type: 'concubinage_imperial',
        libelle: 'Relation de cour',
        source: 'Registre témoin',
        effet_mecanique: false,
      },
    ],
  }
  const priv: PrivateDossier = {
    version: '1.0',
    annee_rp: 612,
    roles,
    canon_confidentiel: reserved.map((ref) => ({
      ref,
      note: 'Note interne de recette ' + ref,
    })),
  }
  return { pub, priv }
}
