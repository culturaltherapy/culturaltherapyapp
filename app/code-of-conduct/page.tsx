import Link from "next/link";
import { Logo } from "@/components/layout/Logo";
import { codeOfConduct } from "@/lib/mock-data";
import { carerCodeOfConduct, carerFirstClause } from "@/lib/carers/content";

export const metadata = { title: "Code of conduct" };

type Clause = { id: string; title: string; body: string };

// Public page (no sign-in needed) showing the same clauses members accept in
// onboarding. The wording is team-written and signed off: it comes straight
// from lib/mock-data.ts and lib/carers/content.ts and must never be reworded
// here.
const LIVED_EXPERIENCE: Clause[] = codeOfConduct;
// Carers get the same code with the first clause swapped for the carer one,
// then the carer clauses (as in onboarding)
const CARERS: Clause[] = [carerFirstClause, ...codeOfConduct.filter((c) => c.id !== "coc1"), ...carerCodeOfConduct];

function Clauses({ list, prefix }: { list: Clause[]; prefix: string }) {
  return (
    <ol className="mt-4 space-y-6">
      {list.map((c, i) => (
        <li key={c.id} id={`${prefix}${c.id}`} className="scroll-mt-8">
          <h3 className="font-display text-xl leading-snug">{i + 1}. {c.title}</h3>
          <p className="mt-2 text-ink2 leading-relaxed [overflow-wrap:anywhere]">{c.body}</p>
        </li>
      ))}
    </ol>
  );
}

export default function CodeOfConductPage() {
  return (
    <main className="min-h-screen px-5 py-8 sm:py-12">
      <div className="max-w-2xl mx-auto">
        <Link href="/" aria-label="Cultural Therapy home"><Logo /></Link>
        <h1 className="font-display text-4xl sm:text-5xl mt-8 leading-tight">Code of conduct</h1>
        <p className="mt-3 text-ink2">
          Every member accepts this when they join. The carers network has its own version.
        </p>

        <nav aria-label="On this page" className="mt-8 surface p-4">
          <ul className="text-sm space-y-1">
            <li><a href="#lived-experience" className="text-terracotta hover:underline">Lived experience network</a></li>
            <li><a href="#carers" className="text-terracotta hover:underline">Carers network</a></li>
            <li><a href="#coc10" className="text-terracotta hover:underline">Legal and terms</a></li>
          </ul>
        </nav>

        <section id="lived-experience" className="mt-10 scroll-mt-8">
          <h2 className="font-display text-2xl sm:text-3xl leading-tight">Lived experience network</h2>
          <Clauses list={LIVED_EXPERIENCE} prefix="" />
        </section>

        <section id="carers" className="mt-14 scroll-mt-8">
          <h2 className="font-display text-2xl sm:text-3xl leading-tight">Carers network</h2>
          <Clauses list={CARERS} prefix="carers-" />
        </section>

        <p className="mt-14 text-sm text-ink3">
          See also our <Link href="/privacy" className="text-terracotta hover:underline">privacy policy</Link>.
        </p>
      </div>
    </main>
  );
}
