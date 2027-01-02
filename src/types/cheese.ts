export type MilkType = "cow" | "goat" | "sheep" | "mixed";
export type CheeseRating = "good" | "ok" | "bad";

export interface CheeseEntry {
  id: string;
  name: string;
  milkType: MilkType;
  cheeseType: string | null;
  origin: string | null;
  rating: CheeseRating;
  wouldRepeat: boolean;
  notes: string | null;
  tastedAt: string; // YYYY-MM-DD
  createdById: string;
  updatedAt: string;
}

export interface CheeseInput {
  id?: string;
  name: string;
  milkType: MilkType;
  cheeseType?: string | null;
  origin?: string | null;
  rating: CheeseRating;
  wouldRepeat: boolean;
  notes?: string | null;
  tastedAt?: string;
}

export interface ScannedCheeseLabel {
  name: string | null;
  milkType: MilkType | null;
  cheeseType: string | null;
  origin: string | null;
  notes: string | null;
}

export const MILK_TYPE_LABELS: Record<MilkType, string> = {
  cow: "Kuhmilch",
  goat: "Ziegenmilch",
  sheep: "Schafsmilch",
  mixed: "Gemischt",
};

export const RATING_LABELS: Record<CheeseRating, string> = {
  good: "Gut",
  ok: "Geht so",
  bad: "Nicht gut",
};