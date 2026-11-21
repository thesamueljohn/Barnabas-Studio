import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { BulkJobPage } from "@/components/bulk/bulk-job-page";

export default function BulkJobRoute({ params }: PageProps<"/bulk/[id]">) {
  return (
    <main className="flex-1">
      <Suspense fallback={<Skeleton className="mx-auto mt-10 h-48 w-full max-w-5xl" />}>{params.then(({ id }) => <BulkJobPage id={id} />)}</Suspense>
    </main>
  );
}
