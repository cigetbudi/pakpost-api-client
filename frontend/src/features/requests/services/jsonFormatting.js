// Match quoted strings first so placeholders inside strings stay untouched.
const templateTokens = /"(?:\\[\s\S]|[^"\\])*"|\{\{\s*\$?[A-Za-z_]\w*\s*\}\}|<<\s*[A-Za-z_]\w*\s*>>/g;

/** Same-length shadow JSON: preserve offsets and line breaks for lint/highlighting. */
export function maskJsonTemplate(source) {
  return String(source).replace(templateTokens, token => token[0] === '"' ? token :
    ' 0' + token.slice(2).replace(/[^\r\n]/g, ' '));
}

/** Validate strict JSON, then alter whitespace only. Preserve numbers, duplicate
 * keys, key order, escapes and string contents (important for API signatures).
 */
export function formatJsonLossless(source, {template=false}={}) {
  const text = String(source);
  JSON.parse(template ? maskJsonTemplate(text) : text); // Reject malformed JSON; never serialize the parsed object.
  const tokens = text.match(template ? /"(?:\\[\s\S]|[^"\\])*"|\{\{\s*\$?[A-Za-z_]\w*\s*\}\}|<<\s*[A-Za-z_]\w*\s*>>|[^\s{}\[\],:"]+|[{}\[\],:]/g : /"(?:\\[\s\S]|[^"\\])*"|[^\s{}\[\],:"]+|[{}\[\],:]/g) || [];
  const out = [];
  let depth = 0;
  const newline = () => out.push('\n', '  '.repeat(depth));
  for (let i=0; i<tokens.length; i++) {
    const token = tokens[i];
    if (token === '{' || token === '[') {
      out.push(token);
      if (tokens[i+1] === (token === '{' ? '}' : ']')) { out.push(tokens[++i]); continue; }
      depth++; newline();
    } else if (token === '}' || token === ']') {
      depth--; newline(); out.push(token);
    } else if (token === ',') { out.push(','); newline(); }
    else if (token === ':') out.push(': ');
    else out.push(token);
  }
  return out.join('');
}
/** Opt-in local diagnostic. No payload, variable names/values or network traffic. */
export function beautifyTimer(kind) {
  let enabled = false;
  try { enabled = globalThis.localStorage?.getItem('pakpost_beautify_diagnostics') === '1'; } catch {}
  const start = globalThis.performance?.now?.() ?? 0;
  return {
    finish(formatDone) {
      if (!enabled) return;
      const queued = performance.now();
      const report = () => console.info('[PakPost beautify]', {
        kind, formatMs: +(formatDone-start).toFixed(2),
        stateQueueMs: +(queued-formatDone).toFixed(2),
        elapsedMs: +(performance.now()-start).toFixed(2),
      });
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(report));
      else report();
    },
  };
}
