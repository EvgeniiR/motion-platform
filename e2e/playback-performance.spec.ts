import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cpus, platform, release } from 'node:os'
import { DRAFT_STORAGE_KEY, type LessonDocument } from '../src/library/storage'

const colors = ['#116b64', '#b7583b', '#334763', '#866542', '#586e38', '#815074', '#3d657a', '#4f634b']

const workload: LessonDocument = {
  version: 1,
  lesson: {
    id: 'playback-performance-road',
    title: 'Восемь участников на дороге',
    parameters: [],
    scene: {
      environment: 'road',
      unit: 'km',
      period: 'hour',
      extent: '240',
      duration: '480',
      landmarks: Array.from({ length: 20 }, (_, index) => ({
        id: 'mark-' + index,
        label: 'Пункт ' + (index + 1),
        at: String(index * 12),
      })),
      actors: colors.map((color, index) => ({
        id: 'rider-' + index,
        name: 'Велосипедист ' + (index + 1),
        glyph: 'cyclist',
        color,
        initial: String(index),
        stages: [
          { id: 'start-' + index, start: { kind: 'time', minutes: '0' }, rate: String(index + 10) },
          { id: 'second-' + index, start: { kind: 'time', minutes: String(20 + index * 8) }, rate: String(index + 11) },
        ],
      })),
    },
    question: { kind: 'position', actorId: 'rider-0', minutes: '120' },
  },
  notes: [],
}

test('warmed playback reports animation frame intervals with the graph open', async ({ page, browser }) => {
  const qaDir = process.env.MOTION_QA_DIR
  test.skip(!qaDir || process.env.MOTION_PROFILE !== '1', 'Performance sampling is run explicitly')
  if (!qaDir) return
  test.setTimeout(60_000)

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(({ key, document }) => {
    localStorage.setItem(key, JSON.stringify(document))
  }, { key: DRAFT_STORAGE_KEY, document: workload })
  await page.goto('/motion/')

  const scene = page.getByTestId('scene-view')
  await expect(scene).toHaveAttribute('data-mode', 'illustrated')
  await expect(scene.locator('[data-actor-id]')).toHaveCount(8)
  await expect(scene.locator('[data-landmark-id]')).toHaveCount(20)
  await page.getByRole('button', { name: 'График', exact: true }).click()
  await expect(page.getByRole('slider', { name: 'График движения' })).toBeVisible()
  const region = page.getByRole('region', { name: 'Управление временем' })
  await region.getByRole('button', { name: 'Воспроизвести', exact: true }).click()
  await expect(region.getByRole('button', { name: 'Пауза', exact: true })).toBeVisible()

  const rider = scene.locator('[data-actor-id="rider-0"]')
  await expect(rider).not.toHaveAttribute('data-position', '0')
  const startPosition = await rider.getAttribute('data-position')
  if (startPosition === null) throw new Error('Playback has no actor coordinate')
  const intervals = await page.evaluate(() => new Promise<number[]>(resolve => {
    const warmUpMilliseconds = 2_000
    const sampleMilliseconds = 30_000
    const deltas: number[] = []
    let warmStart: number
    let sampleStart: number | undefined
    let previous: number

    function frame(timestamp: number) {
      warmStart ??= timestamp
      if (timestamp - warmStart >= warmUpMilliseconds) {
        if (sampleStart === undefined) sampleStart = timestamp
        else deltas.push(timestamp - previous)
        previous = timestamp
      }
      if (sampleStart !== undefined && timestamp - sampleStart >= sampleMilliseconds) resolve(deltas)
      else requestAnimationFrame(frame)
    }

    requestAnimationFrame(frame)
  }))
  await expect(region.getByRole('button', { name: 'Пауза', exact: true })).toBeVisible()
  await expect(rider).not.toHaveAttribute('data-position', startPosition)
  await region.getByRole('button', { name: 'Пауза', exact: true }).click()

  const sorted = [...intervals].sort((a, b) => a - b)
  const percentile = (rank: number) => Number(sorted[Math.ceil(sorted.length * rank) - 1].toFixed(2))
  const report = {
    browser: browser.version(),
    host: { os: platform(), release: release(), cpu: cpus()[0]?.model, logicalCpus: cpus().length },
    viewport: { width: 1440, height: 900 },
    workload: { environment: 'road', actors: 8, landmarks: 20, graph: 'open' },
    methodology: 'Visible page in headless Chromium. Two seconds of warm-up during playback followed by at least 30 seconds of continuous requestAnimationFrame intervals. Intervals include browser scheduling.',
    frameIntervals: {
      samples: sorted.length,
      sampleDurationMs: Number(intervals.reduce((sum, value) => sum + value, 0).toFixed(1)),
      p50Ms: percentile(0.50),
      p95Ms: percentile(0.95),
      p99Ms: percentile(0.99),
      maxMs: percentile(1),
      over20Ms: intervals.filter(value => value > 20).length,
      over35Ms: intervals.filter(value => value > 35).length,
    },
  }
  await writeFile(join(qaDir, 'playback-performance.json'), JSON.stringify(report, null, 2) + '\n')
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: join(qaDir, 'playback-workload.png') })
  console.log(report)
})

test.describe('touch response sample', () => {
  test.use({ hasTouch: true, viewport: { width: 1024, height: 768 } })
  test('measures the schematic touch path on an emulated board', async ({ page, browser }) => {
    const qaDir = process.env.MOTION_QA_DIR
    test.skip(!qaDir || process.env.MOTION_PROFILE !== '1', 'Performance sampling is run explicitly')
    if (!qaDir) return

    const client = await page.context().newCDPSession(page)
    await client.send('Emulation.setEmulatedMedia', { features: [
      { name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' },
      { name: 'hover', value: 'none' }, { name: 'any-hover', value: 'none' },
    ] })
    await page.goto('/motion/')
    const scene = page.getByTestId('scene-view')
    const schematic = page.getByRole('button', { name: 'Схема', exact: true })
    const illustrated = page.getByRole('button', { name: 'Иллюстрация', exact: true })
    await schematic.tap()
    await illustrated.tap()

    const samples: number[] = []
    for (let index = 0; index < 16; index++) {
      const result = await scene.evaluateHandle(element => {
        let began: number | undefined
        function touch(event: PointerEvent) {
          if (event.pointerType === 'touch') began = event.timeStamp
        }
        const sample = new Promise<number>((resolve) => {
          const observer = new MutationObserver(() => {
            const start = began
            if (start === undefined) return
            observer.disconnect()
            document.removeEventListener('pointerdown', touch, true)
            requestAnimationFrame(() => requestAnimationFrame(end => resolve(end - start)))
          })
          observer.observe(element, { attributeFilter: ['data-mode'] })
          document.addEventListener('pointerdown', touch, true)
        })
        return { sample }
      })
      await (index % 2 === 0 ? schematic : illustrated).tap()
      samples.push(await result.evaluate(({ sample }) => sample))
      await result.dispose()
    }
    const sorted = [...samples].sort((a, b) => a - b)
    const report = {
      browser: browser.version(),
      viewport: { width: 1024, height: 768 },
      methodology: 'Emulated touch input on a paused road scene. After two warm-up taps, measure browser pointer event timestamp to the second animation frame after the SVG mode change.',
      touchSamples: samples.length,
      p50Ms: Number(sorted[7].toFixed(2)),
      p95Ms: Number(sorted[Math.ceil(sorted.length * 0.95) - 1].toFixed(2)),
      samplesMs: samples.map(value => Number(value.toFixed(2))),
    }
    await writeFile(join(qaDir, 'touch-response-board.json'), JSON.stringify(report, null, 2) + '\n')
    console.log(report)
  })
})
