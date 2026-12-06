<script setup lang="ts">
// A member of a team: the owner changes the role and the right to edit the servers, transfers the ownership;
// the owner and the admins remove members (an admin only removes plain members).
import { computed } from 'vue'
import { t } from '../../i18n'
import type { Team } from '../workspace/account-store'
import { isAdmin, type TeamMember } from './team-actions'
import type { TeamsView } from './use-teams'

const props = defineProps<{ team: Team; member: TeamMember; view: TeamsView }>()

const owner = computed(() => props.team.role === 'owner')
const editable = computed(() => owner.value && props.member.role !== 'owner')
const removable = computed(
  () => isAdmin(props.team) && props.member.role !== 'owner' && (owner.value || props.member.role === 'member'),
)
const ids = computed(() => ({ teamId: props.team.id, userId: props.member.id }))

const setRole = (event: Event): Promise<void> =>
  props.view.act('set_role', { ...ids.value, role: (event.target as HTMLSelectElement).value })

const setPermission = (event: Event): Promise<void> =>
  props.view.act('set_server_permission', {
    ...ids.value,
    canEditServers: (event.target as HTMLSelectElement).value === 'write',
  })
</script>

<template>
  <div class="team-member">
    <div class="team-member-identity">
      <span>{{ member.email }}</span>
      <small class="dim">{{ member.id }}</small>
    </div>
    <template v-if="editable">
      <select
        class="lsel"
        :value="member.role"
        :aria-label="member.email + ' · ' + t('team.members')"
        :disabled="view.busy.value"
        @change="setRole"
      >
        <option value="member">{{ t('team.member') }}</option>
        <option value="admin">{{ t('team.admin') }}</option>
      </select>
      <button
        type="button"
        class="chip"
        :disabled="view.busy.value"
        @click="view.confirmAct('team.transfer', 'transfer_owner', ids)"
      >
        {{ t('team.transfer') }}
      </button>
      <label class="member-server-permission"
        >{{ t('team.server_permission') }}
        <select
          class="lsel"
          :value="member.canEditServers ? 'write' : 'read'"
          :aria-label="member.email + ' · ' + t('team.server_permission')"
          :disabled="view.busy.value"
          @change="setPermission"
        >
          <option value="read">{{ t('team.read_only') }}</option>
          <option value="write">{{ t('team.write') }}</option>
        </select>
      </label>
    </template>
    <template v-else>
      <small class="dim">{{ t('team.' + member.role) }}</small>
      <small v-if="member.role !== 'owner'" class="dim">{{
        t(member.canEditServers ? 'team.write' : 'team.read_only')
      }}</small>
    </template>
    <button
      v-if="removable"
      type="button"
      class="chip"
      :disabled="view.busy.value"
      @click="view.confirmAct('team.remove', 'remove_member', ids)"
    >
      {{ t('team.remove') }}
    </button>
  </div>
</template>
