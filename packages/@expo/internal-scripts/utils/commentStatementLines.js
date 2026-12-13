// SWC prints a statement on the same line as the block comment before it (`*/ export var ...`).
// Tools that detect ES modules by looking for `export` or `import` at the start of a line, such
// as eslint-plugin-import, then see no exports in a file where every export has a doc comment.
// `tsc` put these statements on their own line, so this restores that layout.
const COMMENT_THEN_STATEMENT = /^([ \t]*(?:\/\*|\*)[^\n]*\*\/) (?=(?:export|import)\b)/;

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function decodeVlqSegment(segment) {
  const values = [];
  let value = 0;
  let shift = 0;
  for (const char of segment) {
    const digit = BASE64.indexOf(char);
    value += (digit & 31) << shift;
    if (digit & 32) {
      shift += 5;
    } else {
      values.push(value & 1 ? -(value >>> 1) : value >>> 1);
      value = 0;
      shift = 0;
    }
  }
  return values;
}

export function encodeVlqSegment(values) {
  let segment = '';
  for (const value of values) {
    let vlq = value < 0 ? (-value << 1) | 1 : value << 1;
    do {
      let digit = vlq & 31;
      vlq >>>= 5;
      if (vlq > 0) digit |= 32;
      segment += BASE64[digit];
    } while (vlq > 0);
  }
  return segment;
}

/**
 * Moves each `export` or `import` statement that follows a block comment on the same line onto
 * its own line, and updates the source map so every mapping still points at the same code.
 *
 * @param {string} code
 * @param {string | undefined} map JSON source map for `code`
 * @returns {{ code: string, map: string | undefined }}
 */
export function moveStatementsOffCommentLines(code, map) {
  const lines = code.split('\n');
  // Generated line index -> column of the space that becomes a line break.
  const splits = new Map();
  lines.forEach((line, index) => {
    const match = COMMENT_THEN_STATEMENT.exec(line);
    if (match) splits.set(index, match[1].length);
  });
  if (splits.size === 0) {
    return { code, map };
  }

  const newCode = lines
    .flatMap((line, index) =>
      splits.has(index)
        ? [line.slice(0, splits.get(index)), line.slice(splits.get(index) + 1)]
        : [line]
    )
    .join('\n');

  if (!map) {
    return { code: newCode, map };
  }
  const mapObject = JSON.parse(map);
  const mappingLines = mapObject.mappings.split(';');
  const newMappingLines = [];
  mappingLines.forEach((mappingLine, index) => {
    if (!splits.has(index)) {
      newMappingLines.push(mappingLine);
      return;
    }
    // Columns after the line break start again from 0. Only the first moved segment's column is
    // absolute on its line; the rest are relative to it, so they stay as they are.
    const breakColumn = splits.get(index) + 1;
    const segments = mappingLine ? mappingLine.split(',') : [];
    let column = 0;
    let firstMoved = segments.length;
    for (let i = 0; i < segments.length; i++) {
      column += decodeVlqSegment(segments[i])[0];
      if (column >= breakColumn) {
        firstMoved = i;
        break;
      }
    }
    const kept = segments.slice(0, firstMoved);
    const moved = segments.slice(firstMoved);
    if (moved.length > 0) {
      const values = decodeVlqSegment(moved[0]);
      values[0] = column - breakColumn;
      moved[0] = encodeVlqSegment(values);
    }
    newMappingLines.push(kept.join(','), moved.join(','));
  });
  mapObject.mappings = newMappingLines.join(';');
  return { code: newCode, map: JSON.stringify(mapObject) };
}
