export type CommandItem = {
  id: string;
  label: string;
  group: string;
  hint?: string;
  keywords?: string;
};

/** Rank commands for the palette. Lower is a closer match. -1 means no match. */
export function commandScore(command: CommandItem, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 0;
  const label = command.label.toLowerCase();
  if (label.startsWith(q)) return 0;
  if (label.split(/\s+/).some((word) => word.startsWith(q))) return 1;
  if (label.includes(q)) return 2;
  const extra = [command.hint ?? "", command.keywords ?? "", command.group].join(" ").toLowerCase();
  if (extra.includes(q)) return 3;
  return -1;
}

export function filterCommands<T extends CommandItem>(commands: T[], query: string): T[] {
  return commands
    .map((command) => ({ command, score: commandScore(command, query) }))
    .filter((item) => item.score >= 0)
    .sort((a, b) => a.score - b.score || a.command.label.localeCompare(b.command.label))
    .map((item) => item.command);
}
