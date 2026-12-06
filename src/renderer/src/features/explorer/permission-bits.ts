// The bits of a Unix mode: read / write / execute for each class, setuid / setgid / sticky, as octal text.

export const PERMISSION_CLASSES = [
  ['owner', 6],
  ['group', 3],
  ['others', 0],
] as const

export const PERMISSION_RIGHTS = [
  ['read', 4],
  ['write', 2],
  ['execute', 1],
] as const

export const SPECIAL_BITS = [
  ['setuid', 0o4000],
  ['setgid', 0o2000],
  ['sticky', 0o1000],
] as const

export const validMode = (mode: string): boolean => /^[0-7]{3,4}$/.test(mode)

export const hasBit = (mode: string, bit: number): boolean => validMode(mode) && (parseInt(mode, 8) & bit) !== 0

/** the octal mode with a bit set or cleared */
export function withBit(mode: string, bit: number, on: boolean): string {
  const bits = validMode(mode) ? parseInt(mode, 8) : 0
  return (on ? bits | bit : bits & ~bit).toString(8).padStart(4, '0')
}
