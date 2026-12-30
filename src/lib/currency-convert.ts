import { supabase } from "./supabase";
import { fetchAllRows } from "./supabase-fetch";
import { buildRatesByPair, pickUsdMultiplier, type ExchangeRateRow } from "./exchange-rate";

/** Devuelve null si falta la cotización necesaria. */
export type CurrencyConverter = (amount: number, from: string, to: string) => number | null;

export type PublicPrice = { amount: number; currency: string };

export function makeCurrencyConverter(rates: ExchangeRateRow[], atIso = new Date().toISOString()): CurrencyConverter {
  const byPair = buildRatesByPair(rates);
  return (amount, from, to) => {
    const f = from.trim().toUpperCase();
    const t = to.trim().toUpperCase();
    if (f === t) return amount;
    const fromUsd = pickUsdMultiplier(f, atIso, byPair);
    const toUsd = pickUsdMultiplier(t, atIso, byPair);
    return fromUsd != null && toUsd != null ? (amount * fromUsd) / toUsd : null;
  };
}

/** Cotizaciones de la inmobiliaria activa (el alcance lo resuelve RLS). */
export async function loadCurrencyConverter(): Promise<CurrencyConverter> {
  const { data, error } = await fetchAllRows<ExchangeRateRow>((from, to) =>
    supabase.from("ExchangeRate").select("*").order("effective_at").order("id").range(from, to),
  );
  if (error) console.error("ExchangeRate", error);
  return makeCurrencyConverter(data);
}

/** Precio público vigente: el de fecha más reciente. `rows` debe venir ordenado por `effective_at` descendente. */
export function latestPriceByProperty(
  rows: { property_id: string; amount: string | number; currency: string }[],
): Map<string, PublicPrice> {
  const m = new Map<string, PublicPrice>();
  for (const r of rows) {
    const amount = Number(r.amount);
    if (!m.has(r.property_id) && Number.isFinite(amount)) m.set(r.property_id, { amount, currency: r.currency });
  }
  return m;
}
