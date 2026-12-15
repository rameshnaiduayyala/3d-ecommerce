/**
 * Dynamically allocates modular shelves and racks (gondola shelves, wall racks, wooden shelves)
 * to active root categories (departments) and active child categories (shelf sections).
 *
 * - Each department receives its own dedicated shelf/rack(s) of a consistent fixture type
 *   (either wooden shelves OR metal shelves/racks) without mixing types inside a department.
 * - Does NOT exclude categories when showOnHome is false (only requires isActive !== false).
 * - Handles empty categories (count === 0) and direct products on parent categories (directCount > 0).
 */
export function allocateRacksToCategories(categoryTree = [], fixtureObjects = []) {
  const activeRoots = (Array.isArray(categoryTree) ? categoryTree : [])
    .filter((cat) => cat && cat.isActive !== false)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  const shoppingFixtures = (Array.isArray(fixtureObjects) ? fixtureObjects : []).filter(
    (f) => f && f.departmentId !== "CHECKOUT",
  );

  if (!activeRoots.length || !shoppingFixtures.length) {
    return {
      departments: [],
      rackAssignments: new Map(),
      unassignedRacks: shoppingFixtures.map((f) => f.objectId),
    };
  }

  // Group fixtures by asset type so each department gets one cohesive shelf style (wooden OR metal shelf/rack)
  const fixturesByType = new Map();
  for (const f of shoppingFixtures) {
    const typeKey = f.assetUrl || "default";
    if (!fixturesByType.has(typeKey)) fixturesByType.set(typeKey, []);
    fixturesByType.get(typeKey).push(f);
  }
  const typePools = [...fixturesByType.entries()].map(([assetUrl, list]) => ({
    assetUrl,
    available: [...list],
  }));

  const rootEntries = activeRoots.map((root) => {
    const activeChildren = (root.children || [])
      .filter((ch) => ch && ch.isActive !== false)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

    const sections = [];
    if ((root.directCount ?? 0) > 0 || activeChildren.length === 0) {
      sections.push({
        id: root.id,
        name: root.name,
        slug: root.slug,
        isDirectParent: true,
        isEmpty: (root.directCount ?? 0) === 0 && (root.count ?? 0) === 0,
        count: root.directCount ?? root.count ?? 0,
      });
    }
    for (const ch of activeChildren) {
      sections.push({
        id: ch.id,
        name: ch.name,
        slug: ch.slug,
        isDirectParent: false,
        isEmpty: (ch.count ?? 0) === 0,
        count: ch.count ?? 0,
      });
    }

    const totalCount = Math.max(0, root.count ?? sections.reduce((s, sec) => s + sec.count, 0));
    return {
      root,
      sections,
      totalCount,
      assignedType: null,
      allocatedRacks: [],
    };
  });

  // Sort departments by product count (non-empty first) so each gets at least 1 dedicated shelf
  const orderedIndices = rootEntries
    .map((e, idx) => ({ idx, weight: e.totalCount }))
    .sort((a, b) => b.weight - a.weight)
    .map((x) => x.idx);

  const rackAssignments = new Map();

  function assignFixtureToEntry(entry, fixture) {
    const section = entry.sections[entry.allocatedRacks.length % entry.sections.length];
    const assignment = {
      rackId: fixture.objectId,
      fixtureDepartmentId: fixture.departmentId,
      fixtureAssetUrl: fixture.assetUrl,
      departmentId: entry.root.id,
      departmentName: entry.root.name,
      sectionId: section.id,
      sectionName: section.name,
      isDirectParent: section.isDirectParent,
      isEmptyCategory: section.isEmpty,
      position: fixture.position,
      rotation: fixture.rotation,
    };
    entry.allocatedRacks.push(assignment);
    rackAssignments.set(fixture.objectId, assignment);
  }

  // Pass 1: Give every department 1 dedicated shelf/rack, preferring a pool with available fixtures
  let poolCursor = 0;
  for (const idx of orderedIndices) {
    const entry = rootEntries[idx];
    const pool =
      typePools.find((p, pIdx) => pIdx >= poolCursor && p.available.length > 0) ||
      typePools.find((p) => p.available.length > 0);
    if (!pool) break;
    entry.assignedType = pool.assetUrl;
    assignFixtureToEntry(entry, pool.available.shift());
    poolCursor = (typePools.indexOf(pool) + 1) % typePools.length;
  }

  // Pass 2: Assign remaining shelves to departments of the SAME shelf type first (preserving 1 style per department)
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const idx of orderedIndices) {
      const entry = rootEntries[idx];
      if (entry.totalCount <= 0 && rootEntries.some((r) => r.totalCount > 0)) continue;
      const samePool = typePools.find((p) => p.assetUrl === entry.assignedType && p.available.length > 0);
      if (samePool) {
        assignFixtureToEntry(entry, samePool.available.shift());
        progressed = true;
      }
    }
  }

  // Pass 3: If any pool still has leftover shelves and no department of that type exists, assign to remaining departments
  for (const pool of typePools) {
    while (pool.available.length > 0) {
      const target =
        rootEntries.find((e) => e.allocatedRacks.length === 0) ||
        rootEntries
          .slice()
          .sort((a, b) => a.allocatedRacks.length - b.allocatedRacks.length)[0];
      if (!target) break;
      assignFixtureToEntry(target, pool.available.shift());
    }
  }

  const unassignedRacks = typePools.flatMap((p) => p.available.map((f) => f.objectId));

  return {
    departments: rootEntries.map((e) => ({
      id: e.root.id,
      name: e.root.name,
      slug: e.root.slug,
      count: e.totalCount,
      sections: e.sections,
      racks: e.allocatedRacks,
    })),
    rackAssignments,
    unassignedRacks,
  };
}
