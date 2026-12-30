const MAX_SENDERS = 50;
const MAX_LENGTH = 40;

/** One name per line, blank lines dropped, repeats removed. Returns a message when a line is not usable. */
export function parseSenderLines(text: string): { list: string[] } | { problem: string } {
  const list = [
    ...new Set(
      text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  ];
  if (list.length > MAX_SENDERS) return { problem: `Use at most ${MAX_SENDERS} sender names.` };
  const tooLong = list.find((name) => name.length > MAX_LENGTH);
  if (tooLong) return { problem: `"${tooLong.slice(0, 20)}…" is too long for a sender name.` };
  return { list };
}
