import { expect, test } from '@playwright/test'

test('hosted Motion reports confirmed actions with one browser token', async ({ page }) => {
  test.skip(process.env.MOTION_E2E_CLOUD !== '1', 'Usage reporting is enabled in the hosted build.')
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const events: { event: string; browserId?: string }[] = []
  await page.route('**/api/telemetry/motion', async route => {
    expect(route.request().method()).toBe('POST')
    expect(route.request().headers()).not.toHaveProperty('referer')
    events.push(route.request().postDataJSON())
    await route.fulfill({ status: 204 })
  })

  await page.goto('?lang=en')
  await expect.poll(() => events.map(({ event }) => event)).toEqual(['application-opened'])

  const play = page.getByRole('button', { name: 'Play', exact: true })
  const pause = page.getByRole('button', { name: 'Pause', exact: true })
  for (let count = 1; count <= 2; count += 1) {
    await play.click()
    await pause.click()
    await expect.poll(() => events.filter(({ event }) => event === 'playback-started')).toHaveLength(count)
  }

  await page.getByRole('button', { name: 'Show solution', exact: true }).click()
  await expect.poll(() => events.map(({ event }) => event)).toEqual([
    'application-opened', 'playback-started', 'playback-started', 'solution-prepared',
  ])
  const browserId = events[0].browserId
  expect(browserId).toMatch(/^[0-9a-f-]{36}$/)
  for (const entry of events) expect(entry).toEqual({ event: entry.event, browserId })

  await page.reload()
  await expect.poll(() => events.filter(({ event }) => event === 'application-opened')).toEqual([
    { event: 'application-opened', browserId }, { event: 'application-opened', browserId },
  ])
  await page.evaluate(() => localStorage.setItem('stereometry-analytics-operator-v1', '1'))
  await play.click()
  await expect(pause).toBeVisible()
  expect(events.filter(({ event }) => event === 'playback-started')).toHaveLength(2)
})
