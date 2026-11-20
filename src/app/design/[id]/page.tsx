import { Suspense } from "react";
import { EditorEntry, EditorSkeleton } from "@/components/editor/editor-entry";

export default function DesignPage({ params }: PageProps<"/design/[id]">) {
  return (
    <Suspense fallback={<EditorSkeleton />}>
      {params.then(({ id }) => (
        <EditorEntry id={id} />
      ))}
    </Suspense>
  );
}
