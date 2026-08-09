"use client";

export default function PrintButton() {
  return (
    <button className="btn-primary" onClick={() => window.print()} style={{ marginBottom: 24 }}>
      Print / Save as PDF
    </button>
  );
}
