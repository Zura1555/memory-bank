import type { Page } from '@open-slide/core';
import { Chrome, H1, Lede, MONO, Rise, fill, ink, muted } from '../shared';
import { Badge } from '../components/ui/badge';

const ISSUES: { n: number; title: string; labels: { text: string; color: string }[] }[] = [
  {
    n: 12,
    title: 'MCP server: precedent_search + case_diff tools',
    labels: [
      { text: 'agent-surface', color: '#1d5fd6' },
      { text: 'P0', color: '#b42318' },
    ],
  },
  {
    n: 11,
    title: 'Evidence brief: REUSE / ADAPT / VERIFY output shape',
    labels: [
      { text: 'spec', color: '#0e7a5f' },
      { text: 'P0', color: '#b42318' },
    ],
  },
  {
    n: 9,
    title: 'GLOSSARY.md — domain language for agents',
    labels: [{ text: 'docs', color: '#6f42c1' }],
  },
  {
    n: 8,
    title: 'Ingestion: normalize past cases into the bank',
    labels: [{ text: 'pipeline', color: '#9a6700' }],
  },
  {
    n: 6,
    title: 'Similarity rules — what makes a case safe to reuse',
    labels: [
      { text: 'decision', color: '#1d5fd6' },
      { text: 'P1', color: '#9a6700' },
    ],
  },
];

const IssueRow = ({ n, title, labels }: (typeof ISSUES)[number]) => (
  <div className="flex items-center gap-4 border-b border-[#e6edf5] px-6 py-[18px] last:border-b-0">
    <span className="size-[22px] shrink-0 rounded-full border-2 border-[#3fb950]" />
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-3">
        <span className="truncate text-[24px] font-semibold text-[#16273d]">{title}</span>
        {labels.map((l) => (
          <Badge
            key={l.text}
            className="shrink-0 rounded-full border-0 px-3 py-0.5 text-[15px] font-medium text-white"
            style={{ background: l.color }}
          >
            {l.text}
          </Badge>
        ))}
      </div>
      <div className="mt-1 font-mono text-[17px] text-[#8fa1b5]">#{n} · opened by wayfinder</div>
    </div>
  </div>
);

const Artifacts: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="Replaceable visuals" />
    <div style={{ padding: '150px 110px 0' }}>
      <Rise>
        <H1 size={104}>The plan became artifacts.</H1>
      </Rise>
      <Rise delay={130}>
        <Lede>Context that an agent can actually read.</Lede>
      </Rise>
    </div>
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1.25fr 0.16fr 0.9fr',
        gap: 20,
        padding: '56px 110px 0',
        alignItems: 'center',
      }}
    >
      <Rise delay={200}>
        <div className="overflow-hidden rounded-3xl bg-white shadow-[0_18px_50px_rgba(22,39,61,0.16)]">
          <div className="flex items-center gap-3 border-b border-[#e6edf5] px-6 py-4">
            <span className="font-mono text-[19px] font-semibold tracking-[0.14em] text-[#46586e]">
              GITHUB · ISSUES
            </span>
            <Badge variant="secondary" className="rounded-full text-[16px]">
              5 open
            </Badge>
          </div>
          {ISSUES.map((i) => (
            <IssueRow key={i.n} {...i} />
          ))}
        </div>
      </Rise>
      <Rise delay={320}>
        <div style={{ fontSize: 90, fontWeight: 300, color: '#7ab5f5', textAlign: 'center' }}>→</div>
      </Rise>
      <Rise delay={380}>
        <div style={{ background: ink, borderRadius: 22, padding: '40px 44px' }}>
          <div
            style={{
              fontFamily: MONO,
              fontSize: 22,
              fontWeight: 600,
              letterSpacing: '0.18em',
              color: '#7fc4f5',
              marginBottom: 24,
            }}
          >
            THE DOCUMENT TRAIL
          </div>
          <div style={{ fontSize: 34, fontWeight: 700, color: '#fff' }}>GLOSSARY.md</div>
          <div style={{ fontSize: 25, color: '#9fb6ca', margin: '8px 0 26px' }}>
            Defines the domain language
          </div>
          <div style={{ fontSize: 34, fontWeight: 700, color: '#fff' }}>docs/agents/domain.md</div>
          <div style={{ fontSize: 25, color: '#9fb6ca', marginTop: 8 }}>Tells agents what to read</div>
        </div>
      </Rise>
    </div>
  </div>
);

export default Artifacts;
