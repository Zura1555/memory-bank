import { Step, Steps, type Page } from '@open-slide/core';
import { Chrome, H1, Lede, MONO, Rise, deepBlue, fill, ink, muted } from '../shared';
import herdrLogo from '../assets/herdr-logo.png';
import tLogo from '../assets/t-logo.png';
import poteto from '../assets/poteto.png';
import instaboxBadge from '../assets/instabox-badge.png';

/* ---------------------------------------------------------- vector logos */

const HerdrMark = ({ size = 64 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
    <rect width="64" height="64" rx="14" fill="#1e2430" />
    {/* sheep head */}
    <path
      d="M14 30c0-8 6-14 14-15 5-1 10 0 14 3 5 3 8 8 8 14v14c0 4-3 7-7 7H21c-4 0-7-3-7-7V30z"
      fill="#b8c4ea"
    />
    {/* horn spiral */}
    <path
      d="M40 18c5 0 9 4 9 9s-4 9-9 9-8-3-8-7 3-6 6-6 5 2 5 4"
      stroke="#1e2430"
      strokeWidth="3.2"
      strokeLinecap="round"
      fill="none"
    />
    {/* ear */}
    <path d="M20 16c3-2 7-3 9-2-3 1-6 2-9 2z" fill="#1e2430" />
    {/* >- eye */}
    <path d="M22 32l6 3-6 3" stroke="#1e2430" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M32 34h6" stroke="#1e2430" strokeWidth="3.2" strokeLinecap="round" />
  </svg>
);

const TransactMark = ({ size = 56 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 56 56" fill="none">
    <defs>
      <linearGradient id="tgrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#8b5cf6" />
        <stop offset="1" stopColor="#6d28d9" />
      </linearGradient>
    </defs>
    <rect width="56" height="56" rx="13" fill="url(#tgrad)" />
    <path
      d="M15 17h26v9h-8.5v18h-9V26H15z"
      fill="#fff"
    />
  </svg>
);

const PotetoMark = ({ size = 56 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 56 56" fill="none">
    <rect width="56" height="56" rx="13" fill="#101418" />
    {/* blob face */}
    <ellipse cx="28" cy="34" rx="24" ry="18" fill="#f2f4f6" />
    {/* eyes */}
    <ellipse cx="21" cy="30" rx="4.5" ry="8" fill="#101418" transform="rotate(-18 21 30)" />
    <ellipse cx="35" cy="30" rx="4.5" ry="8" fill="#101418" transform="rotate(18 35 30)" />
  </svg>
);

const InstaBoxMark = ({ h = 56 }: { h?: number }) => (
  <svg height={h} viewBox="0 0 210 56" width={h * (210 / 56)} fill="none">
    <rect width="210" height="56" rx="16" fill="#0c0f14" />
    {/* hatched box mark */}
    <g stroke="#fff" strokeWidth="2.6" strokeLinecap="round">
      <path d="M22 16l12 24M28 12l12 24M34 12l10 20M40 12l8 16" />
    </g>
    <rect x="16" y="12" width="34" height="32" rx="8" stroke="#fff" strokeWidth="2.6" />
    <text x="62" y="37" fontFamily="'Inter Tight',sans-serif" fontSize="24" fontWeight="800" fill="#fff" letterSpacing="-0.5">
      InstaBox
    </text>
  </svg>
);

/* --------------------------------------------------- mini herdr mockup */

const Dot = ({ c }: { c: string }) => (
  <span style={{ width: 9, height: 9, borderRadius: '50%', background: c }} />
);

const HerdrMock = () => (
  <div
    style={{
      borderRadius: 18,
      overflow: 'hidden',
      background: '#171c26',
      boxShadow: '0 20px 54px rgba(22,39,61,0.28)',
      fontSize: 13,
    }}
  >
    {/* title bar */}
    <div style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '10px 14px', background: '#12161e' }}>
      <Dot c="#f87171" /> <Dot c="#fbbf24" /> <Dot c="#34d399" />
      <span style={{ marginLeft: 10, fontFamily: MONO, fontSize: 13, color: '#6b7a94' }}>
        Herdr — memory-bank
      </span>
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: '0.34fr 0.42fr 0.24fr', height: 300 }}>
      {/* spaces rail */}
      <div style={{ borderRight: '1px solid #252c3a', padding: '14px 12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontFamily: MONO, fontSize: 11, letterSpacing: '0.14em', color: '#55637c' }}>SPACES</div>
        {['memory-bank', 'instabox', 'docker-agentic'].map((s, i) => (
          <div
            key={s}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '6px 9px',
              borderRadius: 8,
              background: i === 0 ? '#26314a' : 'transparent',
              color: i === 0 ? '#dbe7ff' : '#7c8aa5',
              fontFamily: MONO,
              fontSize: 13,
            }}
          >
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: i === 0 ? '#4ade80' : '#55637c' }} />
            {s}
          </div>
        ))}
        <div style={{ marginTop: 'auto', fontFamily: MONO, fontSize: 11, color: '#55637c' }}>AGENTS · 3</div>
      </div>
      {/* agent transcript */}
      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10, borderRight: '1px solid #252c3a' }}>
        <div style={{ fontFamily: MONO, fontSize: 11, letterSpacing: '0.14em', color: '#55637c' }}>AGENT · devin</div>
        {[
          'scaffold presentation workspace…',
          'slice the Figma strip into 16 slides',
          'wayfinder: decision tickets → issues',
          'rebuild transcript as live component',
        ].map((t, i) => (
          <div key={t} style={{ display: 'flex', gap: 8, color: '#aebdd4', fontSize: 13.5, lineHeight: 1.45 }}>
            <span style={{ color: i === 3 ? '#fbbf24' : '#4ade80' }}>{i === 3 ? '◌' : '✓'}</span>
            {t}
          </div>
        ))}
        <div
          style={{
            marginTop: 'auto',
            fontFamily: MONO,
            fontSize: 12,
            color: '#8fa1b5',
            background: '#1d2431',
            borderRadius: 8,
            padding: '8px 10px',
          }}
        >
          SWE-2 High · bypass · 47%
        </div>
      </div>
      {/* changes rail */}
      <div style={{ padding: '14px 12px', display: 'flex', flexDirection: 'column', gap: 9 }}>
        <div style={{ fontFamily: MONO, fontSize: 11, letterSpacing: '0.14em', color: '#55637c' }}>
          CHANGES <span style={{ color: '#4ade80' }}>+739</span>
        </div>
        {['deck/index.html', 'slides/p7.tsx', 'worker.ts'].map((f) => (
          <div key={f} style={{ fontFamily: MONO, fontSize: 12, color: '#aebdd4', background: '#1d2431', borderRadius: 6, padding: '6px 8px' }}>
            {f}
          </div>
        ))}
      </div>
    </div>
  </div>
);

/* -------------------------------------------------------------- groups */

const GroupLabel = ({ children }: { children: string }) => (
  <div
    style={{
      fontFamily: MONO,
      fontSize: 21,
      fontWeight: 600,
      letterSpacing: '0.18em',
      color: deepBlue,
      marginBottom: 22,
    }}
  >
    {children}
  </div>
);

const ToolChip = ({ mark, name, role }: { mark: React.ReactNode; name: string; role: string }) => (
  <div
    style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: 12,
      padding: '26px 10px 20px',
      background: '#fff',
      borderRadius: 20,
      boxShadow: '0 8px 26px rgba(22,39,61,0.07)',
      flex: 1,
    }}
  >
    {mark}
    <div style={{ fontSize: 26, fontWeight: 800, color: ink }}>{name}</div>
    <div style={{ fontSize: 20, fontWeight: 500, color: muted, marginTop: -6 }}>{role}</div>
  </div>
);

const TwoTools: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="How I built it" />
    <div style={{ padding: '140px 110px 0' }}>
      <Rise>
        <H1 size={92}>My setup mostly runs on two tools.</H1>
      </Rise>
      <Rise delay={140}>
        <Lede>One place for the agents. One harness to build.</Lede>
      </Rise>
    </div>

    <Steps>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1.15fr 80px 0.85fr',
          gap: 20,
          padding: '44px 110px 0',
          alignItems: 'center',
        }}
      >
        {/* place for agents */}
        <Step>
          <div>
            <GroupLabel>THE PLACE FOR AGENTS</GroupLabel>
            <div
              style={{
                background: '#fff',
                borderRadius: 26,
                padding: 26,
                boxShadow: '0 12px 40px rgba(22,39,61,0.09)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginBottom: 18 }}>
                <img src={herdrLogo} style={{ width: 58, display: 'block' }} />
                <div>
                  <div style={{ fontSize: 34, fontWeight: 800, color: ink }}>Herdr</div>
                  <div style={{ fontSize: 21, color: muted }}>agent sessions, spaces, diffs — all in one window</div>
                </div>
              </div>
              <HerdrMock />
            </div>
          </div>
        </Step>

        <Step>
          <div style={{ fontSize: 120, fontWeight: 700, color: ink, textAlign: 'center' }}>+</div>
        </Step>

        {/* the harness */}
        <Step>
          <div>
            <GroupLabel>THE HARNESS TO BUILD</GroupLabel>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div style={{ display: 'flex', gap: 20 }}>
                <ToolChip mark={<img src={poteto} style={{ width: 64, display: 'block' }} />} name="Poteto" role="coordinator" />
                <ToolChip mark={<img src={instaboxBadge} style={{ height: 64, display: 'block' }} />} name="InstaBox" role="agent runtime" />
              </div>
              <div style={{ display: 'flex', gap: 20 }}>
                <ToolChip mark={<img src={tLogo} style={{ width: 64, display: 'block' }} />} name="Transact" role="the product" />
              </div>
            </div>
          </div>
        </Step>
      </div>
    </Steps>
  </div>
);

export default TwoTools;
