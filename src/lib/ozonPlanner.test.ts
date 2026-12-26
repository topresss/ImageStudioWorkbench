import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDefaultOpenAIProfile } from './apiProfiles'
import { normalizeImageSize } from './size'
import { DEFAULT_AMAZON_PROMPT_DRAFT } from './amazonPrompt'
import { callAmazonPlannerApi } from './listingPlannerApi'
import { buildOzonPlanPrompt, isCommerceMainSlot } from './listingPlanner'
import { buildOzonPlannerInstructions, getOzonPlannerChecks, OZON_SLOTS } from './ozonKnowledge'

const payload = () => ({
  product: { title: 'Термокружка', packageIncludes: '1 mug' },
  sellingPoints: ['Крышка'],
  seriesStyleGuide: 'Coherent studio photographs',
  styleCandidates: [{ label: '蓝色', prompt: 'Blue studio', description: '', negativePrompt: '' }],
  imagePlans: [...OZON_SLOTS].reverse().map((slot) => ({
    slot,
    label: slot,
    prompt: 'A real mug. Visible copy: «Крышка».',
    planMarkdown: '中文构图方案',
    negativePrompt: 'blur',
  })),
})

afterEach(() => vi.unstubAllGlobals())

describe('Ozon planning integration', () => {
  for (const apiMode of ['chat', 'responses'] as const) {
    it(`uses the Ozon Russian plan and correct schema through ${apiMode}`, async () => {
      const fetchMock = vi.fn(
        async (_input: RequestInfo | URL, _init?: RequestInit) =>
          new Response(
            JSON.stringify(
              apiMode === 'chat'
                ? { choices: [{ message: { content: JSON.stringify(payload()) } }] }
                : { output_text: JSON.stringify(payload()) },
            ),
            { status: 200 },
          ),
      )
      vi.stubGlobal('fetch', fetchMock)
      const result = await callAmazonPlannerApi({
        listingText: '杯子，无尺寸资料',
        baseDraft: DEFAULT_AMAZON_PROMPT_DRAFT,
        profile: createDefaultOpenAIProfile({ apiMode, apiKey: 'test', timeout: 5 }),
        platform: 'ozon',
        mode: 'aplus',
      })
      expect(result.mode).toBe('listing')
      expect(result.plans.map((plan) => plan.slot)).toEqual(OZON_SLOTS)
      expect(result.plans[0].prompt).toContain('Крышка')
      const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
      const instructions = apiMode === 'chat' ? body.messages[0].content : body.instructions
      expect(instructions).toContain('Ozon Russia')
      expect(instructions).toContain('WITHOUT invented numbers')
      expect(instructions).not.toContain('TikTok Shop US')
      if (apiMode === 'responses') {
        expect(body.text.format.name).toBe('ozon_listing_image_plan')
        expect(body.text.format.schema.properties.imagePlans.minItems).toBe(8)
        expect(body.text.format.schema.properties.imagePlans.items.properties.slot.enum).toEqual(OZON_SLOTS)
      }
    })
  }

  it('rejects duplicated slots rather than treating them as independent images', async () => {
    const bad = payload()
    bad.imagePlans[0].slot = bad.imagePlans[1].slot
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(bad) } }] }))),
    )
    await expect(
      callAmazonPlannerApi({
        listingText: 'mug',
        baseDraft: DEFAULT_AMAZON_PROMPT_DRAFT,
        platform: 'ozon',
        profile: createDefaultOpenAIProfile({ apiMode: 'chat', apiKey: 'test', timeout: 5 }),
      }),
    ).rejects.toThrow('八个不重复')
  })

  it('keeps generation rules Russian when a style reference is attached', () => {
    const prompt = buildOzonPlanPrompt({
      prompt: 'Actual mug',
      slot: 'OZ02',
      negativePrompt: '',
      styleReferenceAttached: true,
    })
    expect(prompt).toContain('Russian copy')
    expect(prompt).toContain('3:4')
    expect(prompt).not.toContain('US-English')
    expect(prompt).not.toContain('Amazon gallery')
    expect(isCommerceMainSlot('ozon', 'OZ01')).toBe(true)
    expect(isCommerceMainSlot('ozon', 'OZ02')).toBe(false)
    expect(isCommerceMainSlot('tiktok', 'TTM01')).toBe(true)
  })

  it('does not mark uninspected final files as compliant', () => {
    expect(normalizeImageSize('2448x3264')).toBe('2448x3264')
    expect(getOzonPlannerChecks('2448x3264', 1)[0].status).toBe('ready')
    expect(getOzonPlannerChecks('2048x2048', 0)[0].status).toBe('missing')
    expect(getOzonPlannerChecks('1536x2048', 0).find((check) => check.label === '成片检查')?.status).toBe('warning')
    expect(buildOzonPlannerInstructions(DEFAULT_AMAZON_PROMPT_DRAFT)).toContain('not an Ozon mandatory image count')
  })
})

describe('Agnes planner request compatibility', () => {
  for (const sendReferenceImages of [true, false]) {
    it(`uses Chat Completions with ${sendReferenceImages ? 'standard image_url parts' : 'text-only content'} even for an old Responses profile`, async () => {
      const fetchMock = vi.fn(
        async (_url: RequestInfo | URL, _init?: RequestInit) =>
          new Response(
            JSON.stringify({
              choices: [{ message: { content: JSON.stringify(payload()) } }],
            }),
            { status: 200 },
          ),
      )
      vi.stubGlobal('fetch', fetchMock)
      const refs = ['data:image/png;base64,reference']
      const result = await callAmazonPlannerApi({
        listingText: '杯子，数量 1 个',
        baseDraft: DEFAULT_AMAZON_PROMPT_DRAFT,
        profile: createDefaultOpenAIProfile({
          baseUrl: 'https://apihub.agnes-ai.com/v1',
          model: 'agnes-2.5-flash',
          apiMode: 'responses',
          apiKey: 'test',
          timeout: 5,
        }),
        platform: 'ozon',
        referenceImageDataUrls: refs,
        sendReferenceImages,
      })
      expect(result.plans).toHaveLength(8)
      const [url, init] = fetchMock.mock.calls[0]
      expect(String(url)).toBe('https://apihub.agnes-ai.com/v1/chat/completions')
      const body = JSON.parse(String(init?.body))
      expect(body.model).toBe('agnes-2.5-flash')
      expect(body.messages[1].role).toBe('user')
      expect(body).not.toHaveProperty('input')
      if (sendReferenceImages) {
        expect(body.messages[1].content[1]).toEqual({ type: 'image_url', image_url: { url: refs[0] } })
        expect(body.messages[1].content.map((part: { type: string }) => part.type)).toEqual(['text', 'image_url'])
      } else {
        expect(typeof body.messages[1].content).toBe('string')
        expect(body.messages[1].content).toContain('no reference images are provided')
        expect(JSON.stringify(body)).not.toContain(refs[0])
      }
      expect(refs).toEqual(['data:image/png;base64,reference'])
    })
  }
})

describe('Agnes non-JSON response recovery', () => {
  const profile = () =>
    createDefaultOpenAIProfile({
      baseUrl: 'https://apihub.agnes-ai.com/v1',
      model: 'agnes-2.5-flash',
      apiMode: 'chat',
      apiKey: 'test',
      timeout: 5,
    })
  const reply = (content: string) =>
    new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })
  const request = () =>
    callAmazonPlannerApi({
      listingText: '杯子，数量 1 个。未提供尺寸。',
      baseDraft: DEFAULT_AMAZON_PROMPT_DRAFT,
      profile: profile(),
      platform: 'ozon',
      sendReferenceImages: false,
      referenceImageDataUrls: ['data:image/png;base64,not-sent'],
    })

  it('recovers the reported English prose response with one correction request', async () => {
    const mock = vi
      .fn(async (_url: RequestInfo | URL, _init?: RequestInit) => reply('The product is a mug.'))
      .mockResolvedValueOnce(reply('The product is a mug.'))
      .mockResolvedValueOnce(reply(JSON.stringify(payload())))
    vi.stubGlobal('fetch', mock)
    const result = await request()
    expect(result.plans.map((plan) => plan.slot)).toEqual(OZON_SLOTS)
    expect(result.formatRepairNotice).toContain('已自动纠正一次')
    expect(mock).toHaveBeenCalledTimes(2)
    const body = JSON.parse(String(mock.mock.calls[1][1]?.body))
    expect(body.messages[0].content).toContain('complete required output JSON schema')
    expect(body.messages.at(-1).content).toContain('ENTIRE corrected plan')
    expect(body.messages[1].content).toContain('no reference images are provided')
    expect(JSON.stringify(body)).not.toContain('not-sent')
    expect(body.model).toBe('agnes-2.5-flash')
  })

  it('extracts valid JSON with a preamble without making another API call', async () => {
    const mock = vi.fn(async () => reply('The product plan follows:\n```json\n' + JSON.stringify(payload()) + '\n```'))
    vi.stubGlobal('fetch', mock)
    expect((await request()).plans).toHaveLength(8)
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('stops after one correction when the model continues returning prose', async () => {
    const mock = vi.fn(async () => reply('The product is a mug, which needs eight images.'))
    vi.stubGlobal('fetch', mock)
    await expect(request()).rejects.toThrow('已自动纠正一次，返回内容仍不符合')
    expect(mock).toHaveBeenCalledTimes(2)
  })

  it('still rejects incomplete slot sets after correction', async () => {
    const incomplete = payload()
    incomplete.imagePlans.pop()
    const mock = vi.fn(async () => reply(JSON.stringify(incomplete)))
    vi.stubGlobal('fetch', mock)
    await expect(request()).rejects.toThrow('返回内容仍不符合')
    expect(mock).toHaveBeenCalledTimes(2)
  })

  it('does not retry authentication failures as a JSON correction', async () => {
    const mock = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Invalid key' } }), { status: 401 }))
    vi.stubGlobal('fetch', mock)
    await expect(request()).rejects.toThrow('HTTP 401')
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('does not start another request if aborted before the correction', async () => {
    const controller = new AbortController()
    const mock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (mock.mock.calls.length === 1) return reply('The product is a mug.')
      if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError')
      return reply(JSON.stringify(payload()))
    })
    vi.stubGlobal('fetch', mock)
    await expect(
      callAmazonPlannerApi({
        listingText: 'mug',
        baseDraft: DEFAULT_AMAZON_PROMPT_DRAFT,
        profile: profile(),
        platform: 'ozon',
        signal: controller.signal,
        onStage: (stage) => {
          if (stage === 'parsing') controller.abort()
        },
      }),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(mock).toHaveBeenCalledTimes(1)
  })
})

describe('Agnes recovery under alternate URL configuration', () => {
  for (const baseUrl of ['apihub.agnes-ai.com/v1', 'https://gateway.example/v1']) {
    it(`executes the correction for ${baseUrl}`, async () => {
      const reply = (content: string) =>
        new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })
      const mock = vi
        .fn(async (_url: RequestInfo | URL, _init?: RequestInit) => reply(JSON.stringify(payload())))
        .mockResolvedValueOnce(reply('The product is a mug.'))
      vi.stubGlobal('fetch', mock)
      const result = await callAmazonPlannerApi({
        listingText: 'mug',
        baseDraft: DEFAULT_AMAZON_PROMPT_DRAFT,
        profile: createDefaultOpenAIProfile({
          baseUrl,
          model: 'agnes-2.5-flash',
          apiMode: 'responses',
          apiKey: 'test',
          timeout: 5,
        }),
        platform: 'ozon',
        sendReferenceImages: false,
      })
      expect(result.plans).toHaveLength(8)
      expect(mock).toHaveBeenCalledTimes(2)
      expect(String(mock.mock.calls[0][0])).toBe(
        `${baseUrl.startsWith('https://') ? baseUrl : 'https://' + baseUrl}/chat/completions`,
      )
      expect(result.formatRepairNotice).toContain('已自动纠正一次')
    })
  }
})
