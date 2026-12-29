import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/server";
import { createQueryClient } from "@/lib/queryClient";
import {
  fetchHiddenAchievementsAdmin,
  hiddenAchievementsAdminQueryKey,
} from "@/lib/queries/achievements";
import HiddenAchievementsView from "./HiddenAchievementsView";

/**
 * Server component. The admin gate runs at /admin/layout.tsx so by the time
 * this renders we are confirmed admin. Prefetch the hidden catalog so the
 * reference page paints with the live list.
 */
export default async function AdminHiddenAchievementsPage() {
  const supabase = await createClient();

  const queryClient = createQueryClient();
  await queryClient.prefetchQuery({
    queryKey: hiddenAchievementsAdminQueryKey,
    queryFn: () => fetchHiddenAchievementsAdmin(supabase),
  });

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <HiddenAchievementsView />
    </HydrationBoundary>
  );
}
