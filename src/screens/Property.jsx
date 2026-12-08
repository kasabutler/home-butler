import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { formatAddress, rpc, today } from '../supabase.js'
import { Button, Field, Loading, Notice, Page } from '../ui.jsx'

const ADDED = {
  created: ['info', 'Property added. You are its owner.'],
  already_owner: ['info', 'You already own this property.'],
  associated: ['info', 'Property added to your homes.'],
  associated_released: ['info', 'Property added. The previous owner shared their home records with you.'],
  associated_pending: [
    'warn',
    'Property added. You can see records from today on. We asked the previous owner to share their earlier records.',
  ],
}

export default function Property() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [home, setHome] = useState(undefined)
  const [records, setRecords] = useState([])
  const [error, setError] = useState('')
  const [rec, setRec] = useState({ title: '', notes: '', date: today() })
  const [recError, setRecError] = useState('')
  const [release, setRelease] = useState(true)

  const load = useCallback(async () => {
    try {
      const [d, r] = await Promise.all([rpc('property_detail', { p_property: id }), rpc('visible_records', { p_property: id })])
      setHome(d)
      setRecords(r)
    } catch (e) {
      setError(e.message)
    }
  }, [id])
  useEffect(() => {
    load()
  }, [load])

  async function addRecord(e) {
    e.preventDefault()
    setRecError('')
    try {
      await rpc('add_record', { p_property: id, p_title: rec.title, p_notes: rec.notes, p_date: rec.date })
      setRec({ title: '', notes: '', date: today() })
      load()
    } catch (err) {
      setRecError(err.message)
    }
  }

  async function moveOut(e) {
    e.preventDefault()
    try {
      await rpc('move_out', { p_property: id, p_release: release })
      navigate('/')
    } catch (err) {
      setError(err.message)
    }
  }

  if (error) return <Page title="Home Butler"><Notice tone="error">{error}</Notice></Page>
  if (home === undefined) return <Page title="Home Butler"><Loading /></Page>
  if (home === null) {
    return (
      <Page title="Not one of your homes">
        <p className="muted">This property isn&apos;t one of yours.</p>
        <Link to="/">Back to your homes</Link>
      </Page>
    )
  }

  const added = ADDED[params.get('added')]
  // Once history has been shared, the "waiting on the previous owner" note is out of date.
  const showAdded = added && !(params.get('added') === 'associated_pending' && home.has_released_history)

  return (
    <Page title={formatAddress(home)}>
      <div className="stack">
        {showAdded && <Notice tone={added[0]}>{added[1]}</Notice>}
        <p className="muted small">
          {home.is_current_owner
            ? `You've owned this home since ${home.start_date}.`
            : `You owned this home from ${home.start_date} to ${home.end_date}. You can still see records from your time here.`}
          {home.is_current_owner && home.waiting_on_release && !home.has_released_history &&
            ' Earlier records stay hidden until the previous owner shares them.'}
        </p>
      </div>

      <h2>Home records</h2>
      {records.length === 0 ? (
        <p className="muted">No records yet.</p>
      ) : (
        <ul className="list">
          {records.map((r) => (
            <li key={r.id} className="card">
              <div className="split">
                <strong>{r.title}</strong>
                <span className="muted small">{r.record_date}</span>
              </div>
              {r.notes && <div className="small">{r.notes}</div>}
              <div className="muted small">Added by {r.added_by}</div>
            </li>
          ))}
        </ul>
      )}

      {home.is_current_owner && (
        <>
          <h2>Add a record</h2>
          <form onSubmit={addRecord} className="stack">
            <Field label="What happened" placeholder="Furnace serviced" required value={rec.title} onChange={(e) => setRec({ ...rec, title: e.target.value })} />
            <Field label="Notes (optional)" value={rec.notes} onChange={(e) => setRec({ ...rec, notes: e.target.value })} />
            <Field label="Date" type="date" required value={rec.date} onChange={(e) => setRec({ ...rec, date: e.target.value })} />
            {recError && <Notice tone="error">{recError}</Notice>}
            <Button>Save record</Button>
          </form>

          <details className="card" style={{ marginTop: '2.5rem' }}>
            <summary>Moving out?</summary>
            <form onSubmit={moveOut} className="stack" style={{ marginTop: '0.75rem' }}>
              <p className="muted small">This ends your ownership today. You can share your records with whoever owns the home next.</p>
              <label className="small">
                <input type="checkbox" checked={release} onChange={(e) => setRelease(e.target.checked)} /> Share my records with the next owner
              </label>
              <Button quiet>End my ownership</Button>
            </form>
          </details>
        </>
      )}

      <p style={{ marginTop: '2rem' }}>
        <Link to="/">Back to your homes</Link>
      </p>
    </Page>
  )
}
