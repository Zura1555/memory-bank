import { Step, Steps, type Page } from '@open-slide/core';
import { Chrome, FlowCard, H1, Lede, MONO, Rise, deepBlue, fill } from '../shared';

const WayfinderMap: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="Why Wayfinder?" />
    <div style={{ padding: '150px 110px 0' }}>
      <Rise>
        <H1 size={104}>Wayfinder maps the unknown.</H1>
      </Rise>
      <Rise delay={130}>
        <Lede>Beyond a single “grill me” session.</Lede>
      </Rise>
    </div>
    <Steps>
      <div
        style={{
          margin: '70px 110px 0',
          background: '#e9f2fc',
          borderRadius: 28,
          padding: '36px 34px',
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 20 }}>
          <Step>
            <FlowCard num="01" title="VAGUE IDEA" sub="Start from a question" />
          </Step>
          <Step>
            <FlowCard num="02" title="DESTINATION" sub="Agree what “done” means" />
          </Step>
          <Step>
            <FlowCard num="03" title="DECISION MAP" sub="Track fog + dependencies" />
          </Step>
          <Step>
            <FlowCard num="04" title="BUILDABLE PLAN" sub="Spec and scoped tickets" dark />
          </Step>
        </div>
        <div
          style={{
            borderTop: '1px solid #cfe0f2',
            marginTop: 34,
            paddingTop: 24,
            fontFamily: MONO,
            fontSize: 24,
            fontWeight: 600,
            letterSpacing: '0.1em',
            color: deepBlue,
          }}
        >
          DECISION TICKETS:&emsp;Research&emsp;/&emsp;Prototype&emsp;/&emsp;Grill&emsp;/&emsp;Task
        </div>
      </div>
    </Steps>
  </div>
);

export default WayfinderMap;
