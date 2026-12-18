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
export function formatJsonLossless(source, {template=false,maxOutput=Infinity}={}) {
  const text = String(source);
  JSON.parse(template ? maskJsonTemplate(text) : text); // Reject malformed JSON; never serialize the parsed object.
  const tokens = text.match(template ? /"(?:\\[\s\S]|[^"\\])*"|\{\{\s*\$?[A-Za-z_]\w*\s*\}\}|<<\s*[A-Za-z_]\w*\s*>>|[^\s{}\[\],:"]+|[{}\[\],:]/g : /"(?:\\[\s\S]|[^"\\])*"|[^\s{}\[\],:"]+|[{}\[\],:]/g) || [];
  const out = [];
  let depth = 0, size=0;
  const append=(part,extra)=>{size+=part.length+(extra?.length||0);if(size>maxOutput)throw RangeError('Formatted JSON exceeds preview limit');out.push(part);if(extra!==undefined)out.push(extra);};
  const newline = () => {if(size+1+depth*2>maxOutput)throw RangeError('Formatted JSON exceeds preview limit');append('\n','  '.repeat(depth));};
  for (let i=0; i<tokens.length; i++) {
    const token = tokens[i];
    if (token === '{' || token === '[') {
      append(token);
      if (tokens[i+1] === (token === '{' ? '}' : ']')) { append(tokens[++i]); continue; }
      depth++; newline();
    } else if (token === '}' || token === ']') {
      depth--; newline(); append(token);
    } else if (token === ',') { append(','); newline(); }
    else if (token === ':') append(': ');
    else append(token);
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
