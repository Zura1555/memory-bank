import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import {
  useIsActivePage,
  useSlidePageNumber,
  type DesignSystem,
  type SlideTransition,
} from '@open-slide/core';

/* ------------------------------------------------------------------ fonts */

const FONT_HREF =
  'https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700;800;900&family=Geist+Mono:wght@400;500;600&family=Instrument+Serif:ital@0;1&display=swap';
const FONT_LINK_ID = 'osd-webfont-memory-bank';
if (typeof document !== 'undefined') {
  let link = document.getElementById(FONT_LINK_ID) as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.id = FONT_LINK_ID;
    link.rel = 'stylesheet';
    document.head.appendChild(link);
  }
  if (link.href !== FONT_HREF) link.href = FONT_HREF;
}

/* ------------------------------------------------------------------ design */

export const design: DesignSystem = {
  palette: { bg: '#f4f7fa', text: '#16273d', accent: '#2f7cf6' },
  fonts: {
    display: "'Inter Tight', 'Inter', system-ui, -apple-system, sans-serif",
    body: "'Inter Tight', 'Inter', system-ui, -apple-system, sans-serif",
  },
  typeScale: { hero: 120, body: 40 },
  radius: 24,
};

export const MONO = "'Geist Mono', ui-monospace, 'SF Mono', Menlo, monospace";
export const SERIF = "'Instrument Serif', Georgia, serif";
export const muted = '#5d6e83';
export const ink = '#16273d';
export const blue = '#2f7cf6';
export const deepBlue = '#1d5fd6';
export const darkBg = '#182a38';
export const darkInk = '#eef5fc';
export const cardBlue = '#e8f2fd';
export const cardBlueDeep = '#dceafa';

export const fill = {
  width: '100%',
  height: '100%',
  fontFamily: 'var(--osd-font-body)',
} as const;

/* ------------------------------------------------------------- transitions */

const EASE_OUT = 'cubic-bezier(0, 0, 0.2, 1)';
const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)';
const HOLD: Keyframe[] = [{ opacity: 1 }, { opacity: 1 }];

export const transition: SlideTransition = {
  duration: 260,
  exit: { duration: 260, easing: EASE_IN, keyframes: HOLD },
  enter: {
    duration: 260,
    easing: EASE_OUT,
    keyframes: [
      { opacity: 0, transform: 'translateY(6px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ],
  },
};

export const SETTLE: SlideTransition = {
  duration: 280,
  exit: { duration: 280, easing: EASE_IN, keyframes: HOLD },
  enter: {
    duration: 280,
    easing: EASE_OUT,
    keyframes: [
      { opacity: 0, transform: 'translateY(12px)', filter: 'blur(4px)' },
      { opacity: 1, transform: 'translateY(0)', filter: 'blur(0)' },
    ],
  },
};

export const BLOOM: SlideTransition = {
  duration: 240,
  exit: { duration: 240, easing: EASE_IN, keyframes: HOLD },
  enter: {
    duration: 240,
    easing: EASE_OUT,
    keyframes: [
      { opacity: 0, transform: 'scale(0.97)' },
      { opacity: 1, transform: 'scale(1)' },
    ],
  },
};

/* ------------------------------------------------------------ shared css */

const STYLE_ID = 'osd-styles-memory-bank';
const SHARED_CSS = `@keyframes mbBlink{0%,49%{opacity:1}50%,100%{opacity:0}}.mb-cursor{display:inline-block;width:12px;height:0.95em;margin-left:3px;background:currentColor;vertical-align:text-bottom;animation:mbBlink .9s steps(1,end) infinite;border-radius:2px}`;
if (typeof document !== 'undefined') {
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  if (style.textContent !== SHARED_CSS) style.textContent = SHARED_CSS;
}

/* ------------------------------------------------------- entrance reveals */

function usePrefersReducedMotion() {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setM(mq.matches);
    const f = (e: MediaQueryListEvent) => setM(e.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);
  return m;
}

export const Rise = ({
  children,
  delay = 0,
  y = 18,
  style,
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  style?: CSSProperties;
}) => {
  const active = useIsActivePage();
  const reduced = usePrefersReducedMotion();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!active || reduced) {
      setShown(false);
      return;
    }
    const t = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(t);
  }, [active, reduced]);
  const visible = reduced || !active || shown;
  return (
    <div
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateY(0)' : `translateY(${y}px)`,
        transition: active
          ? `opacity 520ms ${EASE_OUT} ${delay}ms, transform 520ms ${EASE_OUT} ${delay}ms`
          : 'none',
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/* ------------------------------------------------------------------ chrome */

const Eyebrow = ({ section, dark = false }: { section: string; dark?: boolean }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 18,
      fontFamily: MONO,
      fontSize: 22,
      fontWeight: 500,
      letterSpacing: '0.14em',
      color: dark ? '#7fb4f0' : muted,
      textTransform: 'uppercase',
    }}
  >
    <span style={{ color: dark ? '#58a6f5' : blue, fontSize: 26, lineHeight: 1 }}>●</span>
    <span>MEMORY BANK</span>
    <span style={{ opacity: 0.5 }}>/</span>
    <span>{section}</span>
  </div>
);

export const PageNumber = ({ dark = false }: { dark?: boolean }) => {
  const { current, total } = useSlidePageNumber();
  return (
    <div
      style={{
        fontFamily: MONO,
        fontSize: 22,
        fontWeight: 500,
        letterSpacing: '0.08em',
        color: dark ? '#7fb4f0' : muted,
      }}
    >
      {String(current).padStart(2, '0')} / {String(total).padStart(2, '0')}
    </div>
  );
};

export const Chrome = ({ section, dark = false }: { section: string; dark?: boolean }) => (
  <div
    style={{
      position: 'absolute',
      top: 48,
      left: 72,
      right: 72,
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
    }}
  >
    <Eyebrow section={section} dark={dark} />
    <PageNumber dark={dark} />
  </div>
);

export const H1 = ({
  children,
  dark = false,
  size = 88,
}: {
  children: ReactNode;
  dark?: boolean;
  size?: number;
}) => (
  <h1
    style={{
      fontFamily: 'var(--osd-font-display)',
      fontSize: size,
      fontWeight: 800,
      letterSpacing: '-0.025em',
      lineHeight: 1.05,
      margin: 0,
      color: dark ? darkInk : 'var(--osd-text)',
    }}
  >
    {children}
  </h1>
);


export const Cite = ({ children }: { children: ReactNode }) => (
  <div
    style={{
      position: 'absolute',
      right: 110,
      bottom: 30,
      fontFamily: MONO,
      fontSize: 16,
      fontWeight: 500,
      letterSpacing: '0.04em',
      color: muted,
      background: 'rgba(255,255,255,0.75)',
      border: '1px solid #dce6f0',
      borderRadius: 999,
      padding: '8px 18px',
    }}
  >
    {children}
  </div>
);

export const Lede = ({ children, dark = false }: { children: ReactNode; dark?: boolean }) => (
  <p
    style={{
      fontSize: 44,
      fontWeight: 500,
      lineHeight: 1.3,
      margin: '24px 0 0',
      color: dark ? '#8fb8e8' : '#46586e',
    }}
  >
    {children}
  </p>
);

/* ------------------------------------------------------------ small pieces */

export const FlowCard = ({
  num,
  title,
  sub,
  dark = false,
}: {
  num: string;
  title: string;
  sub: string;
  dark?: boolean;
}) => (
  <div
    style={{
      background: dark ? ink : '#ffffff',
      borderRadius: 20,
      padding: '34px 30px 30px',
      boxShadow: dark ? '0 18px 44px rgba(22,39,61,0.28)' : '0 8px 30px rgba(22,39,61,0.07)',
      minHeight: 150,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-start',
      gap: 14,
    }}
  >
    <div
      style={{
        fontFamily: MONO,
        fontSize: 24,
        fontWeight: 600,
        color: dark ? '#6fb1ff' : '#9aa9bc',
      }}
    >
      {num}
    </div>
    <div style={{ fontSize: 34, fontWeight: 800, color: dark ? '#fff' : ink, letterSpacing: '-0.01em' }}>
      {title}
    </div>
    <div style={{ fontSize: 25, fontWeight: 500, color: dark ? '#b9cede' : muted, lineHeight: 1.35 }}>
      {sub}
    </div>
  </div>
);

export const Chevron = () => (
  <span style={{ color: blue, fontWeight: 700, fontSize: 40, alignSelf: 'center' }}>›</span>
);

export const imgCard = (extra?: CSSProperties): CSSProperties => ({
  borderRadius: 18,
  boxShadow: '0 18px 50px rgba(22,39,61,0.16)',
  display: 'block',
  ...extra,
});
