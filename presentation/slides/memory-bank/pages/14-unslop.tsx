import type { Page } from '@open-slide/core';
import { Chrome, H1, Rise, fill, imgCard, muted } from '../shared';
import oldUi from '../assets/old-ui.png';
import newUi from '../assets/new-ui.png';

const Unslop: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="How I built it" />
    <div style={{ padding: '150px 110px 0' }}>
      <Rise>
        <H1 size={96}>Unslop the AI-generated code &amp; UI</H1>
      </Rise>
    </div>
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr 120px 1.5fr',
        gap: 30,
        padding: '60px 110px 0',
        alignItems: 'center',
      }}
    >
      <Rise delay={180}>
        <img src={oldUi} style={{ width: '100%', display: 'block' }} />
      </Rise>
      <Rise delay={300}>
        <div style={{ fontSize: 110, fontWeight: 300, color: '#7ab5f5', textAlign: 'center' }}>→</div>
      </Rise>
      <Rise delay={360}>
        <img src={newUi} style={imgCard({ width: '100%', borderRadius: 22 })} />
      </Rise>
    </div>
    <div style={{ position: 'absolute', left: 110, bottom: 70 }}>
      <Rise delay={440}>
        <span style={{ fontSize: 30, color: muted }}>https://anduintransact.com/</span>
      </Rise>
    </div>
  </div>
);

export default Unslop;
