import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/lib/supabase";

type Business = { id: string; name: string; slug: string; kind: string; timezone: string };

export default function Catalogue() {
  const [items, setItems] = useState<Business[]>([]);
  useEffect(() => { supabase.from("businesses").select("id,name,slug,kind,timezone").order("name").then(({ data }) => setItems(data ?? [])); }, []);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {items.map((b) => (
        <Link key={b.id} to={`/b/${b.slug}`}>
          <Card className="transition hover:border-neutral-400">
            <CardHeader>
              <CardTitle className="flex items-center justify-between">{b.name}<Badge variant="secondary">{b.kind}</Badge></CardTitle>
              <CardDescription>Times shown in {b.timezone}</CardDescription>
            </CardHeader>
          </Card>
        </Link>
      ))}
    </div>
  );
}
