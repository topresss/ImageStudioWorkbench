import { expect, test } from '@playwright/test'
import { createEmptyPlannerWorkspace, PLANNER_WORKSPACE_KEY } from '../src/components/planner/plannerWorkspaceDraft'
import { OZON_SLOTS } from '../src/lib/ozonKnowledge'

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLz4QAAAABJRU5ErkJggg=='

test('Ozon follows TikTok and preserves product input across reload', async ({ page }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Ozon', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Ozon 商品图设计工作台', exact: true })).toBeVisible()
  const platformLabels = await page.getByRole('button', { name: /^(Amazon|TikTok|Ozon)$/ }).allTextContents()
  expect(platformLabels).toEqual(['Amazon', 'TikTok', 'Ozon'])
  const input = page.getByRole('textbox', { name: '商品名称 / 卖点 / 规格 / 尺寸 / 包装清单', exact: true })
  await input.fill('商品名称：保温杯\n包装：1 个\n尺寸：未提供')
  await expect(page.getByRole('link', { name: '中文官方文档入口' })).toBeVisible()
  await page.reload()
  await expect(input).toHaveValue('商品名称：保温杯\n包装：1 个\n尺寸：未提供')
  await expect(page.getByRole('heading', { name: 'Ozon 商品图设计工作台', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'TikTok', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'TikTok 商品图设计工作台' })).toBeVisible()
})

test('Ozon submits a portrait main image, keeps task metadata and restores the result', async ({ page }) => {
  const draft = createEmptyPlannerWorkspace()
  draft.plannerPlatform = 'ozon'
  draft.listingText = '商品名称：杯子'
  draft.draft.productTitle = '杯子'
  draft.selectedPlanIndex = 0
  draft.seriesStyleGuides.ozon = 'Clean Russian product photography'
  draft.imagePlans = OZON_SLOTS.map((slot) => ({
    slot,
    label: `商品图 ${slot}`,
    planMarkdown: '真实杯子展示',
    prompt: 'A real mug.',
    negativePrompt: 'blur',
  }))
  const profile = {
    id: 'ozon-image-test',
    name: 'Ozon test',
    provider: 'openai',
    timeout: 60,
    codexCli: false,
    apiProxy: false,
    apiMode: 'images',
    model: 'gpt-image-2',
    baseUrl: 'https://image-api.test/v1',
    apiKey: '',
  }
  await page.goto('/manifest.webmanifest')
  await page.evaluate(
    ({ draft, key, profile }) => {
      sessionStorage.setItem(key, JSON.stringify(draft))
      localStorage.setItem(
        'amazon-image-studio',
        JSON.stringify({ state: { settings: { profiles: [profile], activeProfileId: profile.id } }, version: 0 }),
      )
      sessionStorage.setItem(
        'amazon-image-studio-secrets',
        JSON.stringify({ profiles: { [profile.id]: 'test-only-placeholder' } }),
      )
    },
    { draft, key: PLANNER_WORKSPACE_KEY, profile },
  )
  let requestBody: Record<string, unknown> = {}
  await page.route(/(?:https:\/\/image-api\.test\/|\/api-proxy\/https%3A%2F%2Fimage-api\.test)/, async (route) => {
    requestBody = route.request().postDataJSON()
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: [{ b64_json: PNG }], output_format: 'png' }),
    })
  })
  await page.goto('/#/')
  await page
    .getByRole('navigation', { name: '制作阶段' })
    .getByRole('button', { name: /图片制作/ })
    .click()
  await page.getByRole('button', { name: '提交生成', exact: true }).click()
  const versions = page.getByRole('region', { name: '当前图片位版本', exact: true })
  await expect(versions.getByText('已完成', { exact: true })).toHaveCount(1)
  expect(requestBody.size).toBe('1536x2048')
  expect(requestBody.prompt).toContain('Ozon product image production requirements')
  expect(requestBody.prompt).not.toContain('Amazon gallery')
  const task = await page.evaluate(
    async () =>
      new Promise<any>((resolve, reject) => {
        const request = indexedDB.open('amazon-image-studio')
        request.onsuccess = () => {
          const db = request.result
          const read = db.transaction('tasks').objectStore('tasks').getAll()
          read.onsuccess = () => {
            db.close()
            resolve(read.result[0])
          }
          read.onerror = () => reject(read.error)
        }
        request.onerror = () => reject(request.error)
      }),
  )
  expect(task.category.workflow).toBe('ozon-listing')
  expect(task.category.platform).toBe('ozon')
  expect(task.category.amazonSlot).toBe('OZ01')
  await page.reload()
  await page
    .getByRole('navigation', { name: '制作阶段' })
    .getByRole('button', { name: /图片制作/ })
    .click()
  await expect(versions.getByText('已完成', { exact: true })).toHaveCount(1)
  await page.screenshot({ path: 'output/playwright/ozon-production.png', fullPage: true })
})
