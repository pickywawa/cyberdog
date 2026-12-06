// Mac App Store edition: no SSH tunnels (they listen on local ports).
exports.register = () => ({ removeServer() {} })
