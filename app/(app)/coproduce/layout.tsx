import { CoproCoCGate } from "@/components/copro/CoproCoCGate";

// Every co-production screen (spaces, a space, meetings) sits behind the
// co-production code of conduct.
export default function CoproduceLayout({ children }: { children: React.ReactNode }) {
  return <CoproCoCGate>{children}</CoproCoCGate>;
}
