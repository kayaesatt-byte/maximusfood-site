/** Registration form: "which products do you sell?" short free text; whitespace collapsed, at most 300 characters. */
export function parseSells(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 300) : "";
}
