/** Applied before shopper text is stored or sent to a model. */
export function redact(text: string): string {
  return text
    .replace(/[\w.+%-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]")
    .replace(/\bVL[-\s]?[0-9A-Z]{4,6}[-\s]?[0-9A-Z]{4,6}\b/gi, "[order reference]")
    .replace(/\+?\(?\d(?:[\s().-]{0,3}\d){7,}/g, "[number]");
}
