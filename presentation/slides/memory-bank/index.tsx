import './deck.css';
import type { Page, SlideMeta } from '@open-slide/core';

import Intro from './pages/01-intro';
import TwoTools from './pages/02-two-tools';
import TheIdea from './pages/03-the-idea';
import NotRag from './pages/04-not-rag';
import WayfinderMap from './pages/05-wayfinder-map';
import WayfinderFlow from './pages/06-wayfinder-flow';
import WayfinderTranscript from './pages/07-wayfinder-transcript';
import WayfinderTickets from './pages/08-wayfinder-tickets';
import SearchToDecision from './pages/08-search-to-decision';
import Artifacts from './pages/09-artifacts';
import ChiefOfStaff from './pages/10-chief-of-staff';
import DreamCloud from './pages/11-dream-cloud';
import HerdrFlow from './pages/12-herdr-flow';
import Quote from './pages/13-quote';
import Unslop from './pages/14-unslop';
import ExperimentsFailed from './pages/15-experiments-failed';
import LiveDemo from './pages/16-live-demo';
import ThankYou from './pages/17-thanks';

export { design, transition } from './shared';

export const meta: SlideMeta = {
  title: 'Memory Bank — agent-first platform',
  createdAt: '2026-11-03T16:29:36.302Z',
};

export const notes: (string | undefined)[] = [
  "Hi — I'm Tuan; online I'm Zura. This is the story of Memory Bank: a real product built almost entirely by directing AI agents, and the process that made it trustworthy.",
  'My setup runs on two tools: Herdr for orchestrating agent sessions, and the InstaBox/Poteto side — the place agents live and the harness to build.',
  'The idea came from two directions: Aaron Levie — make something agents want; Karpathy — why navigate websites when software can offer programmatic access? So: give agents knowledge, tools, permissions and evidence.',
  'Not another RAG chatbot — Claude and Codex feed the bank; agents query it through MCP as an agent-first interface. Mixedbread at AI Engineer: the bottleneck is not model intelligence, it is access to data — every lossy RAG stage (parse, chunk, embed, rerank) compounds; one hedge fund went 36% to 98% by fixing retrieval, with 3x lower token spend.',
  'Wayfinder is the pre-build step: vague idea → destination → decision map → buildable plan. Its output is decision tickets — research, prototype, grill, task.',
  'This is the decision guide: tiny, known work gets one-shotted; real unknowns get grilled or wayfinded first.',
  'A real Wayfinder grilling — it forces the unknowns into the open before any code exists. Every question becomes a decision ticket. Matt Pocock: I needed to reach a shared understanding. I did not need an asset, I did not need a plan — I needed to be on the same wavelength as the AI.',
  'The map became tickets — one markdown map, seven scoped children: four grilling tickets that need me (HITL), two research tickets that run alone (AFK), and the prototype slice. This is the actual file format the agents read. Matt Pocock: we do not want the AI to bite off more than it can chew — keep tasks small so a human never enters the dumb zone.',
  'The destination Wayfinder clarified: search → decision. The user is a delivery lead asking "similar enough to reuse?"; the output is REUSE / ADAPT / VERIFY with evidence. Mixedbread showed why citations matter: bounding-box-level references let a reviewer trace a cited claim back to the exact part of the page — same rule as the bank: cite, never recall.',
  'The plan became artifacts: scoped GitHub issues plus a document trail — GLOSSARY and domain docs — that an agent can actually read.',
  'Poteto, the chief-of-staff experiment — agents alone don\'t scale you, a coordinator does. It dispatches work to workers and I stay in the loop: direction plus review. The shared plan is the handoff when I\'m busy.',
  'Here\'s the bet that makes this work while I\'m offline. Factory gave a great framing at AI Engineer: your AI agents shouldn\'t care where they run. Agents are just slightly non-deterministic applications — so why do they live on my laptop, borrow my identity, and die when I close the lid? They argue for a third plane beside control and data: a compute plane — provision, snapshot, resume, fork agent machines on demand. InstaBox is my version of that layer: four agents online at 2am, and the work outlives the sandbox because the runtime is durable — not my laptop. Same sovereignty they want at trillion-dollar scale is what I want for myself: my stack, my compute, my rules. That\'s why I\'m testing cloud VMs for agents — it\'s the difference between an assistant that waits for you and a team that works while you sleep.',
  'This is what the loop actually looked like in Herdr — real sessions, real diffs, real review. Sourcegraph at AI Engineer: the bottleneck moved from writing code to reviewing it — orgs merging ~2x the PRs at >2x the size, devs ~2x time on review; almost all distrust AI output, ~half don\'t always verify.',
  'My personal takeaway — say it slowly: give agents a way of working, not just a task.',
  'Unslop: the AI-generated dashboards became a deliberate, restrained product UI.',
  'The honest beat: coordination drifted, a good plan still needed close review, and polish plus QA stayed human.',
  'Live demo — this panel calls a model on Cloudflare\'s edge. Ask it anything about the build.',
  'Thanks — questions welcome. Find me at zura.tr.',
];

export default [
  Intro,
  TwoTools,
  TheIdea,
  NotRag,
  WayfinderMap,
  WayfinderFlow,
  WayfinderTranscript,
  WayfinderTickets,
  SearchToDecision,
  Artifacts,
  ChiefOfStaff,
  DreamCloud,
  HerdrFlow,
  Quote,
  Unslop,
  ExperimentsFailed,
  LiveDemo,
  ThankYou,
] satisfies Page[];
