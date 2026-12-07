// Mac App Store edition: no SMB shares (mount_smbfs is out of reach of the App Sandbox).
const unavailable = (..._args: unknown[]): never => {
  throw new Error('unavailable')
}

export const smb = unavailable
export const mountUrl = unavailable
export const cleanupStaleMounts = async (): Promise<void> => {}
