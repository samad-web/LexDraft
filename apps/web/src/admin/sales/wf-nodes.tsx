import { createContext, memo, useContext, type ReactNode } from 'react';
import { Handle, MarkerType, Position, type Node, type NodeProps } from '@xyflow/react';
import { Icon, type IconName } from '@lexdraft/ui';

// The Wireflow node look (n8n style), shared by the flow and the rule canvas:
// a square tile with a big icon, its name under it, a dot on the left to
// connect into, a dot per output on the right, and a + on every free output.

export interface WfView {
  icon: IconName;
  title: string;
  subtitle?: string;
  /** Triggers have a rounded left side, like n8n. */
  kind: 'trigger' | 'step' | 'end';
  outputs: Array<{ id: string; label: string }>;
  hasInput: boolean;
  /** Output ids that already have a connection (no + on those). */
  connected: string[];
  off?: boolean;
  problem?: string | null;
  canAdd?: boolean;
  canDelete?: boolean;
}

export type WfNode = Node<{ view: WfView } & Record<string, unknown>, 'wf'>;

/** What the + and the bin on a node do; the canvas provides them. */
export const WfActions = createContext<{ onAdd: (nodeId: string, handle: string) => void; onDelete: (nodeId: string) => void }>({
  onAdd: () => {}, onDelete: () => {},
});

const TILE = 92;
/** A tile grows taller when it has many outputs, so each output label has room. */
export const tileHeight = (outputs: number) => Math.max(TILE, outputs * 26 + 14);

export const WfNodeCard = memo(function WfNodeCard({ id, data, selected }: NodeProps<WfNode>) {
  const v = data.view;
  const { onAdd, onDelete } = useContext(WfActions);
  const many = v.outputs.length > 1;
  const height = tileHeight(v.outputs.length);
  return (
    <div className={`wf-node${selected ? ' is-selected' : ''}`} data-node={id} style={{ opacity: v.off ? 0.6 : 1 }}>
      <div className="wf-tile" style={{
        position: 'relative', width: TILE, height, boxSizing: 'border-box',
        borderRadius: v.kind === 'trigger' ? `${TILE / 2}px 14px 14px ${TILE / 2}px` : v.kind === 'end' ? TILE / 2 : 14,
        border: `2px solid ${selected ? 'var(--text-primary)' : 'var(--border-strong)'}`,
        background: 'var(--bg-surface)', color: 'var(--text-primary)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: selected ? '0 0 0 4px var(--bg-surface-2), 0 6px 18px rgba(0,0,0,.18)' : '0 2px 6px rgba(0,0,0,.08)',
      }}>
        {v.hasInput && <Handle type="target" position={Position.Left} />}
        <Icon name={v.icon} size={36} />

        {v.kind === 'trigger' && (
          <span aria-hidden title="Trigger: where this starts" style={{ position: 'absolute', left: -12, top: -12, width: 24, height: 24, borderRadius: 999, background: 'var(--text-primary)', color: 'var(--bg-surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700 }}>⚡</span>
        )}
        {v.off && <span className="wf-pill" style={{ position: 'absolute', bottom: -9, left: '50%', transform: 'translateX(-50%)' }}>OFF</span>}
        {v.problem && (
          <span role="img" aria-label={v.problem} title={v.problem} style={{ position: 'absolute', right: -10, top: -10, width: 22, height: 22, borderRadius: 999, background: 'var(--danger)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700 }}>!</span>
        )}
        {v.canDelete && (
          <button type="button" className="wf-tools nodrag nopan" aria-label="Delete this node" title="Delete"
            onClick={(e) => { e.stopPropagation(); onDelete(id); }}
            style={{ position: 'absolute', top: -34, right: 0, width: 28, height: 26, borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg-surface)', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <Icon name="trash" size={14} />
          </button>
        )}

        {v.outputs.map((o, i) => {
          const top = `${((i + 1) / (v.outputs.length + 1)) * 100}%`;
          const free = v.canAdd && !v.connected.includes(o.id);
          return (
            <div key={o.id}>
              <Handle id={o.id} type="source" position={Position.Right} style={{ top }} />
              {many && o.label && (
                <span className="wf-out-label" style={{ position: 'absolute', left: TILE + 6, top, transform: 'translateY(-115%)' }} title={o.label}>{o.label}</span>
              )}
              {free && (
                <>
                  <span aria-hidden style={{ position: 'absolute', left: TILE + 4, top, width: many ? 70 : 38, borderTop: '2px solid var(--border-strong)' }} />
                  <button type="button" className="wf-add nodrag nopan" aria-label={`Add the next node${o.label ? ` for “${o.label}”` : ''}`} title="Add the next node"
                    onClick={(e) => { e.stopPropagation(); onAdd(id, o.id); }}
                    style={{ position: 'absolute', left: TILE + (many ? 72 : 40), top, transform: 'translateY(-50%)' }}>
                    +
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
      <div style={{ position: 'absolute', top: height + (v.off ? 16 : 10), left: TILE / 2, transform: 'translateX(-50%)', width: 210, textAlign: 'center', pointerEvents: 'none' }}>
        <div className="wf-title">{v.title}</div>
        {v.subtitle && <div className="wf-sub">{v.subtitle}</div>}
      </div>
    </div>
  );
});

export const WF_NODE_TYPES = { wf: WfNodeCard };

export const WF_EDGE_OPTIONS = {
  style: { stroke: 'var(--text-secondary)', strokeWidth: 2 },
  markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: 'var(--text-secondary)' },
};

/** Styles a node needs that inline styles cannot do (hover, the handles). */
export const WF_CSS = `
.wf-canvas .react-flow__node-wf { width: ${TILE}px; }
.wf-node .react-flow__handle { width: 14px; height: 14px; background: var(--bg-surface); border: 2px solid var(--text-secondary); }
.wf-node .react-flow__handle:hover { background: var(--text-primary); }
.wf-node .wf-tools { opacity: 0; transition: opacity .15s; }
.wf-node:hover .wf-tools, .wf-node.is-selected .wf-tools { opacity: 1; }
.wf-node .wf-tile:hover { border-color: var(--text-primary) !important; }
.wf-title { font-size: 13px; font-weight: 600; line-height: 1.3; color: var(--text-primary); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.wf-sub { font-size: 11.5px; line-height: 1.35; color: var(--text-secondary); margin-top: 2px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.wf-out-label { font-size: 11px; font-weight: 600; white-space: nowrap; max-width: 110px; overflow: hidden; text-overflow: ellipsis; color: var(--text-secondary); background: var(--bg-surface); padding: 0 3px; border-radius: 4px; }
.wf-pill { font-size: 10px; font-weight: 700; letter-spacing: .04em; padding: 1px 7px; border-radius: 999px; border: 1px solid var(--border-strong); background: var(--bg-surface); color: var(--text-primary); }
.wf-add { width: 26px; height: 26px; border-radius: 7px; border: 2px solid var(--border-strong); background: var(--bg-surface); color: var(--text-primary); font-size: 17px; line-height: 1; font-weight: 600; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; }
.wf-add:hover { background: var(--text-primary); color: var(--bg-surface); border-color: var(--text-primary); }
.wf-pick { display: flex; gap: 12px; align-items: center; width: 100%; text-align: left; padding: 10px 12px; border: 1px solid var(--border-subtle); border-radius: 10px; background: var(--bg-surface); color: var(--text-primary); cursor: pointer; }
.wf-pick:hover { border-color: var(--text-primary); }
.wf-list-item { display: flex; gap: 8px; align-items: center; width: 100%; text-align: left; padding: 8px 10px; border: 1px solid transparent; border-radius: 8px; background: none; color: var(--text-primary); cursor: pointer; }
.wf-list-item:hover { background: var(--bg-surface-2); }
.wf-list-item[aria-current="true"] { border-color: var(--text-primary); background: var(--bg-surface-2); }
`;

/** The panel that slides over the right of the canvas: node settings or the node picker. */
export function WfDrawer({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  return (
    <aside aria-label="Node settings" className="col" style={{
      position: 'absolute', top: 0, right: 0, bottom: 0, width: 'min(400px, 100%)', zIndex: 5, gap: 12,
      background: 'var(--bg-surface)', borderLeft: '1px solid var(--border-strong)', padding: 16, overflowY: 'auto',
      boxShadow: '-8px 0 24px rgba(0,0,0,.12)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <strong style={{ flex: 1, fontSize: 15 }}>{title}</strong>
        <button type="button" className="btn btn-ghost btn-sm" aria-label="Close" onClick={onClose}><Icon name="close" size={14} /></button>
      </div>
      {children}
    </aside>
  );
}

export interface PickOption { key: string; icon: IconName; label: string; hint: string }

/** "What happens next?": the nodes that can be added, like n8n's node list. */
export function WfPicker({ options, onPick }: { options: PickOption[]; onPick: (key: string) => void }) {
  return (
    <div className="col" style={{ gap: 8 }}>
      {options.map((o) => (
        <button key={o.key} type="button" className="wf-pick" onClick={() => onPick(o.key)}>
          <span aria-hidden style={{ width: 40, height: 40, flex: 'none', borderRadius: 10, border: '2px solid var(--border-strong)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={o.icon} size={20} />
          </span>
          <span className="col" style={{ gap: 2, minWidth: 0 }}>
            <strong style={{ fontSize: 13 }}>{o.label}</strong>
            <span className="muted" style={{ fontSize: 12, lineHeight: 1.4 }}>{o.hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
