import { supabase } from "./supabase";
import { fetchByIds } from "./supabase-fetch";
import { scorePropertyMatch } from "./matching";
import { latestPriceByProperty, loadCurrencyConverter } from "./currency-convert";
import type { Database, PersonPreference } from "../types/database";

type PropRow = Database["public"]["Tables"]["Property"]["Row"];

/** Recalcula match_score / explain para todas las propiedades vinculadas a oportunidades de una persona (consultas agrupadas). */
export async function recomputeMatchingForPerson(personId: string): Promise<{ error?: string }> {
  const { data: pref, error: pe } = await supabase
    .from("PersonPreference")
    .select("*")
    .eq("person_id", personId)
    .maybeSingle();
  if (pe) return { error: pe.message };

  const { data: opps, error: oe } = await supabase.from("Opportunity").select("id").eq("person_id", personId);
  if (oe) return { error: oe.message };
  const oppIds = (opps ?? []).map((o) => o.id);
  if (!oppIds.length) return {};

  const { data: linkRows, error: le } = await fetchByIds<{ opportunity_id: string; property_id: string }>(
    oppIds,
    (chunk, from, to) =>
      supabase
        .from("OpportunityProperty")
        .select("opportunity_id, property_id")
        .in("opportunity_id", chunk)
        .order("opportunity_id")
        .order("property_id")
        .range(from, to),
  );
  if (le) return { error: le.message };

  if (!linkRows.length) return {};

  const propIds = linkRows.map((l) => l.property_id);
  const [{ data: props, error: propsE }, { data: priceRows, error: priceE }, convert] = await Promise.all([
    fetchByIds<PropRow>(propIds, (chunk, from, to) =>
      supabase.from("Property").select("*").in("id", chunk).order("id").range(from, to),
    ),
    fetchByIds<{ property_id: string; amount: string; currency: string }>(propIds, (chunk, from, to) =>
      supabase
        .from("PropertyPrice")
        .select("property_id, amount, currency, effective_at")
        .in("property_id", chunk)
        .eq("kind", "LISTING_PUBLIC")
        .order("effective_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    loadCurrencyConverter(),
  ]);
  if (propsE) return { error: propsE.message };
  if (priceE) return { error: priceE.message };

  const propById = new Map(props.map((p) => [p.id, p]));
  const prices = latestPriceByProperty(priceRows);

  const updates: { oppId: string; propId: string; score: number; explainJson: string }[] = [];
  for (const link of linkRows) {
    const prop = propById.get(link.property_id);
    if (!prop) continue;
    const explain = scorePropertyMatch(prop, pref as PersonPreference | null, prices.get(prop.id) ?? null, convert);
    updates.push({
      oppId: link.opportunity_id,
      propId: link.property_id,
      score: explain.score,
      explainJson: JSON.stringify(explain.parts),
    });
  }

  const chunkSize = 12;
  for (let i = 0; i < updates.length; i += chunkSize) {
    const chunk = updates.slice(i, i + chunkSize);
    const results = await Promise.all(
      chunk.map(({ oppId, propId, score, explainJson }) =>
        supabase
          .from("OpportunityProperty")
          .update({ match_score: score, match_explain_json: explainJson })
          .eq("opportunity_id", oppId)
          .eq("property_id", propId),
      ),
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) return { error: failed.error.message };
  }

  return {};
}
