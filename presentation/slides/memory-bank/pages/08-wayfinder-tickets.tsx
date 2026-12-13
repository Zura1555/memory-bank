import { useState } from 'react';
import { Step, Steps, type Page } from '@open-slide/core';
import { Chrome, H1, Lede, MONO, Rise, blue, deepBlue, fill, ink, muted } from '../shared';
import { Badge } from '../components/ui/badge';

/* the real ticket set from the wayfinder session — .scratch/memory-bank/ */
const TICKETS: { type: string; mode: 'HITL' | 'AFK'; q: string }[] = [
  { type: 'grilling', mode: 'HITL', q: 'How will acceptance evidence and a ten-minute demo prove the agreed solution?' },
  { type: 'grilling', mode: 'HITL', q: 'Which evidence-support checks are deterministic or model-assisted — what can they not guarantee?' },
  { type: 'grilling', mode: 'HITL', q: 'What stays in scope — observable behavior and the minimal supporting algorithm?' },
  { type: 'grilling', mode: 'HITL', q: 'What exactly counts as conflicting evidence for a near-match?' },
  { type: 'research', mode: 'AFK', q: 'Survey precedent-search approaches for the reuse surface.' },
  { type: 'research', mode: 'AFK', q: 'What does a delivery lead’s real case file look like?' },
  { type: 'prototype', mode: 'HITL', q: 'MCP query surface over the bank — smallest viable slice.' },
];

const MODE_TINT: Record<string, string> = { HITL: '#7c5cd6', AFK: '#3fae6a' };
const TYPE_TINT: Record<string, string> = { grilling: '#1d5fd6', research: '#0e7a5f', prototype: '#9a6700' };

const TicketRow = ({ t, active, onClick }: { t: (typeof TICKETS)[number]; active?: boolean; onClick: () => void }) => (
  <button
    onClick={onClick}
    className={`flex w-full items-start gap-3 border-b border-[#e6edf5] px-5 py-3 text-left transition-colors last:border-b-0 hover:bg-[#f4f8fd] ${active ? 'bg-[#eaf2fc] ring-1 ring-inset ring-[#2f7cf6]' : ''}`}
  >
    <Badge className="mt-0.5 shrink-0 rounded-md border-0 text-[14px] font-bold tracking-wide text-white" style={{ background: TYPE_TINT[t.type] }}>
      {t.type}
    </Badge>
    <Badge variant="outline" className="mt-0.5 shrink-0 rounded-md font-mono text-[13px]" style={{ color: MODE_TINT[t.mode], borderColor: MODE_TINT[t.mode] }}>
      {t.mode}
    </Badge>
    <span className="text-[19px] leading-[1.4] text-[#2c3b52]">{t.q}</span>
    <span className="ml-auto mt-1 text-[#8fa1b5]">›</span>
  </button>
);

/* one ticket rendered as raw markdown — the actual file format */
const TicketMd = ({ i }: { i: number }) => {
  const t = TICKETS[i];
  const slug = `${t.type}-${String(i + 1).padStart(2, '0')}.md`;
  return (
    <pre
      className="overflow-hidden rounded-xl bg-[#0b0b10] p-5 font-mono text-[15.5px] leading-[1.75] text-zinc-300"
      style={{ whiteSpace: 'pre-wrap' }}
    >
      <span className="text-zinc-500"># .scratch/memory-bank/tickets/{slug}</span>{'\n\n'}
      <span className="text-amber-400">wayfinder:{t.type}</span>{'\n'}
      <span className="text-zinc-500">Type:</span> {t.type}{'\n'}
      <span className="text-zinc-500">Mode:</span> <span className="text-violet-400">{t.mode}</span>{'\n'}
      <span className="text-zinc-500">Status:</span> <span className="text-emerald-400">open</span>{'\n'}
      <span className="text-zinc-500">Assignee:</span> none{'\n'}
      <span className="text-zinc-500">Parent:</span> ../map.md{'\n'}
      <span className="text-zinc-500">Blocked by:</span> none{'\n\n'}
      <span className="font-bold text-zinc-100">## Question</span>{'\n\n'}
      {t.q}
    </pre>
  );
};

/* the initial map, rendered as the markdown doc it was */
const MapDoc = () => (
  <div className="overflow-hidden rounded-2xl bg-white shadow-[0_14px_44px_rgba(22,39,61,0.1)]">
    <div className="flex items-center gap-2 border-b border-[#e6edf5] px-5 py-2.5">
      <span className="font-mono text-[14px] text-[#8fa1b5]">wayfinder-map-initial.md</span>
      <Badge variant="secondary" className="ml-auto rounded-full font-mono text-[12px]">wayfinder:map</Badge>
    </div>
    <div className="p-6">
      <div className="font-mono text-[14px] tracking-[0.08em] text-[#8fa1b5]"># MEMORY BANK</div>
      <div className="mt-2 text-[26px] font-extrabold leading-[1.25] text-[#16273d]">
        Find the precedent, explain the difference, reuse the work.
      </div>
      <div className="mt-5 border-l-[3px] border-[#2f7cf6] pl-4">
        <div className="font-mono text-[13px] font-semibold tracking-[0.16em] text-[#1d5fd6]">## DESTINATION</div>
        <p className="mt-1.5 text-[19px] leading-[1.5] text-[#46586e]">
          A build-ready plan for a working Memory Bank submission aimed at the Agent in the Shell
          finalist shortlist — agreed scope, decision tickets, and acceptance evidence.
        </p>
      </div>
      <div className="mt-4 flex gap-4 font-mono text-[13px] text-[#8fa1b5]">
        <span>children: 7 tickets</span>
        <span>4 grilling · 2 research · 1 prototype</span>
      </div>
    </div>
  </div>
);

const WayfinderTickets: Page = () => {
  const [sel, setSel] = useState(6);
  return (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="Why Wayfinder?" />
    <div style={{ padding: '150px 110px 0' }}>
      <Rise>
        <H1 size={96}>The map became tickets.</H1>
      </Rise>
      <Rise delay={120}>
        <Lede>One markdown map — seven scoped children.</Lede>
      </Rise>
    </div>
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '0.95fr 1.05fr',
        gap: 60,
        padding: '40px 110px 0',
        alignItems: 'start',
      }}
    >
      <Steps>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
          <Step>
            <MapDoc />
          </Step>
          <Step>
            <TicketMd i={sel} />
            <div className="mt-2 font-mono text-[13px] text-[#8fa1b5]">↑ click a ticket on the right to open its file</div>
          </Step>
        </div>
      </Steps>
      <Rise delay={300}>
        <div className="overflow-hidden rounded-2xl bg-white shadow-[0_14px_44px_rgba(22,39,61,0.1)]">
          <div className="flex items-center justify-between border-b border-[#e6edf5] px-5 py-3">
            <span className="font-mono text-[15px] font-semibold tracking-[0.14em] text-[#46586e]">
              .SCRATCH/MEMORY-BANK/TICKETS
            </span>
            <Badge variant="secondary" className="rounded-full text-[15px]">7 open</Badge>
          </div>
          {TICKETS.map((t, i) => (
            <TicketRow key={t.q} t={t} active={i === sel} onClick={() => setSel(i)} />
          ))}
          <div className="px-5 py-3 font-mono text-[13px] text-[#8fa1b5]">
            HITL = needs me · AFK = runs alone
          </div>
        </div>
      </Rise>
    </div>
  </div>
  );
};

export default WayfinderTickets;
