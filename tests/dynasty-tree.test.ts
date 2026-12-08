import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dynastyGraph, dynastyLayout, familyUnits, lifeStatus, unionYear, type DynastyRecord } from '../lib/dynasty-tree'

const links: DynastyRecord[] = [
  {
    a: 'parent-a', b: 'parent-b', kind: 'union', nom_a: 'Mira Valdrenn',
    nom_b: 'Hélian Sereïm', house_a: 'valdrenn', house_b: 'sereim',
    maison_a: 'Valdrenn', maison_b: 'Sereïm', source: 'Livre des Maisons, IV',
  },
  {
    a: 'parent-a', b: 'child', kind: 'filiation', nom_a: 'Mira Valdrenn',
    nom_b: 'Yselle Valdrenn', house_a: 'valdrenn', house_b: 'valdrenn',
    naissance_b: '80', décès_b: '150', présentation_b: 'Protectrice des peuples.',
  },
  {
    a: 'parent-b', b: 'child', kind: 'filiation', nom_a: 'Hélian Sereïm',
    nom_b: 'Yselle Valdrenn', house_a: 'sereim', house_b: 'valdrenn',
  },
]

test('une union entre deux Maisons garde les deux parents, avec un enfant unique', () => {
  const graph = dynastyGraph(
    [{ id: 'parent-a', house: 'valdrenn', nom: 'Mira Valdrenn', maison: 'Valdrenn' }],
    links,
  )
  assert.equal(graph.people.length, 3)
  assert.equal(graph.people.find((p) => p.id === 'parent-b')?.houseName, 'Sereïm')
  const layout = dynastyLayout(graph)
  assert.equal(layout.people.filter((p) => p.id === 'child').length, 1)
  assert.ok(
    layout.people.find((p) => p.id === 'child')!.y >
      layout.people.find((p) => p.id === 'parent-a')!.y,
  )
  assert.equal(layout.ties.length, 3)
})

test('la date manquante ne suffit pas pour déclarer une personne vivante', () => {
  assert.deepEqual(lifeStatus({ life: '', death: '' }), {
    kind: 'unknown',
    label: 'Statut non renseigné',
  })
  assert.equal(lifeStatus({ life: 'vivant', death: '' }).kind, 'alive')
  assert.equal(lifeStatus({ life: 'vivant', death: '150' }).kind, 'deceased')
})

test('une adoption conserve son tracé distinct et ne duplique pas le descendant', () => {
  const graph = dynastyGraph(
    [{ id: 'a', nom: 'A', house: 'a' }, { id: 'b', nom: 'B', house: 'b' }],
    [{ a: 'a', b: 'b', kind: 'adoption', nom_a: 'A', nom_b: 'B' }],
  )
  const layout = dynastyLayout(graph)
  assert.equal(layout.ties[0].kind, 'adoption')
  assert.equal(layout.people.filter((p) => p.id === 'b').length, 1)
  assert.ok(layout.people.find((p) => p.id === 'b')!.generation > 0)
})

test('les filiations incohérentes ne bloquent pas le moteur de disposition', () => {
  const graph = dynastyGraph(
    [{ id: 'a', nom: 'A', house: 'a' }, { id: 'b', nom: 'B', house: 'a' }],
    [
      { a: 'a', b: 'b', kind: 'filiation', nom_a: 'A', nom_b: 'B' },
      { a: 'b', b: 'a', kind: 'filiation', nom_a: 'B', nom_b: 'A' },
    ],
  )
  assert.equal(dynastyLayout(graph).people.length, 2)
})

test('une union aligne les partenaires et rassemble seulement leurs enfants communs', () => {
  const graph=dynastyGraph([],[
    {...links[0],union_year:120},
    links[1],
    {...links[2],kind:'adoption'},
    {a:'ancestor',b:'parent-a',kind:'filiation',nom_a:'Aïeule',nom_b:'Mira Valdrenn'},
    {a:'parent-b',b:'other',kind:'filiation',nom_a:'Hélian Sereïm',nom_b:'Autre enfant'},
  ])
  const families=familyUnits(graph)
  assert.equal(unionYear(families.unions[0].tie),120)
  assert.deepEqual(families.unions[0].children,[{child:'child',adoption:true}])
  assert.ok(families.individuals.some(branch=>branch.parent==='parent-b' && branch.children.some(entry=>entry.child==='other')))
  const layout=dynastyLayout(graph)
  assert.equal(layout.people.find(person=>person.id==='parent-a')?.y,layout.people.find(person=>person.id==='parent-b')?.y)
})

test('les unions successives permettent une lecture par branches', () => {
  const graph=dynastyGraph([],[
    ...links,
    {a:'parent-a',b:'partner-c',kind:'union',nom_a:'Mira Valdrenn',nom_b:'Troisième conjoint'},
  ])
  assert.equal(dynastyLayout(graph).requiresBranches,true)
  assert.equal(familyUnits(graph).unions.length,2)
})
