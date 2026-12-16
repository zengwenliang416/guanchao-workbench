// How a code shown in one tab (自选's symbol, 研究卡片's code, 高股息's 代码) is matched to the
// symbol another file lists it under: spaces trimmed, case ignored, leading zeros kept.

export const symbolKey = (symbol: string): string => symbol.trim().toUpperCase()

/** The first item listed under `symbol`; null when none is. */
export function findBySymbol<T extends { symbol: string }>(items: readonly T[], symbol: string): T | null {
  const key = symbolKey(symbol)
  return items.find((i) => symbolKey(i.symbol) === key) ?? null
}
