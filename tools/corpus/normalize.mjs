export function ascii(text) {
  // Preserve mixed numbers. Plain Unicode normalization turns 1½ into 11/2.
  return text.replace(/(\d)(?=[¼-¾⅐-⅞])/g, '$1 ')
    .normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[^\x00-\x7f]/gu, c => ({
      '⁄': '/', '—': '-', '–': '-', '−': '-', '⸗': '-', '‑': '-', '°': ' deg ',
      '’': "'", '‘': "'", '“': '"', '”': '"', '«': '"', '»': '"', '…': '...',
      'ø': 'o', 'Ø': 'O', 'æ': 'ae', 'Æ': 'Ae', 'ß': 'ss', 'ł': 'l', 'Ł': 'L',
      'œ': 'oe', 'Œ': 'Oe', 'ı': 'i', '­': '', '×': 'x', '±': '+/-', '£': 'GBP ',
    })[c] ?? '?')
    .replace(/\s+/g, ' ').trim();
}

export function dishKey(text) {
  return ascii(text).toLowerCase()
    .replace(/&amp;|&/g, ' and ').replace(/['"]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\b(?:a|an|the|my|best|ever|easy|quick|homemade|simple|perfect|favorite|favourite|classic|basic|delicious|traditional|old fashioned|worlds|moms|grandmas|really|great|recipe)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
