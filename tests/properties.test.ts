import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  addPropertyForUser,
  addRecord,
  getPropertyForUser,
  getReleaseRequest,
  moveOut,
  respondToRelease,
  visibleRecords,
} from '@/lib/properties'
import { fakeNotifier, freshDb } from './helpers'

let sql: Awaited<ReturnType<typeof freshDb>>
afterAll(async () => {
  await sql?.end()
})

const home = { street: '12 Oak Street', apt: '', city: 'Austin', state: 'TX', zip: '78701' }
const sameHomeTypedDifferently = { street: '12 oak st.', apt: '', city: 'austin', state: 'tx', zip: '78701' }

async function user(name: string) {
  const [u] = await sql<{ id: string }[]>`
    insert into users (email, name, phone) values (${name.toLowerCase() + '@example.com'}, ${name}, '+15550000000')
    returning id`
  return u.id
}
const titles = async (userId: string, propertyId: string) =>
  (await visibleRecords(sql, userId, propertyId)).map((r) => r.title)
const tokenFrom = (text: string) => text.match(/\/release\/([\w-]+)/)![1]

beforeEach(async () => {
  await sql?.end()
  sql = await freshDb()
})

describe('adding a property', () => {
  it('creates a new property and makes the user its owner', async () => {
    const ann = await user('Ann')
    const { notifier, sent } = fakeNotifier()
    const r = await addPropertyForUser(sql, notifier, ann, home, '2024-01-01')
    expect(r.outcome).toBe('created')
    expect((await getPropertyForUser(sql, ann, r.property.id))?.isCurrentOwner).toBe(true)
    expect(sent).toEqual([])
  })

  it('does nothing when the owner adds their own address again', async () => {
    const ann = await user('Ann')
    const { notifier } = fakeNotifier()
    await addPropertyForUser(sql, notifier, ann, home, '2024-01-01')
    const again = await addPropertyForUser(sql, notifier, ann, sameHomeTypedDifferently, '2024-02-01')
    expect(again.outcome).toBe('already_owner')
  })

  it('current owner is someone else: new owner associates, old owner is asked by email and text', async () => {
    const ann = await user('Ann')
    const ben = await user('Ben')
    const { notifier, sent } = fakeNotifier()
    const { property } = await addPropertyForUser(sql, notifier, ann, home, '2020-01-01')
    await addRecord(sql, ann, property.id, { title: 'New roof', recordDate: '2021-06-01' })

    const r = await addPropertyForUser(sql, notifier, ben, sameHomeTypedDifferently, '2024-03-01')
    expect(r.outcome).toBe('associated_pending')
    expect(r.property.id).toBe(property.id)
    expect(sent.map((s) => [s.kind, s.to])).toEqual([
      ['email', 'ann@example.com'],
      ['sms', '+15550000000'],
    ])
    expect((await getPropertyForUser(sql, ann, property.id))?.isCurrentOwner).toBe(false)
    expect((await getPropertyForUser(sql, ben, property.id))?.pendingReleaseFromPriorOwner).toBe(true)

    await addRecord(sql, ben, property.id, { title: 'Water heater', recordDate: '2024-04-01' })
    expect(await titles(ben, property.id)).toEqual(['Water heater'])
    expect(await titles(ann, property.id)).toEqual(['New roof'])
  })

  it('prior owner releasing from the link shows the new owner the history', async () => {
    const ann = await user('Ann')
    const ben = await user('Ben')
    const { notifier, sent } = fakeNotifier()
    const { property } = await addPropertyForUser(sql, notifier, ann, home, '2020-01-01')
    await addRecord(sql, ann, property.id, { title: 'New roof', recordDate: '2021-06-01' })
    await addPropertyForUser(sql, notifier, ben, home, '2024-03-01')

    const token = tokenFrom(sent[0].text)
    expect(await getReleaseRequest(sql, token)).toMatchObject({ state: 'pending' })
    expect(await respondToRelease(sql, token, true)).toMatchObject({ state: 'released' })
    expect(await titles(ben, property.id)).toEqual(['New roof'])
    // Answering twice changes nothing.
    expect(await respondToRelease(sql, token, false)).toMatchObject({ state: 'released' })
  })

  it('declining keeps the history hidden', async () => {
    const ann = await user('Ann')
    const ben = await user('Ben')
    const { notifier, sent } = fakeNotifier()
    const { property } = await addPropertyForUser(sql, notifier, ann, home, '2020-01-01')
    await addRecord(sql, ann, property.id, { title: 'New roof', recordDate: '2021-06-01' })
    await addPropertyForUser(sql, notifier, ben, home, '2024-03-01')
    expect(await respondToRelease(sql, tokenFrom(sent[0].text), false)).toMatchObject({ state: 'declined' })
    expect(await titles(ben, property.id)).toEqual([])
  })

  it('a request older than 30 days expires and cannot be released', async () => {
    const ann = await user('Ann')
    const ben = await user('Ben')
    const { notifier, sent } = fakeNotifier()
    await addPropertyForUser(sql, notifier, ann, home, '2020-01-01')
    await addPropertyForUser(sql, notifier, ben, home, '2024-03-01')
    await sql`update release_requests set sent_at = now() - interval '31 days'`
    expect(await respondToRelease(sql, tokenFrom(sent[0].text), true)).toMatchObject({ state: 'expired' })
  })

  it('no current owner, released in advance: new owner associates and sees history, nobody is asked', async () => {
    const ann = await user('Ann')
    const ben = await user('Ben')
    const { notifier, sent } = fakeNotifier()
    const { property } = await addPropertyForUser(sql, notifier, ann, home, '2020-01-01')
    await addRecord(sql, ann, property.id, { title: 'New roof', recordDate: '2021-06-01' })
    await moveOut(sql, ann, property.id, true, '2023-12-31')

    const r = await addPropertyForUser(sql, notifier, ben, home, '2024-03-01')
    expect(r.outcome).toBe('associated_released')
    expect(sent).toEqual([])
    expect(await titles(ben, property.id)).toEqual(['New roof'])
  })

  it('no current owner, not released: new owner associates without history and the last owner is asked', async () => {
    const ann = await user('Ann')
    const ben = await user('Ben')
    const { notifier, sent } = fakeNotifier()
    const { property } = await addPropertyForUser(sql, notifier, ann, home, '2020-01-01')
    await addRecord(sql, ann, property.id, { title: 'New roof', recordDate: '2021-06-01' })
    await moveOut(sql, ann, property.id, false, '2023-12-31')

    const r = await addPropertyForUser(sql, notifier, ben, home, '2024-03-01')
    expect(r.outcome).toBe('associated_pending')
    expect(sent[0].to).toBe('ann@example.com')
    expect(await titles(ben, property.id)).toEqual([])
  })

  it('an advance release goes to the next owner only, not to everyone after', async () => {
    const [ann, ben, cat] = [await user('Ann'), await user('Ben'), await user('Cat')]
    const { notifier } = fakeNotifier()
    const { property } = await addPropertyForUser(sql, notifier, ann, home, '2020-01-01')
    await addRecord(sql, ann, property.id, { title: 'New roof', recordDate: '2021-06-01' })
    await moveOut(sql, ann, property.id, true, '2022-01-01')
    await addPropertyForUser(sql, notifier, ben, home, '2022-02-01')
    await addRecord(sql, ben, property.id, { title: 'Fence', recordDate: '2023-01-01' })

    // Ben never releases; Cat sees neither Ann's nor Ben's history.
    await addPropertyForUser(sql, notifier, cat, home, '2024-03-01')
    expect(await titles(cat, property.id)).toEqual([])
  })

  it("releases chain: if Ben releases, Cat also sees what Ann had released to Ben", async () => {
    const [ann, ben, cat] = [await user('Ann'), await user('Ben'), await user('Cat')]
    const { notifier, sent } = fakeNotifier()
    const { property } = await addPropertyForUser(sql, notifier, ann, home, '2020-01-01')
    await addRecord(sql, ann, property.id, { title: 'New roof', recordDate: '2021-06-01' })
    await moveOut(sql, ann, property.id, true, '2022-01-01')
    await addPropertyForUser(sql, notifier, ben, home, '2022-02-01')
    await addRecord(sql, ben, property.id, { title: 'Fence', recordDate: '2023-01-01' })
    await addPropertyForUser(sql, notifier, cat, home, '2024-03-01')
    await respondToRelease(sql, tokenFrom(sent.find((s) => s.kind === 'email')!.text), true)
    expect(await titles(cat, property.id)).toEqual(['Fence', 'New roof'])
  })

  it('a prior owner cannot add records and never sees the new owner’s records', async () => {
    const ann = await user('Ann')
    const ben = await user('Ben')
    const { notifier } = fakeNotifier()
    const { property } = await addPropertyForUser(sql, notifier, ann, home, '2020-01-01')
    await addPropertyForUser(sql, notifier, ben, home, '2024-03-01')
    await expect(addRecord(sql, ann, property.id, { title: 'x', recordDate: '2024-05-01' })).rejects.toThrow()
    await addRecord(sql, ben, property.id, { title: 'Water heater', recordDate: '2024-04-01' })
    expect(await titles(ann, property.id)).toEqual([])
  })

  it('someone who never owned the property cannot open it', async () => {
    const ann = await user('Ann')
    const eve = await user('Eve')
    const { notifier } = fakeNotifier()
    const { property } = await addPropertyForUser(sql, notifier, ann, home, '2020-01-01')
    expect(await getPropertyForUser(sql, eve, property.id)).toBeNull()
  })
})
