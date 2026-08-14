import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAppUrl } from "@/lib/app-url";
import { hasDashboardAccess } from "@/lib/request-access";

// Payment processors redirect here when the customer explicitly cancels.
export async function GET(req: NextRequest) {
  const paymentId = req.nextUrl.searchParams.get("paymentId");
  const token = req.nextUrl.searchParams.get("token");
  const appUrl = getAppUrl(req);
  if (!paymentId) return NextResponse.redirect(`${appUrl}/?payment=invalid`);

  const payment = await prisma.payment.findUnique({ where: { id: paymentId }, include: { request: true } });
  if (!payment || !hasDashboardAccess(payment.request.accessTokenHash, token)) {
    return NextResponse.redirect(`${appUrl}/?payment=invalid`);
  }

  await prisma.payment.updateMany({
    where: { id: payment.id, status: "PENDING" },
    data: { status: "FAILED", metadata: { reason: "Customer cancelled checkout." } },
  });
  const dashboardUrl = `${appUrl}/dashboard/${payment.requestId}?token=${encodeURIComponent(token || "")}&deposit=cancelled`;
  return NextResponse.redirect(dashboardUrl);
}
