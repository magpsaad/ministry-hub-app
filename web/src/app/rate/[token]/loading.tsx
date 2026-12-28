import { Skeleton, HeaderSkeleton, CardSkeleton } from "@/components/Skeleton";
import { LoadingSpinner } from "@/components/LoadingSpinner";

/** Shown the moment the feedback code is scanned. */
export default function FeedbackLoading() {
  return (
    <div className="min-h-full bg-[#f5f5f5]">
      <HeaderSkeleton />
      <main className="max-w-md mx-auto px-4 py-6">
        <CardSkeleton>
          <Skeleton className="h-10 w-full mb-3" />
          <Skeleton className="h-24 w-full" />
        </CardSkeleton>
      </main>
      <LoadingSpinner />
    </div>
  );
}
