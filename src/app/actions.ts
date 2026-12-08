'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import * as z from 'zod'
import { completeSignup, endSession, requestPin, verifyPin } from '@/lib/auth'
import { db } from '@/lib/db'
import { defaultNotifier } from '@/lib/notify'
import { addPropertyForUser, addRecord, moveOut, respondToRelease } from '@/lib/properties'
import { currentSession, requireUser, SESSION_COOKIE, setSessionCookie } from '@/lib/session'

export type LoginState = { step: 'email' | 'pin'; email?: string; error?: string; info?: string }

export async function sendPinAction(_: LoginState, form: FormData): Promise<LoginState> {
  const email = z.email().safeParse(String(form.get('email') ?? '').trim())
  if (!email.success) return { step: 'email', error: 'Enter a valid email address.' }
  const result = await requestPin(db(), defaultNotifier(), email.data)
  if (!result.ok) {
    return { step: 'pin', email: email.data, info: 'We just sent a code. Wait a minute before asking for another.' }
  }
  return { step: 'pin', email: email.data, info: `We sent a 6-digit code to ${email.data}.` }
}

export async function verifyPinAction(prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') ?? '')
  const pin = String(form.get('pin') ?? '').replace(/\D/g, '')
  if (pin.length !== 6) return { ...prev, step: 'pin', email, error: 'Enter the 6-digit code.', info: undefined }
  const result = await verifyPin(db(), email, pin)
  if (!result.ok) {
    const error = {
      invalid: 'That code is not right. Try again.',
      expired: 'That code has expired. Ask for a new one.',
      locked: 'Too many wrong tries. Ask for a new code.',
    }[result.error]
    return { step: 'pin', email, error }
  }
  await setSessionCookie(result.token)
  redirect(result.isNewUser ? '/signup' : '/properties')
}

export type FormState = { error?: string }

const SignupSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name.'),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s().-]{7,20}$/, 'Enter a valid phone number.'),
})

export async function signupAction(_: FormState, form: FormData): Promise<FormState> {
  const session = await currentSession()
  if (!session) redirect('/login')
  if (session.userId) redirect('/properties')
  const parsed = SignupSchema.safeParse({ name: form.get('name'), phone: form.get('phone') })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  await completeSignup(db(), session, parsed.data.name, parsed.data.phone)
  redirect('/properties')
}

const AddressSchema = z.object({
  street: z.string().trim().min(1, 'Enter the street address.'),
  apt: z.string().trim().default(''),
  city: z.string().trim().min(1, 'Enter the city.'),
  state: z.string().trim().regex(/^[A-Za-z]{2}$/, 'Enter the 2-letter state code.'),
  zip: z.string().trim().regex(/^\d{5}(-\d{4})?$/, 'Enter a 5-digit zip code.'),
})

export async function addPropertyAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser()
  const parsed = AddressSchema.safeParse(Object.fromEntries(form))
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { outcome, property } = await addPropertyForUser(db(), defaultNotifier(), user.id, parsed.data)
  revalidatePath('/properties')
  redirect(`/properties/${property.id}?added=${outcome}`)
}

const RecordSchema = z.object({
  title: z.string().trim().min(1, 'Give the record a title.'),
  notes: z.string().trim().default(''),
  recordDate: z.iso.date('Pick a date.'),
})

export async function addRecordAction(propertyId: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser()
  const parsed = RecordSchema.safeParse(Object.fromEntries(form))
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  try {
    await addRecord(db(), user.id, propertyId, parsed.data)
  } catch {
    return { error: 'Only the current owner can add records.' }
  }
  revalidatePath(`/properties/${propertyId}`)
  return {}
}

export async function moveOutAction(propertyId: string, form: FormData) {
  const user = await requireUser()
  await moveOut(db(), user.id, propertyId, form.get('release') === 'yes')
  revalidatePath('/properties')
  redirect('/properties')
}

export async function releaseAction(token: string, form: FormData) {
  await respondToRelease(db(), token, form.get('choice') === 'release')
  revalidatePath(`/release/${token}`)
}

export async function logoutAction() {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (token) await endSession(db(), token)
  store.delete(SESSION_COOKIE)
  redirect('/login')
}
