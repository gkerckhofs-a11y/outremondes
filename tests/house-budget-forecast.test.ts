import test from 'node:test'
import assert from 'node:assert/strict'
import { budgetTotals, type BudgetLine } from '../lib/house-budget-forecast'

test('Le budget déduit une réservation au règlement et exclut le débit déjà réalisé, le conditionnel et les brouillons du solde de référence', () => {
  let id = 0
  function line(
    cycle: number,
    side: BudgetLine['side'],
    amount: number,
    status: BudgetLine['status'],
    remaining = amount,
  ): BudgetLine {
    const ref = String(++id)
    return {
      cycle,
      side,
      amount,
      status,
      remaining,
      id: ref,
      ref,
      source: 'recette',
      house: 'essai-ambre',
      category: 'essai',
      asset: 'C',
    }
  }
  const lines = [
    line(1, 'charge', 4, 'réalisé', 0),
    line(1, 'recette', 20, 'ferme'),
    line(1, 'charge', 30, 'ferme'),
    line(1, 'charge', 5, 'conditionnel'),
    line(1, 'charge', 8, 'conditionnel', 0),
    line(1, 'charge', 99, 'brouillon'),
    line(2, 'recette', 40, 'ferme'),
    line(2, 'charge', 50, 'ferme'),
    line(2, 'charge', 10, 'conditionnel'),
    { ...line(1, 'charge', 45, 'ferme'), asset: 'V' as const },
  ]
  const result = budgetTotals(lines, 100, 1)
  assert.equal(result.closing, 90)
  assert.equal(result.following, 80)
  assert.equal(result.current.groups.réalisé.charge, 4)
  assert.equal(result.current.risk, -5)
  assert.equal(result.next.risk, -10)
  assert.equal(result.current.draft, -99)
  assert.equal(
    budgetTotals([...lines, line(2, 'charge', 1, 'ferme')], 100, 1).following,
    79,
  )
})
