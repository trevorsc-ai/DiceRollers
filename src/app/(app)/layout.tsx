import { redirect } from "next/navigation";
import { createClient, getUserId } from "@/lib/supabase/server";
import { HolidayLights } from "@/components/HolidayLights";
import BottomNav from "@/components/layout/BottomNav";
import { CurrentUserProvider } from "@/components/layout/CurrentUser";
import TwinsiesReconciler from "@/components/TwinsiesReconciler";
import GongMilestone from "@/components/GongMilestone";
import WrappedPopup from "@/components/WrappedPopup";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const userId = await getUserId();

  if (!userId) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("oath_accepted_at")
    .eq("id", userId)
    .single();

  if (!profile?.oath_accepted_at) redirect("/oath");

  return (
    <CurrentUserProvider userId={userId}>
      <div className="scanlines flex flex-col min-h-screen bg-background">
        <HolidayLights />
        <main className="flex-1 pb-safe overflow-y-auto">
          {children}
        </main>
        <BottomNav userId={userId} />
        <TwinsiesReconciler />
        <WrappedPopup userId={userId} />
        <GongMilestone userId={userId} />
      </div>
    </CurrentUserProvider>
  );
}
