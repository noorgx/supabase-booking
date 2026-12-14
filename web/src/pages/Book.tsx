import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth";
import { money, supabase, timeLabel } from "@/lib/supabase";

type Service = { id: string; name: string; duration_min: number; price_cents: number; currency: string };
type Staff = { id: string; display_name: string; staff_services: { service_id: string }[] };

const nextWeekday = () => { const d = new Date(); do d.setDate(d.getDate() + 1); while ([0, 6].includes(d.getDay())); return d.toISOString().slice(0, 10); };

export default function Book() {
  const { slug } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [biz, setBiz] = useState<{ id: string; name: string; timezone: string } | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [staffId, setStaffId] = useState("");
  const [day, setDay] = useState(nextWeekday());
  const [slots, setSlots] = useState<string[]>([]);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    supabase.from("businesses").select("id,name,timezone").eq("slug", slug!).single().then(async ({ data }) => {
      setBiz(data);
      if (!data) return;
      const [s, st] = await Promise.all([
        supabase.from("services").select("id,name,duration_min,price_cents,currency").eq("business_id", data.id).order("name"),
        supabase.from("staff").select("id,display_name,staff_services(service_id)").eq("business_id", data.id).eq("active", true),
      ]);
      setServices(s.data ?? []); setStaff((st.data as Staff[]) ?? []);
    });
  }, [slug]);

  const offering = useMemo(() => staff.filter((p) => p.staff_services.some((x) => x.service_id === serviceId)), [staff, serviceId]);
  const service = services.find((s) => s.id === serviceId);

  async function loadSlots() {
    if (!serviceId || !staffId) return setSlots([]);
    const { data } = await supabase.rpc("available_slots", { p_service: serviceId, p_staff: staffId, p_day: day });
    setSlots((data ?? []).map((r: { starts_at: string }) => r.starts_at));
  }
  useEffect(() => { loadSlots(); }, [serviceId, staffId, day]); // eslint-disable-line react-hooks/exhaustive-deps

  async function book(startsAt: string) {
    if (!session) return navigate(`/login?next=/b/${slug}`);
    setMessage(null);
    const { data, error } = await supabase.from("bookings").insert({
      business_id: biz!.id, service_id: serviceId, staff_id: staffId, customer_id: session.user.id,
      starts_at: startsAt, price_cents: 0, currency: service!.currency,   // price is set by the database, not here
    }).select("id,status").single();
    if (error?.code === "23P01") { setMessage({ kind: "error", text: "Someone just took that time. Pick another." }); return loadSlots(); }
    if (error) return setMessage({ kind: "error", text: error.message });
    if (data.status === "confirmed") { setMessage({ kind: "ok", text: "Booked. See you then." }); return loadSlots(); }
    const { data: checkout, error: fnError } = await supabase.functions.invoke("create-checkout", { body: { booking_id: data.id } });
    if (fnError) return setMessage({ kind: "error", text: "Payment could not start; your hold expires in 15 minutes." });
    setMessage({ kind: "ok", text: "Held for 15 minutes. Redirecting to payment." });
    if (checkout?.url) window.location.assign(checkout.url);
  }

  if (!biz) return null;
  return (
    <Card>
      <CardHeader><CardTitle>{biz.name}</CardTitle></CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2"><Label htmlFor="service">Service</Label>
            <select id="service" className="h-9 w-full rounded-md border px-2 text-sm" value={serviceId} onChange={(e) => { setServiceId(e.target.value); setStaffId(""); }}>
              <option value="">Choose</option>
              {services.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.duration_min} min · {s.price_cents ? money(s.price_cents, s.currency) : "free"}</option>)}
            </select></div>
          <div className="space-y-2"><Label htmlFor="staff">With</Label>
            <select id="staff" className="h-9 w-full rounded-md border px-2 text-sm" value={staffId} onChange={(e) => setStaffId(e.target.value)} disabled={!serviceId}>
              <option value="">Choose</option>
              {offering.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
            </select></div>
          <div className="space-y-2"><Label htmlFor="day">Day</Label>
            <Input id="day" type="date" value={day} onChange={(e) => setDay(e.target.value)} /></div>
        </div>
        {message && <p role="status" className={message.kind === "ok" ? "text-sm text-green-700" : "text-sm text-red-600"}>{message.text}</p>}
        {serviceId && staffId && (
          <div>
            <p className="mb-2 text-sm text-neutral-500">{slots.length} free times ({biz.timezone})</p>
            <div className="flex flex-wrap gap-2" data-testid="slots">
              {slots.map((s) => <Button key={s} variant="outline" size="sm" onClick={() => book(s)}>{timeLabel(s, biz.timezone).split(", ").pop()}</Button>)}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
