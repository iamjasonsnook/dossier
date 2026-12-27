/**
 * Icons.
 *
 * Inline SVG on a 24-box, stroked with currentColor so every one picks up the
 * colour of the control it sits in — hover, pressed and disabled states need
 * no icon variants.
 */
const S = ({ children, fill = 'none', size = 18, ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill}
       stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"
       strokeLinejoin="round" aria-hidden="true" {...rest}>
    {children}
  </svg>
)

export const IconPages      = (p) => <S {...p}><rect x="4" y="3" width="11" height="15" rx="1.5"/><path d="M9 21h9a2 2 0 0 0 2-2V8"/></S>
export const IconBookmark   = (p) => <S {...p}><path d="M7 4h10v16l-5-4-5 4z"/></S>
export const IconComment    = (p) => <S {...p}><path d="M20 12a7 7 0 0 1-7 7H8l-4 3v-5.5A7 7 0 0 1 11 5h2a7 7 0 0 1 7 7z"/></S>
export const IconSearch     = (p) => <S {...p}><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></S>
export const IconPaperclip  = (p) => <S {...p}><path d="M20 11.5 12 19.5a4.5 4.5 0 0 1-6.4-6.4l8-8a3 3 0 0 1 4.3 4.3l-8 8a1.5 1.5 0 0 1-2.1-2.1l7.3-7.3"/></S>
export const IconTools      = (p) => <S {...p}><rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/></S>

export const IconCursor     = (p) => <S {...p}><path d="m5 3 6.5 17 2.6-7 7-2.6z"/></S>
export const IconHand       = (p) => <S {...p}><path d="M9 11V5.5a1.5 1.5 0 1 1 3 0V11m0 0V4.5a1.5 1.5 0 1 1 3 0V11m0 0V6.5a1.5 1.5 0 1 1 3 0V14a7 7 0 0 1-7 7h-1a6 6 0 0 1-6-6v-3.5a1.5 1.5 0 1 1 3 0V13"/></S>
export const IconZoomIn     = (p) => <S {...p}><circle cx="11" cy="11" r="6.5"/><path d="M11 8.5v5M8.5 11h5m2.5 5 4 4"/></S>
export const IconZoomOut    = (p) => <S {...p}><circle cx="11" cy="11" r="6.5"/><path d="M8.5 11h5m2.5 5 4 4"/></S>
export const IconFitWidth   = (p) => <S {...p}><path d="M3 6v12M21 6v12M7 12h10m-10 0 3-3m-3 3 3 3m7-3-3-3m3 3-3 3"/></S>
export const IconFitPage    = (p) => <S {...p}><rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 8h6M9 12h6M9 16h3"/></S>
export const IconSpread     = (p) => <S {...p}><rect x="3" y="4" width="8" height="16" rx="1.2"/><rect x="13" y="4" width="8" height="16" rx="1.2"/></S>

export const IconRotateCW   = (p) => <S {...p}><path d="M20 5v5h-5"/><path d="M19.5 10a8 8 0 1 0-1.6 6"/></S>
export const IconRotateCCW  = (p) => <S {...p}><path d="M4 5v5h5"/><path d="M4.5 10a8 8 0 1 1 1.6 6"/></S>
export const IconTrash      = (p) => <S {...p}><path d="M4 7h16M9 7V5h6v2M7 7l1 13h8l1-13"/></S>
export const IconCopy       = (p) => <S {...p}><rect x="8" y="8" width="12" height="12" rx="1.6"/><path d="M16 8V5.6A1.6 1.6 0 0 0 14.4 4H5.6A1.6 1.6 0 0 0 4 5.6v8.8A1.6 1.6 0 0 0 5.6 16H8"/></S>
export const IconInsert     = (p) => <S {...p}><rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M12 8v8M8 12h8"/></S>
export const IconExtract    = (p) => <S {...p}><rect x="4" y="3" width="11" height="15" rx="1.5"/><path d="M20 8v11a2 2 0 0 1-2 2H9"/><path d="M9.5 10.5h4m-2-2v4"/></S>
export const IconSplit      = (p) => <S {...p}><path d="M4 12h16"strokeDasharray="3 3"/><rect x="5" y="3" width="14" height="6" rx="1.2"/><rect x="5" y="15" width="14" height="6" rx="1.2"/></S>
export const IconCrop       = (p) => <S {...p}><path d="M6 2v16h16M2 6h16v16"/></S>

export const IconHighlight  = (p) => <S {...p}><path d="m4 20 3-1 10-10-2-2L5 17z"/><path d="M14 7l3-3 2 2-3 3"/><path d="M3 22h18" strokeWidth="2.4"/></S>
export const IconUnderline  = (p) => <S {...p}><path d="M7 4v6a5 5 0 0 0 10 0V4"/><path d="M5 20h14" strokeWidth="2.2"/></S>
export const IconStrike     = (p) => <S {...p}><path d="M7 7a4 4 0 0 1 8 0"/><path d="M8 17a4 4 0 0 0 8 0"/><path d="M4 12h16" strokeWidth="2.2"/></S>
export const IconNote       = (p) => <S {...p}><path d="M5 4h14v11l-5 5H5z"/><path d="M19 15h-5v5"/></S>
export const IconDraw       = (p) => <S {...p}><path d="M3 18c3 0 3-9 6-9s3 9 6 9 3-6 6-6"/></S>
export const IconLine       = (p) => <S {...p}><path d="M4 20 20 4"/></S>
export const IconArrow      = (p) => <S {...p}><path d="M4 20 20 4m0 0h-7m7 0v7"/></S>
export const IconSquare     = (p) => <S {...p}><rect x="4" y="5" width="16" height="14" rx="1.4"/></S>
export const IconCircle     = (p) => <S {...p}><ellipse cx="12" cy="12" rx="8" ry="7"/></S>
export const IconCallout    = (p) => <S {...p}><path d="M10 5h10v9H14l-1.5 3L11 14h-1z"/><path d="M10 9 3 17"/></S>
export const IconStamp      = (p) => <S {...p}><path d="M6 20h12M7 17h10l-.6-4H7.6z"/><path d="M10 13V9a2 2 0 1 1 4 0v4"/></S>

export const IconText       = (p) => <S {...p}><path d="M5 6V4h14v2M12 4v16M9 20h6"/></S>
export const IconSignature  = (p) => <S {...p}><path d="M3 17c4 0 5-10 8-10s2 8 5 8 3-3 5-3"/><path d="M3 21h18"/></S>
export const IconCheck      = (p) => <S {...p}><path d="m4 13 5 5L20 6"/></S>
export const IconCross      = (p) => <S {...p}><path d="M6 6l12 12M18 6 6 18"/></S>
export const IconDot        = (p) => <S {...p} fill="currentColor"><circle cx="12" cy="12" r="5" stroke="none"/></S>

export const IconRedact     = (p) => <S {...p}><rect x="3" y="9" width="18" height="6" rx="1" fill="currentColor" stroke="none"/><path d="M3 5h8M13 19h8"/></S>
export const IconLock       = (p) => <S {...p}><rect x="5" y="10" width="14" height="10" rx="1.8"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></S>
export const IconShield     = (p) => <S {...p}><path d="M12 3 5 6v6c0 4.4 3 8 7 9 4-1 7-4.6 7-9V6z"/></S>

export const IconFormField  = (p) => <S {...p}><rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="M7 10v4"/></S>
export const IconCheckbox   = (p) => <S {...p}><rect x="4" y="4" width="16" height="16" rx="2"/><path d="m8 12 3 3 5-6"/></S>
export const IconRadio      = (p) => <S {...p}><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/></S>
export const IconDropdown   = (p) => <S {...p}><rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="m14 11 2 2 2-2"/></S>
export const IconList       = (p) => <S {...p}><rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M7 9h10M7 13h10M7 17h6"/></S>

export const IconHeader     = (p) => <S {...p}><rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M4 8h16" strokeWidth="2.2"/><path d="M8 12h8M8 16h5"/></S>
export const IconBates      = (p) => <S {...p}><rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M4 16h16" strokeWidth="2.2"/><path d="M13 19h4"/></S>
export const IconWatermark  = (p) => <S {...p}><rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="m8 16 8-8M9 9h.01M15 15h.01" opacity=".7"/></S>
export const IconCompare    = (p) => <S {...p}><rect x="3" y="4" width="8" height="16" rx="1.2"/><rect x="13" y="4" width="8" height="16" rx="1.2"/><path d="M12 2v20" strokeDasharray="2 3"/></S>
export const IconInfo       = (p) => <S {...p}><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></S>

export const IconOpen       = (p) => <S {...p}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></S>
export const IconSave       = (p) => <S {...p}><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></S>
export const IconImage      = (p) => <S {...p}><rect x="3" y="5" width="18" height="14" rx="1.6"/><circle cx="9" cy="10" r="1.6"/><path d="m5 17 5-5 4 4 2-2 3 3"/></S>
export const IconUndo       = (p) => <S {...p}><path d="M4 8h10a5 5 0 0 1 0 10h-3"/><path d="m4 8 4-4M4 8l4 4"/></S>
export const IconRedo       = (p) => <S {...p}><path d="M20 8H10a5 5 0 0 0 0 10h3"/><path d="m20 8-4-4m4 4-4 4"/></S>
export const IconClose      = (p) => <S {...p} size={p.size ?? 14}><path d="M5 5l10 10M15 5 5 15"/></S>
export const IconChevron    = ({ open, ...p }) => <S {...p} size={p.size ?? 14}><path d={open ? 'm5 8 5 5 5-5' : 'm8 5 5 5-5 5'}/></S>
export const IconSpinner    = (p) => <S {...p} className="spin"><path d="M12 3a9 9 0 1 0 9 9" /></S>
