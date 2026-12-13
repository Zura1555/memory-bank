import {
  ReactFlow,
  Handle,
  Position,
  MarkerType,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { Page } from '@open-slide/core';
import { Chrome, H1, Lede, Rise, fill } from '../shared';
import { Compass, Diamond, FilePlus2, Layers, Rocket, ShieldCheck } from 'lucide-react';

type FNode = Node<{ title: string; sub?: string; kind: string }, 'fn'>;

const KIND: Record<string, { bg: string; fg: string; Icon: typeof Compass }> = {
  session: { bg: '#1d5fd6', fg: '#fff', Icon: FilePlus2 },
  decision: { bg: '#e9a23b', fg: '#fff', Icon: Diamond },
  action: { bg: '#2f7cf6', fg: '#fff', Icon: Rocket },
  wayfinder: { bg: '#16273d', fg: '#fff', Icon: Compass },
  grill: { bg: '#7c5cd6', fg: '#fff', Icon: ShieldCheck },
  result: { bg: '#0e7a5f', fg: '#fff', Icon: Layers },
};

const FlowNode = ({ data }: NodeProps<FNode>) => {
  const k = KIND[data.kind] ?? KIND.action;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 16,
        padding: '16px 22px',
        background: '#fff',
        borderRadius: 18,
        boxShadow: '0 8px 26px rgba(22,39,61,0.12)',
        width: 300,
      }}
    >
      <Handle type="target" position={Position.Top} />
      <div
        style={{
          width: 54,
          height: 54,
          borderRadius: 14,
          background: k.bg,
          display: 'grid',
          placeItems: 'center',
          flexShrink: 0,
        }}
      >
        <k.Icon size={27} color={k.fg} strokeWidth={2.2} />
      </div>
      <div>
        <div style={{ fontSize: 25, fontWeight: 800, color: '#16273d', lineHeight: 1.15 }}>{data.title}</div>
        {data.sub && <div style={{ fontSize: 17, fontWeight: 500, color: '#5d6e83', marginTop: 3 }}>{data.sub}</div>}
      </div>
      <Handle type="source" position={Position.Bottom} id="b" />
      <Handle type="source" position={Position.Right} id="r" />
    </div>
  );
};

const nodeTypes = { fn: FlowNode };

const nodes: FNode[] = [
  { id: 's', type: 'fn', position: { x: 0, y: 0 }, data: { kind: 'session', title: 'A new session', sub: 'fresh context, zero fog mapped' } },
  { id: 'd1', type: 'fn', position: { x: 0, y: 150 }, data: { kind: 'decision', title: 'Is the diff tiny?', sub: 'known scope, no unknowns' } },
  { id: 'a1', type: 'fn', position: { x: 380, y: 150 }, data: { kind: 'action', title: 'One shot', sub: 'just ship it' } },
  { id: 'g', type: 'fn', position: { x: 0, y: 300 }, data: { kind: 'grill', title: '/grill-with-docs', sub: 'surface the unknowns' } },
  { id: 'd2', type: 'fn', position: { x: 0, y: 450 }, data: { kind: 'decision', title: 'Bigger than you thought?', sub: 'still fog after grilling' } },
  { id: 'a2', type: 'fn', position: { x: 380, y: 450 }, data: { kind: 'wayfinder', title: '/wayfinder', sub: 'map → tickets → plan' } },
  { id: 'k', type: 'fn', position: { x: 0, y: 600 }, data: { kind: 'result', title: 'Keep going', sub: 'build with the map open' } },
];

const edge = (id: string, source: string, target: string, label?: string, h?: string): Edge => ({
  id,
  source,
  target,
  sourceHandle: h ?? 'b',
  type: 'smoothstep',
  animated: true,
  label,
  labelStyle: { fontSize: 17, fontWeight: 700, fill: '#2f7cf6' },
  labelBgStyle: { fill: '#eaf2fd', fillOpacity: 0.95, rx: 6 },
  labelBgPadding: [6, 4],
  style: { stroke: '#2f7cf6', strokeWidth: 2.5, strokeDasharray: '7 5' },
  markerEnd: { type: MarkerType.ArrowClosed, width: 22, height: 22, color: '#2f7cf6' },
});

const edges: Edge[] = [
  edge('s-d1', 's', 'd1'),
  edge('d1-a1', 'd1', 'a1', 'Yes', 'r'),
  edge('d1-g', 'd1', 'g', 'No'),
  edge('g-d2', 'g', 'd2'),
  edge('d2-a2', 'd2', 'a2', 'Yes', 'r'),
  edge('d2-k', 'd2', 'k', 'No'),
];

const WayfinderFlow: Page = () => (
  <div style={{ ...fill, background: 'var(--osd-bg)', color: 'var(--osd-text)', position: 'relative' }}>
    <Chrome section="Why Wayfinder?" />
    <div style={{ padding: '140px 110px 0' }}>
      <Rise>
        <H1 size={96}>The decision guide.</H1>
      </Rise>
      <Rise delay={120}>
        <Lede>Small, known diffs get one-shotted. Everything else gets mapped first.</Lede>
      </Rise>
    </div>
    <Rise delay={240}>
      <div style={{ margin: '30px 110px 0', height: 620 }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.12, minZoom: 0.9 }}
          nodesDraggable={false}
          nodesConnectable={false}
          panOnScroll={false}
          zoomOnScroll={false}
          zoomOnPinch={false}
          zoomOnDoubleClick={false}
          preventScrolling={false}
          elementsSelectable={false}
          colorMode="light"
        />
      </div>
    </Rise>
  </div>
);

export default WayfinderFlow;
