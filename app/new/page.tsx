import { Suspense } from "react";
import NewSubmission from "@/components/NewSubmission";

// The key makes a resubmission start from a fresh form, even when you arrive from the result screen.
export default async function Page({ searchParams }: { searchParams: Promise<{ resubmit?: string }> }) {
  const { resubmit } = await searchParams;
  return (
    <Suspense>
      <NewSubmission key={resubmit ?? "new"} />
    </Suspense>
  );
}
