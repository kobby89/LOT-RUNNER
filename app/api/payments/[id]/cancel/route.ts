import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isAdminRequest(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const result = await prisma.payment.updateMany({
    where: { id, status: "PENDING" },
    data: { status: "FAILED", metadata: { reason: "Cancelled by administrator." } },
  });
  if (!result.count) return NextResponse.json({ error: "Pending payment not found." }, { status: 404 });
  return NextResponse.json({ cancelled: true });
}
