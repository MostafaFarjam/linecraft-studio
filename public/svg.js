export const extractSvg = (raw) => raw.match(/<svg\b[\s\S]*?<\/svg>/)?.[0] ?? null;

// Close still-open tags so a half-generated SVG can be previewed.
export function closePartial(raw) {
  const start = raw.indexOf("<svg");
  if (start < 0) return null;
  const text = raw.slice(start, raw.lastIndexOf(">") + 1);
  const open = [];
  for (const [, slash, name, self] of text.matchAll(/<(\/?)([A-Za-z][\w:-]*)(?:"[^"]*"|'[^']*'|[^'">])*?(\/?)>/g)) {
    if (slash) open.pop();
    else if (!self) open.push(name);
  }
  return text + open.reverse().map((n) => `</${n}>`).join("");
}

export async function* readSSE(stream) {
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    const lines = (buffer + value).split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (data === "[DONE]") return;
      if (data) yield JSON.parse(data);
    }
  }
}
