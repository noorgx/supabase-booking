import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/lib/auth";
import { supabase, type Booking } from "@/lib/supabase";

const HOURS = Array.from({ length: 9 }, (_, i) => 9 + i);   // 09:00 to 17:00
const startOfWeek = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d; };

export default function StaffCalendar() {
  const { session } = useAuth();
  const [business, setBusiness] = useState<{ id: string; name: string } | null>(null);
  const [rows, setRows] = useState<Booking[]>([]);
  const [live, setLive] = useState(false);
  const [weekStart, setWeekStart] = useState(startOfWeek);
  const days = useMemo(() => Array.from({ length: 5 }, (_, i) => new Date(weekStart.getTime() + i * 864e5)), [weekStart]);

  useEffect(() => {
    if (!session) return;
    supabase.from("members").select("business_id, businesses(id,name)").eq("user_id", session.user.id).limit(1).single()
      .then(({ data }) => setBusiness((data?.businesses as unknown as { id: string; name: string }) ?? null));
  }, [session]);

  useEffect(() => {
    if (!business) return;
    const end = new Date(weekStart.getTime() + 7 * 864e5).toISOString();
    const load = () => supabase.from("bookings").select("*, services(name,duration_min), staff(display_name)")
      .eq("business_id", business.id).gte("starts_at", weekStart.toISOString()).lt("starts_at", end)
      .in("status", ["pending_payment", "confirmed", "completed"]).then(({ data }) => setRows((data as Booking[]) ?? []));
    load();
    // Live calendar: any insert or update on this business's bookings reloads the week (RLS filters the stream).
    const channel = supabase.channel(`bookings-${business.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "bookings", filter: `business_id=eq.${business.id}` }, load)
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    return () => { supabase.removeChannel(channel); };
  }, [business, weekStart]);

  if (!business) return <p className="text-sm text-neutral-500">Staff accounts only.</p>;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>{business.name}: week of {weekStart.toISOString().slice(0, 10)}</CardTitle>
        <div className="flex items-center gap-3 text-sm">
          <button className="underline" onClick={() => setWeekStart(new Date(weekStart.getTime() - 7 * 864e5))}>Previous</button>
          <button className="underline" onClick={() => setWeekStart(new Date(weekStart.getTime() + 7 * 864e5))}>Next</button>
          <Badge variant={live ? "default" : "secondary"} data-testid="live">{live ? "live" : "connecting"}</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-[4rem_repeat(5,1fr)] text-sm">
          <div />
          {days.map((d) => <div key={d.toISOString()} className="border-b pb-2 font-medium">{d.toUTCString().slice(0, 11)}</div>)}
          {HOURS.map((h) => (
            <div key={h} className="contents">
              <div className="border-t py-3 text-neutral-500">{String(h).padStart(2, "0")}:00</div>
              {days.map((d) => {
                const here = rows.filter((b) => { const s = new Date(b.starts_at); return s.getUTCDate() === d.getUTCDate() && s.getUTCHours() === h; });
                return (
                  <div key={d.toISOString() + h} className="space-y-1 border-t border-l p-1">
                    {here.map((b) => (
                      <div key={b.id} data-testid="booking" className={`rounded px-2 py-1 text-xs ${b.status === "confirmed" ? "bg-neutral-900 text-white" : "bg-amber-100"}`}>
                        {new Date(b.starts_at).toISOString().slice(11, 16)} {b.services?.name} · {b.staff?.display_name}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
