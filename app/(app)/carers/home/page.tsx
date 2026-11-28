"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ubuntu } from "@/components/motifs/Motifs";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { useSession } from "@/lib/hooks/useSession";
import { useAppFlag } from "@/lib/hooks/useAppFlag";
import { useCrisisResources } from "@/lib/hooks/useCrisisResources";
import { useActiveNetwork } from "@/lib/networks";
import { ResourceList, CRISIS_COUNTRIES } from "@/components/layout/ResourceList";

const LINKS = [
  { href: "/discussions", title: "Talk with carers",          body: "Rooms for new carers, services and hospital, looking after yourself, and life after caring." },
  { href: "/network",     title: "Find carers who understand", body: "Carers who share your roots and what you're navigating." },
  { href: "/tribes",      title: "Start or join a Tribe",      body: "A small, private circle of carers. Your Village is where you talk." },
];

export default function CarersHomePage() {
  const router = useRouter();
  const { profile, loading } = useSession();
  const { networks, setNetwork, loading: networksLoading } = useActiveNetwork();
  const { data: carersOpen = false } = useAppFlag("carers_network_enabled");
  const inCarers = networks.includes("carers");

  // Same onboarding gate as /home
  React.useEffect(() => {
    if (loading) return;
    if (profile && !(profile as any).onboarding_completed_at) router.replace("/onboarding");
  }, [loading, profile, router]);

  // Arriving here means looking at the carers network
  React.useEffect(() => {
    if (inCarers) setNetwork("carers");
  }, [inCarers, setNetwork]);

  // Support lines for the member's country, when it's one we cover
  const countryCode =
    CRISIS_COUNTRIES.find((c) => c.label === (profile as any)?.country || c.code === (profile as any)?.country)?.code ?? "GB";
  const { data: carerLines = [] } = useCrisisResources(countryCode, "carer_support");

  if (loading || networksLoading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-6 w-6 rounded-full border-2 border-terracotta border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!inCarers) {
    return (
      <div className="max-w-prose">
        <div className="text-terracotta mb-3"><Ubuntu size={48} /></div>
        <p className="eyebrow">Carers Network · B.L.E.S.S</p>
        <h1 className="font-display text-4xl mt-2 leading-tight">Are you caring for someone?</h1>
        <p className="text-ink2 mt-3">
          The carers network is for unpaid family and community carers aged 18 and over,
          including former and bereaved carers. What you share there stays separate from
          the lived experience network.
        </p>
        {carersOpen ? (
          <Link href="/carers/join" className="inline-block mt-6">
            <Button>Join the carers network <Icon name="arrow" size={14} /></Button>
          </Link>
        ) : (
          <p className="mt-6 text-sm text-ink3">The carers network isn't open yet. We'll let members know when it is.</p>
        )}
      </div>
    );
  }

  const alias = profile?.alias ?? "carer";
  return (
    <div>
      <section>
        <p className="eyebrow flex items-center gap-2">
          Carers Network · B.L.E.S.S
          <span className="text-terracotta"><Ubuntu size={14} /></span>
        </p>
        <h1 className="font-display text-4xl sm:text-5xl mt-2 leading-tight max-w-[22ch]">
          Welcome, {alias.split(" ")[0]}. You don't have to carry it alone.
        </h1>
        <p className="text-ink2 mt-2 max-w-prose">
          A place for people who care for someone with lived experience to learn from each other.
        </p>
      </section>

      <section className="mt-8 grid gap-3 sm:grid-cols-3">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="surface p-4 hover:border-ink3 transition block">
            <strong className="text-ink flex items-center justify-between gap-2">
              {l.title} <Icon name="arrow" size={14} />
            </strong>
            <span className="block text-sm text-ink2 mt-1">{l.body}</span>
          </Link>
        ))}
      </section>

      <section className="mt-10 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="font-display text-2xl">Support for you as a carer</h2>
          <p className="text-sm text-ink2 mt-1">Free advice and support lines for carers.</p>
          <div className="mt-3">
            <ResourceList items={carerLines} empty="We don't have carer support lines for your country yet." />
          </div>
        </div>
        <div className="surface p-5 self-start">
          <h2 className="font-display text-2xl">If the person you care for is in crisis</h2>
          <p className="text-sm text-ink2 mt-2">
            Use <strong>Get help now</strong> in the red banner at the top of any page for crisis lines
            you can call for them or with them. If they're in immediate danger, call your local
            emergency number.
          </p>
        </div>
      </section>
    </div>
  );
}
