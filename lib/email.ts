import { Resend } from "resend";
import { formatUSDCents } from "@/lib/money";

const FROM = process.env.NOTIFY_FROM_EMAIL || "quotes@lotrunner.example";

async function send(to: string, subject: string, html: string) {
  // Silently no-op if Resend isn't configured yet, rather than crashing
  // the request that triggered this — email is a nice-to-have, not
  // something that should break the actual status update. The client
  // is created here (not at the top of the file) so that just
  // *importing* this file doesn't require the key to exist — that was
  // breaking the Vercel build before any request ever ran.
  if (!process.env.RESEND_API_KEY) {
    console.warn(`[email skipped — no RESEND_API_KEY] ${subject}`);
    return;
  }
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    await resend.emails.send({ from: FROM, to, subject, html });
  } catch (err) {
    console.error("Email send failed:", err);
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;",
  })[character]!);
}

function safeLink(url: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") throw new Error("Email links must use HTTPS.");
  return escapeHtml(parsed.toString());
}

export async function sendRequestReceivedEmail(to: string, name: string, dashboardUrl: string) {
  const safeName = escapeHtml(name);
  const link = safeLink(dashboardUrl);
  await send(
    to,
    "We got your request — Lotrunner",
    `<p>Hi ${safeName},</p>
     <p>We received your vehicle request and we're on it. You can check live status here anytime:</p>
     <p><a href="${link}">${link}</a></p>
     <p>No payment is needed yet — we'll follow up with a quote once we've reviewed the real listing.</p>`
  );
}

export async function sendQuoteReadyEmail(to: string, name: string, dashboardUrl: string, totalCents: number) {
  const safeName = escapeHtml(name);
  const link = safeLink(dashboardUrl);
  await send(
    to,
    "Your quote is ready — Lotrunner",
    `<p>Hi ${safeName},</p>
     <p>We've priced your vehicle: <strong>${formatUSDCents(totalCents)}</strong> all-in.</p>
     <p>Review the full breakdown and pay your deposit to get started:</p>
     <p><a href="${link}">${link}</a></p>`
  );
}

export async function sendDepositReceivedEmail(to: string, name: string, dashboardUrl: string) {
  const safeName = escapeHtml(name);
  const link = safeLink(dashboardUrl);
  await send(
    to,
    "Deposit received — we're starting to bid",
    `<p>Hi ${safeName},</p>
     <p>Your deposit is in. We're now actively working on winning this vehicle for you.</p>
     <p>Track progress here: <a href="${link}">${link}</a></p>`
  );
}

export async function sendWonEmail(to: string, name: string, dashboardUrl: string, hammerCents: number) {
  const safeName = escapeHtml(name);
  const link = safeLink(dashboardUrl);
  await send(
    to,
    "You won! 🎉 — Lotrunner",
    `<p>Hi ${safeName},</p>
     <p>Great news — we won your vehicle at auction for ${formatUSDCents(hammerCents)}.</p>
     <p>Next steps and your final invoice: <a href="${link}">${link}</a></p>`
  );
}

export async function sendReadyForPickupEmail(to: string, name: string, dashboardUrl: string) {
  const safeName = escapeHtml(name);
  const link = safeLink(dashboardUrl);
  await send(
    to,
    "Your vehicle is ready for pickup",
    `<p>Hi ${safeName},</p>
     <p>Your vehicle is paid in full and ready. Details here: <a href="${link}">${link}</a></p>`
  );
}

export async function sendAdminWireNotice(adminEmail: string, requestId: string) {
  const safeRequestId = escapeHtml(requestId);
  await send(
    adminEmail,
    "Customer says they sent a wire transfer",
    `<p>A customer marked a wire transfer as sent for request <strong>${safeRequestId}</strong>.</p>
     <p>Check your bank account, then confirm in the admin panel.</p>`
  );
}
