export function parseMentions(content: string): string[] {
  return content.match(/@[\w-]+/g)?.map((m) => m.slice(1)) || []
}
