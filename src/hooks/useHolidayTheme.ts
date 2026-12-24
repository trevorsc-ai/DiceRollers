"use client";

import { useQuery } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { appFlagQueryKey, fetchAppFlag } from "@/lib/queries/stats";

/** True when an admin has turned on the Ugly Sweater Party theme. */
export function useHolidayTheme(): boolean {
  const supabase = createClient();
  const { data } = useQuery({
    queryKey: appFlagQueryKey("holiday_theme"),
    queryFn: () => fetchAppFlag(supabase, "holiday_theme"),
    staleTime: 60_000,
  });
  return data === true;
}
