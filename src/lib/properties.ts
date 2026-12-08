import { addressKey, formatAddress, type AddressInput } from './address'
import { today as todayUtc, type Sql } from './db'
import { appUrl, type Notifier } from './notify'
import { hashToken, newToken } from './secrets'

export const RELEASE_EXPIRY_DAYS = 30

export type Property = {
  id: string
  street: string
  apt: string
  city: string
  state: string
  zip: string
}

export type Association = { id: string; startDate: string; endDate: string | null }

export type AddOutcome =
  /** Address was new: property created, user is its first owner. */
  | 'created'
  /** User is already the current owner. Nothing changed. */
  | 'already_owner'
  /** Associated; the prior owner had already released history, so the user sees it. */
  | 'associated_released'
  /** Associated; prior owner was asked to release. Until then only records from today on. */
  | 'associated_pending'
  /** Associated; there was no prior owner to ask. */
  | 'associated'

type Recipient = { email: string; phone: string }

/**
 * Adds a property to a user's homes, following the association rules:
 * - an unknown address creates the property;
 * - a known address is always associated (the current owner, if any, is ended today);
 * - history before today stays hidden unless the last owner released it,
 *   and if they have not, they are emailed and texted a release request.
 */
export async function addPropertyForUser(
  sql: Sql,
  notifier: Notifier,
  userId: string,
  input: AddressInput,
  today = todayUtc(),
): Promise<{ outcome: AddOutcome; property: Property }> {
  const key = addressKey(input)

  const result = await sql.begin(async (tx) => {
    const [created] = await tx<Property[]>`
      insert into properties (street, apt, city, state, zip, normalized_key)
      values (${input.street.trim()}, ${(input.apt ?? '').trim()}, ${input.city.trim()},
              ${input.state.trim().toUpperCase()}, ${input.zip.trim()}, ${key})
      on conflict (normalized_key) do nothing
      returning id, street, apt, city, state, zip`
    if (created) {
      await tx`insert into property_associations (property_id, user_id, start_date) values (${created.id}, ${userId}, ${today})`
      return { outcome: 'created' as const, property: created, notify: null }
    }

    const [property] = await tx<Property[]>`
      select id, street, apt, city, state, zip from properties where normalized_key = ${key} for update`

    const [current] = await tx<{ id: string; user_id: string }[]>`
      select id, user_id from property_associations
      where property_id = ${property.id} and role = 'owner' and end_date is null`
    if (current?.user_id === userId) return { outcome: 'already_owner' as const, property, notify: null }

    let lastOwnerId: string | null = current?.user_id ?? null
    if (current) {
      await tx`update property_associations set end_date = ${today} where id = ${current.id}`
    } else {
      const [last] = await tx<{ user_id: string }[]>`
        select user_id from property_associations
        where property_id = ${property.id} and role = 'owner' and user_id <> ${userId}
        order by end_date desc nulls first, created_at desc limit 1`
      lastOwnerId = last?.user_id ?? null
    }

    await tx`insert into property_associations (property_id, user_id, start_date) values (${property.id}, ${userId}, ${today})`
    if (!lastOwnerId) return { outcome: 'associated' as const, property, notify: null }

    // Already released to this user (for example they owned it before and came back)?
    const [already] = await tx`
      select 1 from release_requests
      where property_id = ${property.id} and from_user_id = ${lastOwnerId} and to_user_id = ${userId} and status = 'released'`
    if (already) return { outcome: 'associated_released' as const, property, notify: null }

    // Released in advance to whoever comes next: claim it.
    const [advance] = await tx<{ id: string }[]>`
      update release_requests set to_user_id = ${userId}
      where id = (
        select id from release_requests
        where property_id = ${property.id} and from_user_id = ${lastOwnerId}
          and to_user_id is null and status = 'released'
        order by created_at desc limit 1)
      returning id`
    if (advance) return { outcome: 'associated_released' as const, property, notify: null }

    const token = newToken()
    await tx`
      insert into release_requests (property_id, from_user_id, to_user_id, status, token_hash, sent_at)
      values (${property.id}, ${lastOwnerId}, ${userId}, 'pending', ${hashToken(token)}, now())`
    const [to] = await tx<Recipient[]>`select email, phone from users where id = ${lastOwnerId}`
    return { outcome: 'associated_pending' as const, property, notify: { to, token } }
  })

  if (result.notify) await sendReleaseRequest(notifier, result.notify.to, result.property, result.notify.token)
  return { outcome: result.outcome, property: result.property }
}

async function sendReleaseRequest(notifier: Notifier, to: Recipient, property: Property, token: string) {
  const link = appUrl(`/release/${token}`)
  const address = formatAddress(property)
  await notifier.email(
    to.email,
    `A new owner joined ${address} on Home Butler`,
    `A new owner has added ${address} to Home Butler.\n\n` +
      `They can't see the home records from your time there unless you release them. ` +
      `Choose whether to share them here:\n${link}\n\nThis link works for ${RELEASE_EXPIRY_DAYS} days.`,
  )
  await notifier.sms(to.phone, `Home Butler: a new owner joined ${address}. Share your home records with them? ${link}`)
}

export type PropertySummary = Property & { startDate: string; endDate: string | null }

/** Homes a user owns now (endDate null) or owned before, newest first. */
export async function listUserProperties(sql: Sql, userId: string): Promise<PropertySummary[]> {
  return sql<PropertySummary[]>`
    select p.id, p.street, p.apt, p.city, p.state, p.zip,
           a.start_date as "startDate", a.end_date as "endDate"
    from property_associations a join properties p on p.id = a.property_id
    where a.user_id = ${userId}
    order by (a.end_date is null) desc, a.start_date desc`
}

export type PropertyAccess = {
  property: Property
  isCurrentOwner: boolean
  association: Association
  pendingReleaseFromPriorOwner: boolean
  hasReleasedHistory: boolean
}

/** The property as one of its owners (past or present) sees it, or null if they never owned it. */
export async function getPropertyForUser(sql: Sql, userId: string, propertyId: string): Promise<PropertyAccess | null> {
  const [property] = await sql<Property[]>`
    select id, street, apt, city, state, zip from properties where id = ${propertyId}`
  if (!property) return null
  const [assoc] = await sql<{ id: string; startDate: string; endDate: string | null }[]>`
    select id, start_date as "startDate", end_date as "endDate" from property_associations
    where property_id = ${propertyId} and user_id = ${userId}
    order by (end_date is null) desc, start_date desc limit 1`
  if (!assoc) return null
  const releases = await sql<{ status: string }[]>`
    select status from release_requests
    where property_id = ${propertyId} and to_user_id = ${userId} and status in ('pending', 'released')`
  return {
    property,
    isCurrentOwner: assoc.endDate === null,
    association: assoc,
    pendingReleaseFromPriorOwner: releases.some((r) => r.status === 'pending'),
    hasReleasedHistory: releases.some((r) => r.status === 'released'),
  }
}

export type HomeRecord = { id: string; title: string; notes: string; recordDate: string; createdBy: string }

/**
 * Records of a property the user may see. A record is visible to someone when
 * they created it or it is dated inside one of their ownership periods.
 * A release from a prior owner also shows the user what that owner could see
 * (from release_from_date on), and releases chain back through earlier owners.
 */
export async function visibleRecords(sql: Sql, userId: string, propertyId: string): Promise<HomeRecord[]> {
  return sql<HomeRecord[]>`
    with recursive viewers (user_id, min_date) as (
      select ${userId}::uuid, null::date
      union
      select rr.from_user_id, greatest(v.min_date, rr.release_from_date)
      from release_requests rr join viewers v on rr.to_user_id = v.user_id
      where rr.property_id = ${propertyId} and rr.status = 'released'
    )
    select r.id, r.title, r.notes, r.record_date as "recordDate", u.name as "createdBy"
    from home_records r join users u on u.id = r.created_by_user_id
    where r.property_id = ${propertyId}
      and exists (
        select 1 from viewers v
        where (v.min_date is null or r.record_date >= v.min_date)
          and (
            r.created_by_user_id = v.user_id
            or exists (
              select 1 from property_associations a
              where a.property_id = ${propertyId} and a.user_id = v.user_id
                and r.record_date >= a.start_date
                and (a.end_date is null or r.record_date <= a.end_date)
            )
          )
      )
    order by r.record_date desc, r.created_at desc`
}

/** Only a current owner can add records. */
export async function addRecord(
  sql: Sql,
  userId: string,
  propertyId: string,
  record: { title: string; notes?: string; recordDate: string },
) {
  const [owner] = await sql`
    select 1 from property_associations
    where property_id = ${propertyId} and user_id = ${userId} and end_date is null`
  if (!owner) throw new Error('Only the current owner can add records')
  await sql`
    insert into home_records (property_id, created_by_user_id, title, notes, record_date)
    values (${propertyId}, ${userId}, ${record.title.trim()}, ${(record.notes ?? '').trim()}, ${record.recordDate})`
}

/** Current owner leaves the property, optionally releasing their history to whoever comes next. */
export async function moveOut(sql: Sql, userId: string, propertyId: string, release: boolean, today = todayUtc()) {
  await sql.begin(async (tx) => {
    const [assoc] = await tx`
      update property_associations set end_date = ${today}
      where property_id = ${propertyId} and user_id = ${userId} and end_date is null
      returning id`
    if (!assoc) throw new Error('You are not the current owner')
    if (release) {
      await tx`
        insert into release_requests (property_id, from_user_id, to_user_id, status, responded_at)
        values (${propertyId}, ${userId}, null, 'released', now())`
    }
  })
}

export type ReleaseView =
  | { state: 'not_found' }
  | { state: 'pending' | 'released' | 'declined' | 'expired'; address: string }

export async function getReleaseRequest(sql: Sql, token: string): Promise<ReleaseView> {
  const [r] = await sql<(Property & { status: string; expired: boolean })[]>`
    select rr.status, rr.sent_at < now() - make_interval(days => ${RELEASE_EXPIRY_DAYS}) as expired,
           p.street, p.apt, p.city, p.state, p.zip, p.id
    from release_requests rr join properties p on p.id = rr.property_id
    where rr.token_hash = ${hashToken(token)}`
  if (!r) return { state: 'not_found' }
  const state = r.status === 'pending' && r.expired ? 'expired' : (r.status as 'pending' | 'released' | 'declined' | 'expired')
  return { state, address: formatAddress(r) }
}

/** Prior owner answers a release request from the emailed link. */
export async function respondToRelease(sql: Sql, token: string, release: boolean): Promise<ReleaseView> {
  await sql`
    update release_requests
    set status = case
          when sent_at < now() - make_interval(days => ${RELEASE_EXPIRY_DAYS}) then 'expired'
          when ${release}::boolean then 'released'
          else 'declined' end,
        responded_at = now()
    where token_hash = ${hashToken(token)} and status = 'pending'`
  return getReleaseRequest(sql, token)
}
