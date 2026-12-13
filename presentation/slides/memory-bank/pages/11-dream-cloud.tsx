import { useEffect, useState } from 'react';
import type { Page } from '@open-slide/core';
import { Chrome, H1, Rise, fill } from '../shared';
import { Shimmer } from '../components/ai-elements/shimmer';
import { Badge } from '../components/ui/badge';
import sleeping from '../assets/sleeping.png';
import instaboxBadge from '../assets/instabox-badge.png';

const PAGE_CSS = `
@keyframes ibZzz{0%{transform:translateY(0) scale(.7);opacity:0}20%{opacity:1}100%{transform:translateY(-90px) scale(1.15);opacity:0}}
.ib-zzz{position:absolute;font-weight:800;color:#5d6e83;animation:ibZzz 3.2s ease-in-out infinite}
@keyframes ibPulse{0%,100%{opacity:1}50%{opacity:.35}}
.ib-wait{animation:ibPulse 1.6s ease-in-out infinite}
`;

/* cute square bot face — matches the illustration's characters */
const BotFace = ({ color, size = 44 }: { color: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 44 44" fill="none">
    <rect x="2" y="7" width="40" height="34" rx="10" fill={color} stroke="#1c2b3f" strokeWidth="2.5" />
    <path d="M22 7 L 22 1" stroke="#1c2b3f" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="15" cy="22" r="3" fill="#1c2b3f" />
    <circle cx="29" cy="22" r="3" fill="#1c2b3f" />
    <path d="M16 30 q 6 5 12 0" stroke="#1c2b3f" strokeWidth="2.5" strokeLinecap="round" fill="none" />
  </svg>
);

type Status = 'thinking' | 'working' | 'waiting' | 'done';

const StatusText = ({ status }: { status: Status }) => {
  if (status === 'done')
    return <span className="flex items-center gap-1.5 text-[15px] font-medium text-emerald-400">✓ Done</span>;
  if (status === 'waiting')
    return <span className="ib-wait text-[15px] font-medium text-zinc-500">Waiting</span>;
  const label = status === 'thinking' ? 'Thinking' : 'Working';
  return (
    <Shimmer className="text-[15px] font-medium" duration={1.6}>
      {label}
    </Shimmer>
  );
};

interface Agent {
  name: string;
  model: string;
  color: string;
  status: Status;
  task: string;
}

const AGENTS: Agent[] = [
  { name: 'poteto', model: 'coordinator', color: '#f5a623', status: 'working', task: 'dispatching tickets to workers' },
  { name: 'nori', model: 'codex', color: '#5ac8fa', status: 'working', task: 'writing the evidence-brief spec' },
  { name: 'miso', model: 'claude', color: '#b78af5', status: 'thinking', task: 'comparing precedent #47 vs #12' },
  { name: 'sabi', model: 'codex', color: '#7ed491', status: 'done', task: 'ingested 12 past cases' },
  { name: 'koko', model: 'claude', status: 'waiting', task: 'awaiting review on diff #88', color: '#eef4fb' },
];

const LOG = [
  '$ instabox agents --night-shift',
  'poteto → assigned 3 tickets from GLOSSARY pass',
  'nori   → drafting docs/agents/domain.md',
  'miso   → precedent diff: client shape matches, region differs',
  'sabi   → ingestion complete · 12/12 cases',
  'koko   → parked: needs human review when you wake',
];

const TYPE_MS = 55;

const NightLog = () => {
  const [chars, setChars] = useState(0);
  const full = LOG.join('\n');
  useEffect(() => {
    if (chars >= full.length) return;
    const t = setInterval(() => setChars((c) => Math.min(c + 3, full.length)), TYPE_MS);
    return () => clearInterval(t);
  }, [chars, full.length]);
  return (
    <pre
      className="m-0 whitespace-pre-wrap p-4 font-mono text-[15px] leading-[1.7] text-zinc-300"
      style={{ minHeight: 128 }}
    >
      {full.slice(0, chars)}
      {chars < full.length && <span className="mb-cursor" />}
    </pre>
  );
};

const AgentRow = ({ a, delay }: { a: Agent; delay: number }) => (
  <Rise delay={delay}>
    <div className="flex items-center gap-4 rounded-2xl bg-zinc-900 px-4 py-3">
      <BotFace color={a.color} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2.5">
          <span className="text-[19px] font-bold text-zinc-100">{a.name}</span>
          <Badge variant="secondary" className="rounded-md border-0 bg-zinc-800 px-2 py-0 font-mono text-[13px] text-zinc-400">
            {a.model}
          </Badge>
          <StatusText status={a.status} />
        </div>
        <div className="mt-0.5 truncate text-[15px] text-zinc-500">{a.task}</div>
      </div>
    </div>
  </Rise>
);

const DreamCloud: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <style>{PAGE_CSS}</style>
    <Chrome section="How I built it" />
    <div style={{ padding: '130px 110px 0' }}>
      <Rise>
        <H1 size={88}>While I sleep, they work.</H1>
      </Rise>
      <Rise delay={120}>
        <p style={{ fontSize: 36, fontWeight: 500, color: '#46586e', margin: '16px 0 0' }}>
          InstaBox keeps the agents on the night shift.
        </p>
      </Rise>
    </div>

    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1.15fr 0.85fr',
        gap: 56,
        padding: '36px 110px 0',
        alignItems: 'start',
      }}
    >
      {/* InstaBox console */}
      <Rise delay={220}>
        <div className="overflow-hidden rounded-3xl bg-zinc-950 shadow-[0_24px_70px_rgba(22,39,61,0.25)]">
          <div className="flex items-center gap-3 border-b border-zinc-800 px-5 py-3.5">
            <img src={instaboxBadge} className="h-[26px] rounded-md" style={{ display: 'block' }} />
            <span className="font-mono text-[15px] tracking-[0.16em] text-zinc-500">NIGHT SHIFT</span>
            <span className="ml-auto flex items-center gap-2 font-mono text-[14px] text-zinc-500">
              <span className="size-2 rounded-full bg-emerald-400" style={{ animation: 'ibPulse 1.6s infinite' }} />
              4 agents online · 1 idle
            </span>
          </div>
          <div className="flex flex-col gap-2 p-4">
            {AGENTS.map((a, i) => (
              <AgentRow key={a.name} a={a} delay={300 + i * 120} />
            ))}
          </div>
          <div className="flex items-center gap-2.5 border-t border-zinc-800 px-4 py-2.5">
            <span className="rounded-full bg-amber-500/15 px-3 py-1 font-mono text-[13px] font-medium tracking-wide text-amber-400">
              REVIEW QUEUE · 1 awaiting sign-off
            </span>
            <span className="font-mono text-[13px] text-zinc-600">oversight scales with blast radius</span>
          </div>
          <div className="border-t border-zinc-800">
            <div className="flex items-center gap-2 border-b border-zinc-800 px-4 py-2">
              <span className="font-mono text-[13px] tracking-[0.14em] text-zinc-600">ACTIVITY LOG</span>
            </div>
            <NightLog />
          </div>
        </div>
      </Rise>

      {/* sleeping */}
      <Rise delay={420} y={26} style={{ position: 'relative' }}>
        <img src={sleeping} style={{ width: '100%', display: 'block' }} />
        <span className="ib-zzz" style={{ left: '34%', top: '6%', fontSize: 44, animationDelay: '0s' }}>z</span>
        <span className="ib-zzz" style={{ left: '44%', top: '0%', fontSize: 34, animationDelay: '1.1s' }}>z</span>
        <span className="ib-zzz" style={{ left: '52%', top: '10%', fontSize: 26, animationDelay: '2.2s' }}>z</span>
        <div
          style={{
            marginTop: 22,
            fontFamily: "'Geist Mono', monospace",
            fontSize: 20,
            fontWeight: 600,
            letterSpacing: '0.16em',
            color: '#8fa1b5',
            textAlign: 'center',
          }}
        >
          zura · do not disturb · review at 9am
        </div>
      </Rise>
    </div>
  </div>
);

export default DreamCloud;
