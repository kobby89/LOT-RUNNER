import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import PrintButton from "@/components/PrintButton";
import { hasDashboardAccess } from "@/lib/request-access";
import { vehicleOptionsFromJson } from "@/lib/vehicle-option";

export const dynamic = "force-dynamic";

export default async function SummaryPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { id } = await params;
  const { token } = await searchParams;
  const request = await prisma.request.findUnique({ where: { id } });
  if (!request || !hasDashboardAccess(request.accessTokenHash, token)) return notFound();

  const options = vehicleOptionsFromJson(request.vehicleOptions);

  return (
    <section className="section">
      <div className="wrap" style={{ maxWidth: 720 }}>
        <div className="no-print">
          <PrintButton />
        </div>

        <div className="sec-eyebrow">Vehicle Options Summary</div>
        <h2 className="sec-h">Prepared for {request.customerName}</h2>
        <p style={{ fontSize: 13, color: "#8a8578", fontFamily: "var(--mono)" }}>
          Request #{request.id.slice(-6).toUpperCase()} — {new Date().toLocaleDateString()}
        </p>

        {options.length === 0 ? (
          <p>No options have been added to this request yet.</p>
        ) : (
          <table className="admin" style={{ marginTop: 24 }}>
            <thead>
              <tr>
                <th>Vehicle</th>
                <th>Lot #</th>
                <th>Price</th>
                <th>Notes</th>
                <th>Selected</th>
              </tr>
            </thead>
            <tbody>
              {options.map((o) => (
                <tr key={o.id}>
                  <td>{o.label}</td>
                  <td>{o.lotNumber || "—"}</td>
                  <td>{o.price != null ? `$${o.price.toLocaleString()}` : "—"}</td>
                  <td>{o.description || "—"}</td>
                  <td>{request.selectedOptionId === o.id ? "✓" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div style={{ marginTop: 40, fontSize: 13.5, lineHeight: 1.7, color: "#3a3833" }}>
          <h3>Before you commit</h3>
          <p>
            Selecting an option here does not charge you anything. Once you approve a quote and pay
            a deposit, we begin bidding or purchasing on your behalf using our own auction account.
          </p>
          <p>
            <strong>Refund policy summary:</strong> your deposit is refundable if we do not win the
            vehicle, less any processor fee that the payment provider does not return. It becomes non-refundable only if we win at or under your approved quote and
            you decide not to proceed with the purchase. See the Terms of Service on this website.
          </p>
        </div>
      </div>

      <style>{`
        @media print {
          .no-print, header.site, footer { display: none !important; }
          body { background: white !important; }
        }
      `}</style>
    </section>
  );
}
