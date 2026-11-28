// Shared bits for onboarding steps (page.tsx can only export the page itself).

export function StepHeader({ kicker, title, body }: { kicker: string; title: string; body?: string }) {
  return (
    <div className="mb-6">
      <p className="eyebrow">{kicker}</p>
      <h1 className="font-display text-3xl sm:text-4xl mt-2 leading-tight">{title}</h1>
      {body && <p className="text-ink2 mt-2 max-w-prose">{body}</p>}
    </div>
  );
}

/** A large tappable choice card (radio-style). */
export function ChoiceCard({
  selected, onSelect, title, body,
}: { selected: boolean; onSelect: () => void; title: string; body?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`w-full text-left rounded-lg border px-4 py-3.5 transition ${
        selected ? "border-terracotta bg-bone ring-1 ring-terracotta" : "border-line bg-parchment hover:border-ink3"
      }`}
    >
      <span className="block font-medium text-ink">{title}</span>
      {body && <span className="block text-sm text-ink2 mt-0.5">{body}</span>}
    </button>
  );
}
