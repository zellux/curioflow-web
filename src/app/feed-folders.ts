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

type FolderSource = { category: string | null; folderPosition?: number | null };

// Folders in display order: the user's saved order first, then well-known names, then A–Z.
export function sortedFolderNames(sources: Iterable<FolderSource>) {
  const positions = new Map<string, number>();
  for (const source of sources) {
    if (!source.category) continue;
    const known = positions.get(source.category);
    const position = source.folderPosition ?? Number.MAX_SAFE_INTEGER;
    if (known === undefined || position < known) positions.set(source.category, position);
  }
  return Array.from(positions.keys()).sort((a, b) => {
    const savedDiff = positions.get(a)! - positions.get(b)!;
    if (savedDiff !== 0) return savedDiff;
    const aIndex = FOLDER_ORDER.indexOf(a);
    const bIndex = FOLDER_ORDER.indexOf(b);
    if (aIndex !== -1 || bIndex !== -1) {
      return (aIndex === -1 ? Number.MAX_SAFE_INTEGER : aIndex) - (bIndex === -1 ? Number.MAX_SAFE_INTEGER : bIndex);
    }
    return a.localeCompare(b);
  });
}
