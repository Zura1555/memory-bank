import { useState } from 'react';
import type { Page } from '@open-slide/core';
import { Chrome, H1, MONO, Rise, blue, fill, ink, muted } from '../shared';
import { Terminal, TerminalHeader, TerminalTitle } from '../components/ai-elements/terminal';
import { Task, TaskContent, TaskItem, TaskTrigger } from '../components/ai-elements/task';
import { Badge } from '../components/ui/badge';
import { Suggestion, Suggestions } from '../components/ai-elements/suggestion';
import { RotateCcw } from 'lucide-react';

/* The real Wayfinder grill — question + the recommendations it offered */
const SCRIPT: { q: string; recs: string[] }[] = [
  {
    q: 'What is this project actually for — a product, or a submission?',
    recs: [
      'a working Memory Bank submission — Agent in the Shell finalist shortlist',
      'an open-source MCP tool',
      'a demo for the hackathon stage only',
    ],
  },
  {
    q: 'Who is the primary user — you, or someone else?',
    recs: [
      'a delivery lead comparing new requests to past cases',
      'just me — a personal memory store',
      'any developer on the team',
    ],
  },
  {
    q: 'How will acceptance evidence and a ten-minute demo prove the agreed solution?',
    recs: [
      'a decision output: REUSE · ADAPT · VERIFY, cited from the bank',
      'a ranked list of similar cases',
      'a summary I read myself',
    ],
  },
  {
    q: 'Which evidence-support checks are deterministic or model-assisted — and what can they NOT guarantee?',
    recs: [
      'checks flag invented outcomes; agents cite, never recall',
      'similarity score above a threshold counts as evidence',
      'I\u2019ll eyeball each case manually',
    ],
  },
  {
    q: 'What stays out of scope for the build?',
    recs: [
      'observable behavior + minimal algorithm only — provider/account choice deferred',
      'full enterprise feature set',
      'multi-tenant cloud deployment',
    ],
  },
];

const TICKETS = [
  'RESEARCH  survey precedent-search approaches',
  'PROTOTYPE MCP query surface over the bank',
  'GRILL     similarity rules + edge cases',
  'TASK      spec: evidence-brief output format',
];

const TICKET_CARDS: { kind: string; title: string }[] = [
  { kind: 'RESEARCH', title: 'Survey precedent-search approaches' },
  { kind: 'PROTOTYPE', title: 'MCP query surface over the bank' },
  { kind: 'GRILL', title: 'Similarity rules + edge cases' },
  { kind: 'TASK', title: 'Spec: evidence-brief output format' },
];

const GrillSession = () => {
  const [step, setStep] = useState(0); // questions answered so far
  const [picked, setPicked] = useState<string[]>([]); // chosen rec per step
  const done = step >= SCRIPT.length;

  const choose = (rec: string) => {
    if (done) return;
    setPicked((p) => [...p, rec]);
    setStep((s) => s + 1);
  };

  const reset = () => {
    setStep(0);
    setPicked([]);
  };

  return (
    <Terminal output="" isStreaming={false} autoScroll={false}
      className="rounded-3xl border-0 bg-[#0b0b10] text-left shadow-[0_18px_50px_rgba(22,39,61,0.16)]">
      <TerminalHeader>
        <TerminalTitle className="text-[20px]">wayfinder · grill session</TerminalTitle>
        <button
          onClick={reset}
          title="replay"
          className="ml-auto flex items-center gap-1.5 rounded-md px-2 py-1 font-mono text-[13px] text-zinc-500 hover:bg-zinc-800 hover:text-zinc-300"
        >
          <RotateCcw size={13} /> replay
        </button>
      </TerminalHeader>
      <div className="max-h-[620px] overflow-y-auto p-6 font-mono text-[18px] leading-[1.7] text-zinc-300">
        <div className="text-cyan-400">zura@wayfinder</div>
        <div className="mt-1 text-zinc-500">$ wayfinder grill memory-bank</div>
        <div className="mt-3 font-bold text-zinc-200">
          WAYFINDER · GRILL <span className="ml-3 font-normal text-zinc-500">click a recommendation to answer</span>
          <span className="ml-3 font-normal text-amber-400">fog {Math.round((step / SCRIPT.length) * 100)}%</span>
        </div>

        {SCRIPT.map((s, i) => {
          if (i > step) return null;
          const answered = i < step;
          return (
            <div key={i} className="mt-4">
              <div>
                <span className="font-bold text-amber-400">grill Q{i + 1}</span>
                <span className="ml-2">{s.q}</span>
              </div>
              {answered ? (
                <div className="ml-5 text-zinc-500">
                  › <span className="text-zinc-300">{picked[i]}</span>
                </div>
              ) : (
                <Suggestions className="ml-5 mt-1 flex-col items-start gap-0">
                  {s.recs.map((r, j) => (
                    <Suggestion
                      key={r}
                      suggestion={r}
                      onClick={choose}
                      variant="outline"
                      className="w-fit rounded-none border-0 border-b border-zinc-800 bg-transparent px-2 py-1 font-mono text-[16px] text-zinc-300 transition-colors hover:bg-[#14141c] hover:text-white"
                    >
                      <span className="mr-2 text-zinc-600">{j === s.recs.length - 1 ? '╰' : '├'}─</span><span className="mr-2 font-bold text-amber-500">{j + 1}</span>
                      {r}
                    </Suggestion>
                  ))}
                </Suggestions>
              )}
            </div>
          );
        })}

        {!done && (
          <div className="mt-5 text-[15px] text-zinc-500">
            <span className="mr-2 text-amber-400">⋮</span>Waiting for your answer… <span className="text-zinc-600">(click a suggestion)</span>
          </div>
        )}

        {done && (
          <div className="mt-5">
            <div className="text-zinc-500">fog coverage 100% — writing decision tickets…</div>
            {TICKETS.map((t) => (
              <div key={t} className="ml-3 mt-1 text-zinc-300">
                <span className="mr-2 text-emerald-400">+</span>{t}
              </div>
            ))}
            <div className="mt-3 text-zinc-500">session complete · <span className="text-[#7fc4f5]">replay ↺</span> to run it again</div>
          </div>
        )}
      </div>
      {/* omp-style prompt + status bar */}
      <div className="border-t border-zinc-800 px-4 pb-2 pt-3">
        <div className="border border-zinc-800 px-3 py-2 text-[15px] text-zinc-600">
          {done ? 'session saved — tickets written to .scratch/memory-bank/' : 'ask anything…  (Tab for commands, Esc to interrupt)'}
          <span className="mb-cursor" />
        </div>
      </div>
      <div className="flex items-center gap-2.5 border-t border-zinc-800 bg-[#0d0d13] px-4 py-2 font-mono text-[12px] text-zinc-500">
        <span className="text-emerald-400">⚙</span>
        <span>wayfinder-3.2 · high</span>
        <span className="text-zinc-700">›</span>
        <span className="text-sky-400">▸ memory-bank</span>
        <span className="text-zinc-700">›</span>
        <span className="text-violet-400">⎇ grill *{SCRIPT.length - Math.min(step, SCRIPT.length)}</span>
        <span className="text-zinc-700">›</span>
        <span>fog {Math.round((step / SCRIPT.length) * 100)}% / 100% <span className="text-zinc-600">(auto)</span></span>
      </div>
    </Terminal>
  );
};

const WayfinderTranscript: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="Why Wayfinder?" />
    <div style={{ padding: '150px 110px 0' }}>
      <Rise>
        <H1 size={104}>Wayfinder maps the unknown.</H1>
      </Rise>
    </div>
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '920px 1fr',
        gap: 70,
        padding: '40px 110px 0',
        alignItems: 'start',
      }}
    >
      <Rise delay={200}>
        <GrillSession />
      </Rise>
      <Rise delay={340}>
        <div
          style={{
            fontFamily: MONO,
            fontSize: 22,
            fontWeight: 600,
            letterSpacing: '0.18em',
            color: blue,
            marginBottom: 24,
          }}
        >
          EVERY QUESTION
        </div>
        <p style={{ fontSize: 40, fontWeight: 600, color: ink, lineHeight: 1.3, margin: 0 }}>
          became a decision ticket — research, prototype, grill, or task.
        </p>
        <p style={{ fontSize: 27, color: muted, lineHeight: 1.5, marginTop: 20 }}>
          The grill session ends only when the fog is mapped, not when time runs out.
        </p>
        <div className="mt-8 flex flex-col gap-2 rounded-2xl bg-white p-5 shadow-[0_8px_30px_rgba(22,39,61,0.07)]">
          {TICKET_CARDS.map((t, i) => (
            <Task key={t.title} defaultOpen={i === 0}>
              <TaskTrigger
                title={`${t.kind} ticket`}
                className="text-[20px] [&_p]:text-[20px] [&_p]:font-medium [&_svg]:size-5"
              />
              <TaskContent className="text-[19px]">
                <TaskItem className="flex items-center gap-3 text-[19px]">
                  <Badge variant={i === 3 ? 'default' : 'secondary'} className="rounded-md text-[15px] tracking-wide">
                    {t.kind}
                  </Badge>
                  <span>{t.title}</span>
                </TaskItem>
              </TaskContent>
            </Task>
          ))}
        </div>
      </Rise>
    </div>
  </div>
);

export default WayfinderTranscript;
