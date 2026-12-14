import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/lib/auth";
import { money, supabase, timeLabel, type Booking } from "@/lib/supabase";

export default function MyBookings() {
  const { session } = useAuth();
  const [rows, setRows] = useState<Booking[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = () => supabase.from("bookings").select("*, services(name,duration_min), staff(display_name), businesses(name)")
    .eq("customer_id", session!.user.id).order("starts_at").then(({ data }) => setRows((data as Booking[]) ?? []));
  useEffect(() => { if (session) load(); }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  async function cancel(id: string) {
    const { error } = await supabase.rpc("cancel_booking", { p_booking: id });
    setError(error ? error.message : null);
    load();
  }
  return (
    <Card>
      <CardHeader><CardTitle>My bookings</CardTitle></CardHeader>
      <CardContent className="divide-y">
        {error && <p role="alert" className="pb-3 text-sm text-red-600">{error}</p>}
        {rows.length === 0 && <p className="text-sm text-neutral-500">No bookings yet.</p>}
        {rows.map((b) => (
          <div key={b.id} className="flex items-center justify-between py-3">
            <div>
              <div className="font-medium">{b.services?.name} with {b.staff?.display_name}</div>
              <div className="text-sm text-neutral-500">{b.businesses?.name} · {timeLabel(b.starts_at)} · {money(b.price_cents, b.currency)}</div>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={b.status === "confirmed" ? "default" : "secondary"}>{b.status.replace("_", " ")}</Badge>
              {["pending_payment", "confirmed"].includes(b.status) && <Button variant="outline" size="sm" onClick={() => cancel(b.id)}>Cancel</Button>}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
