"use client";
import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Ankh } from "@/components/motifs/Motifs";
import { useCrisisResources } from "@/lib/hooks/useCrisisResources";
import { useMyNetworks } from "@/lib/networks";
import { ResourceList, CRISIS_COUNTRIES as COUNTRIES } from "./ResourceList";
import { useCrisisPanel } from "@/lib/stores/crisis";

export function CrisisBanner() {
  const { open, setOpen } = useCrisisPanel();
  const [country, setCountry] = React.useState("GB");
  const { data: list = [] } = useCrisisResources(country);
  const { data: networks = [] } = useMyNetworks();
  const isCarer = networks.includes("carers");
  const { data: carerLines = [] } = useCrisisResources(country, "carer_support");

  return (
    <>
      <div className="w-full bg-crisis text-bone">
        <div className="mx-auto max-w-shell flex items-center justify-between gap-3 px-4 py-2 text-sm">
          <span className="font-medium">
            If you are in crisis or unsafe right now
          </span>
          <span className="hidden sm:inline opacity-80">
            — you don't have to use the app to get help.
          </span>
          <button
            onClick={() => setOpen(true)}
            className="ml-auto rounded-pill bg-bone text-crisis px-3 py-1 text-sm font-medium hover:bg-bone/90"
          >
            Get help now
          </button>
        </div>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="You are not alone."
        size="md"
        footer={
          <div className="flex items-center justify-between text-xs text-ink3">
            <span>You can keep this banner open while you call.</span>
            <button
              className="text-terracotta hover:underline"
              onClick={() => setOpen(false)}
            >
              Close
            </button>
          </div>
        }
      >
        <div className="flex items-start gap-3">
          <div className="text-terracotta">
            <Ankh size={36} />
          </div>
          <p className="text-ink2 text-sm leading-relaxed">
            Whatever you choose now, we'll be here when you come back. Pick a
            resource below — they're free, confidential, and answered by people
            trained to listen.
          </p>
        </div>

        <div className="mt-5">
          <label className="text-sm text-ink3">Country</label>
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="mt-1 w-full rounded-md border border-line bg-bone px-3 py-2 text-sm"
          >
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{c.label}</option>
            ))}
          </select>
        </div>

        <div className="mt-4">
          <ResourceList items={list} />
        </div>

        {isCarer && (
          <div className="mt-6">
            <h3 className="font-display text-xl">If the person you care for is in crisis</h3>
            <p className="mt-1 text-sm text-ink2">
              The lines above can help them too, and you can call them on their behalf.
              If they're in immediate danger, call your local emergency number.
            </p>
            <h3 className="mt-5 font-display text-xl">Support for you as a carer</h3>
            <div className="mt-2">
              <ResourceList items={carerLines} empty="We don't have carer support lines for this country yet." />
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
