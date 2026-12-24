import type { ProjectFile, SelectedElementContext } from '../types';

export interface InstantTextPatchResult {
  applied: boolean;
  updatedFiles?: ProjectFile[];
  changedFile?: string;
}

/**
 * 0ms Visual Editor instant copy update:
 * Safely replaces exact literal text inside the matched React component file
 * (or across src/ files) without calling an LLM.
 */
export function applyInstantTextPatch(
  files: ProjectFile[],
  element: SelectedElementContext,
  newText: string
): InstantTextPatchResult {
  const oldText = element.textContent.trim();
  const nextText = newText.trim();
  if (!oldText || !nextText || oldText === nextText) {
    return { applied: false };
  }

  // Prioritize files mentioning the detected React component name
  const sortedIndices = files
    .map((f, idx) => ({
      idx,
      score:
        element.componentName && f.content.includes(element.componentName)
          ? 2
          : f.path.endsWith('.tsx') || f.path.endsWith('.jsx')
            ? 1
            : 0,
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  for (const { idx } of sortedIndices) {
    const file = files[idx];
    // Try JSX text node match (>oldText<) first, then quoted string match
    const jsxPattern = `>${oldText}<`;
    if (file.content.includes(jsxPattern)) {
      const updated = files.map((f, i) =>
        i === idx ? { ...f, content: f.content.replace(jsxPattern, `>${nextText}<`) } : f
      );
      return { applied: true, updatedFiles: updated, changedFile: file.path };
    }

    for (const quote of ["'", '"', '`']) {
      const quoted = `${quote}${oldText}${quote}`;
      if (file.content.includes(quoted)) {
        const updated = files.map((f, i) =>
          i === idx
            ? { ...f, content: f.content.replace(quoted, `${quote}${nextText}${quote}`) }
            : f
        );
        return { applied: true, updatedFiles: updated, changedFile: file.path };
      }
    }
  }

  return { applied: false };
}
