import { supabase } from "./supabase";
import { fetchAllRows, fetchByIds } from "./supabase-fetch";
import { scorePropertyMatch } from "./matching";
import { latestPriceByProperty, loadCurrencyConverter, type CurrencyConverter, type PublicPrice } from "./currency-convert";
import type { Database, PersonPreference } from "../types/database";

type PropRow = Database["public"]["Tables"]["Property"]["Row"];

export type RankedProperty = {
  property_id: string;
  title: string;
  score: number;
  explain: ReturnType<typeof scorePropertyMatch>;
};

/** Datos comunes a todas las personas: se cargan una sola vez por cálculo. */
export type RankingBase = {
  properties: PropRow[];
  prices: Map<string, PublicPrice>;
  convert: CurrencyConverter;
};

export async function loadRankingBase(organizationId: string): Promise<{ base: RankingBase | null; error?: string }> {
  const [{ data: properties, error }, convert] = await Promise.all([
    fetchAllRows<PropRow>((from, to) =>
      supabase.from("Property").select("*").eq("organization_id", organizationId).order("id").range(from, to),
    ),
    loadCurrencyConverter(),
  ]);
  if (error) return { base: null, error: error.message };
  const { data: priceRows, error: priceError } = await fetchByIds<{ property_id: string; amount: string; currency: string }>(
    properties.map((p) => p.id),
    (chunk, from, to) =>
      supabase
        .from("PropertyPrice")
        .select("property_id, amount, currency, effective_at")
        .in("property_id", chunk)
        .eq("kind", "LISTING_PUBLIC")
        .order("effective_at", { ascending: false })
        .order("id")
        .range(from, to),
  );
  if (priceError) return { base: null, error: priceError.message };
  return { base: { properties, prices: latestPriceByProperty(priceRows), convert } };
}

export function rankPropertiesForPreference(base: RankingBase, pref: PersonPreference | null): RankedProperty[] {
  return base.properties
    .map((prop) => {
      const explain = scorePropertyMatch(prop, pref, base.prices.get(prop.id) ?? null, base.convert);
      return { property_id: prop.id, title: prop.title, score: explain.score, explain };
    })
    .sort((a, b) => b.score - a.score);
}

/** Calcula score persona–propiedad para todas las propiedades de la organización. */
export async function rankPropertiesForPerson(
  organizationId: string,
  personId: string,
): Promise<{ ranked: RankedProperty[]; error?: string }> {
  const [{ data: pref, error: pe }, { base, error }] = await Promise.all([
    supabase.from("PersonPreference").select("*").eq("person_id", personId).maybeSingle(),
    loadRankingBase(organizationId),
  ]);
  if (pe) return { ranked: [], error: pe.message };
  if (!base) return { ranked: [], error };
  return { ranked: rankPropertiesForPreference(base, pref as PersonPreference | null) };
}
