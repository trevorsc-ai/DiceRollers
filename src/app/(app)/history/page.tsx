import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import { redirect } from "next/navigation";
import { createClient, getUserId } from "@/lib/supabase/server";
import { createQueryClient } from "@/lib/queryClient";
import {
  DEFAULT_HISTORY_FILTERS,
  fetchHistoryPage,
  historyQueryKey,
  historyTotalQueryKey,
} from "@/lib/queries/rolls";
import HistoryView from "./HistoryView";

/**
 * Server component. Prefetches the unfiltered first page + total count so
 * the initial paint is fully populated. If the user lands with filters
 * already applied (future feature) the client refetches with the new key —
 * that's expected.
 */
export default async function HistoryPage() {
  const supabase = await createClient();
  const userId = await getUserId();
  if (!userId) redirect("/login");

  const queryClient = createQueryClient();
  await Promise.all([
    queryClient.prefetchQuery({
      queryKey: historyTotalQueryKey(userId),
      queryFn: async () => {
        const { count } = await supabase
          .from("rolls")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId);
        return count ?? 0;
      },
    }),
    queryClient.prefetchInfiniteQuery({
      queryKey: historyQueryKey(userId, DEFAULT_HISTORY_FILTERS),
      initialPageParam: null as string | null,
      queryFn: ({ pageParam }) =>
        fetchHistoryPage(supabase, userId, DEFAULT_HISTORY_FILTERS, pageParam),
    }),
  ]);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <HistoryView userId={userId} />
    </HydrationBoundary>
  );
}
