import { SearchableMultiSelect } from "@/components/admin/ui/searchable-select";
import { filterSearchOptions, type SearchOption } from "@/lib/search-options";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const options: SearchOption[] = [
  { id: "r2", label: "Photos", keywords: "Cloudflare R2" },
  { id: "b2", label: "Archive", keywords: "Backblaze B2" },
  { id: "tg", label: "Phone", keywords: "Telegram" },
];

function Harness({ initial = [] as string[], items = options }: { initial?: string[]; items?: SearchOption[] }) {
  const [value, setValue] = useState(initial);
  return (
    <MemoryRouter>
      <SearchableMultiSelect
        label="Destinations"
        options={items}
        value={value}
        onChange={setValue}
        empty={<a href="/destinations">No destinations yet. Add one on the Destinations page.</a>}
      />
    </MemoryRouter>
  );
}

describe("filterSearchOptions", () => {
  it("matches the name or the provider", () => {
    expect(filterSearchOptions(options, "backblaze").map((item) => item.id)).toEqual(["b2"]);
    expect(filterSearchOptions(options, "phone").map((item) => item.id)).toEqual(["tg"]);
    expect(filterSearchOptions(options, " ")).toHaveLength(3);
  });
});

describe("SearchableMultiSelect", () => {
  it("selects with the keyboard and removes a chip", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const box = screen.getByRole("combobox", { name: "Destinations" });
    await user.click(box);
    await user.keyboard("{ArrowDown}{Enter}");
    expect(screen.getByRole("option", { name: /Archive/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "Remove Archive" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove Archive" }));
    expect(screen.queryByRole("button", { name: "Remove Archive" })).not.toBeInTheDocument();
  });

  it("closes on Escape and shows no results", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const box = screen.getByRole("combobox", { name: "Destinations" });
    await user.click(box);
    expect(screen.getByRole("listbox", { name: "Destinations" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.type(box, "missing");
    expect(screen.getByRole("status")).toHaveTextContent("No results");
  });

  it("selects and clears the filtered matches", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("combobox", { name: "Destinations" }));
    await user.click(screen.getByRole("button", { name: "Select matching" }));
    expect(screen.getAllByRole("button", { name: /^Remove / })).toHaveLength(3);
    await user.click(screen.getByRole("button", { name: "Clear matching" }));
    expect(screen.queryByRole("button", { name: /^Remove / })).not.toBeInTheDocument();
  });

  it("delivers a click to a control under an open list, then closes the list", async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn();
    render(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onCreate();
        }}
      >
        <Harness />
        <button type="submit">Create</button>
      </form>,
    );
    await user.click(screen.getByRole("combobox", { name: "Destinations" }));
    await user.click(screen.getByRole("option", { name: /Archive/ }));
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(onCreate).toHaveBeenCalledOnce();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("lets Escape close the list before the surrounding dialog", async () => {
    const user = userEvent.setup();
    const onDialog = vi.fn();
    function onKey(event: KeyboardEvent) {
      const panel = document.body;
      if (event.key !== "Escape") return;
      if (panel.querySelector('[role="combobox"][aria-expanded="true"], [role="listbox"]')) return;
      onDialog();
    }
    document.addEventListener("keydown", onKey, true);
    render(<Harness />);
    const box = screen.getByRole("combobox", { name: "Destinations" });
    await user.click(box);
    await user.keyboard("{Escape}");
    expect(onDialog).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onDialog).toHaveBeenCalledOnce();
    document.removeEventListener("keydown", onKey, true);
  });

  it("links to Destinations when none exist", () => {
    render(<Harness items={[]} />);
    expect(screen.getByRole("link", { name: /Destinations page/ })).toHaveAttribute("href", "/destinations");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});
