export function applyFinancialVisibility(values, visible) {
  for (const [element, value] of values) {
    element.textContent = visible ? value : '••••••';
  }
}
