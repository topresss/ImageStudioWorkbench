import type { ApiProfile } from '../types'

export function isAgnesPlannerProfile(
  profile: Pick<ApiProfile, 'baseUrl'> & Partial<Pick<ApiProfile, 'model'>>,
): boolean {
  // Proxy/custom profiles can use the same Agnes model under another host.
  // Preserve their base URL; only select the model's chat protocol and recovery.
  if (/^agnes-\d/i.test(profile.model?.trim() ?? '')) return true
  const base = profile.baseUrl.trim()
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(base) ? base : `https://${base}`)
    return url.hostname.toLowerCase() === 'apihub.agnes-ai.com'
  } catch {
    return false
  }
}

export function formatPlannerOutputFailure(options: {
  profile: ApiProfile
  model: string
  reason: string
  firstText: string
  latestText?: string
  repaired: boolean
  useChat: boolean
}): string {
  const redact = (text: string) => {
    let value = options.profile.apiKey ? text.split(options.profile.apiKey).join('[密钥已隐藏]') : text
    value = value
      .replace(/Bearer\s+[^\s"'<>]+/gi, 'Bearer [已隐藏]')
      .replace(/\bsk-[a-zA-Z0-9_-]{8,}/g, '[密钥已隐藏]')
      .replace(/([?&](?:api_?key|token|access_token)=)[^&\s"']+/gi, '$1[已隐藏]')
    if (value.length <= 1800) return value
    return `${value.slice(0, 1200)}\n…（中间已省略）…\n${value.slice(-500)}`
  }
  return [
    options.repaired
      ? '策划格式恢复失败：已自动纠正一次，返回内容仍不符合完整策划结构。'
      : '策划格式校验失败：接口未返回完整的结构化策划。',
    `诊断版本：JSON恢复 v3\n实际模型：${options.model}\n实际协议：${options.useChat ? 'Chat Completions' : 'Responses'}\n自动纠正：${options.repaired ? '已执行 1 次' : '未执行（非 Agnes 配置）'}`,
    `校验原因：${redact(options.reason)}`,
    `首次返回摘要：\n${redact(options.firstText)}`,
    options.latestText === undefined ? '' : `纠正后返回摘要：\n${redact(options.latestText)}`,
    '原有方案和参考图已保留。可复制此错误详情用于排查，不需要提供 API Key。',
  ]
    .filter(Boolean)
    .join('\n\n')
}

export function getPlannerCompatibilityError(
  error: unknown,
  profile: ApiProfile,
  sentReferences: boolean,
): string | null {
  const message = error instanceof Error ? error.message : String(error)
  // A union validation error can mention a rejected user role even when the role
  // is valid. Keep user messages as user; never "fix" it by changing their role.
  if (
    isAgnesPlannerProfile(profile) &&
    /HTTP 400/i.test(message) &&
    /ChatCompletionRequest|validation errors/i.test(message) &&
    /unknown|image_url/i.test(message)
  ) {
    return [
      'Agnes 拒绝了图文消息格式，请求尚未进入策划生成。这不是策划 JSON 缺少字段。',
      sentReferences
        ? '请取消勾选「策划时发送参考图」，先用纯文字策划验证接口。该模式不会读取参考图，请在商品资料中补全颜色、结构、数量及尺寸；生图参考图会保留。'
        : '当前已使用纯文字 Chat Completions，请核对接口配置；若仍报错，需要 Agnes 排查网关的消息转换。',
      '工作台未发送 unknown 类型，也不会把 user 角色改成 assistant。',
      `原始错误摘要：${message.slice(0, 1000)}`,
    ].join('\n\n')
  }
  return null
}
