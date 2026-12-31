import { useState } from 'react';
import { EmptyState, ErrorState, Skeleton } from '@lexdraft/ui';
import { useCurrentUserId, useTeammates } from '@/hooks/useAssignments';
import { useAddMatterMember, useHasTeamChat, useMatterDiscussion, useRemoveMatterMember } from '@/hooks/useTeamChat';
import { useUIStore } from '@/store/ui';
import { useCan } from '@/hooks/useFirmAdmin';
import { ConversationPane } from './ConversationPane';

/** Heading when the viewer is not on the matter. */
export function discussionGateTitle(canManage: boolean): string {
  return canManage ? 'Join the matter to see its discussion' : 'This discussion is for the people on this matter';
}

/** What to do about it, in plain words. */
export function discussionGateText(canManage: boolean, hasLead = true): string {
  if (canManage) return 'The discussion is shared by the people assigned to this matter. Join it yourself, or add colleagues from Matter team.';
  // No "ask your firm admin": the firm admin read it too (walk 6). With no
  // lead on the matter there is no one to ask (walk 13).
  return hasLead
    ? 'Ask the matter lead to add you to this matter team.'
    : 'No one leads this matter yet. A managing partner, practice group lead or firm admin can add people to its team.';
}

/**
 * Matter "Discussion" tab: the matter's team thread. Only people assigned to
 * the matter (lead + collaborators, including co-counsel) can read or post.
 * The lead and firm heads can assign colleagues as collaborators from here,
 * which is what brings them into the discussion.
 */
export function MatterDiscussionPanel({ caseId }: { caseId: string }) {
  const enabled = useHasTeamChat();
  const access = useMatterDiscussion(enabled ? caseId : undefined);
  const myId = useCurrentUserId();
  const teammates = useTeammates();
  const add = useAddMatterMember(caseId);
  const remove = useRemoveMatterMember(caseId);
  const showToast = useUIStore((s) => s.showToast);
  const [adding, setAdding] = useState('');
  const canHandOff = useCan('co_counsel.handover');

  if (!enabled) return null;
  if (access.isLoading) return <div className="card"><Skeleton width="100%" height={240} radius="md" /></div>;
  if (access.isError || !access.data) {
    return <div className="card"><ErrorState variant="inline" title="Couldn't load the discussion" description="Try again in a moment." /></div>;
  }

  const d = access.data;
  const fail = (err: unknown) => showToast({ type: 'vermillion', text: (err as Error)?.message || 'Something went wrong' });
  const assigned = new Set(d.assignees.map((a) => a.userId));
  const candidates = (teammates.data ?? []).filter((t) => !assigned.has(t.id));

  return (
    <div className="split-2-wide" style={{ gap: 24, alignItems: 'start' }}>
      {d.isMember && d.conversation ? (
        <section className="card" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', height: 'min(70vh, 720px)', minHeight: 420 }}>
          <ConversationPane conversationId={d.conversation.id} compactHeader />
        </section>
      ) : (
        // Not on the matter yet: a short card, not a tall empty box
        // (iPhone check 2026-12-30), and one tap to join when allowed.
        <section className="card" style={{ padding: 16 }}>
          <EmptyState
            variant="inline"
            title={discussionGateTitle(d.canManageMembers)}
            description={discussionGateText(d.canManageMembers, d.assignees.some((a) => a.roleOnCase === 'lead'))}
          />
          {d.canManageMembers && myId && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ marginTop: 12 }}
              disabled={add.isPending}
              onClick={() => add.mutate(myId, { onError: fail })}
            >
              Join this discussion
            </button>
          )}
        </section>
      )}

      <aside className="card col" style={{ gap: 12 }}>
        <div>
          <div className="fm-eyebrow">Matter team</div>
          <h3 className="fm-panel-title" style={{ fontSize: 18 }}>People on this matter</h3>
        </div>
        {d.assignees.length === 0 && <div className="fm-quiet">No one is assigned yet.</div>}
        {d.assignees.map((a) => (
          <div key={a.userId} className="row" style={{ alignItems: 'center', gap: 10, paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
            <span className="fm-avatar is-sm" aria-hidden>
              {a.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()}
            </span>
            <span style={{ flex: 1, minWidth: 0, fontWeight: 500 }}>
              {a.userId === myId ? 'You' : a.name}
              <span className={`fm-pill${a.roleOnCase === 'lead' ? ' is-solid' : ' is-muted'}`} style={{ marginLeft: 8 }}>{a.roleOnCase}</span>
            </span>
            {a.roleOnCase !== 'lead' && (d.canManageMembers || a.userId === myId) && (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={remove.isPending}
                onClick={() => remove.mutate(a.userId, { onError: fail })}
              >
                {a.userId === myId ? 'Leave' : 'Remove'}
              </button>
            )}
          </div>
        ))}
        {d.canManageMembers && candidates.length > 0 && (
          <div className="fm-inline">
            <select
              className="input"
              value={adding}
              onChange={(e) => setAdding(e.target.value)}
              aria-label="Assign a colleague"
            >
              <option value="">Assign a colleague…</option>
              {candidates.map((t) => (
                <option key={t.id} value={t.id}>{t.id === myId ? `${t.name} (you)` : t.name}</option>
              ))}
            </select>
            <button
              type="button"
              className="btn"
              disabled={!adding || add.isPending}
              onClick={() => add.mutate(adding, { onSuccess: () => setAdding(''), onError: fail })}
            >
              Add
            </button>
          </div>
        )}
        {/* The hand-off lives on the Co-Counsel tab, and only for people who
            may hand off (it said "Overview tab", walk 15). */}
        <p className="fm-footnote" style={{ margin: 0 }}>
          Collaborators added here are assigned to the matter.{canHandOff && d.canManageMembers && (teammates.data?.length ?? 0) > 1 && ' To change the lead, use “Hand off entire case” on the Co-Counsel tab.'}
        </p>
      </aside>
    </div>
  );
}
