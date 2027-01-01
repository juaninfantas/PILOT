import { supabase } from "./supabase";
import type { Database } from "../types/database";

type Opp = Database["public"]["Tables"]["Opportunity"]["Row"];
export type FunnelPosition = Pick<Opp, "funnel_id" | "stage_id" | "status">;

/** Registra un cambio de funnel/etapa/estado. No interrumpe el flujo si falla: sólo lo informa en consola. */
export async function recordFunnelMove(params: {
  opportunityId: string;
  userId: string | undefined;
  prev: FunnelPosition;
  next: FunnelPosition;
  reason?: string | null;
}): Promise<void> {
  const { opportunityId, userId, prev, next, reason = null } = params;
  if (!userId) return;
  if (
    (prev.funnel_id ?? null) === (next.funnel_id ?? null) &&
    (prev.stage_id ?? null) === (next.stage_id ?? null) &&
    prev.status === next.status
  )
    return;
  const { error } = await supabase.from("OpportunityFunnelHistory").insert({
    opportunity_id: opportunityId,
    from_funnel_id: prev.funnel_id,
    to_funnel_id: next.funnel_id,
    from_stage_id: prev.stage_id,
    to_stage_id: next.stage_id,
    from_status: prev.status,
    to_status: next.status,
    reason,
    changed_by_id: userId,
  });
  if (error) console.error("OpportunityFunnelHistory", error);
}
