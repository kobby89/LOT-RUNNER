import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { hasDashboardAccess } from "@/lib/request-access";
import { readJson, RequestBodyError } from "@/lib/http";
import { enforceRateLimit } from "@/lib/rate-limit";
import { rateLimitResponse } from "@/lib/api-errors";
import { vehicleOptionsFromJson } from "@/lib/vehicle-option";
import { customerRequestView } from "@/lib/request-view";

const SelectSchema = z.object({ optionId: z.string().min(1).max(100) });

// POST /api/requests/:id/select-option — the customer picks one of the
// vehicle options we've curated for them, from their own dashboard link.
// The private dashboard bearer token authorizes this customer action.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let parsed;
  try {
    await enforceRateLimit(req, "select-option", { limit: 20, windowMs: 60 * 60_000 });
    parsed = SelectSchema.safeParse(await readJson(req, 2_000));
  } catch (error) {
    const limited = rateLimitResponse(error);
    if (limited) return limited;
    if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
  if (!parsed.success) return NextResponse.json({ error: "Invalid optionId" }, { status: 400 });
  const { optionId } = parsed.data;

  const existing = await prisma.request.findUnique({ where: { id } });
  if (!existing || !hasDashboardAccess(existing.accessTokenHash, req.headers.get("x-dashboard-token"))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (existing.status !== "SUBMITTED") {
    return NextResponse.json({ error: "Vehicle selection is locked once a quote is issued." }, { status: 409 });
  }

  const options = vehicleOptionsFromJson(existing.vehicleOptions);
  const chosen = options.find((o) => o.id === optionId);
  if (!chosen) {
    return NextResponse.json({ error: "That option isn't available on this request." }, { status: 400 });
  }

  try {
    const updated = await prisma.request.update({
      where: { id },
      data: {
        selectedOptionId: optionId,
        statusEvents: {
          create: {
            status: existing.status,
            note: `Customer chose: ${chosen.label}${chosen.lotNumber ? ` (Lot ${chosen.lotNumber})` : ""}.`,
          },
        },
      },
    });
    return NextResponse.json({ request: customerRequestView(updated) });
  } catch (err) {
    console.error("Failed to save option selection:", err);
    return NextResponse.json({ error: "Something went wrong saving your choice. Try again." }, { status: 500 });
  }
}
