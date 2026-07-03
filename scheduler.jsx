import React, { useState, useEffect, useMemo } from "react";

// ---- design tokens ----
const T = {
  ink: "#1c2233",
  inkSoft: "#3a4257",
  paper: "#faf7f0",
  card: "#ffffff",
  line: "#e6ddcb",
  muted: "#8a8272",
  marigold: "#e0912f",
  marigoldDim: "#f3e2c6",
  sage: "#59745f",
  sageDim: "#e4ecdf",
  danger: "#b1502f",
};

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

const DEFAULT_AVAIL = {
  0: null,
  1: { start: "09:00", end: "17:00" },
  2: { start: "09:00", end: "17:00" },
  3: { start: "09:00", end: "17:00" },
  4: { start: "09:00", end: "17:00" },
  5: { start: "09:00", end: "16:00" },
  6: null,
};

const MEETING_TYPES = [
  { id: "quick", label: "Quick chat", minutes: 15 },
  { id: "intro", label: "Intro call", minutes: 30 },
  { id: "deep", label: "Deep dive", minutes: 60 },
];

// ---- helpers ----
const pad = (n) => String(n).padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const fmtTime = (mins) => {
  const h = Math.floor(mins / 60), m = mins % 60;
  const ap = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(m)} ${ap}`;
};
const tzName = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return "Local time"; }
};

function generateSlots(dateISO, avail, duration, bookings) {
  const d = new Date(dateISO + "T00:00:00");
  const rule = avail[d.getDay()];
  if (!rule) return [];
  const start = parseMin(rule.start), end = parseMin(rule.end);
  const taken = new Set(bookings.filter((b) => b.dateISO === dateISO).map((b) => b.time));
  const now = new Date();
  const isToday = dateISO === toISO(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const slots = [];
  for (let t = start; t + duration <= end; t += duration) {
    if (taken.has(t)) continue;
    if (isToday && t <= nowMin) continue;
    slots.push(t);
  }
  return slots;
}

// ---- storage ----
async function loadKey(key, fallback) {
  try {
    const r = await window.storage.get(key);
    return r && r.value ? JSON.parse(r.value) : fallback;
  } catch { return fallback; }
}
async function saveKey(key, value) {
  try { await window.storage.set(key, JSON.stringify(value)); } catch (e) { /* noop */ }
}

export default function App() {
  const [view, setView] = useState("book"); // book | settings
  const [avail, setAvail] = useState(DEFAULT_AVAIL);
  const [bookings, setBookings] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      const [a, b] = await Promise.all([
        loadKey("scheduler:availability", DEFAULT_AVAIL),
        loadKey("scheduler:bookings", []),
      ]);
      setAvail(a); setBookings(b); setLoaded(true);
    })();
  }, []);

  useEffect(() => { if (loaded) saveKey("scheduler:availability", avail); }, [avail, loaded]);
  useEffect(() => { if (loaded) saveKey("scheduler:bookings", bookings); }, [bookings, loaded]);

  return (
    <div style={{ background: T.paper, minHeight: "100vh", color: T.ink,
      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
      <style>{css}</style>
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "clamp(20px,4vw,44px) clamp(16px,4vw,32px)" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
          flexWrap: "wrap", gap: 16, marginBottom: 32 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <ClockMark />
            <div>
              <div style={{ fontFamily: "'Iowan Old Style', Palatino, Georgia, serif",
                fontSize: 22, fontWeight: 600, letterSpacing: "-0.01em" }}>Almanac</div>
              <div style={{ fontSize: 12, color: T.muted, letterSpacing: "0.04em" }}>self-scheduling, made calm</div>
            </div>
          </div>
          <div className="seg">
            <button className={"seg-btn" + (view === "book" ? " on" : "")} onClick={() => setView("book")}>Booking page</button>
            <button className={"seg-btn" + (view === "settings" ? " on" : "")} onClick={() => setView("settings")}>Host settings</button>
          </div>
        </header>

        {!loaded ? (
          <div style={{ color: T.muted, padding: 40, textAlign: "center" }}>Opening the book…</div>
        ) : view === "book" ? (
          <BookingFlow avail={avail} bookings={bookings} setBookings={setBookings} />
        ) : (
          <Settings avail={avail} setAvail={setAvail} bookings={bookings} setBookings={setBookings} />
        )}
      </div>
    </div>
  );
}

function ClockMark() {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="18" fill="none" stroke={T.ink} strokeWidth="2" />
      <line x1="20" y1="20" x2="20" y2="9" stroke={T.marigold} strokeWidth="2.4" strokeLinecap="round" />
      <line x1="20" y1="20" x2="28" y2="24" stroke={T.ink} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="20" cy="20" r="2" fill={T.ink} />
    </svg>
  );
}

// ---------- Booking flow ----------
function BookingFlow({ avail, bookings, setBookings }) {
  const [type, setType] = useState(MEETING_TYPES[1]);
  const [cursor, setCursor] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [step, setStep] = useState("pick"); // pick | details | done
  const [form, setForm] = useState({ name: "", email: "", notes: "" });
  const [confirmed, setConfirmed] = useState(null);

  const slots = useMemo(
    () => (selectedDate ? generateSlots(selectedDate, avail, type.minutes, bookings) : []),
    [selectedDate, avail, type, bookings]
  );

  const grid = useMemo(() => buildMonth(cursor.y, cursor.m), [cursor]);
  const today = toISO(new Date());

  function pickDate(iso) { setSelectedDate(iso); setSelectedSlot(null); }

  function goDetails(slot) { setSelectedSlot(slot); setStep("details"); }

  function confirm() {
    if (!form.name.trim() || !validEmail(form.email)) return;
    const booking = {
      id: Date.now().toString(36),
      dateISO: selectedDate, time: selectedSlot, duration: type.minutes,
      typeLabel: type.label, ...form, createdAt: new Date().toISOString(),
    };
    setBookings((b) => [...b, booking]);
    setConfirmed(booking);
    setStep("done");
  }

  function reset() {
    setStep("pick"); setSelectedSlot(null); setSelectedDate(null);
    setForm({ name: "", email: "", notes: "" }); setConfirmed(null);
  }

  if (step === "done" && confirmed) return <Confirmed booking={confirmed} onDone={reset} />;

  if (step === "details") {
    return (
      <div className="card" style={{ maxWidth: 520, margin: "0 auto" }}>
        <button className="link" onClick={() => setStep("pick")}>← Back to times</button>
        <div style={{ margin: "14px 0 20px" }}>
          <h2 style={hStyle}>Your details</h2>
          <SlotSummary type={type} dateISO={selectedDate} slot={selectedSlot} />
        </div>
        <Field label="Name">
          <input className="inp" value={form.name} placeholder="Jane Rivera"
            onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Email">
          <input className="inp" value={form.email} placeholder="jane@company.com"
            onChange={(e) => setForm({ ...form, email: e.target.value })} />
          {form.email && !validEmail(form.email) && <div style={errStyle}>Enter a valid email address.</div>}
        </Field>
        <Field label="What's it about? (optional)">
          <textarea className="inp" rows={3} value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
        <button className="primary" disabled={!form.name.trim() || !validEmail(form.email)} onClick={confirm}>
          Confirm booking
        </button>
      </div>
    );
  }

  return (
    <div>
      <div style={{ marginBottom: 22 }}>
        <h2 style={hStyle}>Book a meeting</h2>
        <div style={{ fontSize: 13, color: T.muted }}>Pick a length, then a day and time. Shown in {tzName()}.</div>
      </div>

      <div className="types">
        {MEETING_TYPES.map((mt) => (
          <button key={mt.id} onClick={() => { setType(mt); setSelectedSlot(null); }}
            className={"type-card" + (type.id === mt.id ? " on" : "")}>
            <div style={{ fontWeight: 600, fontSize: 15 }}>{mt.label}</div>
            <div style={{ fontFamily: "'SF Mono', ui-monospace, monospace", fontSize: 13, color: type.id === mt.id ? T.marigold : T.muted }}>
              {mt.minutes} min
            </div>
          </button>
        ))}
      </div>

      <div className="split">
        <div className="card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
            <div style={{ fontFamily: "'Iowan Old Style', Palatino, Georgia, serif", fontSize: 18, fontWeight: 600 }}>
              {MONTHS[cursor.m]} {cursor.y}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="nav" onClick={() => setCursor(shiftMonth(cursor, -1))} aria-label="Previous month">‹</button>
              <button className="nav" onClick={() => setCursor(shiftMonth(cursor, 1))} aria-label="Next month">›</button>
            </div>
          </div>
          <div className="dow">{DAYS.map((d) => <div key={d}>{d[0]}</div>)}</div>
          <div className="cal">
            {grid.map((cell, i) => {
              if (!cell) return <div key={i} />;
              const rule = avail[new Date(cell + "T00:00:00").getDay()];
              const isPast = cell < today;
              const open = !!rule && !isPast;
              const isSel = cell === selectedDate;
              const dayNum = Number(cell.slice(-2));
              return (
                <button key={i} disabled={!open}
                  className={"day" + (open ? " open" : "") + (isSel ? " sel" : "") + (cell === today ? " today" : "")}
                  onClick={() => pickDate(cell)}>
                  {dayNum}
                </button>
              );
            })}
          </div>
        </div>

        <div className="card">
          {!selectedDate ? (
            <div style={emptyStyle}>Select a day to see open times.</div>
          ) : (
            <>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>{prettyDate(selectedDate)}</div>
              <div style={{ fontSize: 12, color: T.muted, marginBottom: 14 }}>
                {slots.length} {slots.length === 1 ? "time" : "times"} available
              </div>
              {slots.length === 0 ? (
                <div style={emptyStyle}>No open times this day. Try another.</div>
              ) : (
                <div className="slots">
                  {slots.map((s) => (
                    <button key={s} className="stub" onClick={() => goDetails(s)}>
                      <span className="notch" />{fmtTime(s)}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function SlotSummary({ type, dateISO, slot }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 8, fontSize: 13, color: T.inkSoft }}>
      <Tag>{type.label} · {type.minutes} min</Tag>
      <Tag>{prettyDate(dateISO)}</Tag>
      <Tag mono>{fmtTime(slot)}</Tag>
    </div>
  );
}

function Confirmed({ booking, onDone }) {
  return (
    <div className="card" style={{ maxWidth: 520, margin: "0 auto", textAlign: "center" }}>
      <div style={{ width: 54, height: 54, borderRadius: "50%", background: T.sageDim,
        display: "grid", placeItems: "center", margin: "0 auto 16px" }}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={T.sage} strokeWidth="2.5"
          strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
      </div>
      <h2 style={{ ...hStyle, marginBottom: 6 }}>You're booked</h2>
      <div style={{ fontSize: 13, color: T.muted, marginBottom: 18 }}>
        A calendar invite would be sent to {booking.email}.
      </div>
      <div style={{ textAlign: "left", background: T.paper, border: `1px solid ${T.line}`,
        borderRadius: 12, padding: 16 }}>
        <Row k="What" v={`${booking.typeLabel} · ${booking.duration} min`} />
        <Row k="When" v={`${prettyDate(booking.dateISO)}, ${fmtTime(booking.time)}`} />
        <Row k="Who" v={booking.name} />
        {booking.notes && <Row k="Notes" v={booking.notes} />}
      </div>
      <button className="primary" style={{ marginTop: 20 }} onClick={onDone}>Book another</button>
    </div>
  );
}

// ---------- Host settings ----------
function Settings({ avail, setAvail, bookings, setBookings }) {
  function toggleDay(i) {
    setAvail((a) => ({ ...a, [i]: a[i] ? null : { start: "09:00", end: "17:00" } }));
  }
  function setTime(i, key, val) {
    setAvail((a) => ({ ...a, [i]: { ...a[i], [key]: val } }));
  }
  const upcoming = [...bookings].sort((a, b) =>
    (a.dateISO + a.time).localeCompare(b.dateISO + b.time));

  return (
    <div className="split">
      <div className="card">
        <h2 style={hStyle}>Weekly availability</h2>
        <div style={{ fontSize: 13, color: T.muted, marginBottom: 16 }}>
          Turn on the days you take meetings and set your window. Everything else stays closed.
        </div>
        {DAYS.map((d, i) => {
          const rule = avail[i];
          return (
            <div key={i} className="avail-row">
              <label className="switch">
                <input type="checkbox" checked={!!rule} onChange={() => toggleDay(i)} />
                <span className="track" /><span className="dayname">{d}</span>
              </label>
              {rule ? (
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input className="time" type="time" value={rule.start} onChange={(e) => setTime(i, "start", e.target.value)} />
                  <span style={{ color: T.muted }}>–</span>
                  <input className="time" type="time" value={rule.end} onChange={(e) => setTime(i, "end", e.target.value)} />
                </div>
              ) : <span style={{ color: T.muted, fontSize: 13 }}>Closed</span>}
            </div>
          );
        })}
      </div>

      <div className="card">
        <h2 style={hStyle}>Upcoming meetings</h2>
        <div style={{ fontSize: 13, color: T.muted, marginBottom: 16 }}>
          {upcoming.length ? `${upcoming.length} on the books.` : "Nothing booked yet."}
        </div>
        {upcoming.length === 0 ? (
          <div style={emptyStyle}>Bookings from the booking page appear here.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {upcoming.map((b) => (
              <div key={b.id} className="booking">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{b.name}</div>
                  <div style={{ fontSize: 12, color: T.muted }}>{b.typeLabel} · {b.email}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontFamily: "'SF Mono', ui-monospace, monospace", fontSize: 13 }}>{fmtTime(b.time)}</div>
                  <div style={{ fontSize: 12, color: T.muted }}>{shortDate(b.dateISO)}</div>
                </div>
                <button className="x" title="Cancel"
                  onClick={() => setBookings((all) => all.filter((x) => x.id !== b.id))}>×</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---- small components ----
const hStyle = { fontFamily: "'Iowan Old Style', Palatino, Georgia, serif", fontSize: 20, fontWeight: 600, margin: 0, letterSpacing: "-0.01em" };
const emptyStyle = { color: T.muted, fontSize: 14, padding: "28px 4px", textAlign: "center" };
const errStyle = { color: T.danger, fontSize: 12, marginTop: 5 };

function Field({ label, children }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: T.inkSoft, marginBottom: 6, letterSpacing: "0.02em" }}>{label}</div>
      {children}
    </div>
  );
}
function Row({ k, v }) {
  return (
    <div style={{ display: "flex", gap: 12, padding: "5px 0" }}>
      <div style={{ width: 56, color: T.muted, fontSize: 13 }}>{k}</div>
      <div style={{ fontSize: 14, fontWeight: 500 }}>{v}</div>
    </div>
  );
}
function Tag({ children, mono }) {
  return <span style={{ background: T.paper, border: `1px solid ${T.line}`, borderRadius: 999,
    padding: "4px 11px", fontFamily: mono ? "'SF Mono', ui-monospace, monospace" : "inherit" }}>{children}</span>;
}

// ---- date + validation utils ----
function buildMonth(y, m) {
  const first = new Date(y, m, 1);
  const start = first.getDay();
  const days = new Date(y, m + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < start; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(`${y}-${pad(m + 1)}-${pad(d)}`);
  return cells;
}
function shiftMonth({ y, m }, delta) {
  const d = new Date(y, m + delta, 1);
  return { y: d.getFullYear(), m: d.getMonth() };
}
function prettyDate(iso) {
  const d = new Date(iso + "T00:00:00");
  return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}
function shortDate(iso) {
  const d = new Date(iso + "T00:00:00");
  return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
}
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

// ---- styles ----
const css = `
* { box-sizing: border-box; }
button { cursor: pointer; font-family: inherit; }
button:focus-visible, input:focus-visible, textarea:focus-visible { outline: 2px solid ${T.marigold}; outline-offset: 2px; }
.seg { display: inline-flex; background: ${T.card}; border: 1px solid ${T.line}; border-radius: 999px; padding: 4px; }
.seg-btn { border: none; background: transparent; padding: 8px 16px; border-radius: 999px; font-size: 13px; font-weight: 500; color: ${T.muted}; }
.seg-btn.on { background: ${T.ink}; color: ${T.paper}; }
.card { background: ${T.card}; border: 1px solid ${T.line}; border-radius: 16px; padding: clamp(18px,3vw,26px); box-shadow: 0 1px 2px rgba(28,34,51,.04); }
.split { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; align-items: start; }
@media (max-width: 720px) { .split { grid-template-columns: 1fr; } }
.types { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 18px; }
@media (max-width: 520px) { .types { grid-template-columns: 1fr; } }
.type-card { text-align: left; background: ${T.card}; border: 1.5px solid ${T.line}; border-radius: 14px; padding: 14px 16px; transition: .15s; }
.type-card:hover { border-color: ${T.marigold}; }
.type-card.on { border-color: ${T.marigold}; background: ${T.marigoldDim}44; box-shadow: inset 0 0 0 1px ${T.marigold}; }
.nav { width: 32px; height: 32px; border-radius: 8px; border: 1px solid ${T.line}; background: ${T.card}; font-size: 18px; color: ${T.inkSoft}; line-height: 1; }
.nav:hover { background: ${T.paper}; }
.dow { display: grid; grid-template-columns: repeat(7,1fr); gap: 4px; margin-bottom: 6px; }
.dow div { text-align: center; font-size: 11px; color: ${T.muted}; font-weight: 600; }
.cal { display: grid; grid-template-columns: repeat(7,1fr); gap: 4px; }
.day { aspect-ratio: 1; border: none; background: transparent; border-radius: 10px; font-size: 14px; color: ${T.line}; font-weight: 500; }
.day.open { color: ${T.ink}; background: ${T.paper}; border: 1px solid ${T.line}; }
.day.open:hover { border-color: ${T.marigold}; color: ${T.marigold}; }
.day.today.open { box-shadow: inset 0 0 0 1.5px ${T.sage}; }
.day.sel.open { background: ${T.ink}; color: ${T.paper}; border-color: ${T.ink}; }
.day:disabled { cursor: default; }
.slots { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; max-height: 300px; overflow-y: auto; }
.stub { position: relative; text-align: center; background: ${T.card}; border: 1.5px solid ${T.line}; border-radius: 10px; padding: 11px 8px; font-family: 'SF Mono', ui-monospace, monospace; font-size: 13px; color: ${T.ink}; overflow: hidden; transition: .13s; }
.stub:hover { border-color: ${T.marigold}; background: ${T.marigoldDim}55; transform: translateY(-1px); }
.stub .notch { position: absolute; left: -6px; top: 50%; width: 10px; height: 10px; border-radius: 50%; background: ${T.paper}; border: 1.5px solid ${T.line}; transform: translateY(-50%); }
.inp { width: 100%; border: 1.5px solid ${T.line}; border-radius: 10px; padding: 10px 12px; font-size: 14px; background: ${T.card}; color: ${T.ink}; }
.inp:focus { border-color: ${T.marigold}; }
textarea.inp { resize: vertical; }
.primary { width: 100%; background: ${T.ink}; color: ${T.paper}; border: none; border-radius: 11px; padding: 13px; font-size: 15px; font-weight: 600; transition: .15s; }
.primary:hover:not(:disabled) { background: #12172a; }
.primary:disabled { opacity: .4; cursor: default; }
.link { background: none; border: none; color: ${T.muted}; font-size: 13px; padding: 0; }
.link:hover { color: ${T.marigold}; }
.avail-row { display: flex; align-items: center; justify-content: space-between; padding: 11px 0; border-bottom: 1px solid ${T.line}; }
.avail-row:last-child { border-bottom: none; }
.switch { display: flex; align-items: center; gap: 12px; cursor: pointer; }
.switch input { display: none; }
.track { width: 38px; height: 22px; border-radius: 999px; background: ${T.line}; position: relative; transition: .18s; flex: none; }
.track::after { content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: .18s; }
.switch input:checked + .track { background: ${T.sage}; }
.switch input:checked + .track::after { transform: translateX(16px); }
.dayname { font-weight: 600; font-size: 14px; width: 34px; }
.time { border: 1px solid ${T.line}; border-radius: 8px; padding: 6px 8px; font-size: 13px; font-family: 'SF Mono', ui-monospace, monospace; background: ${T.card}; color: ${T.ink}; }
.booking { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 12px; padding: 12px 14px; background: ${T.paper}; border: 1px solid ${T.line}; border-radius: 12px; }
.x { border: none; background: transparent; color: ${T.muted}; font-size: 22px; line-height: 1; width: 26px; height: 26px; border-radius: 7px; }
.x:hover { background: ${T.card}; color: ${T.danger}; }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
`;
