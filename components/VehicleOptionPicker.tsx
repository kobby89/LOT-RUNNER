"use client";

import { useState } from "react";

type VehicleOption = {
  id: string;
  label: string;
  lotNumber?: string;
  price?: number;
  description?: string;
  imageUrl?: string;
};

export default function VehicleOptionPicker({
  requestId,
  options,
  selectedOptionId,
}: {
  requestId: string;
  options: VehicleOption[];
  selectedOptionId: string | null;
}) {
  const [selected, setSelected] = useState(selectedOptionId);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(optionId: string) {
    setLoading(optionId);
    setError(null);
    try {
      const res = await fetch(`/api/requests/${requestId}/select-option`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionId }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || "Couldn't save your choice. Try again.");
      }
      setSelected(optionId);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(null);
    }
  }

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16 }}>
        {options.map((o) => {
          const isSelected = selected === o.id;
          return (
            <div
              key={o.id}
              className="lot-card"
              style={{ border: isSelected ? "2px solid var(--safety)" : undefined }}
            >
              {o.imageUrl ? (
                <img src={o.imageUrl} alt={o.label} className="lot-photo" style={{ objectFit: "cover", width: "100%" }} />
              ) : (
                <div className="lot-photo">PHOTO ON REQUEST</div>
              )}
              <div className="lot-body">
                <div className="lot-title">{o.label}</div>
                <div className="lot-specs">
                  {o.lotNumber && <span>Lot <b>{o.lotNumber}</b></span>}
                  {o.price != null && <span>Price <b>${o.price.toLocaleString()}</b></span>}
                </div>
                {o.description && <p style={{ fontSize: 13, color: "#5a564a" }}>{o.description}</p>}
                <button
                  className={isSelected ? "btn-primary" : "btn-ghost"}
                  style={{ width: "100%", marginTop: 10 }}
                  onClick={() => choose(o.id)}
                  disabled={loading === o.id}
                >
                  {loading === o.id ? "Saving..." : isSelected ? "Selected ✓" : "Choose This One"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {error && <p style={{ color: "var(--safety)", fontFamily: "var(--mono)", fontSize: 13, marginTop: 10 }}>{error}</p>}
    </div>
  );
}
