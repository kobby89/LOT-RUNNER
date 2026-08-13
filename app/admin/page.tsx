"use client";

import { useEffect, useState } from "react";

type Req = {
  id: string;
  customerName: string;
  contactEmail: string;
  lotNumber?: string;
  makeModel?: string;
  maxBudget?: number;
  searchCriteria?: Record<string, string>;
  status: string;
  quotedHammer?: number;
  quotedAuctionFees?: number;
  feePercent: number;
  quotedTotal?: number;
  vehicleOptions?: VehicleOption[];
  selectedOptionId?: string;
  payments?: Array<{ id: string; provider: string; status: string; amountMinor: number; currency: string; createdAt: string }>;
  createdAt: string;
};

type VehicleOption = {
  id: string;
  label: string;
  lotNumber?: string;
  price?: number;
  description?: string;
  imageUrl?: string;
};

const STATUS_OPTIONS = [
  "SUBMITTED", "QUOTE_SENT", "QUOTE_APPROVED", "DEPOSIT_RECEIVED",
  "BIDDING_LIVE", "WON", "LOST", "INVOICED", "READY_FOR_PICKUP", "CANCELLED",
];

export default function AdminPage() {
  const [token, setToken] = useState("");
  const [authed, setAuthed] = useState(false);
  const [requests, setRequests] = useState<Req[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Record<string, boolean> | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  async function loadRequests() {
    const res = await fetch("/api/requests");

    if (!res.ok) {
      let message = res.status === 401 ? "Invalid admin token." : `Server error (${res.status}). Check Vercel logs.`;
      try {
        const body = await res.json();
        if (body?.error && typeof body.error === "string") message = body.error;
      } catch {
        // non-JSON error response, keep the generic message above
      }
      setError(message);
      setAuthed(false);
      return;
    }

    try {
      const { requests } = await res.json();
      setRequests(requests);
      setAuthed(true);
      setError(null);
      fetch("/api/system-status")
        .then((r) => r.json())
        .then(setStatus)
        .catch(() => {});
    } catch {
      setError("Server returned an unexpected response. Check Vercel logs.");
      setAuthed(false);
    }
  }

  async function login() {
    setError(null);
    const response = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setError(body?.error || "Unable to sign in.");
      return;
    }
    setToken("");
    await loadRequests();
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthed(false);
    setRequests([]);
    setStatus(null);
  }

  useEffect(() => {
    fetch("/api/admin/session")
      .then((response) => response.json())
      .then(async (session) => {
        if (session.authenticated) await loadRequests();
      })
      .catch(() => undefined)
      .finally(() => setCheckingSession(false));
  }, []);

  async function updateRequest(id: string, patch: Partial<Req>): Promise<boolean> {
    try {
      const res = await fetch(`/api/requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) return false;
      await loadRequests();
      return true;
    } catch {
      return false;
    }
  }

  async function cancelPayment(paymentId: string) {
    const response = await fetch(`/api/payments/${paymentId}/cancel`, { method: "POST" });
    if (response.ok) await loadRequests();
  }

  if (checkingSession) {
    return <section className="section on-asphalt"><div className="wrap">Checking admin session…</div></section>;
  }

  if (!authed) {
    return (
      <section className="section on-asphalt">
        <div className="wrap" style={{ maxWidth: 420 }}>
          <div className="sec-eyebrow">Staff only</div>
          <h2 className="sec-h" style={{ color: "var(--chalk)" }}>Admin access</h2>
          <div className="field">
            <label htmlFor="admin-token">Admin token</label>
            <input
              id="admin-token"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && login()}
              autoComplete="current-password"
            />
          </div>
          {error && <p style={{ color: "var(--safety)", fontFamily: "var(--mono)", fontSize: 13 }}>{error}</p>}
          <button className="btn-primary" onClick={login}>Enter</button>
          <p style={{ fontFamily: "var(--mono)", fontSize: 11.5, color: "#8a8578", marginTop: 20 }}>
            Your long-lived token is exchanged for an eight-hour, HttpOnly admin session.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="section">
      <div className="wrap">
        <div className="sec-eyebrow">Staff dashboard</div>
        <div className="admin-heading">
          <h2 className="sec-h">Open &amp; closed requests</h2>
          <button className="btn-ghost" onClick={logout}>Sign out</button>
        </div>

        {status && (() => {
          const missing = Object.entries({
            "Email notifications (Resend)": status.email,
            "Card payments (Stripe)": status.stripe,
            "PayPal": status.paypal,
            "Mobile Money (Flutterwave)": status.flutterwave,
            "Wire transfer bank details": status.wireTransfer,
            "Application URL": status.appUrl,
            "Dashboard link encryption": status.dashboardSecurity,
            "Attorney review of customer terms": status.legalReviewed,
          }).filter(([, ok]) => !ok);
          if (missing.length === 0) return null;
          return (
            <div style={{ background: "#fdf1e8", border: "1px solid var(--safety)", padding: "14px 18px", marginBottom: 24, fontSize: 13.5 }}>
              <strong style={{ color: "var(--safety-dim)" }}>Not configured yet — customers won't get these:</strong>
              <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>
                {missing.map(([label]) => <li key={label}>{label}</li>)}
              </ul>
              <span style={{ color: "#6b6759" }}>Set the matching keys in Vercel → Environment Variables, then redeploy.</span>
            </div>
          );
        })()}

        <div className="admin-table-wrap"><table className="admin">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Lot / Vehicle</th>
              <th>Budget</th>
              <th>Status</th>
              <th>Hammer</th>
              <th>Auction Fees</th>
              <th>Fee %</th>
              <th>Total</th>
              <th>Options</th>
              <th>Payments</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {requests.map((r) => (
              <RequestRow key={r.id} request={r} onSave={(patch) => updateRequest(r.id, patch)} onCancelPayment={cancelPayment} />
            ))}
          </tbody>
        </table></div>
      </div>
    </section>
  );
}

function RequestRow({ request, onSave, onCancelPayment }: {
  request: Req;
  onSave: (patch: Partial<Req>) => Promise<boolean>;
  onCancelPayment: (paymentId: string) => Promise<void>;
}) {
  const [status, setStatus] = useState(request.status);
  const [hammer, setHammer] = useState(request.quotedHammer ?? "");
  const [fees, setFees] = useState(request.quotedAuctionFees ?? "");
  const [pct, setPct] = useState(request.feePercent * 100);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [options, setOptions] = useState<VehicleOption[]>(request.vehicleOptions || []);
  const [optionsSaveState, setOptionsSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  async function handleSave() {
    setSaveState("saving");
    const ok = await onSave({
      status,
      quotedHammer: typeof hammer === "number" ? hammer : undefined,
      quotedAuctionFees: typeof fees === "number" ? fees : 0,
      feePercent: pct / 100,
    });
    setSaveState(ok ? "saved" : "error");
    if (ok) setTimeout(() => setSaveState("idle"), 2000);
  }

  function addOption() {
    setOptions([...options, { id: `opt_${Date.now()}`, label: "", lotNumber: "", price: undefined, description: "" }]);
  }
  function updateOption(id: string, field: keyof VehicleOption, value: string) {
    setOptions(options.map((o) => (o.id === id ? { ...o, [field]: field === "price" ? Number(value) || undefined : value } : o)));
  }
  function removeOption(id: string) {
    setOptions(options.filter((o) => o.id !== id));
  }
  async function saveOptions() {
    setOptionsSaveState("saving");
    const ok = await onSave({ vehicleOptions: options });
    setOptionsSaveState(ok ? "saved" : "error");
    if (ok) setTimeout(() => setOptionsSaveState("idle"), 2000);
  }

  return (
    <>
      <tr>
        <td>{request.customerName}<br /><span style={{ color: "#8a8578" }}>{request.contactEmail}</span></td>
        <td>
          {request.lotNumber || request.makeModel || "—"}
          {request.searchCriteria && Object.keys(request.searchCriteria).length > 0 && (
            <div style={{ fontSize: 11, color: "#8a8578", marginTop: 4, fontFamily: "var(--mono)" }}>
              {Object.entries(request.searchCriteria).map(([k, v]) => `${k}: ${v}`).join(", ")}
            </div>
          )}
        </td>
        <td>{request.maxBudget ? `$${request.maxBudget}` : "—"}</td>
        <td>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </td>
        <td><input type="number" value={hammer} onChange={(e) => setHammer(e.target.value === "" ? "" : Number(e.target.value))} style={{ width: 90 }} /></td>
        <td><input type="number" value={fees} placeholder="0" onChange={(e) => setFees(e.target.value === "" ? "" : Number(e.target.value))} style={{ width: 90 }} /></td>
        <td><input aria-label="Service fee percentage" type="number" min={0} max={100} step={0.1} value={pct} onChange={(e) => setPct(Number(e.target.value))} style={{ width: 60 }} /></td>
        <td>{request.quotedTotal ? `$${request.quotedTotal.toLocaleString()}` : "—"}</td>
        <td>
          <button className="btn-ghost" style={{ padding: "6px 12px", fontSize: 11 }} onClick={() => setOptionsOpen((o) => !o)}>
            {options.length > 0 ? `${options.length} option${options.length > 1 ? "s" : ""}` : "Add options"}
          </button>
        </td>
        <td>
          {request.payments?.length ? request.payments.map((payment) => (
            <div key={`${payment.provider}-${payment.createdAt}`} style={{ fontSize: 11, whiteSpace: "nowrap" }}>
              {payment.provider}: {payment.status}
              {payment.status === "PENDING" && (
                <button className="link-button" onClick={() => onCancelPayment(payment.id)}>Cancel</button>
              )}
            </div>
          )) : "—"}
        </td>
        <td>
          <button className="btn-ghost" style={{ padding: "6px 12px", fontSize: 11 }} onClick={handleSave} disabled={saveState === "saving"}>
            {saveState === "saving" ? "Saving..." : saveState === "saved" ? "Saved ✓" : saveState === "error" ? "Failed — retry" : "Save"}
          </button>
        </td>
      </tr>
      {optionsOpen && (
        <tr>
          <td colSpan={11} style={{ background: "#f6f4ee" }}>
            <div style={{ padding: "16px 4px" }}>
              <p style={{ fontSize: 12.5, color: "#6b6759", marginTop: 0 }}>
                Add specific listings you've found for this customer to choose between. They'll see these
                on their dashboard and can pick one before paying a deposit.
              </p>
              {options.map((o) => (
                <div key={o.id} style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <input placeholder="Label (e.g. 2021 Honda CR-V)" value={o.label} onChange={(e) => updateOption(o.id, "label", e.target.value)} style={{ width: 200 }} />
                  <input placeholder="Lot #" value={o.lotNumber || ""} onChange={(e) => updateOption(o.id, "lotNumber", e.target.value)} style={{ width: 90 }} />
                  <input placeholder="Price" type="number" value={o.price ?? ""} onChange={(e) => updateOption(o.id, "price", e.target.value)} style={{ width: 90 }} />
                  <input placeholder="Notes (damage, odometer, etc.)" value={o.description || ""} onChange={(e) => updateOption(o.id, "description", e.target.value)} style={{ width: 260 }} />
                  <input placeholder="Photo URL (optional)" value={o.imageUrl || ""} onChange={(e) => updateOption(o.id, "imageUrl", e.target.value)} style={{ width: 200 }} />
                  <button className="btn-ghost" style={{ padding: "4px 10px", fontSize: 11 }} onClick={() => removeOption(o.id)}>Remove</button>
                </div>
              ))}
              <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
                <button className="btn-ghost" style={{ padding: "6px 12px", fontSize: 11 }} onClick={addOption}>+ Add another option</button>
                <button className="btn-primary" style={{ padding: "6px 16px", fontSize: 11 }} onClick={saveOptions} disabled={optionsSaveState === "saving"}>
                  {optionsSaveState === "saving" ? "Saving..." : optionsSaveState === "saved" ? "Saved ✓" : optionsSaveState === "error" ? "Failed — retry" : "Save Options"}
                </button>
              </div>
              {request.selectedOptionId && (
                <p style={{ fontSize: 12, color: "var(--safety-dim)", marginTop: 10 }}>
                  Customer has selected: {options.find((o) => o.id === request.selectedOptionId)?.label || "an option"}
                </p>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
