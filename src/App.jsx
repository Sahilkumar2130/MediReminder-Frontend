import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { Activity, Bell, CalendarDays, Check, ChevronRight, CircleHelp, Clock3, LayoutDashboard, LogOut, Menu, Pill, Plus, Settings, ShieldCheck, Trash2, UserRound, X } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import api from './api'

const dateToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const displayDate = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())

function App() {
  const [token, setToken] = useState(localStorage.getItem('medireminder_token'))
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('medireminder_user') || 'null'))
  const [notice, setNotice] = useState('')
  const navigate = useNavigate()
  const logout = () => { localStorage.removeItem('medireminder_token'); localStorage.removeItem('medireminder_user'); setToken(null); setUser(null); navigate('/login') }
  const login = (result) => { localStorage.setItem('medireminder_token', result.access_token); localStorage.setItem('medireminder_user', JSON.stringify(result.user)); setToken(result.access_token); setUser(result.user) }
  const flash = (message) => { setNotice(message); window.setTimeout(() => setNotice(''), 3200) }
  useEffect(() => { if (token) api.get('/profile').then(({ data }) => { setUser(data); localStorage.setItem('medireminder_user', JSON.stringify(data)) }).catch(logout) }, [])
  return <>
    {token ? <Shell user={user} logout={logout} flash={flash} /> : <Routes><Route path="*" element={<Auth onLogin={login} />} /></Routes>}
    {notice && <div className="toast"><Check size={17}/>{notice}</div>}
  </>
}

const navItems = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/medicines', label: 'My medicines', icon: Pill },
  { to: '/schedule', label: 'Schedule', icon: CalendarDays },
  { to: '/history', label: 'History', icon: Clock3 },
  { to: '/analytics', label: 'Analytics', icon: Activity },
]

function Shell({ user, logout, flash }) {
  const [open, setOpen] = useState(false)
  const [remindersOn, setRemindersOn] = useState(localStorage.getItem('medireminder_reminders') === 'true')
  const [soundOn, setSoundOn] = useState(localStorage.getItem('medireminder_sound') !== 'false')

  const enableReminders = async () => {
    if (!('Notification' in window)) {
      flash('This browser does not support desktop notifications.')
      return
    }
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
    if (permission !== 'granted') {
      flash('Please allow notifications in your browser to receive medicine reminders.')
      return
    }
    // Create/resume audio only after a user gesture; browsers block autoplay otherwise.
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      if (AudioCtx) {
        window.__medReminderAudio = window.__medReminderAudio || new AudioCtx()
        await window.__medReminderAudio.resume()
      }
    } catch (_) { /* Notifications still work if audio is unavailable. */ }
    localStorage.setItem('medireminder_reminders', 'true')
    setRemindersOn(true)
    flash('Medicine notifications are enabled while MediReminder is open.')
  }

  useEffect(() => {
    if (!remindersOn) return
    const checkReminders = async () => {
      try {
        const now = new Date()
        const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
        const { data } = await api.get('/doses', { params: { date: dateToday() } })
        data.filter(d => d.status === 'upcoming' && d.due_time === hhmm).forEach(dose => {
          const key = `medireminder_alert_${dateToday()}_${dose.id}`
          if (sessionStorage.getItem(key)) return
          sessionStorage.setItem(key, '1')
          if ('Notification' in window && Notification.permission === 'granted') {
            const notification = new Notification(`Time for ${dose.medicine_name}`, {
              body: `${dose.dosage}${dose.instructions ? ` · ${dose.instructions}` : ''} — scheduled for ${dose.due_time}`,
              tag: key,
              requireInteraction: true,
            })
            notification.onclick = () => { window.focus(); notification.close() }
          }
          if (soundOn && window.__medReminderAudio) {
            const ctx = window.__medReminderAudio
            ;[0, 0.35, 0.7].forEach(delay => {
              const oscillator = ctx.createOscillator()
              const gain = ctx.createGain()
              oscillator.type = 'sine'
              oscillator.frequency.value = 880
              gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay)
              gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + delay + 0.02)
              gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + 0.22)
              oscillator.connect(gain); gain.connect(ctx.destination)
              oscillator.start(ctx.currentTime + delay); oscillator.stop(ctx.currentTime + delay + 0.24)
            })
          }
        })
      } catch (error) {
        // A temporary API/network issue should not stop the reminder polling loop.
      }
    }
    checkReminders()
    const timer = window.setInterval(checkReminders, 15000)
    return () => window.clearInterval(timer)
  }, [remindersOn, soundOn])

  const toggleSound = async () => {
    const next = !soundOn
    if (next) {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext
        if (AudioCtx) {
          window.__medReminderAudio = window.__medReminderAudio || new AudioCtx()
          await window.__medReminderAudio.resume()
        }
      } catch (_) { /* Sound may be unavailable; desktop notifications still work. */ }
    }
    setSoundOn(next)
    localStorage.setItem('medireminder_sound', String(next))
    flash(next ? 'Reminder sound enabled.' : 'Reminder sound muted.')
  }

  return <div className="app-shell">
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <Link to="/" className="brand"><span className="brand-mark"><Plus size={23}/></span><span>Medi<span className="brand-light">Reminder</span></span></Link>
      <div className="nav-label">WORKSPACE</div>
      <nav>{navItems.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={() => setOpen(false)}><Icon size={18}/>{label}{label === 'Schedule' && <span className="nav-dot"/>}</NavLink>)}</nav>
      <div className="sidebar-bottom"><div className="care-card"><div className="care-icon"><ShieldCheck size={18}/></div><strong>Your health, in rhythm.</strong><span>Stay on track with every dose.</span></div><button className="nav-link" onClick={() => flash('Profile settings are coming soon.')}><Settings size={18}/>Settings</button><div className="user-row"><div className="avatar">{user?.name?.[0]?.toUpperCase() || 'U'}</div><div className="user-info"><strong>{user?.name || 'Your account'}</strong><span>{user?.email}</span></div><button aria-label="Sign out" className="icon-button" onClick={logout}><LogOut size={17}/></button></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><button className="icon-button mobile-menu" onClick={() => setOpen(!open)} aria-label="Open menu">{open ? <X size={21}/> : <Menu size={21}/>}</button><span className="breadcrumb">Workspace <ChevronRight size={14}/> <strong> {navItems.find((i) => i.to === location.pathname)?.label || 'Overview'}</strong></span><div className="top-actions"><span className="today-chip"><CalendarDays size={15}/>{new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date())}</span><button className="secondary-button reminder-enable" onClick={remindersOn ? toggleSound : enableReminders} title={remindersOn ? 'Click to toggle reminder sound' : 'Enable desktop medicine reminders'}><Bell size={16}/>{remindersOn ? (soundOn ? 'Reminders on · Sound on' : 'Reminders on · Sound off') : 'Enable reminders'}</button><div className="avatar small">{user?.name?.[0]?.toUpperCase() || 'U'}</div></div></header>
      <div className="page-content"><Routes><Route path="/" element={<Dashboard flash={flash}/>} /><Route path="/medicines" element={<Medicines flash={flash}/>} /><Route path="/schedule" element={<SchedulePage/>} /><Route path="/history" element={<History/>} /><Route path="/analytics" element={<Analytics/>} /><Route path="*" element={<Navigate to="/" replace/>}/></Routes></div>
    </main>
  </div>
}

function Auth({ onLogin }) {
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const submit = async (e) => { e.preventDefault(); setError(''); setBusy(true); try { const { data } = await api.post(`/auth/${mode === 'login' ? 'login' : 'register'}`, form); onLogin(data); navigate('/') } catch (err) { setError(err.response?.data?.error || 'Could not connect to the API. Check that the backend is running.') } finally { setBusy(false) } }
  return <div className="auth-page"><div className="auth-art"><div className="auth-logo"><span className="brand-mark"><Plus size={23}/></span>Medi<span className="brand-light">Reminder</span></div><div className="art-copy"><div className="eyebrow"><span className="live-dot"/> YOUR DAILY WELLNESS COMPANION</div><h1>A little care,<br/>right on time.</h1><p>Keep your medication routine simple, clear, and one less thing to worry about.</p><div className="art-note"><div className="note-icon"><Pill size={19}/></div><div><strong>Your routine, at a glance</strong><span>One calm place for every reminder.</span></div><Check className="note-check" size={18}/></div></div><div className="art-footer">Made for the moments that matter.</div></div><div className="auth-side"><div className="auth-form-wrap"><div className="auth-mobile-brand"><span className="brand-mark"><Plus size={21}/></span>Medi<span className="brand-light">Reminder</span></div><div className="welcome-tag">{mode === 'login' ? 'WELCOME BACK' : 'LET’S GET STARTED'}</div><h2>{mode === 'login' ? 'Good to see you' : 'Create your account'}</h2><p className="auth-sub">{mode === 'login' ? 'Sign in to keep your health routine on track.' : 'Start building a medication routine that works for you.'}</p><form onSubmit={submit} className="auth-form">{mode === 'register' && <label>Full name<input required maxLength="100" placeholder="e.g. Alex Morgan" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}/></label>}<label>Email address<input required type="email" placeholder="you@example.com" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })}/></label><label>Password<input required minLength="8" type="password" placeholder="At least 8 characters" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })}/></label>{error && <div className="error-box">{error}</div>}<button className="primary-button full-button" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}<ChevronRight size={18}/></button></form><div className="auth-switch">{mode === 'login' ? 'New to MediReminder?' : 'Already have an account?'} <button onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>{mode === 'login' ? 'Create an account' : 'Sign in'}</button></div><div className="auth-privacy"><ShieldCheck size={15}/> Your health information stays private and secure.</div></div><footer className="auth-bottom">© 2025 MediReminder <span>·</span> <button onClick={() => {}}>Privacy</button> <button onClick={() => {}}>Help</button></footer></div></div>
}

function Dashboard({ flash }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const refresh = () => api.get('/dashboard').then(r => setData(r.data)).finally(() => setLoading(false))
  useEffect(() => { refresh() }, [])
  const mark = async (id, status) => { await api.post(`/doses/${id}/status`, { status }); flash(status === 'taken' ? 'Dose marked as taken.' : `Dose marked as ${status}.`); refresh() }
  if (loading) return <Loading/>
  const d = data || { upcoming: [], active_medicines: 0, scheduled_today: 0, taken_today: 0, missed_today: 0, adherence: 0, low_stock: [] }
  const next = d.upcoming?.[0]
  return <>
    <div className="welcome-row"><div><div className="eyebrow muted-eyebrow">{displayDate.toUpperCase()}</div><h1>Good day, {JSON.parse(localStorage.getItem('medireminder_user') || '{}').name?.split(' ')[0] || 'there'} <span className="wave">✦</span></h1><p>Here’s a little look at how you’re doing today.</p></div><Link className="primary-button" to="/medicines"><Plus size={18}/> Add medicine</Link></div>
    <section className="stats-grid"><Stat icon={Pill} label="Active medicines" value={d.active_medicines} detail="In your routine" tint="mint"/><Stat icon={CalendarDays} label="Doses scheduled" value={d.scheduled_today} detail="For today" tint="lavender"/><Stat icon={Check} label="Taken today" value={d.taken_today} detail={`${d.missed_today} missed`} tint="peach"/><Stat icon={Activity} label="Adherence" value={`${d.adherence}%`} detail="For completed doses" tint="blue"/></section>
    <section className="dashboard-grid"><div className="panel schedule-panel"><div className="panel-heading"><div><div className="eyebrow muted-eyebrow">YOUR ROUTINE</div><h2>Today’s schedule</h2></div><Link to="/schedule" className="text-link">Full schedule <ChevronRight size={16}/></Link></div>{d.upcoming?.length ? <div className="upcoming-highlight"><div className="upcoming-icon"><Clock3 size={20}/></div><div className="upcoming-copy"><span>NEXT UP · {next.due_time}</span><strong>{next.medicine_name}</strong><small>{next.dosage}{next.instructions ? ` · ${next.instructions}` : ''}</small></div><button className="taken-button" onClick={() => mark(next.id, 'taken')}><Check size={16}/> Mark taken</button></div> : null}<DoseList compact flash={flash}/></div><div className="right-stack"><div className="panel progress-panel"><div className="panel-heading"><div><div className="eyebrow muted-eyebrow">DAILY PROGRESS</div><h2>You’re showing up</h2></div><div className="progress-badge"><Activity size={16}/></div></div><div className="progress-big">{d.adherence}<span>%</span></div><div className="progress-track"><span style={{ width: `${d.adherence}%` }}/></div><div className="progress-foot"><span>Completed doses</span><strong>{d.taken_today} of {d.scheduled_today}</strong></div><div className="encouragement"><span>✦</span> Every small step counts. Keep going!</div></div><div className="panel refill-panel"><div className="refill-icon"><Pill size={19}/></div><div><h3>Medicine refills</h3><p>{d.low_stock?.length ? `${d.low_stock.length} medicine${d.low_stock.length > 1 ? 's' : ''} running low` : 'Your supply looks good'}</p></div><button className="icon-button" aria-label="Open medicines" onClick={() => location.assign('/medicines')}><ChevronRight size={18}/></button></div></div></section>
    <div className="safety-note"><CircleHelp size={16}/><span>MediReminder helps you follow your existing care plan. Always follow instructions from your healthcare professional.</span></div>
  </>
}

function Stat({ icon: Icon, label, value, detail, tint }) { return <div className="stat-card"><div className={`stat-icon ${tint}`}><Icon size={19}/></div><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-detail">{detail}</div></div> }
function Loading() { return <div className="loading"><div className="spinner"/>Loading your routine…</div> }
function Empty({ title, description, action }) { return <div className="empty-state"><div className="empty-icon"><Pill size={22}/></div><strong>{title}</strong><span>{description}</span>{action}</div> }

function DoseList({ compact = false, flash }) {
  const [doses, setDoses] = useState([])
  const [loading, setLoading] = useState(true)
  const load = () => api.get('/doses', { params: { date: dateToday() } }).then(r => setDoses(r.data)).finally(() => setLoading(false))
  useEffect(() => { load() }, [])
  const act = async (dose, status) => { await api.post(`/doses/${dose.id}/status`, { status }); flash(status === 'taken' ? 'Dose marked as taken.' : `Dose marked as ${status}.`); load() }
  if (loading) return <div className="mini-loading">Loading doses…</div>
  if (!doses.length) return <Empty title="Your schedule is clear" description="Add a medicine and its daily times to build your routine." action={!compact && <Link className="secondary-button" to="/medicines"><Plus size={16}/> Add your first medicine</Link>}/>
  return <div className={`dose-list ${compact ? 'compact-list' : ''}`}>{doses.map(d => <div className={`dose-row ${d.status === 'taken' ? 'done-row' : ''}`} key={d.id}><div className={`dose-time ${d.status === 'upcoming' ? 'time-active' : ''}`}>{d.due_time}</div><div className="timeline"><span className={`timeline-dot ${d.status}`}/></div><div className="dose-main"><div><strong>{d.medicine_name}</strong><span>{d.dosage}{d.instructions ? ` · ${d.instructions}` : ''}</span></div>{d.status === 'upcoming' ? <span className="status-pill upcoming-pill">UPCOMING</span> : <span className={`status-pill ${d.status}-pill`}>{d.status.toUpperCase()}</span>}</div>{d.status === 'upcoming' && <div className="dose-actions"><button className="taken-button small-taken" onClick={() => act(d, 'taken')}><Check size={15}/>{compact ? 'Taken' : 'Mark taken'}</button>{!compact && <button className="skip-button" onClick={() => act(d, 'skipped')}>Skip</button>}</div>}</div>)}</div>
}

function Medicines({ flash }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(null)
  const load = () => api.get('/medicines').then(r => setItems(r.data)).finally(() => setLoading(false))
  useEffect(() => { load() }, [])
  const remove = async (id) => { if (!confirm('Delete this medicine and its dose history?')) return; await api.delete(`/medicines/${id}`); flash('Medicine deleted.'); load() }
  return <><div className="page-heading"><div><div className="eyebrow muted-eyebrow">YOUR CARE PLAN</div><h1>My medicines</h1><p>Keep your medication details and daily routine in one place.</p></div><button className="primary-button" onClick={() => setEditing({})}><Plus size={18}/> Add medicine</button></div>{loading ? <Loading/> : items.length ? <div className="medicine-grid">{items.map(m => <article className="medicine-card" key={m.id}><div className="medicine-card-top"><div className="medicine-pill"><Pill size={20}/></div><span className={`med-state ${m.active ? '' : 'inactive'}`}>{m.active ? 'ACTIVE' : 'PAUSED'}</span><button className="icon-button delete-button" title="Delete" onClick={() => remove(m.id)}><Trash2 size={16}/></button></div><h3>{m.name}</h3><div className="med-dose">{m.dosage}</div>{m.instructions && <p className="med-instructions">{m.instructions}</p>}<div className="med-times"><Clock3 size={15}/>{m.schedules?.length ? m.schedules.map(s => <span key={s.id}>{s.time}</span>) : <span>No reminder times</span>}</div><div className="med-card-foot"><span>{m.quantity <= 7 ? <span className="low-stock">Low supply · </span> : ''}{m.quantity} units left</span><button className="text-link" onClick={() => setEditing(m)}>Edit <ChevronRight size={15}/></button></div></article>)}</div> : <div className="panel"><Empty title="No medicines yet" description="Add your first medicine to start building a daily schedule." action={<button className="secondary-button" onClick={() => setEditing({})}><Plus size={16}/> Add medicine</button>}/></div>}{editing && <MedicineModal medicine={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); flash(editing.id ? 'Medicine updated.' : 'Medicine added to your routine.'); load() }}/>}</>
}

function MedicineModal({ medicine, onClose, onSaved }) {
  const [form, setForm] = useState({ name: medicine?.name || '', dosage: medicine?.dosage || '', instructions: medicine?.instructions || '', start_date: medicine?.start_date || dateToday(), end_date: medicine?.end_date || '', quantity: medicine?.quantity ?? 30, times: medicine?.schedules?.map(s => s.time).join(', ') || '08:00' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => { e.preventDefault(); setBusy(true); setError(''); const times = form.times.split(',').map(t => t.trim()).filter(Boolean); try { const payload = { ...form, quantity: Number(form.quantity), end_date: form.end_date || null, times }; if (medicine) await api.patch(`/medicines/${medicine.id}`, payload); else await api.post('/medicines', payload); onSaved() } catch (err) { setError(err.response?.data?.error || 'Could not save medicine.') } finally { setBusy(false) } }
  return <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}><form className="modal-card" onSubmit={submit}><div className="modal-head"><div><div className="eyebrow muted-eyebrow">MEDICATION DETAILS</div><h2>{medicine ? 'Edit medicine' : 'Add a medicine'}</h2></div><button className="icon-button" type="button" onClick={onClose}><X size={20}/></button></div><div className="form-grid"><label className="span-two">Medicine name<input required maxLength="120" placeholder="e.g. Vitamin D" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}/></label><label>Dosage<input required placeholder="e.g. 1 tablet" value={form.dosage} onChange={e => setForm({ ...form, dosage: e.target.value })}/></label><label>Available quantity<input type="number" min="0" value={form.quantity} onChange={e => setForm({ ...form, quantity: e.target.value })}/></label><label>Start date<input type="date" required value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })}/></label><label>End date <span className="optional">(optional)</span><input type="date" value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })}/></label><label className="span-two">Daily reminder times <span className="optional">(24-hour, comma separated)</span><input placeholder="08:00, 20:00" value={form.times} onChange={e => setForm({ ...form, times: e.target.value })}/></label><label className="span-two">Instructions <span className="optional">(optional)</span><textarea rows="2" placeholder="e.g. Take with food" value={form.instructions} onChange={e => setForm({ ...form, instructions: e.target.value })}/></label></div>{error && <div className="error-box">{error}</div>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? 'Saving…' : medicine ? 'Save changes' : 'Add to routine'}</button></div></form></div>
}

function SchedulePage() { return <><div className="page-heading"><div><div className="eyebrow muted-eyebrow">YOUR DAILY ROUTINE</div><h1>Schedule</h1><p>Follow the times you’ve set for your medicines.</p></div></div><div className="panel schedule-full"><div className="panel-heading"><div><div className="eyebrow muted-eyebrow">{displayDate.toUpperCase()}</div><h2>Today’s doses</h2></div><span className="date-chip"><CalendarDays size={15}/>{displayDate}</span></div><DoseList/></div></> }

function History() { const [rows, setRows] = useState(null); useEffect(() => { api.get('/history').then(r => setRows(r.data)).catch(() => setRows([])) }, []); return <><div className="page-heading"><div><div className="eyebrow muted-eyebrow">YOUR TRACK RECORD</div><h1>Dose history</h1><p>A recent view of your recorded doses.</p></div></div><div className="panel history-panel">{rows === null ? <Loading/> : rows.length ? <div className="table-wrap"><table><thead><tr><th>MEDICINE</th><th>DATE</th><th>TIME</th><th>STATUS</th><th>RECORDED</th></tr></thead><tbody>{rows.map(r => <tr key={r.id}><td><div className="table-med"><span className="table-pill"><Pill size={15}/></span><div><strong>{r.medicine_name}</strong><small>{r.dosage}</small></div></div></td><td>{new Date(`${r.due_date}T12:00:00`).toLocaleDateString()}</td><td>{r.due_time}</td><td><span className={`status-pill ${r.status}-pill`}>{r.status.toUpperCase()}</span></td><td>{r.action_at ? new Date(r.action_at).toLocaleString() : '—'}</td></tr>)}</tbody></table></div> : <Empty title="Nothing recorded yet" description="Your dose activity will appear here."/>}</div></> }

function Analytics() { const [rows, setRows] = useState(null); useEffect(() => { api.get('/history').then(r => setRows(r.data)).catch(() => setRows([])) }, []); const data = []; if (rows) { for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const key = d.toISOString().slice(0, 10); const group = rows.filter(r => r.due_date === key); data.push({ day: new Intl.DateTimeFormat('en', { weekday: 'short' }).format(d), taken: group.filter(r => r.status === 'taken').length, missed: group.filter(r => r.status === 'missed').length, total: group.length }) } } const closed = rows?.filter(r => r.status === 'taken' || r.status === 'missed') || []; const adherence = closed.length ? Math.round(closed.filter(r => r.status === 'taken').length / closed.length * 100) : 0; return <><div className="page-heading"><div><div className="eyebrow muted-eyebrow">YOUR INSIGHTS</div><h1>Analytics</h1><p>A simple view of your recent medication routine.</p></div></div><div className="analytics-grid"><div className="panel analytics-score"><div className="eyebrow muted-eyebrow">RECORDED ADHERENCE</div><div className="analytics-number">{rows === null ? '—' : `${adherence}%`}</div><p>Based on doses marked taken or missed in your history.</p><div className="progress-track"><span style={{ width: `${adherence}%` }}/></div></div><div className="panel analytics-chart"><div className="panel-heading"><div><div className="eyebrow muted-eyebrow">LAST 7 DAYS</div><h2>Dose activity</h2></div></div>{rows === null ? <Loading/> : <div className="chart-box"><ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{ top: 12, right: 8, left: -25, bottom: 0 }}><CartesianGrid vertical={false} stroke="#edf1ef"/><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: '#87938f', fontSize: 12 }}/><YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#87938f', fontSize: 12 }}/><Tooltip cursor={{ fill: '#f5f8f6' }}/><Bar dataKey="taken" name="Taken" fill="#5c9f83" radius={[5,5,0,0]}/><Bar dataKey="missed" name="Missed" fill="#e5a18f" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div>}</div></div><div className="safety-note"><CircleHelp size={16}/><span>Analytics reflect only the dose activity recorded in MediReminder.</span></div></> }

export default App
