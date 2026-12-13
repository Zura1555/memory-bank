import type { Page } from '@open-slide/core';
import { Chrome, H1, MONO, Rise, SERIF, SETTLE, darkBg, darkInk, fill } from '../shared';

const Quote: Page = () => (
  <div style={{ ...fill, background: darkBg, color: darkInk, position: 'relative' }}>
    <Chrome section="Replaceable visuals" dark />
    <div style={{ padding: '170px 110px 0' }}>
      <Rise>
        <div
          style={{
            fontFamily: MONO,
            fontSize: 24,
            fontWeight: 600,
            letterSpacing: '0.2em',
            color: '#7fc4f5',
          }}
        >
          WHAT CHANGED FOR ME
        </div>
      </Rise>
      <Rise delay={180}>
        <p
          style={{
            fontFamily: SERIF,
            fontSize: 110,
            lineHeight: 1.12,
            margin: '70px 0 0',
            maxWidth: 1500,
            color: '#f2f7fd',
            letterSpacing: '-0.01em',
          }}
        >
          “Give agents a way of working—not just a task.”
        </p>
      </Rise>
      <Rise delay={380}>
        <p style={{ fontSize: 40, fontWeight: 500, color: '#7fc4f5', marginTop: 64 }}>
          A personal takeaway from building Memory Bank
        </p>
      </Rise>
    </div>
  </div>
);
Quote.transition = SETTLE;

export default Quote;
