"use client";
// "Block" on someone's profile. Blocking works across both networks.

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useBlockUser } from "@/lib/hooks/useNetworkSettings";

export function BlockButton({ userId, alias }: { userId: string; alias: string }) {
  const router = useRouter();
  const block = useBlockUser();
  const [open, setOpen] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const first = alias.split(" ")[0];

  async function confirm() {
    setErr(null);
    try {
      await block.mutateAsync(userId);
      setOpen(false);
      router.push("/network");
    } catch (e: any) {
      setErr(e?.message ?? "We couldn't block them. Please try again.");
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 text-xs text-ink3 hover:text-crisis transition"
      >
        <Icon name="shield" size={12} aria-hidden /> <span>Block</span>
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Block ${first}?`}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setOpen(false)} disabled={block.isPending}>Cancel</Button>
            <Button variant="danger" size="sm" onClick={confirm} disabled={block.isPending}>
              {block.isPending ? "Blocking…" : "Yes, block"}
            </Button>
          </div>
        }
      >
        <ul className="space-y-1.5 text-[15px] leading-relaxed list-disc pl-5">
          <li>You won't see each other's profiles, in either network.</li>
          <li>You can't connect or message each other. Any pending request between you is withdrawn.</li>
          <li>{first} isn't told.</li>
        </ul>
        <p className="text-sm text-ink3 mt-3">
          You can unblock them any time in Settings. If they've broken the code of conduct, please report them too.
        </p>
        {err && <p className="text-sm text-crisis mt-3">{err}</p>}
      </Modal>
    </>
  );
}
