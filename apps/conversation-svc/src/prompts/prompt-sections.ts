/** A prompt file that is an introduction followed by `### <name>` sections; a missing one throws. */
export function promptSections(text: string): {
  intro: string;
  section: (name: string) => string;
} {
  const [intro = '', ...sections] = text.split(/^### /m);
  return {
    intro: intro.trim(),
    section: (name) => {
      const own = sections.find((part) => part.startsWith(`${name}\n`));
      if (!own) throw new Error(`Prompt part has no section "${name}"`);
      return own.slice(name.length).trim();
    },
  };
}
