import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { MAX_VALUE } from '../domain/util.ts';

// ---------- Routing (hash-based: works on any static base path and survives reloads) ----------

export function useRoute(): string[] {
  const read = () => (location.hash.replace(/^#\/?/, '') || 'today').split('/').filter(Boolean);
  const [parts, setParts] = useState<string[]>(read);
  useEffect(() => {
    const on = () => setParts(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parts;
}

export function go(path: string): void {
  location.hash = '#/' + path.replace(/^\//, '');
}

// ---------- Icons (original, inline SVG) ----------

const PATHS: Record<string, ReactNode> = {
  today: <><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /><circle cx="12" cy="12" r="4.5" /></>,
  train: <><path d="M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12" /></>,
  progress: <><path d="M4 19V10M10 19V5M16 19v-7M22 19H2" /></>,
  character: <><path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z" /><path d="M9 12l2 2 4-4" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  up: <path d="M6 15l6-6 6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  back: <path d="M15 18l-6-6 6-6" />,
  chevron: <path d="M9 6l6 6-6 6" />,
  alert: <><path d="M12 3l10 18H2z" /><path d="M12 10v4M12 17h.01" /></>,
  flag: <><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></>,
  swap: <><path d="M7 4L3 8l4 4" /><path d="M3 8h14" /><path d="M17 20l4-4-4-4" /><path d="M21 16H7" /></>,
  next: <path d="M9 6l6 6-6 6" />,
  prev: <path d="M15 18l-6-6 6-6" />,
  timer: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9 2h6" /></>,
  // Skill-tree icons (Phase 3 Part 2A), original line drawings.
  book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" /><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" /></>,
  repeat: <><path d="M17 2l3 3-3 3" /><path d="M4 11V9a4 4 0 0 1 4-4h12" /><path d="M7 22l-3-3 3-3" /><path d="M20 13v2a4 4 0 0 1-4 4H4" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /><path d="M8.5 15l2.5 2.5 4.5-4.5" /></>,
  medal: <><circle cx="12" cy="15" r="6" /><path d="M8.5 10L6 3h4l2 4 2-4h4l-2.5 7" /><path d="M12 12.5v5" /></>,
  shield: <><path d="M12 2l8 3v7c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V5z" /><path d="M12 7v10M8 11h8" /></>,
  trophy: <><path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3" /><path d="M12 14v4M8 21h8M9 18h6" /></>,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  toolbox: <><rect x="3" y="8" width="18" height="12" rx="2" /><path d="M9 8V5h6v3M3 13h18M10 13v2h4v-2" /></>,
  star: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
};

export function Icon({ name, size = 22, label }: { name: keyof typeof PATHS | string; size?: number; label?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

// ---------- Layout ----------

export function Screen({ title, back, actions, children }: { title: string; back?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <main className="screen" aria-labelledby="screen-title">
      <header className="screen-head">
        {back !== undefined && (
          <button className="icon-btn" onClick={() => (back ? go(back) : history.back())} aria-label="Back">
            <Icon name="back" />
          </button>
        )}
        <h1 id="screen-title" tabIndex={-1}>{title}</h1>
        <div className="head-actions">{actions}</div>
      </header>
      {children}
    </main>
  );
}

export function Card({ children, className = '', ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section className={`card ${className}`} {...rest}>
      {children}
    </section>
  );
}

// ---------- Bottom sheet / dialog ----------

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

/**
 * Modal sheet on the native <dialog>, which makes the page behind it inert and handles Escape. Added here:
 * Tab wraps inside, focus stays inside when the content changes, and closing always returns focus to the opener,
 * including when the caller removes the sheet without closing it first.
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = document.activeElement;
      d.showModal();
    }
    if (!open && d.open) {
      d.close(); // the browser returns focus to the opener
      refocus();
    }
  }, [open]);
  // Content swapped under the focused control (e.g. "Remove this entry"): keep focus in the sheet.
  useEffect(() => {
    const d = ref.current;
    if (d?.open && !d.contains(document.activeElement)) d.focus();
  });
  // Runs before the element leaves the page, so the browser can still restore focus.
  useLayoutEffect(() => {
    const d = ref.current;
    return () => {
      if (!d?.open) return;
      d.close();
      refocus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** The opener can disappear with the action (deleted entry, swapped movement): use the screen title instead. */
  const refocus = () =>
    requestAnimationFrame(() => {
      const o = opener.current;
      if (o && o !== document.body && !o.isConnected && document.activeElement === document.body) document.getElementById('screen-title')?.focus({ preventScroll: true });
    });
  const wrapTab = (e: React.KeyboardEvent) => {
    const d = ref.current;
    if (e.key !== 'Tab' || !d) return;
    const items = [...d.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.getClientRects().length > 0);
    const first = items[0];
    const last = items[items.length - 1];
    const now = document.activeElement;
    if (!first || !last) return e.preventDefault();
    if (e.shiftKey ? now === first || now === d : now === last) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  };
  return (
    <dialog
      ref={ref}
      className="sheet"
      tabIndex={-1}
      onKeyDown={wrapTab}
      aria-label={title}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="sheet-body">
          <div className="sheet-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <Icon name="x" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Confirm(props: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** Keep the confirm button visibly disabled until the user has done what the body asks (F-12). */
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet open={props.open} onClose={props.onCancel} title={props.title}>
      <div className="stack">
        <div className="muted-block">{props.body}</div>
        <div className="row-btns">
          <button className="btn ghost" onClick={props.onCancel}>
            Cancel
          </button>
          <button className={`btn ${props.danger ? 'danger' : 'primary'}`} onClick={props.onConfirm} disabled={props.confirmDisabled}>
            {props.confirmLabel}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

// ---------- Inputs ----------

/** Numeric text field that tolerates partial input ("12.") and commits valid numbers or empty. */
export function NumField(props: {
  value: number | undefined;
  onCommit: (v: number | undefined) => void;
  label: string;
  decimal?: boolean;
  placeholder?: string;
  className?: string;
  list?: string;
  min?: number;
  disabled?: boolean;
}) {
  const [text, setText] = useState(props.value === undefined ? '' : String(props.value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(props.value === undefined ? '' : String(props.value));
  }, [props.value]);
  const commit = (t: string) => {
    const trimmed = t.trim();
    if (trimmed === '') return props.onCommit(undefined);
    const n = Number(trimmed);
    if (Number.isFinite(n) && n >= (props.min ?? 0) && n <= MAX_VALUE) props.onCommit(n);
  };
  return (
    <input
      className={`num ${props.className ?? ''}`}
      type="text"
      inputMode={props.decimal ? 'decimal' : 'numeric'}
      pattern={props.decimal ? '[0-9]*[.,]?[0-9]*' : '[0-9]*'}
      aria-label={props.label}
      disabled={props.disabled}
      placeholder={props.placeholder}
      list={props.list}
      value={text}
      onFocus={(e) => {
        focused.current = true;
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const t = e.target.value.replace(',', '.');
        setText(t);
        commit(t);
      }}
      onBlur={() => {
        focused.current = false;
        setText(props.value === undefined ? '' : String(props.value));
      }}
    />
  );
}

export function Stepper({ value, onChange, min = 0, max = 99, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button className="icon-btn sm" onClick={() => onChange(Math.max(min, value - 1))} aria-label={`Decrease ${label}`} disabled={value <= min}>
        −
      </button>
      <span aria-live="polite">{value}</span>
      <button className="icon-btn sm" onClick={() => onChange(Math.min(max, value + 1))} aria-label={`Increase ${label}`} disabled={value >= max}>
        +
      </button>
    </div>
  );
}

export function Chips<T extends string>({ options, selected, onToggle, label }: { options: { id: T; label: string }[]; selected: T[]; onToggle: (id: T) => void; label: string }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} className={`chip ${selected.includes(o.id) ? 'on' : ''}`} aria-pressed={selected.includes(o.id)} onClick={() => onToggle(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} role="radio" aria-checked={value === o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function fmtDate(key: string): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function fmtClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
