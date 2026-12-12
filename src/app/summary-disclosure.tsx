import type { ReactNode } from "react";

export function SummaryDisclosure({
  label,
  defaultOpen = false,
  children
}: {
  label: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return <details className="summaryDisclosure" open={defaultOpen || undefined}><summary>{label}</summary>{children}</details>;
}
