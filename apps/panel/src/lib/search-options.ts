export type SearchOption = {
  id: string;
  label: string;
  keywords?: string;
};

export function filterSearchOptions<T extends SearchOption>(options: T[], query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return options;
  return options.filter((option) => `${option.label} ${option.keywords ?? ""}`.toLowerCase().includes(needle));
}
