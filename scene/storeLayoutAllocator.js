/**
 * Dynamically allocates generic modular racks (from layout-express.json / layout.json)
 * to active root categories (departments) and active child categories (rack sections)
 * based on category product counts and available physical capacity.
 *
 * - Does NOT exclude categories when showOnHome is false (only requires isActive !== false).
 * - Handles empty categories (count === 0) and direct products on parent categories (directCount > 0).
 * - Preserves stable rackId identifiers and Slot_* anchors without Blender re-export.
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

  // Compute effective demand per root category (include directCount + active children counts)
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
      allocatedRacks: [],
    };
  });

  // Allocate at least 1 rack to each root if capacity allows, prioritizing non-empty categories first
  const totalFixtures = shoppingFixtures.length;
  const nonEmptyRoots = rootEntries.filter((e) => e.totalCount > 0);
  const totalWeight = nonEmptyRoots.reduce((s, e) => s + e.totalCount, 0);

  const countsByRoot = new Array(rootEntries.length).fill(0);
  let remaining = totalFixtures;

  // Step 1: guarantee 1 rack per root category while racks remain (non-empty first)
  const orderedIndices = rootEntries
    .map((e, idx) => ({ idx, weight: e.totalCount }))
    .sort((a, b) => b.weight - a.weight)
    .map((x) => x.idx);

  for (const idx of orderedIndices) {
    if (remaining <= 0) break;
    countsByRoot[idx] = 1;
    remaining--;
  }

  // Step 2: distribute remaining racks proportionally by category product count
  if (remaining > 0 && totalWeight > 0) {
    const remainders = [];
    let extraAssigned = 0;
    for (let i = 0; i < rootEntries.length; i++) {
      if (rootEntries[i].totalCount <= 0) continue;
      const exact = (rootEntries[i].totalCount / totalWeight) * remaining;
      const add = Math.floor(exact);
      countsByRoot[i] += add;
      extraAssigned += add;
      remainders.push({ i, frac: exact - add });
    }
    let leftover = remaining - extraAssigned;
    remainders.sort((a, b) => b.frac - a.frac);
    for (let k = 0; k < leftover && remainders.length > 0; k++) {
      countsByRoot[remainders[k % remainders.length].i] += 1;
    }
  } else if (remaining > 0) {
    for (let k = 0; k < remaining; k++) {
      countsByRoot[k % rootEntries.length] += 1;
    }
  }

  // Assign concrete fixtures in spatial/layout order to each root & child section
  const rackAssignments = new Map();
  let fixtureCursor = 0;

  for (let i = 0; i < rootEntries.length; i++) {
    const entry = rootEntries[i];
    const rackCount = countsByRoot[i];
    for (let r = 0; r < rackCount && fixtureCursor < totalFixtures; r++) {
      const fixture = shoppingFixtures[fixtureCursor++];
      const section = entry.sections[r % entry.sections.length];
      const assignment = {
        rackId: fixture.objectId,
        fixtureDepartmentId: fixture.departmentId,
        departmentId: entry.root.id,
        departmentName: entry.root.name,
        sectionId: section.id,
        sectionName: section.name,
        isDirectParent: section.isDirectParent,
        isEmptyCategory: section.isEmpty,
        position: fixture.position,
      };
      entry.allocatedRacks.push(assignment);
      rackAssignments.set(fixture.objectId, assignment);
    }
  }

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
    unassignedRacks: shoppingFixtures.slice(fixtureCursor).map((f) => f.objectId),
  };
}
