import { describe, expect, it } from 'vitest'
import { addressKey } from '@/lib/address'

describe('addressKey', () => {
  const base = { street: '123 North Main Street', apt: 'Apt 4B', city: 'Springfield', state: 'IL', zip: '62704' }

  it('treats common spellings of the same address as one property', () => {
    expect(addressKey(base)).toBe(
      addressKey({ street: '123 N. Main St', apt: '#4b', city: 'springfield', state: 'il', zip: '62704-1234' }),
    )
  })

  it('keeps different units apart', () => {
    expect(addressKey(base)).not.toBe(addressKey({ ...base, apt: '5B' }))
  })

  it('keeps different zips apart', () => {
    expect(addressKey(base)).not.toBe(addressKey({ ...base, zip: '62705' }))
  })
})
