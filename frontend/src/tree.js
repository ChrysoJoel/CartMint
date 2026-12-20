export function pathOf(categories, id) {
  const path = [];
  for (
    let c = categories.find((x) => x.id === id);
    c;
    c = categories.find((x) => x.id === c.parentId)
  )
    path.unshift(c);
  return path;
}
