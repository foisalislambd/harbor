import { describe, expect, it } from "vitest";
import { filterCommands, type CommandItem } from "./command-search";

const commands: CommandItem[] = [
  { id: "dash", label: "Dashboard", group: "Pages", keywords: "home overview" },
  { id: "backups", label: "Backups", group: "Pages", keywords: "snapshots" },
  { id: "new", label: "New project", group: "Actions", keywords: "add create" },
];

describe("filterCommands", () => {
  it("returns every command when the query is empty", () => {
    expect(filterCommands(commands, "  ").map((item) => item.id)).toEqual(["backups", "dash", "new"]);
  });

  it("prefers a label prefix over a keyword", () => {
    expect(filterCommands(commands, "back").map((item) => item.id)).toEqual(["backups"]);
  });

  it("matches keywords when the label does not", () => {
    expect(filterCommands(commands, "snapshot").map((item) => item.id)).toEqual(["backups"]);
  });

  it("returns nothing for an unknown query", () => {
    expect(filterCommands(commands, "telegram")).toEqual([]);
  });
});
