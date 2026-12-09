import Link from "next/link";
import { Logo } from "@/components/layout/Logo";
import {
  PRIVACY_CHANGES,
  PRIVACY_LAST_UPDATED,
  PRIVACY_MAIN,
  PRIVACY_VIDEO_MEETINGS,
  type PolicySection,
} from "@/lib/privacy";

export const metadata = { title: "Privacy policy" };

function slug(heading: string) {
  return heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function MainSection({ s }: { s: PolicySection }) {
  return (
    <section id={slug(s.heading)} className="mt-10 scroll-mt-8">
      <h2 className="font-display text-2xl sm:text-3xl leading-tight">{s.heading}</h2>
      {s.body.map((para, j) => (
        <p key={j} className="mt-3 text-ink2 leading-relaxed [overflow-wrap:anywhere]">{para}</p>
      ))}
    </section>
  );
}

// Public page (no sign-in needed). The wording lives in lib/privacy.ts and is
// team-written: never reword it here.
export default function PrivacyPage() {
  return (
    <main className="min-h-screen px-5 py-8 sm:py-12">
      <div className="max-w-2xl mx-auto">
        <Link href="/" aria-label="Cultural Therapy home"><Logo /></Link>
        <h1 className="font-display text-4xl sm:text-5xl mt-8 leading-tight">Privacy policy</h1>
        <p className="mt-3 text-sm text-ink3">Last updated {PRIVACY_LAST_UPDATED}</p>

        <nav aria-label="On this page" className="mt-8 surface p-4">
          <p className="eyebrow">On this page</p>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2 text-sm">
            {[...PRIVACY_MAIN.map((s) => s.heading), PRIVACY_VIDEO_MEETINGS.title, PRIVACY_CHANGES.heading].map((h) => (
              <li key={h}>
                <a href={`#${h === PRIVACY_VIDEO_MEETINGS.title ? "video-meetings" : slug(h)}`} className="text-terracotta hover:underline">{h}</a>
              </li>
            ))}
          </ul>
        </nav>

        {PRIVACY_MAIN.map((s) => <MainSection key={s.heading} s={s} />)}

        <section id="video-meetings" className="mt-10 scroll-mt-8">
          <h2 className="font-display text-2xl sm:text-3xl leading-tight">{PRIVACY_VIDEO_MEETINGS.title}</h2>
          {PRIVACY_VIDEO_MEETINGS.sections.map((s, i) => (
            <div key={i} className="mt-5">
              {s.heading && <h3 className="font-semibold text-lg">{s.heading}</h3>}
              {s.body.map((para, j) => (
                <p key={j} className="mt-2 text-ink2 leading-relaxed">{para}</p>
              ))}
            </div>
          ))}
        </section>

        <MainSection s={PRIVACY_CHANGES} />
      </div>
    </main>
  );
}
