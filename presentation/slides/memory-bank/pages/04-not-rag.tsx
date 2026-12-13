import type { ReactNode } from 'react';
import type { Page } from '@open-slide/core';
import {
  Asterisk,
  Bot,
  FileText,
  Folder,
  Link2,
  MessageSquareX,
  ShieldCheck,
  Sparkles,
  UserSearch,
} from 'lucide-react';
import { Chrome, Cite, H1, Rise, fill, imgCard  } from '../shared';
import ragAnything from '../assets/rag-anything.png';
import graphify from '../assets/graphify.png';
import mbLogo from '../assets/mb-logo.png';

const FlowCard = ({
  icon,
  title,
  sub,
  tint = '#f4f2fa',
  dashed = false,
}: {
  icon: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  tint?: string;
  dashed?: boolean;
}) => (
  <div
    style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      background: tint,
      border: dashed ? '2.5px dashed #b9a8e8' : 'none',
      borderRadius: 26,
      padding: '26px 30px',
      textAlign: 'center',
      boxShadow: dashed ? 'none' : '0 8px 26px rgba(22,39,61,0.06)',
      height: '100%',
    }}
  >
    {icon}
    <div style={{ fontSize: 27, fontWeight: 700, color: '#2c3550' }}>{title}</div>
    {sub && <div style={{ fontSize: 21, color: '#6b7194', marginTop: -4 }}>{sub}</div>}
  </div>
);

const XBadge = () => (
  <div
    style={{
      position: 'absolute',
      top: -18,
      right: -18,
      width: 52,
      height: 52,
      borderRadius: '50%',
      background: '#f8b4b4',
      color: '#b42318',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: 30,
      fontWeight: 700,
    }}
  >
    ×
  </div>
);

const Edges = () => (
  <svg
    width="100%"
    height="100%"
    viewBox="0 0 1080 560"
    fill="none"
    style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
  >
    <defs>
      <marker id="mb-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0 0L10 5L0 10z" fill="#8fa8d8" />
      </marker>
    </defs>
    {/* Claude / Codex → Memory Bank */}
    <path d="M348 96 C 400 96 400 160 448 170" stroke="#9aa9c8" strokeWidth="2.5" markerEnd="url(#mb-arrow)" />
    <path d="M348 226 C 400 226 400 200 448 192" stroke="#9aa9c8" strokeWidth="2.5" markerEnd="url(#mb-arrow)" />
    {/* Memory Bank → MCP → Agent */}
    <path d="M648 180 L 726 180" stroke="#a9b4d8" strokeWidth="2.5" strokeDasharray="8 8" markerEnd="url(#mb-arrow)" />
    <path d="M836 180 L 884 180" stroke="#a9b4d8" strokeWidth="2.5" strokeDasharray="8 8" markerEnd="url(#mb-arrow)" />
    {/* feeds → Memory Bank */}
    <path d="M548 320 L 548 262" stroke="#8fb4e8" strokeWidth="2.5" markerEnd="url(#mb-arrow)" />
    {/* Agent → reviewer */}
    <path d="M944 248 C 944 300 930 320 918 336" stroke="#9a7fd8" strokeWidth="2.5" markerEnd="url(#mb-arrow)" />
  </svg>
);

const MemoryBankFlow = () => (
  <div style={{ position: 'relative', width: 1080, height: 560 }}>
    <Edges />
    {/* rejected: another RAG chatbot */}
    <Rise delay={140} style={{ position: 'absolute', left: 0, top: 110, width: 190, height: 130 }}>
      <div style={{ position: 'relative', height: '100%' }}>
        <FlowCard
          icon={<MessageSquareX size={44} color="#9aa0b8" />}
          title="Another RAG chatbot?"
        />
        <XBadge />
      </div>
    </Rise>
    {/* sources */}
    <Rise delay={240} style={{ position: 'absolute', left: 250, top: 30, width: 100, height: 110 }}>
      <FlowCard icon={<Asterisk size={44} color="#e0704a" />} title="Claude" />
    </Rise>
    <Rise delay={300} style={{ position: 'absolute', left: 250, top: 190, width: 100, height: 110 }}>
      <FlowCard icon={<Sparkles size={40} color="#2c3550" />} title="Codex" />
    </Rise>
    {/* Memory Bank */}
    <Rise delay={400} style={{ position: 'absolute', left: 448, top: 110, width: 200, height: 160 }}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          background: 'linear-gradient(135deg, #e8f2fd, #d4e8fb)',
          borderRadius: 30,
          height: '100%',
          boxShadow: '0 14px 40px rgba(47,124,246,0.18)',
        }}
      >
        <img src={mbLogo} style={{ width: 76, display: 'block' }} />
        <div style={{ fontSize: 30, fontWeight: 800, color: '#16273d' }}>Memory Bank</div>
      </div>
    </Rise>
    {/* feeds row */}
    <Rise delay={520} style={{ position: 'absolute', left: 448, top: 320, width: 200, height: 84 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-evenly',
          background: '#eef4fb',
          borderRadius: 22,
          height: '100%',
        }}
      >
        <Folder size={38} color="#2f7cf6" />
        <FileText size={38} color="#8a6fd8" />
        <ShieldCheck size={38} color="#3fae6a" />
      </div>
    </Rise>
    {/* MCP */}
    <Rise delay={600} style={{ position: 'absolute', left: 726, top: 125, width: 110, height: 110 }}>
      <FlowCard
        icon={<Link2 size={40} color="#6b5fae" />}
        title="MCP"
        sub="(Future)"
        dashed
      />
    </Rise>
    {/* Agent */}
    <Rise delay={680} style={{ position: 'absolute', left: 884, top: 110, width: 130, height: 140 }}>
      <div style={{ position: 'relative', height: '100%' }}>
        <FlowCard icon={<Bot size={52} color="#6b5fae" />} title="Agent" />
        <Sparkles size={30} color="#8a6fd8" style={{ position: 'absolute', top: -16, right: -14 }} />
      </div>
    </Rise>
    {/* reviewer */}
    <Rise delay={780} style={{ position: 'absolute', left: 896, top: 336, width: 140, height: 120 }}>
      <div style={{ position: 'relative', height: '100%' }}>
        <FlowCard icon={<UserSearch size={46} color="#6b5fae" />} title="review" />
        <div
          style={{
            position: 'absolute',
            top: -14,
            right: -14,
            width: 42,
            height: 42,
            borderRadius: '50%',
            background: '#7ed491',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 26,
            fontWeight: 800,
          }}
        >
          ✓
        </div>
      </div>
    </Rise>
  </div>
);

const NotRag: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="How I built it" />
    <div style={{ padding: '150px 110px 0' }}>
      <Rise>
        <H1 size={104}>Not another RAG chatbot.</H1>
      </Rise>
    </div>
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '0.9fr 1.35fr',
        gap: 60,
        padding: '60px 110px 0',
        alignItems: 'center',
      }}
    >
      <Rise delay={160} style={{ position: 'relative', height: 560 }}>
        <img
          src={ragAnything}
          style={imgCard({ position: 'absolute', left: 0, top: 0, width: 330, borderRadius: 24 })}
        />
        <img
          src={graphify}
          style={imgCard({ position: 'absolute', left: 70, top: 300, width: 370, borderRadius: 24 })}
        />
      </Rise>
      <MemoryBankFlow />
    </div>
    <Cite>mixedbread · 36%→98% answer accuracy by fixing retrieval</Cite>
  </div>
);

export default NotRag;
