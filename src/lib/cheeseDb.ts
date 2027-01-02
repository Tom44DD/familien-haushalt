import type { SupabaseClient } from "@supabase/supabase-js";
import type { LinkedMemberSession } from "@/lib/householdDb";
import type {
  CheeseEntry,
  CheeseInput,
  CheeseRating,
  MilkType,
} from "@/types/cheese";

interface CheeseRow {
  id: string;
  name: string;
  milk_type: string;
  cheese_type: string | null;
  origin: string | null;
  rating: string;
  would_repeat: boolean;
  notes: string | null;
  tasted_at: string;
  created_by_id: string;
  updated_at: string;
}

function normalizeMilkType(raw: string): MilkType {
  if (raw === "goat" || raw === "sheep" || raw === "mixed") return raw;
  return "cow";
}

function normalizeRating(raw: string): CheeseRating {
  if (raw === "good" || raw === "bad") return raw;
  return "ok";
}

function mapRow(row: CheeseRow): CheeseEntry {
  return {
    id: row.id,
    name: row.name,
    milkType: normalizeMilkType(row.milk_type),
    cheeseType: row.cheese_type,
    origin: row.origin,
    rating: normalizeRating(row.rating),
    wouldRepeat: Boolean(row.would_repeat),
    notes: row.notes,
    tastedAt: row.tasted_at,
    createdById: row.created_by_id,
    updatedAt: row.updated_at,
  };
}

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function fetchCheeseEntries(
  supabase: SupabaseClient
): Promise<CheeseEntry[]> {
  const { data, error } = await supabase
    .from("cheese_entries")
    .select("*")
    .order("tasted_at", { ascending: false })
    .order("updated_at", { ascending: false });

  if (error) throw error;
  return ((data ?? []) as CheeseRow[]).map(mapRow);
}

export async function upsertCheeseEntry(
  supabase: SupabaseClient,
  session: LinkedMemberSession,
  input: CheeseInput
): Promise<CheeseEntry> {
  const now = new Date().toISOString();
  const id = input.id ?? makeId("cheese");

  const payload = {
    id,
    name: input.name.trim(),
    milk_type: input.milkType,
    cheese_type: input.cheeseType?.trim() || null,
    origin: input.origin?.trim() || null,
    rating: input.rating,
    would_repeat: Boolean(input.wouldRepeat),
    notes: input.notes?.trim() || null,
    tasted_at: input.tastedAt || todayIsoDate(),
    created_by_id: session.memberId,
    updated_at: now,
  };

  const { data, error } = await supabase
    .from("cheese_entries")
    .upsert(payload, { onConflict: "id" })
    .select("*")
    .single();

  if (error) throw error;
  return mapRow(data as CheeseRow);
}

export async function deleteCheeseEntry(
  supabase: SupabaseClient,
  id: string
): Promise<void> {
  const { error } = await supabase
    .from("cheese_entries")
    .delete()
    .eq("id", id);

  if (error) throw error;
}

export async function addCheeseToShoppingList(
  supabase: SupabaseClient,
  session: LinkedMemberSession,
  cheese: CheeseEntry
): Promise<"added" | "incremented"> {
  const now = new Date().toISOString();
  const normalizedName = cheese.name.trim().toLowerCase();

  const { data: existingRows, error: fetchErr } = await supabase
    .from("shopping_items")
    .select("id, name, unit, quantity, checked")
    .eq("checked", false)
    .ilike("name", cheese.name.trim());

  if (fetchErr) throw fetchErr;

  const match = (existingRows ?? []).find(
    (r) =>
      String(r.name ?? "").trim().toLowerCase() === normalizedName &&
      String(r.unit ?? "").trim().toLowerCase() === "packung"
  );

  if (match) {
    const nextQty = Number((Number(match.quantity || 1) + 1).toFixed(2));
    const { error: updErr } = await supabase
      .from("shopping_items")
      .update({ quantity: nextQty, updated_at: now })
      .eq("id", match.id);
    if (updErr) throw updErr;
    return "incremented";
  }

  const { data: stores, error: storeErr } = await supabase
    .from("shopping_stores")
    .select("id, is_default")
    .order("is_default", { ascending: false })
    .limit(1);

  if (storeErr) throw storeErr;
  const defaultStoreId = stores?.[0]?.id ?? null;

  const noteParts = [
    "Käse-Log",
    cheese.cheeseType,
    cheese.origin,
  ].filter(Boolean);

  const { error: insErr } = await supabase.from("shopping_items").insert({
    id: makeId("shop"),
    store_id: defaultStoreId,
    pantry_item_id: null,
    meal_plan_id: null,
    name: cheese.name.trim(),
    quantity: 1,
    unit: "Packung",
    category: "dairy",
    checked: false,
    checked_by_id: null,
    added_by_id: session.memberId,
    added_by_role: session.role,
    needs_discussion: session.role === "child",
    note: noteParts.join(" · ") || null,
    sort_order: 0,
    updated_at: now,
  });

  if (insErr) throw insErr;
  return "added";
}