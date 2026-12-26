/** Extract JSON without fabricating facts or repairing JSON syntax locally. */
export function parsePlannerJson(text: string): Record<string, unknown> {
  const trimmed = text.trim().replace(/^\uFEFF/, '')
  const isObject = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
  const parse = (candidate: string) => {
    try {
      const value: unknown = JSON.parse(candidate)
      return isObject(value) ? value : null
    } catch {
      return null
    }
  }
  const direct = parse(trimmed)
  if (direct) return direct

  // Track JSON strings and escapes so braces in image prompts do not terminate
  // an object. Only accept a complete planner root, never a nested fragment.
  const candidates: Record<string, unknown>[] = []
  let start = -1
  let depth = 0
  let inString = false
  let escaped = false
  for (let index = 0; index < trimmed.length; index++) {
    const char = trimmed[index]
    if (depth === 0) {
      if (char !== '{') continue
      start = index
      depth = 1
      inString = false
      escaped = false
      continue
    }
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') inString = true
    else if (char === '{') depth++
    else if (char === '}') {
      depth--
      if (depth === 0) {
        const value = parse(trimmed.slice(start, index + 1))
        if (value && isObject(value.product) && (Array.isArray(value.imagePlans) || Array.isArray(value.aPlusPlans)))
          candidates.push(value)
      }
    }
  }
  if (candidates.length === 1) return candidates[0]
  throw new Error(
    candidates.length > 1
      ? '接口返回了多个策划 JSON，无法确定应使用哪一份。'
      : '接口返回了普通说明文字、损坏或截断的 JSON，未返回完整的结构化策划。',
  )
}
