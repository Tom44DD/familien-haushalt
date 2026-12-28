export const IMMO_RECEIPT_BUCKET = "immo-receipts";
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_RECEIPT_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export function sanitizeReceiptFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? "beleg.pdf";
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 120);
  return cleaned || "beleg.pdf";
}

export function buildReceiptStoragePath(
  userId: string,
  entryId: string,
  filename: string
): string {
  const safeName = sanitizeReceiptFilename(filename);
  const token = crypto.randomUUID().slice(0, 8);
  return `${userId}/${entryId}/${token}-${safeName}`;
}