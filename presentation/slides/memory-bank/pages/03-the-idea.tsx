import { Step, Steps, type Page } from '@open-slide/core';
import {
  Chrome,
  H1,
  MONO,
  Rise,
  cardBlue,
  fill,
  imgCard,
  ink,
  muted,
} from '../shared';
import whatbin from '../assets/whatbin.png';
import levie from '../assets/levie.png';
import karpathy from '../assets/karpathy.png';
import scribble from '../assets/scribble.png';
import mbLogoDark from '../assets/mb-logo-dark.png';

const QuoteCard = ({
  photo,
  name,
  handle,
  quote,
  quoteSize = 36,
}: {
  photo: string;
  name: string;
  handle: string;
  quote: string;
  quoteSize?: number;
}) => (
  <div style={{ background: cardBlue, borderRadius: 22, padding: '36px 44px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
      <img
        src={photo}
        style={{ width: 86, height: 86, borderRadius: '50%', objectFit: 'cover' }}
      />
      <div>
        <div style={{ fontSize: 34, fontWeight: 700, color: ink }}>{name}</div>
        <div style={{ fontFamily: MONO, fontSize: 22, color: muted, marginTop: 6 }}>
          {handle}
        </div>
      </div>
    </div>
    <div
      style={{
        borderTop: '1px solid #cfdfee',
        marginTop: 26,
        paddingTop: 26,
        fontSize: quoteSize,
        fontWeight: 500,
        color: ink,
        lineHeight: 1.35,
      }}
    >
      {quote}
    </div>
  </div>
);

const TheIdea: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="How I built agent-first platform?" />
    <div style={{ padding: '150px 110px 0', display: 'flex', alignItems: 'center', gap: 40 }}>
      <Rise>
        <H1 size={110}>The idea</H1>
      </Rise>
      <Rise delay={120}>
        <img src={scribble} style={{ width: 110, display: 'block' }} />
      </Rise>
    </div>
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1.05fr 1fr',
        gap: 70,
        padding: '50px 110px 0',
        alignItems: 'start',
      }}
    >
      <Rise delay={180}>
        <img src={whatbin} style={imgCard({ width: '100%' })} />
      </Rise>
      <Steps>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 44 }}>
          <Step>
            <QuoteCard
              photo={levie}
              name="Aaron Levie"
              handle="@levie · Box CEO"
              quote="“Make something agents want.”"
            />
          </Step>
          <Step>
            <QuoteCard
              photo={karpathy}
              name="Andrej Karpathy"
              handle="@karpathy · AI researcher"
              quote="Why navigate websites when software can offer direct programmatic access?"
              quoteSize={33}
            />
          </Step>
        </div>
      </Steps>
    </div>
    <Rise
      delay={420}
      style={{ position: 'absolute', left: 110, bottom: 64, display: 'flex', alignItems: 'center', gap: 28 }}
    >
      <img src={mbLogoDark} style={{ width: 92, display: 'block' }} />
      <span style={{ fontSize: 36, fontWeight: 500, color: ink }}>
        Give agents knowledge, tools, permissions and evidence.
      </span>
    </Rise>
  </div>
);

export default TheIdea;
