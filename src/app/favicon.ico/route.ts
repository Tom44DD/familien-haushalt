import { NextResponse, type NextRequest } from "next/server";

export function GET(req: NextRequest) {
  const target = new URL("/icon-192.png", req.url);
  return NextResponse.redirect(target, 308);
}