import * as T from "three";
import { money } from "../../utils/currency.js";

/**
 * Renders the billing counter monitor display onto a reusable CanvasTexture.
 * Supports standby and active POS cart views.
 */
export function createCheckoutScreenTexture({ width = 768, height = 512 } = {}) {
  if (typeof document === "undefined" || !document.createElement) {
    return {
      texture: null,
      render() {},
      dispose() {},
    };
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;

  let lastSignature = "";

  function render({
    active = false,
    storeName = "Market Lane",
    items = [],
    subtotal = 0,
    totalCount = 0,
    currency = "USD",
  } = {}) {
    if (!ctx) return;

    const sig = JSON.stringify({ active, storeName, items, subtotal, totalCount, currency });
    if (sig === lastSignature) return;
    lastSignature = sig;

    if (!active) {
      ctx.fillStyle = "#0b0f14";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#1c2430";
      ctx.fillRect(24, 24, width - 48, height - 48);

      ctx.fillStyle = "#8b98a8";
      ctx.font = "700 30px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(storeName || "CHECKOUT").toUpperCase(), width / 2, height * 0.44);

      ctx.fillStyle = "#5c6876";
      ctx.font = "500 18px system-ui, -apple-system, sans-serif";
      ctx.fillText("STANDBY — APPROACH COUNTER", width / 2, height * 0.56);
      texture.needsUpdate = true;
      return;
    }

    // Active POS background
    ctx.fillStyle = "#10161d";
    ctx.fillRect(0, 0, width, height);

    // Header
    ctx.fillStyle = "#18222d";
    ctx.fillRect(0, 0, width, 74);
    ctx.fillStyle = "#d8ad48";
    ctx.fillRect(0, 72, width, 3);

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#faf8ef";
    ctx.font = "700 26px system-ui, -apple-system, sans-serif";
    ctx.fillText(String(storeName || "Store"), 28, 37, width * 0.6);

    ctx.textAlign = "right";
    ctx.fillStyle = "#8ce0a8";
    ctx.font = "600 18px system-ui, -apple-system, sans-serif";
    ctx.fillText(`${totalCount} ${totalCount === 1 ? "ITEM" : "ITEMS"}`, width - 28, 37);

    // Body
    if (!items.length) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#e6edf3";
      ctx.font = "600 26px system-ui, -apple-system, sans-serif";
      ctx.fillText("Your trolley is empty", width / 2, height * 0.45);
      ctx.fillStyle = "#8b98a8";
      ctx.font = "400 18px system-ui, -apple-system, sans-serif";
      ctx.fillText("Collect items from the store shelves to view your bill", width / 2, height * 0.55);
    } else {
      const maxRows = 6;
      const visible = items.slice(0, maxRows);
      let y = 104;
      const rowH = 50;

      for (const line of visible) {
        ctx.fillStyle = "#151d26";
        ctx.fillRect(22, y - 18, width - 44, 42);

        const label = line.variantName ? `${line.productName} (${line.variantName})` : line.productName;
        ctx.textAlign = "left";
        ctx.fillStyle = "#f0f4f8";
        ctx.font = "600 18px system-ui, -apple-system, sans-serif";
        ctx.fillText(String(label || "Item"), 34, y, width * 0.52);

        ctx.textAlign = "right";
        ctx.fillStyle = "#9fb0c0";
        ctx.font = "500 16px system-ui, -apple-system, sans-serif";
        ctx.fillText(`${line.quantity} × ${money(line.unitPrice, currency)}`, width - 155, y);

        ctx.fillStyle = "#faf8ef";
        ctx.font = "700 18px system-ui, -apple-system, sans-serif";
        ctx.fillText(money(line.lineTotal, currency), width - 34, y);

        y += rowH;
      }

      if (items.length > maxRows) {
        ctx.textAlign = "center";
        ctx.fillStyle = "#8b98a8";
        ctx.font = "500 15px system-ui, -apple-system, sans-serif";
        ctx.fillText(`+ ${items.length - maxRows} more item(s)`, width / 2, y + 2);
      }
    }

    // Footer
    ctx.fillStyle = "#18222d";
    ctx.fillRect(0, height - 74, width, 74);
    ctx.fillStyle = "#263445";
    ctx.fillRect(0, height - 74, width, 2);

    ctx.textAlign = "center";
    ctx.fillStyle = "#8ce0a8";
    ctx.font = "600 14px system-ui, -apple-system, sans-serif";
    ctx.fillText("CLICK SCREEN TO OPEN TROLLEY", width / 2, height - 58);

    ctx.textAlign = "left";
    ctx.fillStyle = "#9fb0c0";
    ctx.font = "600 20px system-ui, -apple-system, sans-serif";
    ctx.fillText(`SUBTOTAL (${totalCount} items)`, 28, height - 36);

    ctx.textAlign = "right";
    ctx.fillStyle = "#d8ad48";
    ctx.font = "700 28px system-ui, -apple-system, sans-serif";
    ctx.fillText(money(subtotal, currency), width - 28, height - 36);

    texture.needsUpdate = true;
  }

  function dispose() {
    texture.dispose();
  }

  return {
    texture,
    render,
    dispose,
  };
}
