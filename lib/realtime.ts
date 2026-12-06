"use client";
// Live updates over Supabase Realtime, made dependable:
//   - every watcher gets its own channel (Supabase reuses channels by name,
//     and adding listeners to one that's already running throws);
//   - after the connection drops and comes back (phone asleep, wifi change)
//     we refetch, so anything sent in the meantime still shows;
//   - when the app comes back to the foreground or goes back online we refetch;
//   - while the live connection is down, a slow poll keeps things fresh.
// The database's row-level security still decides who receives what.

import * as React from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";

type Change = { eventType: "INSERT" | "UPDATE" | "DELETE"; new: any; old: any };

const FALLBACK_POLL_MS = 20_000;

export function useLiveTable(opts: {
  name: string;                          // a readable prefix for the channel
  table: string;
  filter?: string | null;                // e.g. `room_id=eq.<id>`; undefined = whole table (RLS limits it)
  enabled?: boolean;
  queryKeys: QueryKey[];                 // refetched on every change / reconnect
  onChange?: (c: Change) => void;        // optional: patch caches straight away
}) {
  const qc = useQueryClient();
  const instance = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const { name, table, filter, enabled = true } = opts;
  const keysRef = React.useRef(opts.queryKeys);
  const onChangeRef = React.useRef(opts.onChange);
  keysRef.current = opts.queryKeys;
  onChangeRef.current = opts.onChange;

  React.useEffect(() => {
    const supa = getSupabaseBrowser() as any;
    if (!supa || !enabled || filter === null) return;

    const refetch = () => keysRef.current.forEach((k) => qc.invalidateQueries({ queryKey: k }));
    let live = false;
    let wasLive = false;
    let cancelled = false;
    let ch: any = null;

    // Private tables only send changes to a signed-in connection. Make sure
    // the live connection carries the member's sign-in before subscribing,
    // otherwise it can quietly connect as a guest and receive nothing.
    (async () => {
      try {
        const { data } = await supa.auth.getSession();
        if (data?.session?.access_token) await supa.realtime.setAuth(data.session.access_token);
      } catch { /* subscribe anyway; the poll below still keeps things fresh */ }
      if (cancelled) return;
      ch = supa
        .channel(`${name}_${instance}`)
        .on("postgres_changes", { event: "*", schema: "public", table, ...(filter ? { filter } : {}) }, (payload: Change) => {
          onChangeRef.current?.(payload);
          refetch();
        })
        .subscribe((status: string) => {
          if (process.env.NODE_ENV !== "production") console.debug(`[live] ${name} ${table}: ${status}`);
          if (status === "SUBSCRIBED") {
            // Coming back after a drop: catch up on anything we missed
            if (wasLive) refetch();
            live = wasLive = true;
          } else {
            live = false;
          }
        });
    })();

    const onWake = () => { if (document.visibilityState === "visible") refetch(); };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("online", refetch);
    const poll = window.setInterval(() => {
      if (!live && document.visibilityState === "visible") refetch();
    }, FALLBACK_POLL_MS);

    return () => {
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("online", refetch);
      window.clearInterval(poll);
      cancelled = true;
      if (ch) supa.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, table, filter, enabled, instance]);
}
