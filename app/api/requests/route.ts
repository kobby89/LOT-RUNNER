import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { sendRequestReceivedEmail } from "@/lib/email";

const NewRequestSchema = z.object({
  customerName: z.string().min(1),
  contactEmail: z.string().email(),
  contactPhone: z.string().optional(),
  lotNumber: z.string().optional(),
  makeModel: z.string().optional(),
  yearRangeMin: z.number().int().optional(),
  yearRangeMax: z.number().int().optional(),
  maxBudget: z.number().positive().optional(),
  notes: z.string().optional(),
  searchCriteria: z.record(z.string()).optional(),
});

// POST /api/requests — a customer submits a new car request.
// No payment happens here; this just opens the ticket.
export async function POST(req: NextRequest) {
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Malformed request body" }, { status: 400 });
  }

  const parsed = NewRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  let request;
  try {
    request = await prisma.request.create({
      data: {
        ...parsed.data,
        statusEvents: {
          create: { status: "SUBMITTED", note: "Request submitted by customer." },
        },
      },
    });
  } catch (err) {
    console.error("Failed to create request:", err);
    return NextResponse.json(
      { error: "Something went wrong saving your request. Please try again or contact us directly." },
      { status: 500 }
    );
  }

  // Email failure should never break request creation — the request is
  // already saved at this point, so we log and move on rather than
  // returning an error for something the customer already succeeded at.
  try {
    const origin = req.headers.get("origin") || `https://${req.headers.get("host")}`;
    await sendRequestReceivedEmail(request.contactEmail, request.customerName, `${origin}/dashboard/${request.id}`);
  } catch (err) {
    console.error("Confirmation email failed (request was still created):", err);
  }

  return NextResponse.json({ request }, { status: 201 });
}

// GET /api/requests — admin-only list of every open/closed request.
// Swap the header-token check below for real auth (Clerk/NextAuth/Supabase)
// before this ever sees production traffic.
export async function GET(req: NextRequest) {
  const token = req.headers.get("x-admin-token");
  if (!token || token !== process.env.ADMIN_TOKEN) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const requests = await prisma.request.findMany({
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ requests });
  } catch (err) {
    console.error("Failed to list requests:", err);
    return NextResponse.json(
      { error: "Something went wrong loading requests. Check server logs." },
      { status: 500 }
    );
  }
}
