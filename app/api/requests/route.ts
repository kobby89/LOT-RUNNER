import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { sendRequestReceivedEmail } from "@/lib/email";
import { createDashboardAccess } from "@/lib/request-access";
import { dollarsToCents } from "@/lib/money";
import { getAppUrl } from "@/lib/app-url";
import { isAdminRequest } from "@/lib/admin-auth";
import { adminRequestView } from "@/lib/request-view";
import { enforceRateLimit } from "@/lib/rate-limit";
import { rateLimitResponse } from "@/lib/api-errors";
import { readJson, RequestBodyError } from "@/lib/http";

const NewRequestSchema = z.object({
  customerName: z.string().trim().min(1).max(100),
  contactEmail: z.string().trim().email().max(320),
  contactPhone: z.string().trim().max(40).optional(),
  lotNumber: z.string().trim().max(100).optional(),
  makeModel: z.string().trim().max(150).optional(),
  yearRangeMin: z.number().int().min(1900).max(2100).optional(),
  yearRangeMax: z.number().int().min(1900).max(2100).optional(),
  maxBudget: z.number().positive().max(100_000_000).optional(),
  notes: z.string().trim().max(2_000).optional(),
  searchCriteria: z.record(z.string().max(150)).optional(),
}).superRefine((data, ctx) => {
  if (data.yearRangeMin && data.yearRangeMax && data.yearRangeMin > data.yearRangeMax) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["yearRangeMin"], message: "Minimum year cannot exceed maximum year." });
  }
  if (!data.lotNumber && !data.makeModel) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["lotNumber"], message: "Provide a lot number or vehicle make/model." });
  }
});

// POST /api/requests — a customer submits a new car request.
// No payment happens here; this just opens the ticket.
export async function POST(req: NextRequest) {
  try {
    await enforceRateLimit(req, "create-request", { limit: 5, windowMs: 60 * 60_000 });
    const parsed = NewRequestSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { token: accessToken, hash: accessTokenHash, ciphertext: accessTokenCiphertext } = createDashboardAccess();
    const { maxBudget, ...data } = parsed.data;

    const request = await prisma.request.create({
      data: {
        ...data,
        accessTokenHash,
        accessTokenCiphertext,
        maxBudgetCents: maxBudget == null ? undefined : dollarsToCents(maxBudget, "max budget"),
        statusEvents: {
          create: { status: "SUBMITTED", note: "Request submitted by customer." },
        },
      },
    });
    try {
      const dashboardUrl = `${getAppUrl(req)}/dashboard/${request.id}?token=${encodeURIComponent(accessToken)}`;
      await sendRequestReceivedEmail(request.contactEmail, request.customerName, dashboardUrl);
    } catch (error) {
      console.error("Request saved, but the confirmation email could not be prepared:", error);
    }

    return NextResponse.json({ request: { id: request.id, accessToken } }, { status: 201 });
  } catch (error) {
    const limited = rateLimitResponse(error);
    if (limited) return limited;
    if (error instanceof RequestBodyError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Failed to create request:", error);
    return NextResponse.json(
      { error: "Something went wrong saving your request. Please try again or contact us directly." },
      { status: 500 }
    );
  }
}

// GET /api/requests — admin-only list of every open/closed request.
// The admin page exchanges its long-lived secret for an HttpOnly session cookie.
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const requests = await prisma.request.findMany({
        orderBy: { createdAt: "desc" },
        include: { payments: { orderBy: { createdAt: "desc" }, take: 5 } },
      });
    return NextResponse.json({ requests: requests.map(adminRequestView) });
  } catch (err) {
    console.error("Failed to list requests:", err);
    return NextResponse.json(
      { error: "Something went wrong loading requests. Check server logs." },
      { status: 500 }
    );
  }
}
