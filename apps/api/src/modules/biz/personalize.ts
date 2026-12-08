/** Fills the `{name}` placeholder of a question with the author's name ("{name} fastfuddan nimani tanlaydi?"). */
export function personalize(text: string, name: string): string {
  return text.replaceAll('{name}', name.trim() || '…');
}
