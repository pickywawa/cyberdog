// Mac App Store edition: no OAuth sign-in (it needs a local loopback listener).
const unavailable = (): never => {
  throw new Error('unavailable')
}

export type Provider = Record<string, unknown>
export type Authorized = { refreshToken: string; accessToken: string; expires: number }
export type TokenSource = { get(): Promise<string> }

export const authorize = async (..._args: unknown[]): Promise<Authorized> => unavailable()
export const tokenSource = (..._args: unknown[]): TokenSource => unavailable()
