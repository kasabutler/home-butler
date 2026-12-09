import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { as, freshDb, person } from './db.js'

let sql
beforeEach(async () => {
  await sql?.end()
  sql = await freshDb()
})
afterAll(async () => {
  await sql?.end()
})

const home = ['12 Oak Street', '', 'Austin', 'TX', '78701']
const sameHomeTypedDifferently = ['12 oak st.', '', 'austin', 'tx', '78701-0001']

const addProperty = (user, a = home) =>
  as(sql, user, async (tx) => (await tx`select add_property(${a[0]}, ${a[1]}, ${a[2]}, ${a[3]}, ${a[4]}) as r`)[0].r)
const addRecord = (user, prop, title, date) =>
  as(sql, user, (tx) => tx`select add_record(${prop}, ${title}, '', ${date}::date)`)
const titles = (user, prop) =>
  as(sql, user, async (tx) => (await tx`select title from visible_records(${prop})`).map((r) => r.title))
const detail = (user, prop) => as(sql, user, async (tx) => (await tx`select property_detail(${prop}) as d`)[0].d)
const moveOut = (user, prop, release) => as(sql, user, (tx) => tx`select move_out(${prop}, ${release})`)
const requestsFor = (user) => as(sql, user, (tx) => tx`select * from my_release_requests()`)
const respond = (user, req, release) =>
  as(sql, user, async (tx) => (await tx`select respond_release(${req}, ${release}) as s`)[0].s)
/** Pretend ownership began earlier, so records can be dated before the next owner arrives. */
const backdate = (user, prop, start, end = null) =>
  sql`update property_associations set start_date = ${start}::date, end_date = coalesce(${end}::date, end_date)
      where user_id = ${user} and property_id = ${prop} and (end_date is null or ${end}::date is not null)`

describe('address matching', () => {
  const key = async (street, apt, zip) => (await sql`select hb_address_key(${street}, ${apt}, ${zip}) as k`)[0].k
  it('treats common spellings of the same address as one', async () => {
    expect(await key('123 North Main Street', 'Apt 4B', '62704')).toBe(await key('123 N. Main St', '#4b', '62704-1234'))
  })
  it('keeps different units and zips apart', async () => {
    expect(await key('123 Main St', '4B', '62704')).not.toBe(await key('123 Main St', '5B', '62704'))
    expect(await key('123 Main St', '', '62704')).not.toBe(await key('123 Main St', '', '62705'))
  })
})

describe('who can call what', () => {
  it('signed-out visitors cannot call anything', async () => {
    await expect(as(sql, null, (tx) => tx`select * from my_properties()`)).rejects.toThrow(/permission denied/)
  })
  it('signed in without finishing signup cannot add a property', async () => {
    const ann = await person(sql, 'Ann', { profile: false })
    await expect(addProperty(ann)).rejects.toThrow(/Finish signing up/)
  })
  it('the app cannot read the tables directly, and sees only its own profile', async () => {
    const ann = await person(sql, 'Ann')
    await person(sql, 'Ben')
    await addProperty(ann)
    await expect(as(sql, ann, (tx) => tx`select * from properties`)).rejects.toThrow(/permission denied/)
    expect((await as(sql, ann, (tx) => tx`select name from profiles`)).map((r) => r.name)).toEqual(['Ann'])
  })
  it('a newly signed-in person can create, read and change their own profile, and no one else\'s', async () => {
    const cat = await person(sql, 'Cat', { profile: false })
    const ben = await person(sql, 'Ben')
    await as(sql, cat, (tx) => tx`insert into profiles (id, email, name, phone) values (${cat}, 'cat@example.com', 'Cat', '+15550000001')`)
    expect((await as(sql, cat, (tx) => tx`select name from profiles`)).map((r) => r.name)).toEqual(['Cat'])
    await as(sql, cat, (tx) => tx`update profiles set name = 'Cathy' where id = ${cat}`)
    expect((await as(sql, cat, (tx) => tx`select name from profiles`)).map((r) => r.name)).toEqual(['Cathy'])
    await expect(as(sql, cat, (tx) => tx`insert into profiles (id, email, name, phone) values (${ben}, 'x@example.com', 'X', '+15550000002')`)).rejects.toThrow()
    await expect(as(sql, null, (tx) => tx`select * from profiles`)).rejects.toThrow(/permission denied/)
  })
  it('rejects a bad zip or state', async () => {
    const ann = await person(sql, 'Ann')
    await expect(addProperty(ann, ['1 A St', '', 'X', 'TX', '123'])).rejects.toThrow(/zip/)
    await expect(addProperty(ann, ['1 A St', '', 'X', 'Texas', '78701'])).rejects.toThrow(/state/)
  })
})

describe('adding a property', () => {
  it('creates a new property and makes the user its owner', async () => {
    const ann = await person(sql, 'Ann')
    const r = await addProperty(ann)
    expect(r.outcome).toBe('created')
    expect((await detail(ann, r.property_id)).is_current_owner).toBe(true)
    expect((await as(sql, ann, (tx) => tx`select * from my_properties()`)).length).toBe(1)
  })

  it('does nothing when the owner adds their own address again', async () => {
    const ann = await person(sql, 'Ann')
    await addProperty(ann)
    expect((await addProperty(ann, sameHomeTypedDifferently)).outcome).toBe('already_owner')
  })

  it('someone else is current owner: new owner joins without history, old owner gets a request', async () => {
    const [ann, ben] = [await person(sql, 'Ann'), await person(sql, 'Ben')]
    const { property_id: p } = await addProperty(ann)
    await backdate(ann, p, '2020-01-01')
    await addRecord(ann, p, 'New roof', '2021-06-01')

    const r = await addProperty(ben, sameHomeTypedDifferently)
    expect(r).toMatchObject({ outcome: 'associated_pending', property_id: p })
    expect(r.request_id).toBeTruthy()
    expect((await detail(ann, p)).is_current_owner).toBe(false)
    expect((await detail(ben, p)).waiting_on_release).toBe(true)
    expect(await titles(ben, p)).toEqual([])
    expect(await titles(ann, p)).toEqual(['New roof'])
    expect((await requestsFor(ann)).map((q) => q.new_owner)).toEqual(['Ben'])
  })

  it('releasing shows the new owner the history; answering twice changes nothing', async () => {
    const [ann, ben] = [await person(sql, 'Ann'), await person(sql, 'Ben')]
    const { property_id: p } = await addProperty(ann)
    await backdate(ann, p, '2020-01-01')
    await addRecord(ann, p, 'New roof', '2021-06-01')
    const { request_id } = await addProperty(ben)

    await expect(respond(ben, request_id, true)).rejects.toThrow(/not found/)
    expect(await respond(ann, request_id, true)).toBe('released')
    expect(await titles(ben, p)).toEqual(['New roof'])
    expect(await respond(ann, request_id, false)).toBe('released')
    expect(await requestsFor(ann)).toEqual([])
  })

  it('declining keeps the history hidden', async () => {
    const [ann, ben] = [await person(sql, 'Ann'), await person(sql, 'Ben')]
    const { property_id: p } = await addProperty(ann)
    await backdate(ann, p, '2020-01-01')
    await addRecord(ann, p, 'New roof', '2021-06-01')
    const { request_id } = await addProperty(ben)
    expect(await respond(ann, request_id, false)).toBe('declined')
    expect(await titles(ben, p)).toEqual([])
  })

  it('a request older than 30 days expires', async () => {
    const [ann, ben] = [await person(sql, 'Ann'), await person(sql, 'Ben')]
    await addProperty(ann)
    const { request_id } = await addProperty(ben)
    await sql`update release_requests set created_at = now() - interval '31 days'`
    expect(await requestsFor(ann)).toEqual([])
    expect(await respond(ann, request_id, true)).toBe('expired')
  })

  it('no current owner, released in advance: new owner sees history and nobody is asked', async () => {
    const [ann, ben] = [await person(sql, 'Ann'), await person(sql, 'Ben')]
    const { property_id: p } = await addProperty(ann)
    await backdate(ann, p, '2020-01-01')
    await addRecord(ann, p, 'New roof', '2021-06-01')
    await moveOut(ann, p, true)

    const r = await addProperty(ben)
    expect(r.outcome).toBe('associated_released')
    expect(r.request_id).toBeUndefined()
    expect(await titles(ben, p)).toEqual(['New roof'])
  })

  it('no current owner, not released: new owner joins without history and the last owner is asked', async () => {
    const [ann, ben] = [await person(sql, 'Ann'), await person(sql, 'Ben')]
    const { property_id: p } = await addProperty(ann)
    await backdate(ann, p, '2020-01-01')
    await addRecord(ann, p, 'New roof', '2021-06-01')
    await moveOut(ann, p, false)

    expect((await addProperty(ben)).outcome).toBe('associated_pending')
    expect(await titles(ben, p)).toEqual([])
    expect((await requestsFor(ann)).length).toBe(1)
  })

  it('an advance release goes to the next owner only', async () => {
    const [ann, ben, cat] = [await person(sql, 'Ann'), await person(sql, 'Ben'), await person(sql, 'Cat')]
    const { property_id: p } = await addProperty(ann)
    await backdate(ann, p, '2019-01-01')
    await addRecord(ann, p, 'New roof', '2020-06-01')
    await moveOut(ann, p, true)
    await sql`update property_associations set end_date = '2021-01-01' where user_id = ${ann}`
    await addProperty(ben)
    await backdate(ben, p, '2021-02-01')
    await addRecord(ben, p, 'Fence', '2022-01-01')

    expect((await addProperty(cat)).outcome).toBe('associated_pending')
    expect(await titles(cat, p)).toEqual([])
  })

  it('releases chain: when Ben releases, Cat also sees what Ann released to Ben', async () => {
    const [ann, ben, cat] = [await person(sql, 'Ann'), await person(sql, 'Ben'), await person(sql, 'Cat')]
    const { property_id: p } = await addProperty(ann)
    await backdate(ann, p, '2019-01-01')
    await addRecord(ann, p, 'New roof', '2020-06-01')
    await moveOut(ann, p, true)
    await sql`update property_associations set end_date = '2021-01-01' where user_id = ${ann}`
    await addProperty(ben)
    await backdate(ben, p, '2021-02-01')
    await addRecord(ben, p, 'Fence', '2022-01-01')
    const { request_id } = await addProperty(cat)
    await respond(ben, request_id, true)
    expect(await titles(cat, p)).toEqual(['Fence', 'New roof'])
  })

  it('a previous owner cannot add records and never sees the new owner’s', async () => {
    const [ann, ben] = [await person(sql, 'Ann'), await person(sql, 'Ben')]
    const { property_id: p } = await addProperty(ann)
    await backdate(ann, p, '2020-01-01')
    await addProperty(ben)
    await expect(addRecord(ann, p, 'x', '2024-05-01')).rejects.toThrow(/current owner/)
    await addRecord(ben, p, 'Water heater', new Date().toISOString().slice(0, 10))
    expect(await titles(ann, p)).toEqual([])
  })

  it('someone who never owned the property cannot open it or see its records', async () => {
    const [ann, eve] = [await person(sql, 'Ann'), await person(sql, 'Eve')]
    const { property_id: p } = await addProperty(ann)
    await addRecord(ann, p, 'New roof', new Date().toISOString().slice(0, 10))
    expect(await detail(eve, p)).toBeNull()
    expect(await titles(eve, p)).toEqual([])
    await expect(moveOut(eve, p, true)).rejects.toThrow(/not the current owner/)
  })
})

describe('setup.sql', () => {
  it('can be run again without losing anything', async () => {
    const ann = await person(sql, 'Ann')
    const { property_id: p } = await addProperty(ann)
    const { readFileSync } = await import('node:fs')
    await sql.unsafe(readFileSync(new URL('../supabase/setup.sql', import.meta.url), 'utf8'))
    expect((await detail(ann, p)).is_current_owner).toBe(true)
  })
})
