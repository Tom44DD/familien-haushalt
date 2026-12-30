"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";

const PROPERTY_KEY = "warthaer-str-14-we14";

export async function saveReserveBufferAction(value: number): Promise<void> {
  const session = await getVerifiedImmoSession();
  if (!session) {
    throw new Error("Nicht angemeldet.");
  }

  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error("Ungültiger Puffer-Wert.");
  }

  const rounded = Math.round(value * 100) / 100;
  const supabase = getSupabaseServer();

  const { error } = await supabase
    .schema("immo")
    .from("property_settings")
    .upsert(
      {
        owner_user_id: session.userId,
        property_key: PROPERTY_KEY,
        monthly_reserve_buffer_eur: rounded,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "owner_user_id,property_key" }
    );

  if (error) {
    throw new Error(`Puffer konnte nicht gespeichert werden: ${error.message}`);
  }

  revalidatePath("/immobilien/auswertung");
}