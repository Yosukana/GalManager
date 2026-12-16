export function applySavedOrder<T>(
  items: readonly T[],
  order: readonly string[],
  getId: (item: T) => string,
): T[] {
  if (!order.length) return [...items];
  const positions = new Map(order.map((id, index) => [id, index]));
  return items
    .map((item, index) => ({ item, index, position: positions.get(getId(item)) }))
    .sort((first, second) => {
      const firstPosition = first.position;
      const secondPosition = second.position;
      if (firstPosition != null && secondPosition != null) {
        return firstPosition - secondPosition;
      }
      if (firstPosition != null) return -1;
      if (secondPosition != null) return 1;
      return first.index - second.index;
    })
    .map((entry) => entry.item);
}

export function moveListItem<T>(
  items: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  const copy = [...items];
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= copy.length ||
    toIndex >= copy.length ||
    fromIndex === toIndex
  ) {
    return copy;
  }
  const [moved] = copy.splice(fromIndex, 1);
  if (moved === undefined) return copy;
  copy.splice(toIndex, 0, moved);
  return copy;
}
