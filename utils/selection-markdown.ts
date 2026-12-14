import TurndownService from 'turndown';

export function createSelectionConverter() {
  const converter = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
  converter.remove(['script', 'style', 'noscript']);
  // Preserve table cells and links inside them without another dependency.
  converter.addRule('selected-table', {
    filter: 'table',
    replacement(_content, node) {
      const rows = Array.from((node as HTMLTableElement).rows);
      const cells = rows.map((row) => Array.from(row.cells).map((cell) => converter.turndown(cell.innerHTML).replace(/\|/g, '\\|').replace(/\n/g, '<br>')));
      const width = Math.max(0, ...cells.map((row) => row.length));
      if (!width) return '';
      const line = (row: string[]) => `| ${Array.from({ length: width }, (_, i) => row[i] || '').join(' | ')} |`;
      return `\n\n${[line(cells[0]!), line(Array(width).fill('---')), ...cells.slice(1).map(line)].join('\n')}\n\n`;
    },
  });
  return converter;
}
