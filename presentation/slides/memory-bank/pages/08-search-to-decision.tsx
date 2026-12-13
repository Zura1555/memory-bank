import { Step, Steps, type Page } from '@open-slide/core';
import {
  Chevron,
  Chrome,
  Cite,
  FlowCard,
  H1,
  Lede,
  MONO,
  Rise,
  cardBlueDeep,
  deepBlue,
  fill,
  ink,
  muted,
 } from '../shared';

const SearchToDecision: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="Wayfinder / The destination" />
    <div style={{ padding: '150px 110px 0' }}>
      <Rise>
        <H1 size={100}>From search to a decision.</H1>
      </Rise>
      <Rise delay={120}>
        <Lede>“Find the precedent, explain the difference, reuse the work.”</Lede>
      </Rise>
    </div>
    <Steps>
      <div
        style={{
          margin: '56px 110px 0',
          background: '#e9f2fc',
          borderRadius: 28,
          padding: '30px 30px',
          display: 'flex',
          alignItems: 'stretch',
          gap: 14,
        }}
      >
        <Step>
          <FlowCard num="01" title="New request" sub="" />
        </Step>
        <Chevron />
        <Step>
          <FlowCard num="02" title="Past cases" sub="" />
        </Step>
        <Chevron />
        <Step>
          <FlowCard num="03" title="Compare" sub="" />
        </Step>
        <Chevron />
        <Step>
          <FlowCard num="04" title="Evidence brief" sub="" />
        </Step>
        <Chevron />
        <Step>
          <FlowCard num="05" title="Human decision" sub="" dark />
        </Step>
      </div>
      <Step>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1.1fr 1.3fr',
            gap: 34,
            padding: '40px 110px 0',
          }}
        >
          <div style={{ background: ink, borderRadius: 22, padding: '34px 40px' }}>
            <div
              style={{
                fontFamily: MONO,
                fontSize: 21,
                fontWeight: 600,
                letterSpacing: '0.16em',
                color: '#6fb1ff',
                marginBottom: 18,
              }}
            >
              THE PRIMARY USER
            </div>
            <div style={{ fontSize: 33, fontWeight: 700, color: '#fff' }}>
              Delivery lead · B2B client onboarding
            </div>
            <div style={{ fontSize: 26, color: '#b9cede', marginTop: 14 }}>
              Similar enough to safely reuse?
            </div>
          </div>
          <div style={{ background: cardBlueDeep, borderRadius: 22, padding: '34px 40px' }}>
            <div
              style={{
                fontFamily: MONO,
                fontSize: 21,
                fontWeight: 600,
                letterSpacing: '0.16em',
                color: deepBlue,
                marginBottom: 18,
              }}
            >
              THE OUTPUT
            </div>
            <div
              style={{
                fontFamily: MONO,
                fontSize: 26,
                fontWeight: 500,
                color: ink,
                display: 'grid',
                gridTemplateColumns: '130px 1fr',
                rowGap: 10,
              }}
            >
              <span style={{ color: deepBlue, fontWeight: 700 }}>REUSE</span>
              <span>suitable precedent</span>
              <span style={{ color: deepBlue, fontWeight: 700 }}>ADAPT</span>
              <span>important differences</span>
              <span style={{ color: deepBlue, fontWeight: 700 }}>VERIFY</span>
              <span>uncertain or missing evidence</span>
            </div>
          </div>
        </div>
      </Step>
      <Step>
        <p style={{ padding: '34px 110px 0', fontSize: 30, color: muted, margin: 0 }}>
          Wayfinder clarified the user, the decision and the expected output.
        </p>
      </Step>
    </Steps>
    <Cite>mixedbread · citations trace to the page — cite, don’t recall</Cite>
  </div>
);

export default SearchToDecision;
