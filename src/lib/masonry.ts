// Place cards in the shortest column, keeping date order across each row.
// Tiny implicit grid tracks hit Firefox's grid limit on long feeds, so cards share one row and are offset instead.
export function placeMasonry(container: HTMLElement, cards: HTMLElement[]) {
  const style = getComputedStyle(container);
  const columns = Number(style.getPropertyValue('--columns')) || 1;
  if (columns < 2) {
    for (const card of cards) {
      card.style.removeProperty('--cell');
      card.style.removeProperty('--offset');
    }
    return;
  }
  const gap = parseFloat(style.rowGap);
  const offsets = Array<number>(columns).fill(0);
  // Read all natural heights before moving any card.
  const heights = cards.map((card) => card.getBoundingClientRect().height);
  cards.forEach((card, i) => {
    const top = Math.min(...offsets);
    const column = offsets.indexOf(top);
    card.style.setProperty('--cell', '1 / ' + (column + 1));
    card.style.setProperty('--offset', top + 'px');
    offsets[column] = top + heights[i] + gap;
  });
}
