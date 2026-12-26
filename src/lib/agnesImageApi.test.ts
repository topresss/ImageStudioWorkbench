import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PARAMS } from '../types'
import { createDefaultOpenAIProfile, normalizeSettings } from './apiProfiles'
import { callImageApi } from './api'
import { callAgnesImage20Api } from './agnesImageApi'

const profile = createDefaultOpenAIProfile({
  id: 'agnes-image-test',
  baseUrl: 'https://apihub.agnes-ai.com/v1',
  model: 'agnes-image-2.0-flash',
  apiMode: 'images',
  apiKey: 'test',
  timeout: 5,
})
const settings = normalizeSettings({ profiles: [profile], activeProfileId: profile.id })
const params = { ...DEFAULT_PARAMS, size: '1024x1024' }
const output = () => new Response(JSON.stringify({ data: [{ b64_json: 'iVBORw0KGgo=' }] }), { status: 200 })
afterEach(() => vi.unstubAllGlobals())

describe('Agnes Image 2.0 native request', () => {
  for (const refs of [[], ['data:image/png;base64,aW1hZ2U=']]) {
    it(`uses JSON generations with ${refs.length} references and omits incompatible numeric/quality fields`, async () => {
      const mock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => output())
      vi.stubGlobal('fetch', mock)
      const result = await callImageApi({ settings, prompt: 'Product style board', params, inputImageDataUrls: refs })
      const [url, init] = mock.mock.calls[0]
      expect(url).toBe('https://apihub.agnes-ai.com/v1/images/generations')
      expect(init?.headers).toMatchObject({ 'Content-Type': 'application/json' })
      const body = JSON.parse(String(init?.body))
      expect(Object.keys(body).sort()).toEqual(['extra_body', 'model', 'prompt', 'size'])
      expect(body.size).toBe('1024x1024')
      expect(body.extra_body.response_format).toBe('b64_json')
      expect(body.extra_body.image).toEqual(refs.length ? refs : undefined)
      expect(body.prompt).toContain('Product style board')
      expect(body).not.toHaveProperty('quality')
      expect(body).not.toHaveProperty('output_compression')
      expect(body).not.toHaveProperty('response_format')
      expect(result.images[0]).toBe('data:image/png;base64,iVBORw0KGgo=')
      expect(result.actualParamsList?.[0]?.output_format).toBe('png')
      expect(result.actualParamsList?.[0]).not.toHaveProperty('quality')
      expect(result.actualParamsList?.[0]).not.toHaveProperty('size')
    })
  }

  it('honors the requested image count without sending an undocumented n field', async () => {
    const mock = vi.fn(async () => output())
    vi.stubGlobal('fetch', mock)
    const result = await callAgnesImage20Api(
      { settings, prompt: 'test', params: { ...params, n: 2 }, inputImageDataUrls: [] },
      profile,
    )
    expect(mock).toHaveBeenCalledTimes(2)
    expect(result.images).toHaveLength(2)
  })

  it('preserves the server error and does not silently retry a possibly billed generation', async () => {
    const mock = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: { message: 'could not convert string to float: auto' } }), {
          status: 400,
        }),
    )
    vi.stubGlobal('fetch', mock)
    await expect(
      callAgnesImage20Api({ settings, prompt: 'test', params, inputImageDataUrls: [] }, profile),
    ).rejects.toThrow('could not convert string to float')
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('does not discard a mask or submit an invalid size', async () => {
    const mock = vi.fn()
    vi.stubGlobal('fetch', mock)
    await expect(
      callAgnesImage20Api(
        { settings, prompt: 'test', params, inputImageDataUrls: [], maskDataUrl: 'data:image/png;base64,bWFzaw==' },
        profile,
      ),
    ).rejects.toThrow('不能忽略遮罩')
    await expect(
      callAgnesImage20Api(
        { settings, prompt: 'test', params: { ...params, size: '1K' }, inputImageDataUrls: [] },
        profile,
      ),
    ).rejects.toThrow('需要像素尺寸')
    expect(mock).not.toHaveBeenCalled()
  })

  it('preserves 3:4 product image size and keeps all product/style references', async () => {
    const mock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => output())
    vi.stubGlobal('fetch', mock)
    const refs = ['data:image/png;base64,cHJvZHVjdA==', 'data:image/png;base64,c3R5bGU=']
    await callAgnesImage20Api(
      { settings, prompt: 'Russian product image', params: { ...params, size: '1536x2048' }, inputImageDataUrls: refs },
      profile,
    )
    const body = JSON.parse(String(mock.mock.calls[0][1]?.body))
    expect(body.size).toBe('1536x2048')
    expect(body.extra_body.image).toEqual(refs)
  })

  it('honors cancellation before any request', async () => {
    const mock = vi.fn()
    vi.stubGlobal('fetch', mock)
    const controller = new AbortController()
    controller.abort()
    await expect(
      callAgnesImage20Api(
        { settings, prompt: 'test', params, inputImageDataUrls: [], signal: controller.signal },
        profile,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(mock).not.toHaveBeenCalled()
  })
})
