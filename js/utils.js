// Utilidades compartidas del proyecto.
// Este archivo evitara repetir funciones simples en varios modulos.

export function formatCurrency(value) {
  const numericValue = Number(value) || 0;
  return `Bs ${numericValue.toFixed(2)}`;
}

export function formatText(value) {
  return String(value ?? "").trim();
}
