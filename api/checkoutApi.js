const base = (import.meta.env?.VITE_CHECKOUT_API_URL || "/api").replace(/\/+$/, "");

export async function checkoutRequest(action, body) {
  const res = await fetch(`${base}/checkout/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(22000),
  });
  const data = await res.json();
  if (!res.ok) {
    throw Object.assign(new Error(data.error || "Checkout failed. Your trolley is saved."), {
      status: res.status,
    });
  }
  return data;
}

export const pendingKey = "market.checkout.pending.v1";

export function readPending() {
  try {
    return JSON.parse(sessionStorage.getItem(pendingKey));
  } catch {
    return null;
  }
}
