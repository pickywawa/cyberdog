// Types of the dependencies that ship none, limited to what the main process uses.

declare module 'bcrypt-pbkdf' {
  /** OpenBSD's bcrypt_pbkdf: fills `key` (keyLength bytes) from the passphrase and the salt */
  // eslint-disable-next-line max-params -- the library's own signature
  export function pbkdf(
    pass: Uint8Array,
    passLength: number,
    salt: Uint8Array,
    saltLength: number,
    key: Uint8Array,
    keyLength: number,
    rounds: number,
  ): number
}

declare module 'js-yaml' {
  export const JSON_SCHEMA: unknown
  export function load(text: string, options?: { schema?: unknown }): unknown
}
