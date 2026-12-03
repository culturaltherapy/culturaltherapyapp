"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { useSession } from "@/lib/hooks/useSession";
import { useProfiles } from "@/lib/hooks/useProfiles";
import type { NetworkKind } from "@/lib/networks";
import {
  useCoproMembers, useCoproRequests, useRespondCoproRequest, useInviteToCoproSpace, useSetCoproRole,
  useRemoveCoproMember, useCancelCoproRequest, type CoproRole, type CoproSpace,
} from "@/lib/hooks/useCopro";
import { ROLE_LABEL, ROLE_HELP } from "@/components/copro/shared";

export function MembersTab({ space }: { space: CoproSpace }) {
  const router = useRouter();
  const { userId } = useSession();
  const isFacilitator = space.myRole === "facilitator";
  const { data: members = [] } = useCoproMembers(space.id);
  const { data: requests = [] } = useCoproRequests(space.id, isFacilitator);
  const respond = useRespondCoproRequest();
  const cancel = useCancelCoproRequest();
  const setRole = useSetCoproRole();
  const remove = useRemoveCoproMember();
  const [err, setErr] = React.useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); } catch (e: any) { setErr(e?.message ?? "Something went wrong."); }
  };

  const joinRequests = requests.filter((r) => r.initiated_by === r.user_id);
  const invitations = requests.filter((r) => r.initiated_by !== r.user_id);

  return (
    <div className="space-y-8">
      {err && <p className="text-sm text-crisis">{err}</p>}

      {isFacilitator && joinRequests.length > 0 && (
        <section>
          <h3 className="font-display text-xl">Asking to join</h3>
          <ul className="mt-3 surface divide-y divide-line">
            {joinRequests.map((r) => (
              <li key={r.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <Avatar name={r.alias} src={r.avatar_url} size={36} />
                  <div className="min-w-0">
                    <strong className="block truncate">{r.alias}</strong>
                    {r.message && <p className="text-sm text-ink2">"{r.message}"</p>}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => run(() => respond.mutateAsync({ requestId: r.id, accept: true }))}>Accept</Button>
                  <Button size="sm" variant="outline" onClick={() => run(() => respond.mutateAsync({ requestId: r.id, accept: false }))}>Decline</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3 className="font-display text-xl">Members ({members.length})</h3>
        <ul className="mt-3 surface divide-y divide-line">
          {members.map((m) => (
            <li key={m.user_id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <Avatar name={m.alias} src={m.avatar_url} size={36} />
                <div className="min-w-0">
                  <strong className="block truncate">{m.alias}{m.user_id === userId ? " (you)" : ""}</strong>
                  <span className="text-xs text-ink3">{ROLE_LABEL[m.role]}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {isFacilitator && (
                  <Select
                    value={m.role}
                    aria-label={`Role for ${m.alias}`}
                    onChange={(e) => run(() => setRole.mutateAsync({ spaceId: space.id, userId: m.user_id, role: e.target.value as CoproRole }))}
                  >
                    {(["facilitator", "contributor", "observer"] as CoproRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </Select>
                )}
                {m.user_id === userId ? (
                  <Button size="sm" variant="outline" onClick={() => {
                    if (confirm("Leave this co-production space?")) run(async () => {
                      await remove.mutateAsync({ spaceId: space.id, userId: m.user_id });
                      router.push("/coproduce");
                    });
                  }}>Leave</Button>
                ) : isFacilitator ? (
                  <Button size="sm" variant="outline" onClick={() => {
                    if (confirm(`Remove ${m.alias} from this space?`)) run(() => remove.mutateAsync({ spaceId: space.id, userId: m.user_id }));
                  }}>Remove</Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        <ul className="mt-3 space-y-1 text-xs text-ink3">
          {(["facilitator", "contributor", "observer"] as CoproRole[]).map((r) => <li key={r}><strong>{ROLE_LABEL[r]}:</strong> {ROLE_HELP[r]}</li>)}
        </ul>
      </section>

      {isFacilitator && (
        <section>
          <h3 className="font-display text-xl">Invite someone</h3>
          <InviteForm space={space} memberIds={members.map((m) => m.user_id)} pendingIds={requests.map((r) => r.user_id)} />
          {invitations.length > 0 && (
            <>
              <p className="eyebrow mt-5 mb-2">Waiting to accept</p>
              <ul className="surface divide-y divide-line">
                {invitations.map((r) => (
                  <li key={r.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-sm">{r.alias} · {ROLE_LABEL[r.role]}</span>
                    {r.initiated_by === userId && (
                      <button className="text-xs text-ink3 hover:text-crisis" onClick={() => run(() => cancel.mutateAsync({ requestId: r.id }))}>Cancel</button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}

function InviteForm({ space, memberIds, pendingIds }: { space: CoproSpace; memberIds: string[]; pendingIds: string[] }) {
  const network = (space.networks[0] ?? "lived_experience") as NetworkKind;
  const [q, setQ] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [role, setRole] = React.useState<CoproRole>("contributor");
  const invite = useInviteToCoproSpace();
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => { const t = setTimeout(() => setDebounced(q), 300); return () => clearTimeout(t); }, [q]);
  const { data: people = [] } = useProfiles(debounced, network);
  const results = debounced.trim().length >= 2
    ? people.filter((p: any) => !memberIds.includes(p.id) && !pendingIds.includes(p.id)).slice(0, 8)
    : [];

  async function send(p: any) {
    setErr(null); setMsg(null);
    try {
      await invite.mutateAsync({ spaceId: space.id, userId: p.id, role });
      setMsg(`Invitation sent to ${p.alias}.`); setQ("");
    } catch (e: any) { setErr(e?.message ?? "We couldn't send the invitation."); }
  }

  return (
    <div className="mt-3 surface p-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Field label="Find a member">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by username" />
        </Field>
        <Field label="As">
          <Select value={role} onChange={(e) => setRole(e.target.value as CoproRole)}>
            {(["contributor", "observer", "facilitator"] as CoproRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </Select>
        </Field>
      </div>
      {results.length > 0 && (
        <ul className="divide-y divide-line border border-line rounded-md">
          {results.map((p: any) => (
            <li key={p.id} className="px-3 py-2 flex items-center justify-between gap-3">
              <span className="flex items-center gap-2"><Avatar name={p.alias} src={p.src} size={28} /> {p.alias}</span>
              <Button size="sm" variant="outline" disabled={invite.isPending} onClick={() => send(p)}>Invite</Button>
            </li>
          ))}
        </ul>
      )}
      {msg && <p className="text-sm text-forest">{msg}</p>}
      {err && <p className="text-sm text-crisis">{err}</p>}
    </div>
  );
}
