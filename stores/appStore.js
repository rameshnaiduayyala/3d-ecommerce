import { QUALITY_CYCLE } from "../config/movement.js";

const QUALITY_KEY = "market.quality";
const INSPECTED_KEY = "market.inspectedProductId";

export function loadSavedQuality() {
  try {
    const saved = localStorage.getItem(QUALITY_KEY);
    return QUALITY_CYCLE.includes(saved) ? saved : "auto";
  } catch {
    return "auto";
  }
}

export function persistQuality(quality) {
  try {
    localStorage.setItem(QUALITY_KEY, quality);
  } catch {}
}

export function loadSavedInspectedId(catalogById) {
  try {
    const savedId = sessionStorage.getItem(INSPECTED_KEY);
    return savedId && catalogById?.has(savedId) ? savedId : null;
  } catch {
    return null;
  }
}

export function persistInspectedId(id) {
  try {
    if (id) sessionStorage.setItem(INSPECTED_KEY, id);
    else sessionStorage.removeItem(INSPECTED_KEY);
  } catch {}
}
