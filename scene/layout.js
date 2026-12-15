export function planStore(departments) {
  const bays = [];
  for (const department of departments) {
    // Four product facings per rack keeps labels and pickup zones wide enough.
    for (
      let offset = 0;
      offset < Math.max(1, department.products.length);
      offset += 4
    ) {
      const i = bays.length,
        row = Math.floor(i / 2);
      bays.push({
        department,
        products: department.products.slice(offset, offset + 4),
        x: i % 2 ? 2.82 : -2.72,
        z: 1.09 - row * 3.6 - (i % 2 ? 0.47 : 0),
        width: 3.98,
        number: i + 1,
      });
    }
  }
  const extension = Math.max(0, Math.ceil(bays.length / 2) - 2) * 4;
  return { bays, extension, back: -4 - extension };
}
