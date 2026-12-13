import type { Page } from '@open-slide/core';
import { Chrome, H1, MONO, Rise, blue, fill, muted } from '../shared';
import avatar from '../assets/avatar.png';
import mbLogo from '../assets/mb-logo.png';

const Intro: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="Introduction" />
    <Rise delay={0} style={{ position: 'absolute', top: 20, left: '50%', transform: 'translateX(-50%)' }}>
      <img src={mbLogo} style={{ width: 120, display: 'block' }} />
    </Rise>
    <div style={{ position: 'absolute', left: 110, top: 250, width: 900 }}>
      <Rise delay={80}>
        <H1 size={150}>Hi, I’m Tuan.</H1>
      </Rise>
      <Rise delay={200}>
        <div style={{ fontSize: 62, fontWeight: 600, color: blue, marginTop: 14 }}>
          You can call me Zura.
        </div>
      </Rise>
      <Rise delay={330}>
        <div style={{ width: 88, height: 6, borderRadius: 3, background: blue, margin: '48px 0' }} />
      </Rise>
      <Rise delay={430}>
        <p style={{ fontSize: 46, fontWeight: 500, color: '#46586e', margin: 0, lineHeight: 1.35 }}>
          Get to know me more at
          <br />
          zura.tr :)
        </p>
      </Rise>
    </div>
    <Rise delay={250} y={26} style={{ position: 'absolute', right: 210, top: 300 }}>
      <img src={avatar} style={{ width: 500, display: 'block' }} />
    </Rise>
    <div
      style={{
        position: 'absolute',
        left: 110,
        bottom: 72,
        fontFamily: MONO,
        fontSize: 22,
        fontWeight: 600,
        letterSpacing: '0.14em',
        color: muted,
      }}
    >
      <Rise delay={560}>
        <span>
          MY PROCESS&ensp;·&ensp;EXPLORE&ensp;→&ensp;DELEGATE&ensp;→&ensp;VERIFY
        </span>
      </Rise>
    </div>
  </div>
);

export default Intro;
