import type { Page } from '@open-slide/core';
import { Chrome, H1, Rise, fill, ink, muted } from '../shared';
import poteto from '../assets/poteto.png';

const NAVY = '#26385a';

const StickFigure = () => (
  <svg width="150" height="210" viewBox="0 0 150 210" fill="none">
    <circle cx="62" cy="34" r="26" stroke={NAVY} strokeWidth="5" />
    <path d="M50 30 q 12 12 24 0" stroke={NAVY} strokeWidth="4" strokeLinecap="round" />
    <path d="M62 60 L 62 130" stroke={NAVY} strokeWidth="5" strokeLinecap="round" />
    <path d="M62 78 L 104 96" stroke={NAVY} strokeWidth="5" strokeLinecap="round" />
    <path d="M62 130 L 34 196 M62 130 L 92 196" stroke={NAVY} strokeWidth="5" strokeLinecap="round" />
    <rect x="98" y="84" width="48" height="64" rx="4" stroke={NAVY} strokeWidth="4" fill="#fff" />
    <path d="M104 92 L 140 140" stroke={NAVY} strokeWidth="2.5" opacity="0.5" />
  </svg>
);

const Robot = ({ w = 96 }: { w?: number }) => (
  <svg width={w} height={w * 1.05} viewBox="0 0 96 100" fill="none">
    <rect x="8" y="22" width="80" height="66" rx="18" stroke={NAVY} strokeWidth="4.5" fill="#eef4fb" />
    <path d="M48 22 L 48 8" stroke={NAVY} strokeWidth="4" strokeLinecap="round" />
    <circle cx="48" cy="8" r="4" fill={NAVY} />
    <circle cx="33" cy="52" r="6" fill="#2f7cf6" />
    <circle cx="63" cy="52" r="6" fill="#2f7cf6" />
    <path d="M36 68 q 12 10 24 0" stroke={NAVY} strokeWidth="4" strokeLinecap="round" />
    <path d="M8 54 L -6 54 M104 54 L 88 54" stroke={NAVY} strokeWidth="4" strokeLinecap="round" transform="translate(0,0)" />
    <path d="M30 88 L 30 96 M66 88 L 66 96" stroke={NAVY} strokeWidth="4" strokeLinecap="round" />
  </svg>
);

const CurvedArrow = ({ d, color = '#2f7cf6', dashed = false, width = 4.5 }: { d: string; color?: string; dashed?: boolean; width?: number }) => (
  <path d={d} stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={dashed ? '10 10' : undefined} fill="none" markerEnd="url(#cos-arrow)" />
);

const LoopEdges = () => (
  <svg
    width="100%"
    height="100%"
    viewBox="0 0 1560 430"
    fill="none"
    style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
  >
    <defs>
      <marker id="cos-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0 0L10 5L0 10z" fill="#2f7cf6" />
      </marker>
    </defs>
    {/* Tuan → Coordinator (direction) */}
    <CurvedArrow d="M240 60 C 330 -10 400 10 470 76" />
    {/* Tuan → Coordinator (review, dashed) */}
    <CurvedArrow d="M200 170 C 300 158 380 168 466 178" dashed color="#8fa8c8" width={3.5} />
    {/* Coordinator → workers */}
    <CurvedArrow d="M700 60 C 770 -5 810 26 852 76" />
    {/* workers → Coordinator (review, dashed returns) */}
    <CurvedArrow d="M856 170 C 800 205 750 215 696 205" dashed color="#8fa8c8" width={3.5} />
    <CurvedArrow d="M856 330 C 800 310 750 275 696 246" dashed color="#8fa8c8" width={3.5} />
  </svg>
);

const Caption = ({ title, sub }: { title: string; sub: string }) => (
  <div style={{ textAlign: 'center', marginTop: 18 }}>
    <div style={{ fontSize: 34, fontWeight: 700, color: ink }}>{title}</div>
    <div style={{ fontSize: 26, fontWeight: 500, color: muted, marginTop: 6 }}>{sub}</div>
  </div>
);

const ChiefOfStaff: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="10 · The Poteto experiment" />
    <div style={{ padding: '150px 110px 0' }}>
      <Rise>
        <H1 size={104}>A chief of staff, with me in the loop.</H1>
      </Rise>
    </div>

    <div style={{ position: 'relative', width: 1560, margin: '56px auto 0', height: 430 }}>
      <LoopEdges />

      {/* Tuan */}
      <Rise delay={140} style={{ position: 'absolute', left: 60, top: 60 }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <StickFigure />
          <Caption title="Tuan" sub="direction + review" />
        </div>
      </Rise>

      {/* Coordinator */}
      <Rise delay={300} y={24} style={{ position: 'absolute', left: 480, top: 40 }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <img src={poteto} style={{ width: 210, borderRadius: 24, display: 'block', boxShadow: '0 16px 44px rgba(22,39,61,0.18)' }} />
          <Caption title="Coordinator" sub="my chief of staff" />
        </div>
      </Rise>

      {/* workers */}
      <Rise delay={440} style={{ position: 'absolute', left: 860, top: 20 }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <Robot />
          <div style={{ fontSize: 28, fontWeight: 700, color: ink, marginTop: 10 }}>workers</div>
        </div>
      </Rise>
      <Rise delay={540} style={{ position: 'absolute', left: 860, top: 250 }}>
        <Robot />
      </Rise>

      {/* review return */}
      <Rise delay={640} style={{ position: 'absolute', left: 1020, top: 200 }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 76,
              height: 76,
              borderRadius: '50%',
              background: ink,
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 34,
              fontWeight: 800,
            }}
          >
            ✓
          </div>
          <div style={{ fontSize: 28, fontWeight: 700, color: ink }}>review</div>
        </div>
      </Rise>

      {/* handoff */}
      <Rise delay={760} style={{ position: 'absolute', right: 0, top: 40, width: 330, borderLeft: '4px solid #2f7cf6', paddingLeft: 30 }}>
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 20, fontWeight: 600, letterSpacing: '0.2em', color: '#2f7cf6', marginBottom: 18 }}>
          THE HANDOFF
        </div>
        <div style={{ fontSize: 38, fontWeight: 700, color: ink }}>A shared plan</div>
        <div style={{ fontSize: 26, color: muted, lineHeight: 1.5, marginTop: 14 }}>
          Agent coordination when I am busy; human direction and checks when I am available.
        </div>
      </Rise>
    </div>
  </div>
);

export default ChiefOfStaff;
