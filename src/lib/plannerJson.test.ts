import { describe, expect, it } from 'vitest'
import { parsePlannerJson } from './plannerJson'

const plan = { product: { title: 'Кружка' }, imagePlans: [{ prompt: 'Label {example}, quote "word" and slash \\' }] }

describe('planner JSON extraction', () => {
  it('accepts raw planner JSON and a BOM', () => {
    expect(parsePlannerJson('\uFEFF' + JSON.stringify(plan))).toEqual(plan)
  })
  it('extracts a complete plan from prose and a fenced JSON block', () => {
    expect(parsePlannerJson('The product is a mug.\n```json\n' + JSON.stringify(plan) + '\n```\nDone.')).toEqual(plan)
  })
  it('preserves braces, escaped quotes and Russian text inside prompts', () => {
    expect(parsePlannerJson('Plan: ' + JSON.stringify(plan))).toEqual(plan)
  })
  it.each(['The product is a mug.', '', 'null', '[1,2]', '{"product":{"title":"mug"},"imagePlans":['])(
    'rejects prose or incomplete JSON without inventing data: %s',
    (text) => {
      expect(() => parsePlannerJson(text)).toThrow('未返回完整')
    },
  )
  it('rejects two competing planner objects rather than silently choosing', () => {
    expect(() => parsePlannerJson(JSON.stringify(plan) + '\n' + JSON.stringify(plan))).toThrow('多个策划 JSON')
  })
})
