import sanitizeHtml from 'sanitize-html';

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
};

/**
 * Removes every HTML tag (and the contents of <script>/<style>) from user text.
 *
 * sanitize-html HTML-escapes the text it keeps ("a < b" → "a &lt; b"). We decode
 * those few entities again because the client always renders content as plain
 * text (React escapes it), so leaving them encoded would show "&lt;" to users.
 * The result contains no markup, only literal characters.
 */
export function sanitizeText(input: string): string {
  const stripped = sanitizeHtml(input, {
    allowedTags: [],
    allowedAttributes: {},
    disallowedTagsMode: 'discard',
  });
  return stripped.replace(/&(?:amp|lt|gt|quot|#39|#x27);/g, (entity) => ENTITIES[entity] ?? entity).trim();
}

/** Keeps a display-safe original file name (no paths, no markup, bounded length). */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  const clean = sanitizeText(base).replace(/[\u0000-\u001f]/g, '');
  return (clean || 'file').slice(0, 200);
}

/** Escapes a string for safe use inside a RegExp (used for user search). */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
