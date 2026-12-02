// Preferred order for well-known folder names; any other folder sorts alphabetically after them.
const FOLDER_ORDER = [
  "Technology",
  "Research",
  "Essays & Ideas",
  "Products",
  "Design",
  "Apps",
  "Dev",
  "Machine Learning",
  "Math + Algorithm",
  "Friends",
  "My Own Blogs",
  "Trends",
  "Others",
  "All"
];

export function sortedFolderNames(categories: Iterable<string | null | undefined>) {
  return Array.from(new Set(Array.from(categories).filter((category): category is string => Boolean(category))))
    .sort((a, b) => {
      const aIndex = FOLDER_ORDER.indexOf(a);
      const bIndex = FOLDER_ORDER.indexOf(b);
      if (aIndex !== -1 || bIndex !== -1) {
        return (aIndex === -1 ? Number.MAX_SAFE_INTEGER : aIndex) - (bIndex === -1 ? Number.MAX_SAFE_INTEGER : bIndex);
      }
      return a.localeCompare(b);
    });
}
