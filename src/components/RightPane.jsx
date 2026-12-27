import {
  IconHighlight, IconUnderline, IconStrike, IconNote, IconDraw, IconLine,
  IconArrow, IconSquare, IconCircle, IconCallout, IconStamp, IconText,
  IconSignature, IconCheck, IconCross, IconDot, IconRedact, IconLock,
  IconFormField, IconCheckbox, IconRadio, IconDropdown, IconList,
  IconHeader, IconBates, IconWatermark, IconCompare, IconInfo, IconImage,
  IconInsert, IconExtract, IconSplit, IconCrop, IconCopy, IconShield,
} from './icons.jsx'

/**
 * The tools pane.
 *
 * Grouped the way Acrobat groups them, because the whole point is that
 * someone who knows Acrobat can find things without being taught. Tools that
 * place a mark toggle the active tool; tools that act on the document open a
 * dialog.
 */
const MARKUP = [
  { id: 'highlight', label: 'Highlight',  Icon: IconHighlight },
  { id: 'underline', label: 'Underline',  Icon: IconUnderline },
  { id: 'strikeout', label: 'Strikethrough', Icon: IconStrike },
  { id: 'note',      label: 'Sticky note', Icon: IconNote },
  { id: 'draw',      label: 'Draw',       Icon: IconDraw },
  { id: 'line',      label: 'Line',       Icon: IconLine },
  { id: 'arrow',     label: 'Arrow',      Icon: IconArrow },
  { id: 'rect',      label: 'Rectangle',  Icon: IconSquare },
  { id: 'oval',      label: 'Oval',       Icon: IconCircle },
  { id: 'callout',   label: 'Callout',    Icon: IconCallout },
  { id: 'stamp',     label: 'Stamp',      Icon: IconStamp },
]

const FILLSIGN = [
  { id: 'text',      label: 'Add text',  Icon: IconText },
  { id: 'check',     label: 'Checkmark', Icon: IconCheck },
  { id: 'cross',     label: 'Cross',     Icon: IconCross },
  { id: 'dot',       label: 'Dot',       Icon: IconDot },
  { id: 'signature', label: 'Signature', Icon: IconSignature },
  { id: 'initials',  label: 'Initials',  Icon: IconSignature },
]

const FIELDS = [
  { id: 'field-text',      label: 'Text field', Icon: IconFormField },
  { id: 'field-checkbox',  label: 'Checkbox',   Icon: IconCheckbox },
  { id: 'field-radio',     label: 'Radio',      Icon: IconRadio },
  { id: 'field-dropdown',  label: 'Dropdown',   Icon: IconDropdown },
  { id: 'field-list',      label: 'List box',   Icon: IconList },
  { id: 'field-signature', label: 'Signature',  Icon: IconSignature },
]

const SWATCHES = ['#FDE767', '#D03B3B', '#16A34A', '#2A78D6', '#9B1B5D', '#1A1A1A']

/**
 * Defined at module scope, not inside the pane.
 *
 * A component declared inside another is a new type on every render, so React
 * unmounts and remounts its whole subtree each time — losing focus and any
 * state inside it. Here it would mean the pane's buttons being rebuilt on
 * every keystroke in a form field.
 */
function Tile({ id, label, Icon, tool, onTool }) {
  return (
    <button className="tool-tile" aria-pressed={tool === id}
            onClick={() => onTool(tool === id ? 'select' : id)}>
      <Icon size={19} /><span>{label}</span>
    </button>
  )
}

function Action({ label, Icon, onClick }) {
  return (
    <button className="tool-tile" onClick={onClick}><Icon size={19} /><span>{label}</span></button>
  )
}

export default function RightPane({
  tool, onTool, toolOptions, onToolOptions, onDialog, onAction,
  hasSignature, formFields, onFillField, flattenForms, onFlattenForms,
}) {
  return (
    <aside className="rightpane">
      <div style={{ overflow: 'auto', minHeight: 0 }}>
        <div className="tool-group">
          <h3 className="tool-group-title">Comment</h3>
          <div className="tool-grid">{MARKUP.map((t) => <Tile key={t.id} {...t} tool={tool} onTool={onTool} />)}</div>
          <div className="field-row" style={{ marginTop: 10, marginBottom: 0 }}>
            <label>Colour</label>
            <div className="swatches">
              {SWATCHES.map((c) => (
                <button key={c} className="swatch" style={{ background: c }}
                        aria-pressed={toolOptions.color === c} aria-label={c}
                        onClick={() => onToolOptions({ color: c })} />
              ))}
            </div>
          </div>
        </div>

        <div className="tool-group">
          <h3 className="tool-group-title">Fill &amp; Sign</h3>
          <div className="tool-grid">{FILLSIGN.map((t) => <Tile key={t.id} {...t} tool={tool} onTool={onTool} />)}</div>
          <button className="btn btn-block" style={{ marginTop: 8 }}
                  onClick={() => onDialog('signature')}>
            {hasSignature ? 'Change saved signature' : 'Create a signature'}
          </button>
          {!hasSignature && (
            <p className="hint">Place a signature once and it is reused for the rest of the session.</p>
          )}
        </div>

        <div className="tool-group">
          <h3 className="tool-group-title">Prepare form</h3>
          <div className="tool-grid">{FIELDS.map((t) => <Tile key={t.id} {...t} tool={tool} onTool={onTool} />)}</div>
          <label className="field-row" style={{ marginTop: 10, marginBottom: 0 }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={flattenForms}
                   onChange={(e) => onFlattenForms(e.target.checked)} />
            <span style={{ width: 'auto', fontSize: 12 }}>Flatten fields on export</span>
          </label>
          {formFields?.length > 0 && (
            <>
              <h3 className="tool-group-title" style={{ marginTop: 14 }}>
                Existing fields ({formFields.length})
              </h3>
              {formFields.map((f) => (
                <div className="field-row stack" key={f.name}>
                  <label>{f.name}{f.readOnly ? ' (read-only)' : ''}</label>
                  {f.type === 'Btn' ? (
                    <input type="checkbox" style={{ width: 'auto' }} disabled={f.readOnly}
                           checked={Boolean(f.value)} onChange={(e) => onFillField(f.name, e.target.checked)} />
                  ) : f.options?.length ? (
                    <select value={f.value || ''} disabled={f.readOnly}
                            onChange={(e) => onFillField(f.name, e.target.value)}>
                      <option value="">—</option>
                      {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  ) : (
                    <input value={f.value || ''} disabled={f.readOnly}
                           onChange={(e) => onFillField(f.name, e.target.value)} />
                  )}
                </div>
              ))}
            </>
          )}
        </div>

        <div className="tool-group">
          <h3 className="tool-group-title">Organise pages</h3>
          <div className="tool-grid">
            <Action label="Insert"    Icon={IconInsert}  onClick={() => onAction('insert')} />
            <Action label="Extract"   Icon={IconExtract} onClick={() => onDialog('extract')} />
            <Action label="Split"     Icon={IconSplit}   onClick={() => onDialog('split')} />
            <Action label="Crop"      Icon={IconCrop}    onClick={() => onDialog('crop')} />
            <Action label="Duplicate" Icon={IconCopy}    onClick={() => onAction('duplicate')} />
            <Action label="Labels"    Icon={IconList}    onClick={() => onDialog('labels')} />
          </div>
        </div>

        <div className="tool-group">
          <h3 className="tool-group-title">Protect</h3>
          <div className="tool-grid">
            <Tile id="redact" label="Redact" Icon={IconRedact} tool={tool} onTool={onTool} />
            <Action label="Password"  Icon={IconLock}   onClick={() => onDialog('protect')} />
            <Action label="Sanitise"  Icon={IconShield} onClick={() => onDialog('sanitise')} />
          </div>
          <p className="hint">
            Redaction removes the text underneath, not just the look of it. The page it is on
            is flattened to an image, so its text stops being selectable.
          </p>
        </div>

        <div className="tool-group">
          <h3 className="tool-group-title">Document</h3>
          <div className="tool-grid">
            <Action label="Header/footer" Icon={IconHeader}    onClick={() => onDialog('headers')} />
            <Action label="Bates"         Icon={IconBates}     onClick={() => onDialog('bates')} />
            <Action label="Watermark"     Icon={IconWatermark} onClick={() => onDialog('watermark')} />
            <Action label="Attach file"   Icon={IconInsert}    onClick={() => onAction('attach')} />
            <Action label="Properties"    Icon={IconInfo}      onClick={() => onDialog('properties')} />
            <Action label="Compare"       Icon={IconCompare}   onClick={() => onDialog('compare')} />
          </div>
        </div>

        <div className="tool-group">
          <h3 className="tool-group-title">Export</h3>
          <div className="tool-grid">
            <Action label="Images" Icon={IconImage} onClick={() => onDialog('images')} />
          </div>
        </div>
      </div>
    </aside>
  )
}
