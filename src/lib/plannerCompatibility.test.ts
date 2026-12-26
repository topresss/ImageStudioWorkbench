import { describe, expect, it } from 'vitest'
import { createDefaultOpenAIProfile } from './apiProfiles'
import { getPlannerCompatibilityError, isAgnesPlannerProfile, formatPlannerOutputFailure } from './plannerCompatibility'

const profile = createDefaultOpenAIProfile({
  baseUrl: 'https://apihub.agnes-ai.com/v1',
  model: 'agnes-2.5-flash',
  apiMode: 'chat',
})

describe('Agnes message validation diagnostics', () => {
  const error = new Error(
    "HTTP 400: 203 validation errors for ChatCompletionRequest. role user. input_value={'type': 'unknown'}",
  )
  it('explains image validation without changing the user role or pretending JSON was generated', () => {
    const message = getPlannerCompatibilityError(error, profile, true)!
    expect(message).toContain('取消勾选')
    expect(message).toContain('不是策划 JSON')
    expect(message).toContain('不会把 user 角色改成 assistant')
    expect(message).toContain('生图参考图会保留')
  })
  it('does not suggest dropping images again for a failed text-only request', () => {
    expect(getPlannerCompatibilityError(error, profile, false)).toContain('当前已使用纯文字')
    expect(getPlannerCompatibilityError(error, profile, false)).not.toContain('取消勾选')
  })
  it('does not rewrite authentication or JSON schema errors', () => {
    expect(getPlannerCompatibilityError(new Error('HTTP 401: invalid key'), profile, true)).toBeNull()
    expect(getPlannerCompatibilityError(new Error('Ozon 策划必须包含八个图片位'), profile, true)).toBeNull()
  })
  it('only applies the Agnes transport policy to its exact official hostname', () => {
    expect(isAgnesPlannerProfile(profile)).toBe(true)
    expect(isAgnesPlannerProfile({ baseUrl: 'https://apihub.agnes-ai.com.evil.example/v1' })).toBe(false)
    expect(isAgnesPlannerProfile({ baseUrl: 'https://other.example/v1' })).toBe(false)
    expect(isAgnesPlannerProfile({ baseUrl: '' })).toBe(false)
  })
})

describe('Agnes profile normalization and output diagnostics', () => {
  it('recognizes a bare official URL and an Agnes model on a proxy without changing the target URL', () => {
    expect(isAgnesPlannerProfile({ baseUrl: 'apihub.agnes-ai.com/v1' })).toBe(true)
    expect(isAgnesPlannerProfile({ baseUrl: ' https://APIHUB.AGNES-AI.COM/v1 ' })).toBe(true)
    expect(isAgnesPlannerProfile({ baseUrl: 'https://gateway.example/v1', model: 'agnes-2.5-flash' })).toBe(true)
    expect(isAgnesPlannerProfile({ baseUrl: 'https://gateway.example/v1', model: 'other-model' })).toBe(false)
  })
  it('reports real output and retry state while removing API secrets', () => {
    const secret = 'agnes-test-secret-value'
    const message = formatPlannerOutputFailure({
      profile: { ...profile, apiKey: secret },
      model: 'agnes-2.5-flash',
      useChat: true,
      repaired: true,
      reason: 'Missing OZ08',
      firstText: `The product is a mug. ${secret}`,
      latestText: `Authorization: Bearer ${secret} invalid JSON`,
    })
    expect(message).toContain('JSON恢复 v3')
    expect(message).toContain('实际模型：agnes-2.5-flash')
    expect(message).toContain('已执行 1 次')
    expect(message).toContain('The product is a mug.')
    expect(message).toContain('Missing OZ08')
    expect(message).not.toContain(secret)
  })
  it('bounds long outputs and retains their ending for truncation diagnosis', () => {
    const message = formatPlannerOutputFailure({
      profile,
      model: 'agnes-2.5-flash',
      useChat: true,
      repaired: false,
      reason: 'invalid',
      firstText: 'start-' + 'x'.repeat(10000) + '-ending',
    })
    expect(message.length).toBeLessThan(2400)
    expect(message).toContain('-ending')
    expect(message).toContain('未执行')
  })
})
