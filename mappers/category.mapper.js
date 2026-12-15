export function mapCategoryNode(raw = {}) {
  const children = Array.isArray(raw?.children)
    ? raw.children.map(mapCategoryNode).sort((a, b) => a.sortOrder - b.sortOrder)
    : [];

  return {
    id: raw?.id ?? "",
    name: raw?.name ?? "",
    slug: raw?.slug ?? "",
    parentId: raw?.parentId ?? null,
    children,
    sortOrder: Number.isFinite(raw?.sortOrder) ? raw.sortOrder : 0,
    isActive: raw?.isActive !== false,
    count: Number.isFinite(raw?.count) ? raw.count : 0,
    directCount: Number.isFinite(raw?.directCount) ? raw.directCount : 0,
    imageUrl: raw?.imageUrl ?? null,
  };
}

export function mapCategoryTree(rawTree = []) {
  if (!Array.isArray(rawTree)) return [];
  return rawTree.map(mapCategoryNode).sort((a, b) => a.sortOrder - b.sortOrder);
}
