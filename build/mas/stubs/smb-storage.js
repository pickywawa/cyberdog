// Mac App Store edition: no SMB shares (mount_smbfs is out of reach of the App Sandbox).
const unavailable = () => {
  throw new Error('unavailable')
}
module.exports = { smb: unavailable, mountUrl: unavailable, cleanupStaleMounts: async () => {} }
