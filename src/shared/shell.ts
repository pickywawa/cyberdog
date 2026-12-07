// Quoting for the POSIX shell of a server: the one function every command built from user input goes through.

/** A single-quoted shell word: any value, quotes included, reaches the command as one literal argument. */
export const shellQuote = (value: unknown): string => `'${String(value).replace(/'/g, `'\\''`)}'`
