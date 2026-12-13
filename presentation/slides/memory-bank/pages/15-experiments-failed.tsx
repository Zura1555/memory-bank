import type { ReactNode } from 'react';
import { Step, Steps, type Page } from '@open-slide/core';
import { Chrome, H1, Lede, MONO, Rise, cardBlueDeep, fill, ink } from '../shared';

const LessonCard = ({
  num,
  title,
  body,
  tint = false,
}: {
  num: string;
  title: string;
  body: ReactNode;
  tint?: boolean;
}) => (
  <div
    style={{
      background: tint ? cardBlueDeep : '#eef4fb',
      borderRadius: 26,
      padding: '44px 42px 60px',
      minHeight: 300,
    }}
  >
    <div
      style={{
        display: 'inline-block',
        background: '#49a3f5',
        color: '#fff',
        fontFamily: MONO,
        fontSize: 26,
        fontWeight: 600,
        borderRadius: 10,
        padding: '8px 16px',
      }}
    >
      {num}
    </div>
    <div
      style={{
        fontSize: 40,
        fontWeight: 800,
        color: ink,
        letterSpacing: '0.01em',
        margin: '30px 0 20px',
      }}
    >
      {title}
    </div>
    <div style={{ fontSize: 30, fontWeight: 500, color: '#3d4f63', lineHeight: 1.45 }}>{body}</div>
  </div>
);

const ExperimentsFailed: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="Engineering lessons" />
    <div style={{ padding: '150px 110px 0' }}>
      <Rise>
        <H1 size={110}>Some experiments failed.</H1>
      </Rise>
      <Rise delay={140}>
        <Lede>Which made the process worth learning.</Lede>
      </Rise>
    </div>
    <Steps>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 34,
          padding: '90px 110px 0',
        }}
      >
        <Step>
          <LessonCard
            num="01"
            title="COORDINATION"
            body={<>Workers drifted.<br />I had to redirect work.</>}
          />
        </Step>
        <Step>
          <LessonCard
            num="02"
            title="CONTEXT"
            body="A good plan still required close review."
            tint
          />
        </Step>
        <Step>
          <LessonCard
            num="03"
            title="QUALITY"
            body="Polish and testing remained my responsibility."
          />
        </Step>
      </div>
    </Steps>
  </div>
);

export default ExperimentsFailed;
