import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router'
import { formatAddress, rpc, sb } from '../supabase.js'
import { Button, Loading, Notice, Page } from '../ui.jsx'

export default function Homes({ profile }) {
  const [homes, setHomes] = useState(null)
  const [requests, setRequests] = useState([])
  const [error, setError] = useState('')
  const [answered, setAnswered] = useState('')

  const load = useCallback(async () => {
    try {
      const [h, r] = await Promise.all([rpc('my_properties'), rpc('my_release_requests')])
      setHomes(h)
      setRequests(r)
    } catch (e) {
      setError(e.message)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  async function answer(id, release) {
    try {
      const status = await rpc('respond_release', { p_request: id, p_release: release })
      setAnswered(
        status === 'released'
          ? 'You shared your home records with the new owner.'
          : status === 'expired'
            ? 'That request had expired, so nothing was shared.'
            : 'You chose not to share your home records.',
      )
      load()
    } catch (e) {
      setError(e.message)
    }
  }

  const signOut = (
    <Button quiet onClick={() => sb.auth.signOut()}>
      Sign out
    </Button>
  )
  if (error) {
    return (
      <Page title="Home Butler" actions={signOut}>
        <Notice tone="error">{error}</Notice>
      </Page>
    )
  }
  if (!homes) {
    return (
      <Page title="Home Butler" actions={signOut}>
        <Loading />
      </Page>
    )
  }
  // With no home yet, the only thing to do is add one.
  if (homes.length === 0 && requests.length === 0) return <Navigate to="/add" replace />

  const current = homes.filter((h) => !h.end_date)
  const past = homes.filter((h) => h.end_date)

  return (
    <Page title={`Hi, ${profile.name.split(' ')[0]}`} actions={signOut}>
      {answered && <Notice>{answered}</Notice>}
      {requests.length > 0 && (
        <>
          <h2>Waiting for your answer</h2>
          <ul className="list">
            {requests.map((r) => (
              <li key={r.id} className="card stack">
                <p style={{ margin: 0 }}>
                  <strong>{r.new_owner}</strong> is the new owner of {formatAddress(r)}. Share the home records from your time
                  there with them?
                </p>
                <div className="row">
                  <Button onClick={() => answer(r.id, true)}>Share my records</Button>
                  <Button quiet onClick={() => answer(r.id, false)}>Don&apos;t share</Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>Your homes</h2>
      {current.length === 0 ? (
        <p className="muted">You don&apos;t own a home in Home Butler right now.</p>
      ) : (
        <ul className="list">
          {current.map((h) => (
            <li key={h.id}>
              <Link to={`/property/${h.id}`} className="card">
                <strong>{formatAddress(h)}</strong>
                <div className="muted small">Owner since {h.start_date}</div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p>
        <Link to="/add" className="btn">
          Add a property
        </Link>
      </p>

      {past.length > 0 && (
        <>
          <h2>Previous homes</h2>
          <ul className="list">
            {past.map((h) => (
              <li key={h.id}>
                <Link to={`/property/${h.id}`} className="card card-past">
                  {formatAddress(h)}
                  <div className="small">
                    {h.start_date} to {h.end_date}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Page>
  )
}
