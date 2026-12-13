import { useState } from 'react';
import type { Page } from '@open-slide/core';
import { Chrome, H1, Lede, MONO, Rise, fill, muted } from '../shared';
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from '../components/ai-elements/conversation';
import {
  Message,
  MessageContent,
  MessageResponse,
} from '../components/ai-elements/message';
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from '../components/ai-elements/prompt-input';
import { Suggestion, Suggestions } from '../components/ai-elements/suggestion';

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

const SUGGESTIONS = [
  'What is Memory Bank?',
  'How was it built in six days?',
  'What is Wayfinder?',
];

const ChatPanel = () => {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async (raw?: string) => {
    const content = (raw ?? input).trim();
    if (!content || busy) return;
    const history = [...messages, { role: 'user' as const, content }];
    setMessages([...history, { role: 'assistant', content: '' }]);
    setInput('');
    setBusy(true);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: history }),
      });
      if (!res.ok || !res.body) throw new Error('chat failed');
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = dec.decode(value, { stream: true });
        setMessages((prev) => {
          const next = [...prev];
          const last = next[next.length - 1];
          next[next.length - 1] = { ...last, content: last.content + chunk };
          return next;
        });
      }
    } catch {
      setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = {
          role: 'assistant',
          content: 'The live endpoint is unreachable — this demo only answers when the deck is deployed. :)',
        };
        return next;
      });
    }
    setBusy(false);
  };

  const empty = messages.length === 0;

  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: 26,
        boxShadow: '0 24px 70px rgba(22,39,61,0.14)',
        display: 'flex',
        flexDirection: 'column',
        height: 640,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          padding: '22px 32px',
          borderBottom: '1px solid #e6edf5',
          fontFamily: MONO,
          fontSize: 20,
          fontWeight: 600,
          letterSpacing: '0.12em',
          color: muted,
        }}
      >
        <span
          style={{
            width: 12,
            height: 12,
            borderRadius: '50%',
            background: busy ? '#f59e0b' : '#22c55e',
            boxShadow: `0 0 0 4px ${busy ? 'rgba(245,158,11,0.18)' : 'rgba(34,197,94,0.18)'}`,
          }}
        />
        LIVE&nbsp;·&nbsp;WORKERS AI&nbsp;·&nbsp;LLAMA 3.3 70B
      </div>

      <Conversation className="bg-white">
        <ConversationContent className="gap-5 px-8 py-7">
          {empty ? (
            <ConversationEmptyState
              className="text-[28px] leading-[1.5] [&_h3]:text-[30px] [&_h3]:font-medium [&_p]:text-[26px]"
              title="This panel talks to a model running on Cloudflare's edge —"
              description="ask it anything about how the deck was built."
            />
          ) : (
            messages.map((m, i) => (
              <Message key={i} from={m.role} className="max-w-[86%]">
                <MessageContent className="rounded-2xl px-6 py-4 text-[25px] leading-[1.5] group-[.is-user]:bg-[#2f7cf6] group-[.is-user]:text-white group-[.is-assistant]:bg-[#eef3f9]">
                  {m.role === 'assistant' ? (
                    <>
                      <MessageResponse className="text-[25px] leading-[1.5] [&_p]:my-2">
                        {m.content}
                      </MessageResponse>
                      {busy && i === messages.length - 1 && <span className="mb-cursor" />}
                    </>
                  ) : (
                    m.content
                  )}
                </MessageContent>
              </Message>
            ))
          )}
        </ConversationContent>
        <ConversationScrollButton className="bottom-4" />
      </Conversation>

      {empty && (
        <div className="px-8 pb-4">
          <Suggestions className="gap-3">
            {SUGGESTIONS.map((s) => (
              <Suggestion
                key={s}
                suggestion={s}
                onClick={(v) => send(v)}
                className="rounded-full border-0 bg-[#e8f2fd] px-5 py-2.5 text-[22px] font-medium text-[#1d5fd6] hover:bg-[#dceafa]"
              />
            ))}
          </Suggestions>
        </div>
      )}

      <PromptInput
        onSubmit={(m) => send(m.text)}
        className="border-t border-[#e6edf5] bg-white"
      >
        <PromptInputBody>
          <PromptInputTextarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about the process…"
            className="min-h-[64px] px-6 py-5 text-[24px] text-[#16273d] placeholder:text-[#9fb0c2]"
          />
        </PromptInputBody>
        <PromptInputFooter className="px-4 pb-3">
          <PromptInputTools />
          <PromptInputSubmit
            status={busy ? 'streaming' : 'ready'}
            disabled={busy || !input.trim()}
            className="size-12 rounded-xl bg-[#2f7cf6] text-white hover:bg-[#1d5fd6] disabled:bg-[#a9bfd6] [&_svg]:size-6"
          />
        </PromptInputFooter>
      </PromptInput>
    </div>
  );
};

const LiveDemo: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="Live demo" />
    <div style={{ padding: '150px 110px 0' }}>
      <Rise>
        <H1 size={100}>Ask the deck anything.</H1>
      </Rise>
      <Rise delay={120}>
        <Lede>Not a recording — a model answering from the edge, live.</Lede>
      </Rise>
    </div>
    <Rise delay={240} style={{ padding: '44px 110px 0' }}>
      <ChatPanel />
    </Rise>
  </div>
);

export default LiveDemo;
