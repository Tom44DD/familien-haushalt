import type { SupabaseClient } from "@supabase/supabase-js";
import type { LinkedMemberSession } from "@/lib/householdDb";
import {
  DEFAULT_AISLE_ORDER,
  type CreateShoppingItemInput,
  type MealPlanEntry,
  type MealSlot,
  type MemberRole,
  type PantryItem,
  type Recipe,
  type RecipeIngredient,
  type ShoppingAisleKey,
  type ShoppingBundle,
  type ShoppingItem,
  type ShoppingStore,
  type UpdateShoppingItemInput,
  type UpsertPantryItemInput,
  type UpsertRecipeInput,
} from "@/types/shopping";

const VALID_AISLES = new Set<ShoppingAisleKey>(DEFAULT_AISLE_ORDER);

function normalizeAisle(value: unknown): ShoppingAisleKey {
  if (typeof value === "string" && VALID_AISLES.has(value as ShoppingAisleKey)) {
    return value as ShoppingAisleKey;
  }
  return "other";
}

function normalizeAisleOrder(value: unknown): ShoppingAisleKey[] {
  if (!Array.isArray(value)) return [...DEFAULT_AISLE_ORDER];
  const seen = new Set<ShoppingAisleKey>();
  const result: ShoppingAisleKey[] = [];
  for (const entry of value) {
    const aisle = normalizeAisle(entry);
    if (!seen.has(aisle)) {
      seen.add(aisle);
      result.push(aisle);
    }
  }
  for (const aisle of DEFAULT_AISLE_ORDER) {
    if (!seen.has(aisle)) {
      result.push(aisle);
    }
  }
  return result;
}

function normalizeMealSlot(value: unknown): MealSlot {
  if (
    value === "breakfast" ||
    value === "lunch" ||
    value === "dinner" ||
    value === "snack"
  ) {
    return value;
  }
  return "dinner";
}

function normalizeRole(value: unknown): MemberRole {
  return value === "child" ? "child" : "parent";
}

function toFiniteNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function mapStoreRow(row: Record<string, unknown>): ShoppingStore {
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    aisleOrder: normalizeAisleOrder(row.aisle_order),
    isDefault: Boolean(row.is_default),
    sortOrder: Math.round(toFiniteNumber(row.sort_order, 0)),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapPantryRow(row: Record<string, unknown>): PantryItem {
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    category: normalizeAisle(row.category),
    defaultUnit: String(row.default_unit ?? "Stk"),
    inStockQty: toFiniteNumber(row.in_stock_qty, 0),
    minQty: toFiniteNumber(row.min_qty, 0),
    isStaple: Boolean(row.is_staple),
    defaultStoreId:
      typeof row.default_store_id === "string" ? row.default_store_id : null,
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapShoppingItemRow(row: Record<string, unknown>): ShoppingItem {
  return {
    id: String(row.id),
    storeId: typeof row.store_id === "string" ? row.store_id : null,
    pantryItemId:
      typeof row.pantry_item_id === "string" ? row.pantry_item_id : null,
    mealPlanId: typeof row.meal_plan_id === "string" ? row.meal_plan_id : null,
    name: String(row.name ?? ""),
    quantity: Math.max(0, toFiniteNumber(row.quantity, 1)),
    unit: String(row.unit ?? "Stk"),
    category: normalizeAisle(row.category),
    checked: Boolean(row.checked),
    checkedById:
      typeof row.checked_by_id === "string" ? row.checked_by_id : null,
    addedById: typeof row.added_by_id === "string" ? row.added_by_id : null,
    addedByRole: normalizeRole(row.added_by_role),
    needsDiscussion: Boolean(row.needs_discussion),
    note: typeof row.note === "string" ? row.note : null,
    sortOrder: Math.round(toFiniteNumber(row.sort_order, 0)),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapIngredientRow(row: Record<string, unknown>): RecipeIngredient {
  return {
    id: String(row.id),
    recipeId: String(row.recipe_id),
    pantryItemId:
      typeof row.pantry_item_id === "string" ? row.pantry_item_id : null,
    name: String(row.name ?? ""),
    amount: Math.max(0, toFiniteNumber(row.amount, 1)),
    unit: String(row.unit ?? "Stk"),
    category: normalizeAisle(row.category),
  };
}

function mapMealPlanRow(row: Record<string, unknown>): MealPlanEntry {
  return {
    id: String(row.id),
    dateKey: String(row.date_key ?? ""),
    mealSlot: normalizeMealSlot(row.meal_slot),
    recipeId: typeof row.recipe_id === "string" ? row.recipe_id : null,
    customTitle: typeof row.custom_title === "string" ? row.custom_title : null,
    servings: Math.max(1, Math.round(toFiniteNumber(row.servings, 3))),
    ingredientsSyncedAt:
      typeof row.ingredients_synced_at === "string"
        ? row.ingredients_synced_at
        : null,
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function sortShoppingItemsForStore(
  items: ShoppingItem[],
  store?: ShoppingStore | null
): ShoppingItem[] {
  const order = store ? normalizeAisleOrder(store.aisleOrder) : DEFAULT_AISLE_ORDER;
  const rank = new Map<ShoppingAisleKey, number>();
  order.forEach((aisle, index) => rank.set(aisle, index));

  return [...items].sort((a, b) => {
    if (a.checked !== b.checked) return a.checked ? 1 : -1;
    const rankA = rank.get(a.category) ?? order.length;
    const rankB = rank.get(b.category) ?? order.length;
    if (rankA !== rankB) return rankA - rankB;
    if (a.needsDiscussion !== b.needsDiscussion) {
      return a.needsDiscussion ? -1 : 1;
    }
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.name.localeCompare(b.name, "de");
  });
}

export async function fetchShoppingBundle(
  supabase: SupabaseClient
): Promise<ShoppingBundle> {
  const [storesRes, pantryRes, itemsRes, recipesRes, ingredientsRes, mealRes] =
    await Promise.all([
      supabase
        .from("shopping_stores")
        .select("*")
        .order("sort_order", { ascending: true }),
      supabase
        .from("pantry_items")
        .select("*")
        .order("name", { ascending: true }),
      supabase
        .from("shopping_items")
        .select("*")
        .order("sort_order", { ascending: true }),
      supabase.from("recipes").select("*").order("title", { ascending: true }),
      supabase.from("recipe_ingredients").select("*"),
      supabase
        .from("meal_plan_entries")
        .select("*")
        .order("date_key", { ascending: true }),
    ]);

  if (storesRes.error) throw storesRes.error;
  if (pantryRes.error) throw pantryRes.error;
  if (itemsRes.error) throw itemsRes.error;
  if (recipesRes.error) throw recipesRes.error;
  if (ingredientsRes.error) throw ingredientsRes.error;
  if (mealRes.error) throw mealRes.error;

  const ingredientsByRecipe = new Map<string, RecipeIngredient[]>();
  for (const raw of ingredientsRes.data ?? []) {
    const ing = mapIngredientRow(raw as Record<string, unknown>);
    const list = ingredientsByRecipe.get(ing.recipeId) ?? [];
    list.push(ing);
    ingredientsByRecipe.set(ing.recipeId, list);
  }

  const recipes: Recipe[] = (recipesRes.data ?? []).map((raw) => {
    const row = raw as Record<string, unknown>;
    const id = String(row.id);
    return {
      id,
      title: String(row.title ?? ""),
      description:
        typeof row.description === "string" ? row.description : null,
      baseServings: Math.max(1, Math.round(toFiniteNumber(row.base_servings, 3))),
      prepTimeMin:
        typeof row.prep_time_min === "number" ? row.prep_time_min : null,
      updatedAt: String(row.updated_at ?? new Date().toISOString()),
      ingredients: ingredientsByRecipe.get(id) ?? [],
    };
  });

  return {
    stores: (storesRes.data ?? []).map((r) =>
      mapStoreRow(r as Record<string, unknown>)
    ),
    pantryItems: (pantryRes.data ?? []).map((r) =>
      mapPantryRow(r as Record<string, unknown>)
    ),
    items: (itemsRes.data ?? []).map((r) =>
      mapShoppingItemRow(r as Record<string, unknown>)
    ),
    recipes,
    mealPlanEntries: (mealRes.data ?? []).map((r) =>
      mapMealPlanRow(r as Record<string, unknown>)
    ),
  };
}

export async function createShoppingItem(
  supabase: SupabaseClient,
  session: LinkedMemberSession,
  input: CreateShoppingItemInput
): Promise<ShoppingItem> {
  const isChild = session.role === "child";
  const now = new Date().toISOString();
  const row = {
    id: makeId("shop"),
    store_id: input.storeId ?? null,
    pantry_item_id: input.pantryItemId ?? null,
    meal_plan_id: input.mealPlanId ?? null,
    name: input.name.trim(),
    quantity: Math.max(0.1, toFiniteNumber(input.quantity, 1)),
    unit: (input.unit ?? "Stk").trim() || "Stk",
    category: normalizeAisle(input.category),
    checked: false,
    checked_by_id: null,
    added_by_id: session.memberId,
    added_by_role: isChild ? "child" : "parent",
    needs_discussion: isChild ? true : false,
    note: input.note?.trim() || null,
    sort_order: 0,
    updated_at: now,
  };

  const { data, error } = await supabase
    .from("shopping_items")
    .insert(row)
    .select("*")
    .single();

  if (error) throw error;
  return mapShoppingItemRow(data as Record<string, unknown>);
}

export async function toggleShoppingItemChecked(
  supabase: SupabaseClient,
  session: LinkedMemberSession,
  itemId: string,
  checked: boolean
): Promise<ShoppingItem> {
  const { data, error } = await supabase
    .from("shopping_items")
    .update({
      checked,
      checked_by_id: checked ? session.memberId : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", itemId)
    .select("*")
    .single();

  if (error) throw error;
  return mapShoppingItemRow(data as Record<string, unknown>);
}

export async function updateShoppingItem(
  supabase: SupabaseClient,
  session: LinkedMemberSession,
  itemId: string,
  patch: UpdateShoppingItemInput
): Promise<ShoppingItem> {
  if (session.role === "child") {
    throw new Error("Kinder dürfen Einkaufslisten-Einträge nur abhaken.");
  }

  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (patch.name !== undefined) payload.name = patch.name.trim();
  if (patch.quantity !== undefined) {
    payload.quantity = Math.max(0.1, toFiniteNumber(patch.quantity, 1));
  }
  if (patch.unit !== undefined) payload.unit = patch.unit.trim() || "Stk";
  if (patch.category !== undefined) {
    payload.category = normalizeAisle(patch.category);
  }
  if (patch.storeId !== undefined) payload.store_id = patch.storeId;
  if (patch.note !== undefined) payload.note = patch.note?.trim() || null;
  if (patch.needsDiscussion !== undefined) {
    payload.needs_discussion = Boolean(patch.needsDiscussion);
  }
  if (patch.sortOrder !== undefined) {
    payload.sort_order = Math.round(patch.sortOrder);
  }

  const { data, error } = await supabase
    .from("shopping_items")
    .update(payload)
    .eq("id", itemId)
    .select("*")
    .single();

  if (error) throw error;
  return mapShoppingItemRow(data as Record<string, unknown>);
}

export async function deleteShoppingItem(
  supabase: SupabaseClient,
  session: LinkedMemberSession,
  itemId: string
): Promise<void> {
  if (session.role === "child") {
    throw new Error("Kinder dürfen Einkaufslisten-Einträge nicht löschen.");
  }

  const { error } = await supabase
    .from("shopping_items")
    .delete()
    .eq("id", itemId);

  if (error) throw error;
}

export async function clearCheckedShoppingItems(
  supabase: SupabaseClient,
  session: LinkedMemberSession
): Promise<void> {
  if (session.role === "child") {
    throw new Error("Kinder dürfen Einkaufslisten-Einträge nicht löschen.");
  }

  const { error } = await supabase
    .from("shopping_items")
    .delete()
    .eq("checked", true);

  if (error) throw error;
}

export async function deleteMealPlanEntry(
  supabase: SupabaseClient,
  session: LinkedMemberSession,
  entryId: string
): Promise<void> {
  if (session.role === "child") {
    throw new Error("Nur Eltern können geplante Mahlzeiten löschen.");
  }

  const { error } = await supabase
    .from("meal_plan_entries")
    .delete()
    .eq("id", entryId);

  if (error) throw error;
}

export async function upsertShoppingStore(
  supabase: SupabaseClient,
  session: LinkedMemberSession,
  store: {
    id?: string;
    name: string;
    aisleOrder: ShoppingAisleKey[];
    isDefault?: boolean;
    sortOrder?: number;
  }
): Promise<ShoppingStore> {
  if (session.role === "child") {
    throw new Error("Nur Eltern können Märkte verwalten.");
  }

  const now = new Date().toISOString();
  const id = store.id ?? makeId("store");
  const normalizedOrder = normalizeAisleOrder(store.aisleOrder);

  if (store.isDefault) {
    await supabase
      .from("shopping_stores")
      .update({ is_default: false, updated_at: now })
      .neq("id", id);
  }

  const { data, error } = await supabase
    .from("shopping_stores")
    .upsert(
      {
        id,
        name: store.name.trim(),
        aisle_order: normalizedOrder,
        is_default: Boolean(store.isDefault),
        sort_order: Math.round(toFiniteNumber(store.sortOrder, 0)),
        updated_at: now,
      },
      { onConflict: "id" }
    )
    .select("*")
    .single();

  if (error) throw error;
  return mapStoreRow(data as Record<string, unknown>);
}

export async function upsertPantryItem(
  supabase: SupabaseClient,
  session: LinkedMemberSession,
  input: UpsertPantryItemInput
): Promise<PantryItem> {
  if (session.role === "child") {
    throw new Error("Nur Eltern können die Vorratsdatenbank bearbeiten.");
  }

  const now = new Date().toISOString();
  const id = input.id ?? makeId("pantry");

  const { data, error } = await supabase
    .from("pantry_items")
    .upsert(
      {
        id,
        name: input.name.trim(),
        category: normalizeAisle(input.category),
        default_unit: input.defaultUnit.trim() || "Stk",
        in_stock_qty: Math.max(0, toFiniteNumber(input.inStockQty, 0)),
        min_qty: Math.max(0, toFiniteNumber(input.minQty, 0)),
        is_staple: Boolean(input.isStaple),
        default_store_id: input.defaultStoreId ?? null,
        updated_at: now,
      },
      { onConflict: "id" }
    )
    .select("*")
    .single();

  if (error) throw error;
  return mapPantryRow(data as Record<string, unknown>);
}

export async function addPantryItemToShoppingList(
  supabase: SupabaseClient,
  session: LinkedMemberSession,
  pantryItem: PantryItem,
  storeId?: string | null
): Promise<ShoppingItem> {
  const needed = Math.max(
    1,
    pantryItem.minQty > pantryItem.inStockQty
      ? Number((pantryItem.minQty - pantryItem.inStockQty).toFixed(2))
      : 1
  );

  return createShoppingItem(supabase, session, {
    name: pantryItem.name,
    quantity: needed,
    unit: pantryItem.defaultUnit,
    category: pantryItem.category,
    storeId: storeId ?? pantryItem.defaultStoreId ?? null,
    pantryItemId: pantryItem.id,
  });
}

export async function upsertRecipeWithIngredients(
  supabase: SupabaseClient,
  session: LinkedMemberSession,
  input: UpsertRecipeInput
): Promise<Recipe> {
  if (session.role === "child") {
    throw new Error("Nur Eltern können Gerichte bearbeiten.");
  }

  const now = new Date().toISOString();
  const recipeId = input.id ?? makeId("recipe");

  const { data: recipeRow, error: recipeError } = await supabase
    .from("recipes")
    .upsert(
      {
        id: recipeId,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        base_servings: Math.max(1, Math.round(toFiniteNumber(input.baseServings, 3))),
        prep_time_min:
          input.prepTimeMin !== undefined && input.prepTimeMin !== null
            ? Math.max(0, Math.round(toFiniteNumber(input.prepTimeMin, 0)))
            : null,
        updated_at: now,
      },
      { onConflict: "id" }
    )
    .select("*")
    .single();

  if (recipeError) throw recipeError;

  const { error: deleteError } = await supabase
    .from("recipe_ingredients")
    .delete()
    .eq("recipe_id", recipeId);
  if (deleteError) throw deleteError;

  const ingredientRows = input.ingredients
    .filter((ing) => ing.name.trim().length > 0)
    .map((ing) => ({
      id: ing.id ?? makeId("ing"),
      recipe_id: recipeId,
      pantry_item_id: ing.pantryItemId ?? null,
      name: ing.name.trim(),
      amount: Math.max(0.1, toFiniteNumber(ing.amount, 1)),
      unit: ing.unit.trim() || "Stk",
      category: normalizeAisle(ing.category),
    }));

  let insertedIngredients: RecipeIngredient[] = [];
  if (ingredientRows.length > 0) {
    const { data: ingData, error: ingError } = await supabase
      .from("recipe_ingredients")
      .insert(ingredientRows)
      .select("*");
    if (ingError) throw ingError;
    insertedIngredients = (ingData ?? []).map((r) =>
      mapIngredientRow(r as Record<string, unknown>)
    );
  }

  const row = recipeRow as Record<string, unknown>;
  return {
    id: recipeId,
    title: String(row.title ?? ""),
    description: typeof row.description === "string" ? row.description : null,
    baseServings: Math.max(1, Math.round(toFiniteNumber(row.base_servings, 3))),
    prepTimeMin:
      typeof row.prep_time_min === "number" ? row.prep_time_min : null,
    updatedAt: String(row.updated_at ?? now),
    ingredients: insertedIngredients,
  };
}

export async function syncMealPlanRecipeToShoppingList(
  supabase: SupabaseClient,
  session: LinkedMemberSession,
  params: {
    mealPlanId: string;
    recipe: Recipe;
    servings: number;
    pantryItems: PantryItem[];
    existingItems: ShoppingItem[];
    storeId?: string | null;
  }
): Promise<{ addedCount: number; updatedCount: number }> {
  if (session.role === "child") {
    throw new Error("Nur Eltern können Essenspläne synchronisieren.");
  }

  const { mealPlanId, recipe, servings, pantryItems, existingItems, storeId } =
    params;
  const factor = Math.max(1, servings) / Math.max(1, recipe.baseServings);
  const pantryById = new Map(pantryItems.map((p) => [p.id, p]));
  const pantryByName = new Map(
    pantryItems.map((p) => [p.name.trim().toLowerCase(), p])
  );

  let addedCount = 0;
  let updatedCount = 0;
  const now = new Date().toISOString();

  for (const ing of recipe.ingredients) {
    const required = ing.amount * factor;
    const pantry =
      (ing.pantryItemId ? pantryById.get(ing.pantryItemId) : undefined) ??
      pantryByName.get(ing.name.trim().toLowerCase());

    const inStock = pantry ? Math.max(0, pantry.inStockQty) : 0;
    const missing = Number(Math.max(0, required - inStock).toFixed(2));
    if (missing <= 0) continue;

    const existing = existingItems.find(
      (item) =>
        !item.checked &&
        item.unit.trim().toLowerCase() === ing.unit.trim().toLowerCase() &&
        ((pantry && item.pantryItemId === pantry.id) ||
          item.name.trim().toLowerCase() === ing.name.trim().toLowerCase())
    );

    if (existing) {
      const nextQty = Number((existing.quantity + missing).toFixed(2));
      const { error } = await supabase
        .from("shopping_items")
        .update({
          quantity: nextQty,
          meal_plan_id: existing.mealPlanId ?? mealPlanId,
          pantry_item_id: existing.pantryItemId ?? pantry?.id ?? null,
          updated_at: now,
        })
        .eq("id", existing.id);
      if (error) throw error;
      updatedCount += 1;
    } else {
      const { error } = await supabase.from("shopping_items").insert({
        id: makeId("shop"),
        store_id: storeId ?? pantry?.defaultStoreId ?? null,
        pantry_item_id: pantry?.id ?? null,
        meal_plan_id: mealPlanId,
        name: ing.name.trim(),
        quantity: missing,
        unit: ing.unit.trim() || "Stk",
        category: normalizeAisle(ing.category),
        checked: false,
        checked_by_id: null,
        added_by_id: session.memberId,
        added_by_role: "parent",
        needs_discussion: false,
        note: `Essensplan: ${recipe.title}`,
        sort_order: 0,
        updated_at: now,
      });
      if (error) throw error;
      addedCount += 1;
    }
  }

  const { error: mealError } = await supabase
    .from("meal_plan_entries")
    .update({
      ingredients_synced_at: now,
      updated_at: now,
    })
    .eq("id", mealPlanId);
  if (mealError) throw mealError;

  return { addedCount, updatedCount };
}

export function subscribeShoppingRealtime(
  supabase: SupabaseClient,
  onChange: () => void
): () => void {
  const channelName = `shopping-mealplan-sync-${
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  }`;

  const channel = supabase
    .channel(channelName)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "shopping_items" },
      onChange
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "shopping_stores" },
      onChange
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "pantry_items" },
      onChange
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "recipes" },
      onChange
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "recipe_ingredients" },
      onChange
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "meal_plan_entries" },
      onChange
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}