import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { rpc, sb } from '../supabase.js'
import { Button, Field, Notice, Page } from '../ui.jsx'

export default function AddProperty() {
  const navigate = useNavigate()
  const [a, setA] = useState({ street: '', apt: '', city: '', state: '', zip: '' })
  const [hasHomes, setHasHomes] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k) => (e) => setA({ ...a, [k]: e.target.value })

  useEffect(() => {
    rpc('my_properties').then((h) => setHasHomes(h.length > 0), () => {})
  }, [])

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const r = await rpc('add_property', { p_street: a.street, p_apt: a.apt, p_city: a.city, p_state: a.state, p_zip: a.zip })
      // Ask the previous owner by email and text. If the function isn't set up, they still see it in the app.
      if (r.request_id) await sb.functions.invoke('notify-release', { body: { request_id: r.request_id } }).catch(() => {})
      navigate(`/property/${r.property_id}?added=${r.outcome}`)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <Page title="Add your property">
      <form onSubmit={save} className="stack">
        {!hasHomes && <p className="muted">You don&apos;t have a property yet. Add your home to get started.</p>}
        <div className="grid-street">
          <Field label="Street" autoComplete="address-line1" required autoFocus value={a.street} onChange={set('street')} />
          <Field label="Apt or unit" autoComplete="address-line2" placeholder="Optional" value={a.apt} onChange={set('apt')} />
        </div>
        <div className="grid-address">
          <Field label="City" autoComplete="address-level2" required value={a.city} onChange={set('city')} />
          <Field label="State" autoComplete="address-level1" maxLength={2} required value={a.state} onChange={set('state')} />
          <Field label="Zip" autoComplete="postal-code" inputMode="numeric" required value={a.zip} onChange={set('zip')} />
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="row">
          <Button disabled={busy}>{busy ? 'Adding…' : 'Add property'}</Button>
          {hasHomes ? (
            <Link to="/" className="btn btn-quiet">Back to your homes</Link>
          ) : (
            <Button quiet type="button" onClick={() => sb.auth.signOut()}>Sign out</Button>
          )}
        </div>
      </form>
    </Page>
  )
}
