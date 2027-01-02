export type ShoppingAisleKey =
  | "produce"
  | "bakery"
  | "dairy"
  | "meat_fish"
  | "pantry"
  | "drinks"
  | "frozen"
  | "household"
  | "other";

export type MemberRole = "parent" | "child";

export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack";

export const DEFAULT_AISLE_ORDER: ShoppingAisleKey[] = [
  "produce",
  "bakery",
  "dairy",
  "meat_fish",
  "pantry",
  "drinks",
  "frozen",
  "household",
  "other",
];

export const AISLE_LABELS_DE: Record<ShoppingAisleKey, string> = {
  produce: "Obst & Gemüse",
  bakery: "Brot & Backwaren",
  dairy: "Molkereiprodukte",
  meat_fish: "Fleisch & Fisch",
  pantry: "Trockenware & Vorräte",
  drinks: "Getränke",
  frozen: "Tiefkühl",
  household: "Haushalt & Drogerie",
  other: "Sonstiges",
};

export interface ShoppingStore {
  id: string;
  name: string;
  aisleOrder: ShoppingAisleKey[];
  isDefault: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface PantryItem {
  id: string;
  name: string;
  category: ShoppingAisleKey;
  defaultUnit: string;
  inStockQty: number;
  minQty: number;
  isStaple: boolean;
  defaultStoreId: string | null;
  updatedAt: string;
}

export interface ShoppingItem {
  id: string;
  storeId: string | null;
  pantryItemId: string | null;
  mealPlanId: string | null;
  name: string;
  quantity: number;
  unit: string;
  category: ShoppingAisleKey;
  checked: boolean;
  checkedById: string | null;
  addedById: string | null;
  addedByRole: MemberRole;
  needsDiscussion: boolean;
  note: string | null;
  sortOrder: number;
  updatedAt: string;
}

export interface RecipeIngredient {
  id: string;
  recipeId: string;
  pantryItemId: string | null;
  name: string;
  amount: number;
  unit: string;
  category: ShoppingAisleKey;
}

export interface Recipe {
  id: string;
  title: string;
  description: string | null;
  baseServings: number;
  prepTimeMin: number | null;
  updatedAt: string;
  ingredients: RecipeIngredient[];
}

export interface MealPlanEntry {
  id: string;
  dateKey: string; // YYYY-MM-DD (Europe/Berlin)
  mealSlot: MealSlot;
  recipeId: string | null;
  customTitle: string | null;
  servings: number;
  ingredientsSyncedAt: string | null;
  updatedAt: string;
}

export interface ShoppingBundle {
  stores: ShoppingStore[];
  pantryItems: PantryItem[];
  items: ShoppingItem[];
  recipes: Recipe[];
  mealPlanEntries: MealPlanEntry[];
}

export interface CreateShoppingItemInput {
  name: string;
  quantity?: number;
  unit?: string;
  category?: ShoppingAisleKey;
  storeId?: string | null;
  pantryItemId?: string | null;
  mealPlanId?: string | null;
  note?: string | null;
}

export interface UpdateShoppingItemInput {
  name?: string;
  quantity?: number;
  unit?: string;
  category?: ShoppingAisleKey;
  storeId?: string | null;
  note?: string | null;
  needsDiscussion?: boolean;
  sortOrder?: number;
}

export interface UpsertPantryItemInput {
  id?: string;
  name: string;
  category: ShoppingAisleKey;
  defaultUnit: string;
  inStockQty: number;
  minQty: number;
  isStaple: boolean;
  defaultStoreId?: string | null;
}

export interface UpsertRecipeInput {
  id?: string;
  title: string;
  description?: string | null;
  baseServings: number;
  prepTimeMin?: number | null;
  ingredients: Array<{
    id?: string;
    pantryItemId?: string | null;
    name: string;
    amount: number;
    unit: string;
    category: ShoppingAisleKey;
  }>;
}