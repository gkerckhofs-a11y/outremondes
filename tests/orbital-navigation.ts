import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, expect } from '@playwright/test'
import { pool } from '../lib/db'
import { freePort } from './cluster'

export async function verifyOrbitalMap(account: string, scenario: { fleetLabel: string } | { embarked: string }) {
  const port = await freePort(),
    base = 'http://127.0.0.1:' + port
  const app = spawn(
    process.execPath,
    [
      'node_modules/next/dist/bin/next',
      'start',
      '-p',
      String(port),
      '-H',
      '127.0.0.1',
    ],
    { env: { ...process.env, APP_URL: base }, stdio: 'ignore' },
  )
  const stop = new Promise((resolve) => app.once('exit', resolve))
  try {
    let ready = false
    for (let i = 0; i < 80; i++) {
      try {
        ready = (await fetch(base + '/connexion')).ok
      } catch {}
      if (ready) break
      await delay(250)
    }
    expect(ready).toBe(true)
    const raw = randomBytes(32).toString('base64url')
    await pool().query(
      "INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,false,now()+interval '10 minutes')",
      [createHash('sha256').update(raw).digest('hex'), account],
    )
    const browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ['--disable-dev-shm-usage'],
    })
    try {
      const ctx = await browser.newContext({
        viewport: { width: 1250, height: 940 },
      })
      await ctx.addCookies([{ name: 'om_session', value: raw, url: base }])
      const page = await ctx.newPage()
      const map = base + '/jeu/ma-maison?onglet=guerre'
      if ('embarked' in scenario) {
        await page.goto(map + '&salon=ordres')
        const legion = page.locator('article[id="' + scenario.embarked + '"]')
        const link = legion.getByRole('link', {name: 'Consulter les embarquements'})
        await expect(link).toHaveAttribute('href', '/jeu/ma-maison?onglet=guerre&salon=ordres#embarquement-' + scenario.embarked)
        await expect(page.locator('[id="embarquement-' + scenario.embarked + '"]')).toBeVisible()
        const change = legion.locator('.order-dossier-land')
        await expect(change).toBeHidden()
        await legion.getByText('Remplacer l’embarquement par un ordre terrestre', { exact: true }).click()
        await expect(change.getByLabel('Ordre du groupe')).toHaveValue('tenir')
        await expect(change.locator('input[name="version"]')).toHaveValue('1')
        await expect(change.getByRole('button', {name: 'Remplacer l’ordre scellé'})).toBeVisible()
        return
      }
      const { fleetLabel } = scenario
      await page.goto(map)
      const roster = page.getByRole('region', { name: 'Forces de ma Maison' })
      await expect(roster.getByRole('heading', { name: 'Mes forces' })).toBeVisible()
      const fleet = roster.getByRole('button').filter({ hasText: fleetLabel })
      await expect(fleet).toContainText('Orbite de Meros')
      await fleet.click()
      const order = page.getByRole('region', { name: 'Ordre orbital' })
      await order.getByLabel('Ordre de la flottille').selectOption('attaquer')
      await order
        .getByRole('button', { name: 'Destination sur la carte' })
        .click()
      await page.getByLabel('Système', { exact: true }).selectOption('')
      await expect(order.getByText('Origine · Meros')).toBeVisible()
      await page
        .getByRole('button', {
          name: 'Orbite de Meros · ' + fleetLabel,
          exact: true,
        })
        .click()
      await expect(
        page.getByRole('status').filter({ hasText: 'Cible indisponible' }),
      ).toBeVisible()
      await page
        .getByRole('button', { name: 'Orbite de Solance', exact: true })
        .focus()
      await page.keyboard.press('Enter')
      await expect(order.getByLabel('Destination')).toHaveValue('solance')
      await expect(page.locator('.order-orbit-trace')).toBeVisible()
      const captures = process.env.OUTRECIEL_V121_CAPTURES
      if (captures) {
        await mkdir(captures, { recursive: true })
        await page
          .locator('.war-table')
          .screenshot({
            path: join(captures, 'Outreciel_V121_Selection_orbitale.png'),
          })
      }
      await page.setViewportSize({ width: 390, height: 850 })
      await order
        .getByRole('button', { name: 'Destination sur la carte' })
        .click()
      await page
        .getByRole('button', { name: 'Annuler le choix orbital' })
        .click()
      await expect(order.getByLabel('Destination')).toHaveValue('solance')
      await order
        .getByRole('button', { name: 'Enregistrer le brouillon' })
        .click()
      await expect(
        order.getByText('Brouillon personnel', { exact: true }),
      ).toBeVisible()
      await expect(
        page
          .getByRole('region', { name: 'Ordre orbital' })
          .getByLabel('Destination'),
      ).toHaveValue('solance')
      await page.goto(base + '/carte')
      await expect(
        page.getByRole('region', { name: 'Ordre orbital' }),
      ).toHaveCount(0)
      await expect(page.locator('.order-orbit-trace')).toHaveCount(0)
      await page.setViewportSize({ width: 1250, height: 940 })
      await page.goto(base + '/jeu/ma-maison?onglet=intendance')
      await page.getByText('Comparer les flux des deux cycles', {exact: true}).click()
      const table = page.getByRole('table', {
        name: 'Flux en crédits par cycle',
      })
      await expect(
        table.getByRole('columnheader', { name: 'Cycle 3' }),
      ).toBeVisible()
      await expect(
        table.getByRole('columnheader', { name: 'Cycle 4' }),
      ).toBeVisible()
      if (captures)
        await table
          .locator('xpath=ancestor::section[1]')
          .screenshot({ path: join(captures, 'Outreciel_V121_Intendance.png') })
    } finally {
      await browser.close()
    }
  } finally {
    app.kill()
    await stop
  }
}
