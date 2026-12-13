import type { Page } from '@open-slide/core';
import { Chrome, Cite, H1, Rise, fill, imgCard  } from '../shared';
import herdrLogo from '../assets/herdr-logo.png';
import herdrFlow from '../assets/herdr-flow.png';
import instaboxBadge from '../assets/instabox-badge.png';
import tLogo from '../assets/t-logo.png';

const HerdrFlow: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="Replaceable visuals" />
    <div style={{ padding: '150px 110px 0', display: 'flex', alignItems: 'center', gap: 28 }}>
      <Rise>
        <H1 size={96}>The loop, running for real — on</H1>
      </Rise>
      <Rise delay={120}>
        <img src={herdrLogo} style={{ width: 88, borderRadius: 18, display: 'block' }} />
      </Rise>
    </div>
    <Rise delay={220} style={{ padding: '50px 110px 0' }}>
      <img src={herdrFlow} style={imgCard({ width: 1400, borderRadius: 16 })} />
    </Rise>
    <Rise delay={360} style={{ position: 'absolute', left: 60, bottom: 90 }}>
      <img src={instaboxBadge} style={{ width: 330, borderRadius: 16, display: 'block' }} />
    </Rise>
    <Rise delay={420} style={{ position: 'absolute', right: 80, top: 380 }}>
      <img src={tLogo} style={{ width: 110, borderRadius: 18, display: 'block' }} />
    </Rise>
    <Cite>sourcegraph · ~2× PRs at over 2× the size — the bottleneck is review</Cite>
  </div>
);

export default HerdrFlow;
