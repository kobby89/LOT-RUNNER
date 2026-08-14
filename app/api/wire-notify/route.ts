import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { sendAdminWireNotice } from "@/lib/email";
import { rateLimitResponse } from "@/lib/api-errors";
import { readJson, RequestBodyError } from "@/lib/http";
import { createPendingPayment, PaymentVerificationError, requireDepositReady } from "@/lib/payment-integrity";
import { enforceRateLimit } from "@/lib/rate-limit";
import { hasDashboardAccess } from "@/lib/request-access";
import { depositAmountCents } from "@/lib/stripe";

const WireSchema = z.object({ requestId: z.string().cuid() });

export async function POST(req: NextRequest) {
  try {
    await enforceRateLimit(req, "wire-notify", { limit: 3, windowMs: 60 * 60_000 });
    const parsed = WireSchema.safeParse(await readJson(req, 2_000));
    if (!parsed.success) return NextResponse.json({ error: "Invalid requestId" }, { status: 400 });

    const request = await prisma.request.findUnique({ where: { id: parsed.data.requestId } });
    if (!request || !hasDashboardAccess(request.accessTokenHash, req.headers.get("x-dashboard-token"))) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    requireDepositReady(request);

    const amountCents = depositAmountCents(request.quotedTotalCents!);
    const reference = `wire:${request.id}`;
    const existingWire = await prisma.payment.findUnique({ where: { providerReference: reference } });
    if (!existingWire) {
      await createPendingPayment({
        requestId: request.id,
        provider: "WIRE",
        providerReference: reference,
        amountMinor: amountCents,
        currency: "USD",
        usdEquivalentCents: amountCents,
      });
    }
    const logged = await prisma.$transaction(async (tx) => {
      const alreadyLogged = await tx.statusEvent.findFirst({
        where: { requestId: request.id, note: { startsWith: "Customer indicated a wire transfer was sent" } },
      });
      if (!alreadyLogged) {
        await tx.statusEvent.create({
          data: {
            requestId: request.id,
            status: request.status,
            note: "Customer indicated a wire transfer was sent — pending manual bank confirmation.",
          },
        });
      }
      return !alreadyLogged;
    });

    if (logged && process.env.ADMIN_NOTIFY_EMAIL) await sendAdminWireNotice(process.env.ADMIN_NOTIFY_EMAIL, request.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const limited = rateLimitResponse(error);
    if (limited) return limited;
    if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof PaymentVerificationError) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("Wire notification failed:", error);
    return NextResponse.json({ error: "Unable to record wire notification." }, { status: 500 });
  }
}
