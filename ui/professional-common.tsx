import { randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { Btn, Form, type R } from './shared'
import type { Professional } from '../lib/professional'
import type { Actor } from '../lib/db'
import type { activityPointPrices } from '../lib/individual-pa'

export const workroom = '/jeu/professions', registry = '/regie/professions'
export const at = (view: string) => workroom + '?vue=' + view
export type Desk = { a: Actor; p: Professional; cycle?: R; paPrices?: Awaited<ReturnType<typeof activityPointPrices>> }
export type Options = [string, string][]
export function Act({ view, op, row, values = {}, children, label, staff = false, back }: { view?: string; op: string; row?: R; values?: Record<string, string | number>; children?: ReactNode; label: string; staff?: boolean; back?:string }) {
  return <Form action={staff ? 'régie-professions' : 'profession'} back={staff ? registry : back??at(view || 'annuaire')}
    values={{ operation: op, id: row?.id || randomUUID(), version: row?.revision || 0, ...values }}>
    {children}<Btn>{label}</Btn></Form>
}
export function Note({ name, label, max = 1000 }: { name: string; label: string; max?: number }) {
  return <label>{label}<textarea name={name} rows={2} maxLength={max} required /></label>
}
export function Decision({ name = 'independant', label }: { name?: string; label: string }) {
  return <label className="pro-check"><input name={name} type="checkbox" value="oui" required />{label}</label>
}
