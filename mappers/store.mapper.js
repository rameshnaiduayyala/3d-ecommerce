export function mapStoreSettings(raw = {}) {
  return {
    storeName: raw?.storeName ?? "",
    storeTagline: raw?.storeTagline ?? null,
    logoUrl: raw?.logoUrl ?? null,
    defaultCurrency: raw?.defaultCurrency ?? "USD",
    isMaintenanceMode: Boolean(raw?.isMaintenanceMode),
    maintenanceMessage: raw?.maintenanceMessage ?? null,
  };
}
