// Mac App Store edition: no team invitation links (cyberdog://).

export interface InviteLinks {
  fromArgs(argv: string[]): void
}

export function registerInviteLinks(_deps: unknown): InviteLinks {
  return { fromArgs() {} }
}
