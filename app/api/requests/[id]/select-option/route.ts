import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// POST /api/requests/:id/select-option — the customer picks one of the
// vehicle options we've curated for them, from their own dashboard link.
// No admin token here on purpose: the dashboard URL itself (an
// unguessable id) is what limits access, same as every other
// customer-facing read on this request.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { optionId } = await req.json();
  if (!optionId) {
    return NextResponse.json({ error: "Missing optionId" }, { status: 400 });
  }

  const existing = await prisma.request.findUnique({ where: { id: params.id } });
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const options = (existing.vehicleOptions as any[]) || [];
  const chosen = options.find((o) => o.id === optionId);
  if (!chosen) {
    return NextResponse.json({ error: "That option isn't available on this request." }, { status: 400 });
  }

  try {
    const updated = await prisma.request.update({
      where: { id: params.id },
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
    return NextResponse.json({ request: updated });
  } catch (err) {
    console.error("Failed to save option selection:", err);
    return NextResponse.json({ error: "Something went wrong saving your choice. Try again." }, { status: 500 });
  }
}
