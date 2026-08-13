import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatUSDCents } from "@/lib/money";
import DepositButton from "@/components/DepositButton";
import VehicleOptionPicker from "@/components/VehicleOptionPicker";
import { hasDashboardAccess } from "@/lib/request-access";
import { vehicleOptionsFromJson } from "@/lib/vehicle-option";

export const dynamic = "force-dynamic";

const STEPS = [
  { key: "SUBMITTED", label: "Request\nSubmitted" },
  { key: "QUOTE_SENT", label: "Quote\nSent" },
  { key: "QUOTE_APPROVED", label: "Quote\nApproved" },
  { key: "DEPOSIT_RECEIVED", label: "Deposit\nReceived" },
  { key: "BIDDING_LIVE", label: "Bidding\nLive" },
  { key: "WON", label: "Won &\nInvoiced" },
  { key: "READY_FOR_PICKUP", label: "Ready for\nPickup" },
] as const;

// Order defines how far along the tracker a given status counts as "done."
const STATUS_ORDER = [
  "SUBMITTED",
  "QUOTE_SENT",
  "QUOTE_APPROVED",
  "DEPOSIT_RECEIVED",
  "BIDDING_LIVE",
  "WON",
  "INVOICED",
  "READY_FOR_PICKUP",
];

export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string; deposit?: string }>;
}) {
  const { id } = await params;
  const { token, deposit } = await searchParams;
  const request = await prisma.request.findUnique({
    where: { id },
    include: { statusEvents: { orderBy: { createdAt: "asc" } } },
  });

  if (!request || !hasDashboardAccess(request.accessTokenHash, token)) return notFound();

  const currentIndex = STATUS_ORDER.indexOf(request.status);
  const vehicleOptions = vehicleOptionsFromJson(request.vehicleOptions);

  return (
    <section className="section">
      <div className="wrap">
        <div className="sec-eyebrow">Request #{request.id.slice(-6).toUpperCase()}</div>
        <h2 className="sec-h">
          {request.makeModel || request.lotNumber || "Your vehicle request"}
        </h2>
        <p className="sec-lead">
          Submitted {request.createdAt.toLocaleDateString()}. We&apos;ll update this page every time
          something changes — no need to call and check.
        </p>

        {deposit && (
          <div className={`notice ${deposit === "failed" ? "notice-error" : ""}`}>
            {deposit === "success" && "Deposit confirmed. Your tracker has been updated."}
            {deposit === "pending" && "Payment submitted. We are waiting for processor confirmation."}
            {deposit === "cancelled" && "Checkout was cancelled; no status change was made."}
            {deposit === "failed" && "Payment could not be verified. Contact us before trying again."}
          </div>
        )}

        <div className="dash">
          <div className="dash-head">
            <span className="h">{request.customerName}</span>
            <span className="status-pill">{humanize(request.status)}</span>
          </div>
          <div className="track">
            {STEPS.map((step) => {
              const stepIndex = STATUS_ORDER.indexOf(step.key);
              const done = currentIndex > stepIndex;
              const active = currentIndex === stepIndex;
              return (
                <div key={step.key} className={`track-step ${done ? "done" : ""} ${active ? "active" : ""}`}>
                  <div className="node" />
                  <div className="t-label" style={{ whiteSpace: "pre-line" }}>{step.label}</div>
                </div>
              );
            })}
          </div>
        </div>

        {vehicleOptions.length > 0 && (
          <div style={{ marginTop: 36 }}>
            <div className="sec-eyebrow">Pick a vehicle</div>
            <h3 style={{ fontFamily: "var(--disp)", fontSize: 22, marginTop: 0 }}>
              We found these matches — choose the one you'd like us to pursue
            </h3>
            <VehicleOptionPicker
              requestId={request.id}
              options={vehicleOptions}
              selectedOptionId={request.selectedOptionId}
              accessToken={token || ""}
              locked={request.status !== "SUBMITTED"}
            />
            <p style={{ marginTop: 14 }}>
              <Link href={`/dashboard/${request.id}/summary${token ? `?token=${encodeURIComponent(token)}` : ""}`} style={{ color: "var(--safety-dim)", fontSize: 13.5 }}>
                Download a summary of these options as a PDF →
              </Link>
            </p>
          </div>
        )}

        {request.quotedTotalCents == null && (
          <div className="quote-ticket" style={{ marginTop: 28, maxWidth: 460 }}>
            <p style={{ fontSize: 14, margin: 0, lineHeight: 1.6 }}>
              {request.status === "SUBMITTED"
                ? "We've got your request and we're reviewing the real listing now. Once we've priced it, your quote — and a way to pay your deposit — will show up right here."
                : "We're finalizing your quote. Check back shortly."}
            </p>
          </div>
        )}

        {request.quotedTotalCents != null && (
          <div className="quote-ticket" style={{ marginTop: 28, maxWidth: 420 }}>
            <div className="quote-row"><span className="label">Winning bid / Buy-It-Now</span><span className="val">{formatUSDCents(request.quotedHammerCents || 0)}</span></div>
            <div className="quote-row"><span className="label">Auction &amp; doc fees</span><span className="val">{formatUSDCents(request.quotedAuctionFeesCents || 0)}</span></div>
            <div className="quote-row fee"><span className="label">Lotrunner service fee ({request.feeBps / 100}%)</span><span className="val">{formatUSDCents((request.quotedTotalCents || 0) - (request.quotedHammerCents || 0) - (request.quotedAuctionFeesCents || 0))}</span></div>
            <div className="quote-row total"><span className="label">Total</span><span className="val">{formatUSDCents(request.quotedTotalCents)}</span></div>

            {request.status === "QUOTE_APPROVED" && (
              <>
                <DepositButton
                  requestId={request.id}
                  accessToken={token || ""}
                  wireInstructions={process.env.WIRE_BANK_NAME && process.env.WIRE_ACCOUNT_NAME && process.env.WIRE_ACCOUNT_NUMBER && process.env.WIRE_ROUTING_NUMBER ? {
                    bankName: process.env.WIRE_BANK_NAME,
                    accountName: process.env.WIRE_ACCOUNT_NAME,
                    accountNumber: process.env.WIRE_ACCOUNT_NUMBER,
                    routingNumber: process.env.WIRE_ROUTING_NUMBER,
                    swift: process.env.WIRE_SWIFT || "N/A",
                  } : null}
                />
                <p style={{ fontSize: 12, color: "#8a8578", marginTop: 12, lineHeight: 1.6 }}>
                  Your deposit is refundable if we don't win this vehicle, subject to any processor
                  fees the payment provider does not return. It becomes
                  non-refundable only if we win at or under your approved quote and you decide not
                  to proceed. Full details in our{" "}
                  <Link href="/terms#refunds" style={{ color: "var(--safety-dim)" }}>Refund Policy</Link>.
                </p>
              </>
            )}
            {request.status === "QUOTE_SENT" && (
              <p style={{ fontSize: 13, color: "#6b6759", marginTop: 14, fontFamily: "var(--mono)" }}>
                Approve this quote with us before paying a deposit — reply to your confirmation email
                or contact us to lock it in.
              </p>
            )}
          </div>
        )}

        {(request.status === "WON" || request.status === "INVOICED" || request.status === "READY_FOR_PICKUP") && (
          <div className="ticket" style={{ marginTop: 28, maxWidth: 420, transform: "none" }}>
            <div className="ticket-top">
              <span className="lot">LOT — {request.lotNumber || "N/A"}</span>
              <span className="stamp">WON</span>
            </div>
            <div className="ticket-car">{request.makeModel || "Your vehicle"}</div>
            <div className="ticket-meta">
              <span>Won for {formatUSDCents(request.quotedHammerCents || 0)}</span>
            </div>
            <p style={{ fontSize: 13, color: "#6b6759", margin: 0 }}>
              Congratulations — we won this at auction on your behalf. Check the timeline below for
              pickup and title-transfer next steps.
            </p>
          </div>
        )}

        <div style={{ marginTop: 36 }}>
          <div className="sec-eyebrow">Timeline</div>
          <ul style={{ listStyle: "none", padding: 0, fontFamily: "var(--mono)", fontSize: 13 }}>
            {request.statusEvents.map((ev) => (
              <li key={ev.id} style={{ padding: "8px 0", borderBottom: "1px dashed var(--line-light)" }}>
                {ev.createdAt.toLocaleString()} — {humanize(ev.status)}{ev.note ? ` — ${ev.note}` : ""}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function humanize(status: string) {
  return status.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}
