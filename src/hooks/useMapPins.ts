import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { fetchAllRows, fetchByIds } from "../lib/supabase-fetch";
import { PROPERTY_KIND_LABEL } from "../lib/property-options";
import type { MapPin } from "../components/map/PropertyMap";
import type { Database } from "../types/database";

type Property = Pick<
  Database["public"]["Tables"]["Property"]["Row"],
  "id" | "title" | "city_zone" | "lat" | "lng" | "kind"
>;
type PriceRow = Database["public"]["Tables"]["PropertyPrice"]["Row"];

export function useMapPins() {
  const [pins, setPins] = useState<MapPin[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      const { data: list } = await fetchAllRows<Property>((from, to) =>
        supabase
          .from("Property")
          .select("id, title, city_zone, lat, lng, kind")
          .not("lat", "is", null)
          .not("lng", "is", null)
          .order("id")
          .range(from, to),
      );
      if (cancelled) return;
      const ids = list.map((p) => p.id);
      const latest = new Map<string, PriceRow>();
      if (ids.length) {
        const { data: prs } = await fetchByIds<PriceRow>(ids, (chunk, from, to) =>
          supabase
            .from("PropertyPrice")
            .select("property_id, amount, currency, kind, effective_at")
            .in("property_id", chunk)
            .eq("kind", "LISTING_PUBLIC")
            .order("effective_at", { ascending: false })
            .order("id")
            .range(from, to),
        );
        if (cancelled) return;
        for (const row of prs) if (!latest.has(row.property_id)) latest.set(row.property_id, row);
      }

      const next: MapPin[] = list.map((p) => {
        const pr = latest.get(p.id);
        return {
          id: p.id,
          title: p.title,
          city_zone: p.city_zone,
          lat: p.lat!,
          lng: p.lng!,
          priceLabel: pr ? `${pr.currency} ${Number(pr.amount).toLocaleString("es-AR")}` : "—",
          kindLabel: PROPERTY_KIND_LABEL[p.kind],
        };
      });
      setPins(next);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return { pins, loading };
}
