// Chromium and Quartz can map PingFang glyphs to Kangxi radicals and Latin ligatures.
// Repair Unicode extraction only. Preserve the original font, outlines and positions.
// Additional shared glyphs from the system SC fonts (CJK Radicals Supplement).
// Omit values with ambiguous glyphs across fonts.
const supplement: Record<string, string> = {
  '2E82': '4E5B',
  '2E83': '4E5A',
  '2E85': '4EBB',
  '2E89': '5202',
  '2E8E': '5140',
  '2E8F': '5C23',
  '2E90': '5C22',
  '2E92': '5DF3',
  '2E93': '5E7A',
  '2E94': '5F51',
  '2E95': '5F50',
  '2E96': '5FC4',
  '2E98': '624C',
  '2E99': '6535',
  '2E9B': '65E1',
  '2E9E': '6B7A',
  '2E9F': '6BCD',
  '2EA0': '6C11',
  '2EA1': '6C35',
  '2EA2': '6C3A',
  '2EA3': '706C',
  '2EA4': '722B',
  '2EA6': '4E2C',
  '2EA8': '72AD',
  '2EA9': '738B',
  '2EAD': '793B',
  '2EAF': '7CF9',
  '2EB1': '7F53',
  '2EB2': '7F52',
  '2EB4': '7F51',
  '2EB8': '7F8B',
  '2EB9': '8002',
  '2EBA': '8080',
  '2EBD': '81FC',
  '2EBE': '8279',
  '2EC0': '8279',
  '2EC1': '864E',
  '2EC2': '8864',
  '2EC3': '8980',
  '2EC4': '897F',
  '2EC5': '89C1',
  '2EC6': '89D2',
  '2EC9': '8D1D',
  '2ECB': '8F66',
  '2ECC': '8FB6',
  '2ED1': '9577',
  '2ED2': '9578',
  '2ED3': '957F',
  '2ED4': '95E8',
  '2ED6': '961D',
  '2ED8': '9752',
  '2ED9': '97E6',
  '2EDA': '9875',
  '2EDB': '98CE',
  '2EDC': '98DE',
  '2EDD': '98DF',
  '2EDF': '98E0',
  '2EE2': '9A6C',
  '2EE3': '9AA8',
  '2EE4': '9B3C',
  '2EE5': '9C7C',
  '2EE6': '9E1F',
  '2EE8': '9EA6',
  '2EE9': '9EC4',
  '2EEA': '9EFE',
  '2EEB': '6589',
  '2EEC': '9F50',
  '2EED': '6B6F',
  '2EEE': '9F7F',
  '2EEF': '9F8D',
  '2EF0': '9F99',
  '2EF1': '9F9C',
  '2EF2': '4E80',
  '2EF3': '9F9F',
}
function normal(hex: string) {
  if (hex.length !== 4) return hex
  if (supplement[hex.toUpperCase()]) return supplement[hex.toUpperCase()]
  const n = parseInt(hex, 16)
  if (!((n >= 0x2f00 && n <= 0x2fd5) || (n >= 0xfb00 && n <= 0xfb06))) return hex
  return Array.from(String.fromCharCode(n).normalize('NFKC'), (c) =>
    c.charCodeAt(0).toString(16).padStart(4, '0'),
  )
    .join('')
    .toUpperCase()
}
export function repairCMap(src: string) {
  // Quartz emits both single-glyph and consecutive ranges. Keep the source
  // range intact and use an explicit destination array if normalization breaks
  // a sequential run (for example U+2F00 and U+2F01).
  const ranges = src.replace(
    /beginbfrange([\s\S]*?)endbfrange/g,
    (_s, pairs: string) =>
      'beginbfrange' +
      pairs.replace(
        /(<([0-9a-fA-F]{2,4})>\s*<([0-9a-fA-F]{2,4})>\s*)<([0-9a-fA-F]{4})>/g,
        (original, source: string, low: string, high: string, dest: string) => {
          const span = parseInt(high, 16) - parseInt(low, 16)
          const base = parseInt(dest, 16)
          if (span < 0 || span > 255 || base + span > 0xffff) return original
          if (!span) return source + '<' + normal(dest) + '>'
          const codes = Array.from({ length: span + 1 }, (_, i) => (base + i).toString(16).padStart(4, '0'))
          const fixed = codes.map(normal)
          return fixed.every((c, i) => c === codes[i])
            ? original
            : source + '[' + fixed.map((c) => '<' + c + '>').join(' ') + ']'
        },
      ) +
      'endbfrange',
  )
  return ranges.replace(
    /beginbfchar([\s\S]*?)endbfchar/g,
    (_s, pairs: string) =>
      'beginbfchar' +
      pairs.replace(
        /(<[0-9A-Fa-f]+>\s*)<([0-9A-Fa-f]{4,})>/g,
        (_pair, source: string, dest: string) => source + '<' + normal(dest) + '>',
      ) +
      'endbfchar',
  )
}
