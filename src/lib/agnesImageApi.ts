import type { ApiProfile, ImageApiResponse } from '../types'
import { buildApiUrl, readClientDevProxyConfig, shouldUseApiProxy } from './devProxy'
import { parseImagesApiResponse } from './openaiCompatibleImageApi'
import {
  assertImageInputPayloadSize,
  createLinkedAbortController,
  getApiErrorMessage,
  getDataUrlDecodedByteSize,
  type CallApiOptions,
  type CallApiResult,
} from './imageApiShared'

export function isAgnesImage20Profile(profile: Pick<ApiProfile, 'model'>): boolean {
  return profile.model.trim().toLowerCase() === 'agnes-image-2.0-flash'
}

// Agnes Image 2.0's image-to-image contract is JSON /images/generations,
// NOT the OpenAI multipart /images/edits contract. Only documented fields go on
// the wire; quality/moderation/compression must not be coerced into fake numbers.
export async function callAgnesImage20Api(opts: CallApiOptions, profile: ApiProfile): Promise<CallApiResult> {
  if (opts.maskDataUrl)
    throw new Error('Agnes Image 2.0 接口没有已确认的独立遮罩参数，不能忽略遮罩执行。请改用支持遮罩编辑的生图配置。')
  const size = opts.params.size === 'auto' ? '1024x1024' : opts.params.size.trim()
  const match = /^(\d+)x(\d+)$/i.exec(size)
  if (!match || Number(match[1]) <= 0 || Number(match[2]) <= 0)
    throw new Error('Agnes Image 2.0 需要像素尺寸，例如 1024x1024；请重新选择尺寸。')
  const count = opts.params.n
  if (!Number.isInteger(count) || count < 1 || count > 10) throw new Error('生图数量必须是 1–10 的整数。')
  assertImageInputPayloadSize(
    opts.inputImageDataUrls.reduce((bytes, value) => bytes + getDataUrlDecodedByteSize(value), 0),
  )
  const proxy = readClientDevProxyConfig()
  const endpoint = buildApiUrl(
    profile.baseUrl,
    'images/generations',
    proxy,
    shouldUseApiProxy(profile.apiProxy, proxy, profile.baseUrl),
  )
  const linked = createLinkedAbortController(profile.timeout, opts.signal)
  const results: CallApiResult[] = []
  try {
    for (let index = 0; index < count; index++) {
      linked.controller.signal.throwIfAborted()
      const response = await fetch(endpoint, {
        method: 'POST',
        cache: 'no-store',
        signal: linked.controller.signal,
        headers: { Authorization: `Bearer ${profile.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: profile.model.trim(),
          prompt: opts.prompt,
          size,
          extra_body: {
            response_format: 'b64_json',
            ...(opts.inputImageDataUrls.length ? { image: opts.inputImageDataUrls } : {}),
          },
        }),
      })
      if (!response.ok) throw new Error(`Agnes 生图 HTTP ${response.status}: ${await getApiErrorMessage(response)}`)
      const payload = (await response.json()) as ImageApiResponse
      // The endpoint returns its default file format; do not label it JPEG just
      // because the generic UI's requested output_format happened to be JPEG.
      if (Array.isArray(payload.data)) {
        payload.data = payload.data.map((item) => {
          if (typeof item.b64_json !== 'string' || item.b64_json.startsWith('data:')) return item
          const mime = item.b64_json.startsWith('/9j/')
            ? 'image/jpeg'
            : item.b64_json.startsWith('UklGR')
              ? 'image/webp'
              : 'image/png'
          return { ...item, b64_json: `data:${mime};base64,${item.b64_json}` }
        })
      }
      results.push(await parseImagesApiResponse(payload, 'image/png', linked.controller.signal))
    }
    return {
      images: results.flatMap((result) => result.images),
      actualParamsList: results.flatMap((result) =>
        result.images.map((image, index) => {
          const actual = result.actualParamsList?.[index] ?? result.actualParams
          const format = image.startsWith('data:image/png;')
            ? ('png' as const)
            : image.startsWith('data:image/jpeg;')
              ? ('jpeg' as const)
              : image.startsWith('data:image/webp;')
                ? ('webp' as const)
                : undefined
          return { ...actual, ...(format ? { output_format: format } : {}) }
        }),
      ),
      revisedPrompts: results.flatMap((result) => result.revisedPrompts ?? result.images.map(() => undefined)),
      rawImageUrls: results.flatMap((result) => result.rawImageUrls ?? []),
    }
  } finally {
    linked.cleanup()
  }
}
