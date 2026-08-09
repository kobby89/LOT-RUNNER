import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatUSD } from "@/lib/fee";
import DepositButton from "@/components/DepositButton";
import VehicleOptionPicker from "@/components/VehicleOptionPicker";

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

export default async function DashboardPage({ params }: { params: { id: string } }) {
  const request = await prisma.request.findUnique({
    where: { id: params.id },
    include: { statusEvents: { orderBy: { createdAt: "asc" } } },
  });

  if (!request) return notFound();

  const currentIndex = STATUS_ORDER.indexOf(request.status);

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

        {request.vehicleOptions != null && (request.vehicleOptions as any[]).length > 0 && (
          <div style={{ marginTop: 36 }}>
            <div className="sec-eyebrow">Pick a vehicle</div>
            <h3 style={{ fontFamily: "var(--disp)", fontSize: 22, marginTop: 0 }}>
              We found these matches — choose the one you'd like us to pursue
            </h3>
            <VehicleOptionPicker
              requestId={request.id}
              options={request.vehicleOptions as any[]}
              selectedOptionId={request.selectedOptionId}
            />
            <p style={{ marginTop: 14 }}>
              <Link href={`/dashboard/${request.id}/summary`} style={{ color: "var(--safety-dim)", fontSize: 13.5 }}>
                Download a summary of these options as a PDF →
              </Link>
            </p>
          </div>
        )}

        {request.quotedTotal == null && (
          <div className="quote-ticket" style={{ marginTop: 28, maxWidth: 460 }}>
            <p style={{ fontSize: 14, margin: 0, lineHeight: 1.6 }}>
              {request.status === "SUBMITTED"
                ? "We've got your request and we're reviewing the real listing now. Once we've priced it, your quote — and a way to pay your deposit — will show up right here."
                : "We're finalizing your quote. Check back shortly."}
            </p>
          </div>
        )}

        {request.quotedTotal != null && (
          <div className="quote-ticket" style={{ marginTop: 28, maxWidth: 420 }}>
            <div className="quote-row"><span className="label">Winning bid / Buy-It-Now</span><span className="val">{formatUSD(request.quotedHammer || 0)}</span></div>
            <div className="quote-row"><span className="label">Auction &amp; doc fees</span><span className="val">{formatUSD(request.quotedAuctionFees || 0)}</span></div>
            <div className="quote-row fee"><span className="label">Lotrunner service fee ({Math.round(request.feePercent * 100)}%)</span><span className="val">{formatUSD((request.quotedTotal || 0) - (request.quotedHammer || 0) - (request.quotedAuctionFees || 0))}</span></div>
            <div className="quote-row total"><span className="label">Total</span><span className="val">{formatUSD(request.quotedTotal)}</span></div>

            {request.status === "QUOTE_APPROVED" && (
              <>
                <DepositButton
                  requestId={request.id}
                  wireInstructions={{
                    bankName: process.env.WIRE_BANK_NAME || "Not configured yet",
                    accountName: process.env.WIRE_ACCOUNT_NAME || "Not configured yet",
                    accountNumber: process.env.WIRE_ACCOUNT_NUMBER || "Not configured yet",
                    routingNumber: process.env.WIRE_ROUTING_NUMBER || "Not configured yet",
                    swift: process.env.WIRE_SWIFT || "Not configured yet",
                  }}
                />
                <p style={{ fontSize: 12, color: "#8a8578", marginTop: 12, lineHeight: 1.6 }}>
                  Your deposit is fully refundable if we don't win this vehicle. It becomes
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
              <span>Won for {formatUSD(request.quotedHammer || 0)}</span>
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
