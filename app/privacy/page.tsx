import Link from "next/link";
import { Logo } from "@/components/layout/Logo";
import { PRIVACY_VIDEO_MEETINGS } from "@/lib/privacy";

export const metadata = { title: "Privacy policy" };

// Public page (no sign-in needed). The wording lives in lib/privacy.ts and is
// team-written: never reword it here.
export default function PrivacyPage() {
  return (
    <main className="min-h-screen px-5 py-8 sm:py-12">
      <div className="max-w-2xl mx-auto">
        <Link href="/" aria-label="Cultural Therapy home"><Logo /></Link>
        <h1 className="font-display text-4xl sm:text-5xl mt-8 leading-tight">Privacy policy</h1>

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
      </div>
    </main>
  );
}
