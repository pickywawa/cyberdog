// The server or group being dragged in the sidebar.
import { reactive } from 'vue'

export const serverDrag = reactive({
  serverId: null as string | null,
  groupId: null as string | null,
})
