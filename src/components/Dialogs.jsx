import { useState, useRef, useEffect } from 'react'
import { parsePageRange } from '../lib/model.js'

/**
 * Modal dialogs.
 *
 * One shell, many bodies. Each closes on Escape and on a click outside, and
 * traps nothing else — these are short forms, not applications.
 */
function Dialog({ title, sub, onClose, children, actions, wide }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])

  return (
    <div className="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`dialog${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {sub && <p className="sub">{sub}</p>}
        {children}
        <div className="dialog-actions">{actions}</div>
      </div>
    </div>
  )
}

const Cancel = ({ onClose }) => <button className="btn" onClick={onClose}>Cancel</button>

/** A page-range box, used by every dialog that works on a subset. */
function RangeField({ value, onChange, pageCount, label = 'Pages' }) {
  const n = parsePageRange(value, pageCount).length
  return (
    <>
      <div className="field-row">
        <label>{label}</label>
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="All pages, or 1,3,5-9" />
      </div>
      <p className="hint">{n} of {pageCount} page{pageCount === 1 ? '' : 's'} selected.</p>
    </>
  )
}

/* ── Headers and footers ────────────────────────────────────────────────── */

export function HeaderFooterDialog({ pageCount, onClose, onApply, initial }) {
  const [rows, setRows] = useState(initial?.length ? initial : [
    { position: 'header-left', text: '', margin: 36, fontSize: 9 },
  ])
  const set = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  return (
    <Dialog
      title="Header and footer" onClose={onClose}
      sub="Use <<page>>, <<pages>>, <<date>> and <<filename>> to insert values."
      actions={<>
        <Cancel onClose={onClose} />
        <button className="btn btn-primary" onClick={() => onApply(rows.filter((r) => r.text.trim()))}>
          Apply
        </button>
      </>}
    >
      {rows.map((r, i) => (
        <div key={i} style={{ borderTop: i ? '1px solid var(--chrome-border)' : 0, paddingTop: i ? 10 : 0, marginTop: i ? 10 : 0 }}>
          <div className="field-row">
            <label>Position</label>
            <select value={r.position} onChange={(e) => set(i, { position: e.target.value })}>
              {['header-left', 'header-center', 'header-right', 'footer-left', 'footer-center', 'footer-right']
                .map((p) => <option key={p} value={p}>{p.replace('-', ' ')}</option>)}
            </select>
          </div>
          <div className="field-row">
            <label>Text</label>
            <input value={r.text} onChange={(e) => set(i, { text: e.target.value })}
                   placeholder="e.g. Confidential — page <<page>> of <<pages>>" />
          </div>
          <div className="field-row">
            <label>Size</label>
            <input type="number" min="6" max="24" value={r.fontSize}
                   onChange={(e) => set(i, { fontSize: Number(e.target.value) })} />
          </div>
        </div>
      ))}
      <button className="btn" style={{ marginTop: 10 }}
              onClick={() => setRows([...rows, { position: 'footer-right', text: '', margin: 36, fontSize: 9 }])}>
        Add another
      </button>
      <p className="hint">Applies to every page. {pageCount} page{pageCount === 1 ? '' : 's'}.</p>
    </Dialog>
  )
}

/* ── Bates numbering ────────────────────────────────────────────────────── */

export function BatesDialog({ pageCount, onClose, onApply, initial }) {
  const [b, setB] = useState(initial || {
    prefix: '', suffix: '', start: 1, digits: 6, position: 'footer-right', fontSize: 9,
  })
  const sample = `${b.prefix}${String(b.start).padStart(b.digits, '0')}${b.suffix}`
  const last = `${b.prefix}${String(b.start + pageCount - 1).padStart(b.digits, '0')}${b.suffix}`

  return (
    <Dialog
      title="Bates numbering" onClose={onClose}
      sub="A unique, sequential number stamped on every page — the identifier used to cite a document in an audit or a production."
      actions={<>
        <Cancel onClose={onClose} />
        <button className="btn" onClick={() => onApply(null)}>Remove</button>
        <button className="btn btn-primary" onClick={() => onApply(b)}>Apply</button>
      </>}
    >
      <div className="field-row"><label>Prefix</label>
        <input value={b.prefix} onChange={(e) => setB({ ...b, prefix: e.target.value })} placeholder="SWH-" /></div>
      <div className="field-row"><label>Start at</label>
        <input type="number" min="0" value={b.start} onChange={(e) => setB({ ...b, start: Number(e.target.value) })} /></div>
      <div className="field-row"><label>Digits</label>
        <input type="number" min="1" max="12" value={b.digits} onChange={(e) => setB({ ...b, digits: Number(e.target.value) })} /></div>
      <div className="field-row"><label>Suffix</label>
        <input value={b.suffix} onChange={(e) => setB({ ...b, suffix: e.target.value })} /></div>
      <div className="field-row"><label>Position</label>
        <select value={b.position} onChange={(e) => setB({ ...b, position: e.target.value })}>
          {['footer-right', 'footer-center', 'footer-left', 'header-right', 'header-center', 'header-left']
            .map((p) => <option key={p} value={p}>{p.replace('-', ' ')}</option>)}
        </select></div>
      <div className="callout">
        This document would run <strong>{sample}</strong> to <strong>{last}</strong>.
      </div>
    </Dialog>
  )
}

/* ── Watermark ──────────────────────────────────────────────────────────── */

export function WatermarkDialog({ onClose, onApply, initial }) {
  const [w, setW] = useState(initial || { text: 'DRAFT', fontSize: 48, opacity: 0.15, rotation: 45, color: '#9B1B5D' })
  return (
    <Dialog title="Watermark" onClose={onClose} sub="Drawn across the middle of every page."
      actions={<>
        <Cancel onClose={onClose} />
        <button className="btn" onClick={() => onApply(null)}>Remove</button>
        <button className="btn btn-primary" onClick={() => onApply(w)}>Apply</button>
      </>}>
      <div className="field-row"><label>Text</label>
        <input value={w.text} onChange={(e) => setW({ ...w, text: e.target.value })} /></div>
      <div className="field-row"><label>Size</label>
        <input type="number" min="8" max="200" value={w.fontSize} onChange={(e) => setW({ ...w, fontSize: Number(e.target.value) })} /></div>
      <div className="field-row"><label>Opacity</label>
        <input type="number" min="0.02" max="1" step="0.01" value={w.opacity} onChange={(e) => setW({ ...w, opacity: Number(e.target.value) })} /></div>
      <div className="field-row"><label>Angle</label>
        <input type="number" min="-90" max="90" value={w.rotation} onChange={(e) => setW({ ...w, rotation: Number(e.target.value) })} /></div>
      <div className="field-row"><label>Colour</label>
        <input type="color" value={w.color} onChange={(e) => setW({ ...w, color: e.target.value })} style={{ width: 48, padding: 2 }} /></div>
    </Dialog>
  )
}

/* ── Protect ────────────────────────────────────────────────────────────── */

export function ProtectDialog({ onClose, onApply, initial }) {
  const [p, setP] = useState(initial || { user: '', owner: '', permissions: { printing: 'highResolution', modifying: true, copying: true, annotating: true } })
  const perm = (k, v) => setP({ ...p, permissions: { ...p.permissions, [k]: v } })

  return (
    <Dialog title="Password protection" onClose={onClose}
      sub="Applied when the document is exported. Nothing is uploaded — the file is encrypted here, in this browser."
      actions={<>
        <Cancel onClose={onClose} />
        <button className="btn" onClick={() => onApply(null)}>Remove</button>
        <button className="btn btn-primary" onClick={() => onApply(p)}>Apply</button>
      </>}>
      <div className="field-row"><label>Open password</label>
        <input type="password" value={p.user} onChange={(e) => setP({ ...p, user: e.target.value })}
               placeholder="Needed to open the file" /></div>
      <div className="field-row"><label>Owner password</label>
        <input type="password" value={p.owner} onChange={(e) => setP({ ...p, owner: e.target.value })}
               placeholder="Needed to change permissions" /></div>
      <h3 className="tool-group-title" style={{ marginTop: 12 }}>Allow</h3>
      {[['printing', 'Printing'], ['modifying', 'Changes'], ['copying', 'Copying text'], ['annotating', 'Commenting']].map(([k, label]) => (
        <label className="field-row" key={k}>
          <input type="checkbox" style={{ width: 'auto' }}
                 checked={k === 'printing' ? p.permissions.printing !== false : Boolean(p.permissions[k])}
                 onChange={(e) => perm(k, k === 'printing' ? (e.target.checked ? 'highResolution' : false) : e.target.checked)} />
          <span style={{ width: 'auto', fontSize: 12 }}>{label}</span>
        </label>
      ))}
      <div className="callout">
        A permissions password is a request, not a lock: readers are asked to honour it and most do,
        but it is not what stops someone determined. Only the open password actually encrypts.
      </div>
    </Dialog>
  )
}

export function SanitiseDialog({ onClose, onApply, enabled }) {
  return (
    <Dialog title="Remove hidden data" onClose={onClose}
      sub="Clears the information a PDF carries that nobody sees on the page."
      actions={<>
        <Cancel onClose={onClose} />
        <button className="btn btn-primary" onClick={() => onApply(!enabled)}>
          {enabled ? 'Stop removing' : 'Remove on export'}
        </button>
      </>}>
      <p className="hint" style={{ fontSize: 12.5 }}>
        Title, author, subject, keywords, the producing application and the creation and
        modification timestamps are all cleared on export. The visible content is untouched.
      </p>
      <div className="callout">
        This does not reach inside the page. Text hidden behind an image, or under a shape,
        is still there — use <strong>Redact</strong> for that.
      </div>
      {enabled && <div className="callout" style={{ borderLeftColor: 'var(--ok)', background: 'var(--ok-wash)' }}>
        Currently <strong>on</strong> for this export.
      </div>}
    </Dialog>
  )
}

/* ── Pages ──────────────────────────────────────────────────────────────── */

export function ExtractDialog({ pageCount, onClose, onApply }) {
  const [range, setRange] = useState('')
  const [remove, setRemove] = useState(false)
  return (
    <Dialog title="Extract pages" onClose={onClose} sub="Keeps only the pages you name, as a new document."
      actions={<>
        <Cancel onClose={onClose} />
        <button className="btn btn-primary"
                onClick={() => onApply(parsePageRange(range, pageCount), remove)}>Extract</button>
      </>}>
      <RangeField value={range} onChange={setRange} pageCount={pageCount} />
      <label className="field-row">
        <input type="checkbox" style={{ width: 'auto' }} checked={remove} onChange={(e) => setRemove(e.target.checked)} />
        <span style={{ width: 'auto', fontSize: 12 }}>Also remove them from this document</span>
      </label>
    </Dialog>
  )
}

export function SplitDialog({ pageCount, onClose, onApply }) {
  const [mode, setMode] = useState('every')
  const [every, setEvery] = useState(1)
  const [after, setAfter] = useState('')
  const parts = mode === 'every'
    ? Math.ceil(pageCount / Math.max(1, every))
    : parsePageRange(after, pageCount).length + 1
  return (
    <Dialog title="Split document" onClose={onClose} sub="Each part downloads as its own PDF."
      actions={<>
        <Cancel onClose={onClose} />
        <button className="btn btn-primary"
                onClick={() => onApply(mode === 'every'
                  ? { every: Math.max(1, every) }
                  : { after: parsePageRange(after, pageCount) })}>
          Split into {parts}
        </button>
      </>}>
      <div className="field-row"><label>Split</label>
        <select value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="every">Every N pages</option>
          <option value="after">After specific pages</option>
        </select></div>
      {mode === 'every'
        ? <div className="field-row"><label>Every</label>
            <input type="number" min="1" max={Math.max(1, pageCount - 1)} value={every}
                   onChange={(e) => setEvery(Number(e.target.value))} /></div>
        : <RangeField value={after} onChange={setAfter} pageCount={pageCount} label="After pages" />}
      <p className="hint">{parts} file{parts === 1 ? '' : 's'}.</p>
    </Dialog>
  )
}

export function CropDialog({ pageCount, onClose, onApply, current }) {
  const [range, setRange] = useState('')
  const [m, setM] = useState({ top: 0, bottom: 0, left: 0, right: 0 })
  return (
    <Dialog title="Crop pages" onClose={onClose}
      sub="Margins as a percentage of the page. The content outside is hidden, not deleted, so a crop can be undone later."
      actions={<>
        <Cancel onClose={onClose} />
        <button className="btn" onClick={() => onApply(parsePageRange(range, pageCount), null)}>Clear crop</button>
        <button className="btn btn-primary" onClick={() => onApply(parsePageRange(range, pageCount), {
          x: m.left / 100, y: m.top / 100,
          w: Math.max(0.05, 1 - (m.left + m.right) / 100),
          h: Math.max(0.05, 1 - (m.top + m.bottom) / 100),
        })}>Crop</button>
      </>}>
      <RangeField value={range} onChange={setRange} pageCount={pageCount} />
      {['top', 'bottom', 'left', 'right'].map((k) => (
        <div className="field-row" key={k}>
          <label style={{ textTransform: 'capitalize' }}>{k}</label>
          <input type="number" min="0" max="45" value={m[k]} onChange={(e) => setM({ ...m, [k]: Number(e.target.value) })} />
        </div>
      ))}
      {current && <p className="hint">This page is already cropped. Applying replaces it.</p>}
    </Dialog>
  )
}

export function LabelsDialog({ doc, onClose, onApply }) {
  const [labels, setLabels] = useState(doc.pages.map((p) => p.label || ''))
  return (
    <Dialog title="Page labels" onClose={onClose} wide
      sub="What a page is called in the viewer and in print — roman numerals for front matter, an exhibit letter, anything."
      actions={<>
        <Cancel onClose={onClose} />
        <button className="btn btn-primary" onClick={() => onApply(labels)}>Apply</button>
      </>}>
      <div style={{ maxHeight: 320, overflow: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(130px,1fr))', gap: 8 }}>
        {labels.map((l, i) => (
          <div className="field-row stack" key={i} style={{ marginBottom: 0 }}>
            <label>Page {i + 1}</label>
            <input value={l} placeholder={String(i + 1)}
                   onChange={(e) => setLabels(labels.map((v, j) => (j === i ? e.target.value : v)))} />
          </div>
        ))}
      </div>
    </Dialog>
  )
}

/* ── Properties ─────────────────────────────────────────────────────────── */

export function PropertiesDialog({ doc, stats, onClose, onApply }) {
  const [m, setM] = useState(doc.metadata)
  return (
    <Dialog title="Document properties" onClose={onClose}
      actions={<><Cancel onClose={onClose} />
        <button className="btn btn-primary" onClick={() => onApply(m)}>Save</button></>}>
      {['title', 'author', 'subject', 'keywords'].map((k) => (
        <div className="field-row" key={k}>
          <label style={{ textTransform: 'capitalize' }}>{k}</label>
          <input value={m[k] || ''} onChange={(e) => setM({ ...m, [k]: e.target.value })} />
        </div>
      ))}
      <h3 className="tool-group-title" style={{ marginTop: 14 }}>This document</h3>
      <p className="hint" style={{ fontSize: 12.5 }}>
        {stats.pages} pages · {stats.sources} source file{stats.sources === 1 ? '' : 's'} ·{' '}
        {stats.marks} mark{stats.marks === 1 ? '' : 's'} · {stats.fields} form field{stats.fields === 1 ? '' : 's'}
      </p>
    </Dialog>
  )
}

/* ── Export images ──────────────────────────────────────────────────────── */

export function ImagesDialog({ pageCount, onClose, onApply }) {
  const [range, setRange] = useState('')
  const [format, setFormat] = useState('png')
  const [scale, setScale] = useState(2)
  return (
    <Dialog title="Export pages as images" onClose={onClose}
      actions={<><Cancel onClose={onClose} />
        <button className="btn btn-primary"
                onClick={() => onApply(parsePageRange(range, pageCount), format, scale)}>Export</button></>}>
      <RangeField value={range} onChange={setRange} pageCount={pageCount} />
      <div className="field-row"><label>Format</label>
        <select value={format} onChange={(e) => setFormat(e.target.value)}>
          <option value="png">PNG</option><option value="jpeg">JPEG</option>
        </select></div>
      <div className="field-row"><label>Resolution</label>
        <select value={scale} onChange={(e) => setScale(Number(e.target.value))}>
          <option value={1}>72 dpi (screen)</option>
          <option value={2}>144 dpi</option>
          <option value={4}>288 dpi (print)</option>
        </select></div>
    </Dialog>
  )
}

/* ── Signature ──────────────────────────────────────────────────────────── */

const SIG_FONTS = [
  { id: 'alex', label: 'Alex Brush', css: "'Alex Brush', cursive" },
  { id: 'vibes', label: 'Great Vibes', css: "'Great Vibes', cursive" },
  { id: 'sacramento', label: 'Sacramento', css: "'Sacramento', cursive" },
  { id: 'print', label: 'Print', css: "'Inter', sans-serif" },
]

export function SignatureDialog({ onClose, onApply }) {
  const [mode, setMode] = useState('type')
  const [name, setName] = useState('')
  const [font, setFont] = useState(SIG_FONTS[0].css)
  const canvasRef = useRef(null)
  const drawing = useRef(false)
  const [hasInk, setHasInk] = useState(false)
  const [uploaded, setUploaded] = useState(null)

  useEffect(() => {
    if (mode !== 'draw') return
    const c = canvasRef.current
    if (!c) return
    const ctx = c.getContext('2d')
    ctx.lineWidth = 2.4
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#1A1A1A'
  }, [mode])

  const pos = (e) => {
    const r = canvasRef.current.getBoundingClientRect()
    return [(e.clientX - r.left) * (canvasRef.current.width / r.width),
      (e.clientY - r.top) * (canvasRef.current.height / r.height)]
  }

  /** Typed signatures are rasterized so export does not need the webfont. */
  const build = () => {
    if (mode === 'upload') return uploaded
    if (mode === 'draw') return hasInk ? trimmed(canvasRef.current) : null
    if (!name.trim()) return null
    const c = document.createElement('canvas')
    c.width = 900; c.height = 260
    const ctx = c.getContext('2d')
    ctx.font = `120px ${font}`
    ctx.fillStyle = '#1A1A1A'
    ctx.textBaseline = 'middle'
    ctx.fillText(name, 20, 135)
    return trimmed(c)
  }

  return (
    <Dialog title="Your signature" onClose={onClose}
      sub="Saved for this session only, in this browser. Nothing is uploaded."
      actions={<><Cancel onClose={onClose} />
        <button className="btn btn-primary" onClick={() => { const img = build(); if (img) onApply(img) }}>
          Save signature
        </button></>}>
      <div className="btn-row" style={{ marginBottom: 12 }}>
        {['type', 'draw', 'upload'].map((m) => (
          <button key={m} className={`btn${mode === m ? ' btn-primary' : ''}`}
                  style={{ textTransform: 'capitalize' }} onClick={() => setMode(m)}>{m}</button>
        ))}
      </div>

      {mode === 'type' && (
        <>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Type your name" autoFocus />
          <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
            {SIG_FONTS.map((f) => (
              <button key={f.id} className="btn" aria-pressed={font === f.css}
                      style={{ fontFamily: f.css, fontSize: 26, padding: '6px 12px', textAlign: 'left',
                        borderColor: font === f.css ? 'var(--brand)' : undefined }}
                      onClick={() => setFont(f.css)}>
                {name || 'Your name'}
              </button>
            ))}
          </div>
        </>
      )}

      {mode === 'draw' && (
        <>
          <canvas
            ref={canvasRef} width={900} height={260}
            style={{ width: '100%', aspectRatio: '900/260', border: '1px dashed var(--chrome-border)',
              borderRadius: 'var(--radius-sm)', background: '#fff', touchAction: 'none', cursor: 'crosshair' }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              drawing.current = true
              const ctx = canvasRef.current.getContext('2d')
              ctx.beginPath(); ctx.moveTo(...pos(e))
            }}
            onPointerMove={(e) => {
              if (!drawing.current) return
              const ctx = canvasRef.current.getContext('2d')
              ctx.lineTo(...pos(e)); ctx.stroke(); setHasInk(true)
            }}
            onPointerUp={() => { drawing.current = false }}
          />
          <button className="btn" style={{ marginTop: 8 }} onClick={() => {
            const c = canvasRef.current
            c.getContext('2d').clearRect(0, 0, c.width, c.height)
            setHasInk(false)
          }}>Clear</button>
        </>
      )}

      {mode === 'upload' && (
        <>
          <input type="file" accept="image/png,image/jpeg" onChange={(e) => {
            const f = e.target.files?.[0]
            if (!f) return
            const r = new FileReader()
            r.onload = () => setUploaded(String(r.result))
            r.readAsDataURL(f)
          }} />
          {uploaded && <img src={uploaded} alt="Signature" style={{ maxWidth: '100%', marginTop: 10 }} />}
          <p className="hint">A PNG with a transparent background sits best on the page.</p>
        </>
      )}
    </Dialog>
  )
}

/** Trim the transparent margin so the signature sits tight to its box. */
function trimmed(canvas) {
  const ctx = canvas.getContext('2d')
  const { width, height } = canvas
  const { data } = ctx.getImageData(0, 0, width, height)
  let top = height, left = width, right = 0, bottom = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (y < top) top = y
        if (y > bottom) bottom = y
        if (x < left) left = x
        if (x > right) right = x
      }
    }
  }
  if (right <= left || bottom <= top) return null
  const pad = 8
  const out = document.createElement('canvas')
  out.width = right - left + pad * 2
  out.height = bottom - top + pad * 2
  out.getContext('2d').drawImage(canvas, left - pad, top - pad, out.width, out.height, 0, 0, out.width, out.height)
  return out.toDataURL('image/png')
}

/* ── Password prompt for an encrypted source ────────────────────────────── */

export function PasswordPrompt({ fileName, wrong, onClose, onSubmit }) {
  const [pw, setPw] = useState('')
  return (
    <Dialog title="This file is password protected" onClose={onClose}
      sub={fileName}
      actions={<><Cancel onClose={onClose} />
        <button className="btn btn-primary" onClick={() => onSubmit(pw)}>Open</button></>}>
      <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)}
             onKeyDown={(e) => { if (e.key === 'Enter') onSubmit(pw) }} placeholder="Password" />
      {wrong && <div className="callout danger">That password did not open the file.</div>}
      <div className="callout">
        Pages from a protected file are flattened to images on export, because their
        text cannot be copied across. They stay readable, but stop being searchable.
      </div>
    </Dialog>
  )
}

/* ── Compare ────────────────────────────────────────────────────────────── */

export function CompareDialog({ result, onClose, onPick, busy }) {
  return (
    <Dialog title="Compare with another version" onClose={onClose} wide
      sub="Reads the text of both documents and reports what changed, page by page."
      actions={<><Cancel onClose={onClose} /></>}>
      <input type="file" accept="application/pdf,.pdf" onChange={(e) => {
        const f = e.target.files?.[0]; if (f) onPick(f)
      }} />
      {busy && <p className="hint">Reading both documents…</p>}
      {result && (
        <div style={{ marginTop: 14 }}>
          <p className="hint" style={{ fontSize: 12.5 }}>
            {result.summary}
          </p>
          <div style={{ maxHeight: 340, overflow: 'auto', marginTop: 10 }}>
            {result.pages.map((p) => (
              <div key={p.pageIndex} style={{ borderTop: '1px solid var(--chrome-border)', padding: '8px 0' }}>
                <div className="list-title">Page {p.pageIndex + 1} — {p.status}</div>
                {p.added.map((t, i) => (
                  <div key={`a${i}`} className="list-body" style={{ color: 'var(--ok)' }}>+ {t}</div>
                ))}
                {p.removed.map((t, i) => (
                  <div key={`r${i}`} className="list-body" style={{ color: 'var(--danger)' }}>− {t}</div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </Dialog>
  )
}

export { Dialog }
