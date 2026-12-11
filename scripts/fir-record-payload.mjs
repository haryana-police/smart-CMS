// Imported FIR seeds (prisma/chandinibagh-2024-seed.json, partb-seed.json,
// fir-76-2024-seed.json) store `firYear` as a string ("2026"). The application
// compares it numerically, so every imported record fell out of year filters —
// including the next-FIR-number calculation, which restarted the register at
// FIR/0001. Normalise the payload before it reaches the FirRecord table.
export function normalizeFirPayload(payload) {
  if (!payload || typeof payload !== "object") return payload;
  const direct = Number(payload.firYear);
  if (Number.isInteger(direct) && direct >= 1900 && direct <= 2200) {
    return { ...payload, firYear: direct };
  }
  const fromNumber = /\/(\d{4})\s*$/.exec(String(payload.firNumber || ""));
  const fromDate = /^(\d{4})-\d{2}-\d{2}/.exec(String(payload.firDate || ""));
  const fallback = Number(fromNumber?.[1] || fromDate?.[1]);
  return Number.isInteger(fallback) && fallback >= 1900 && fallback <= 2200
    ? { ...payload, firYear: fallback }
    : payload;
}
