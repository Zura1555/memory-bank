import type { Page } from '@open-slide/core';
import { BLOOM, H1, PageNumber, Rise, darkBg, darkInk, fill } from '../shared';
import thanks from '../assets/thanks.png';

const ThankYou: Page = () => (
  <div style={{ ...fill, background: darkBg, color: darkInk, position: 'relative' }}>
    <div style={{ position: 'absolute', top: 48, right: 72 }}>
      <PageNumber dark />
    </div>
    <Rise style={{ position: 'absolute', left: 70, top: 220 }}>
      <H1 dark size={170}>
        THANK YOU.
      </H1>
    </Rise>
    <Rise delay={220} y={30} style={{ position: 'absolute', right: 170, bottom: 90 }}>
      <img src={thanks} style={{ width: 640, display: 'block' }} />
    </Rise>
  </div>
);
ThankYou.transition = BLOOM;

export default ThankYou;
