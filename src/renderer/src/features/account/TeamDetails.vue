<script setup lang="ts">
// The team selected: its history, invitation links, rename, delete or leave, and its members.
import { computed } from 'vue'
import { language, t } from '../../i18n'
import type { Team } from '../workspace/account-store'
import { showServerHistory } from './history'
import { isAdmin } from './team-actions'
import TeamMemberRow from './TeamMemberRow.vue'
import type { TeamsView } from './use-teams'

const props = defineProps<{ team: Team; view: TeamsView }>()

const admin = computed(() => isAdmin(props.team))
const owner = computed(() => props.team.role === 'owner')
const busy = computed(() => props.view.busy.value)
const details = computed(() => props.view.details.value)
const expires = (date: string): string => new Date(date).toLocaleDateString(language())
</script>

<template>
  <section class="team-details">
    <h4>{{ team.name }}</h4>
    <p class="dim">{{ t('team.permissions') }}</p>
    <p v-if="!details">{{ t('team.loading') }}</p>
    <template v-else>
      <div class="chips">
        <button type="button" class="chip" :disabled="busy" @click="showServerHistory({ teamId: team.id })">
          {{ t('history.title') }}
        </button>
        <template v-if="admin">
          <button type="button" class="chip" :disabled="busy" @click="view.createLink(team)">
            {{ t('team.invite_link') }}
          </button>
          <button type="button" class="chip" :disabled="busy" @click="view.askName('rename_team', team)">
            {{ t('team.rename') }}
          </button>
        </template>
        <button
          v-if="owner"
          type="button"
          class="chip"
          :disabled="busy"
          @click="view.confirmAct('team.delete', 'delete_team', { teamId: team.id })"
        >
          {{ t('team.delete') }}
        </button>
        <button
          v-else
          type="button"
          class="chip"
          :disabled="busy"
          @click="view.confirmAct('team.leave', 'leave_team', { teamId: team.id })"
        >
          {{ t('team.leave') }}
        </button>
      </div>
      <h4>{{ t('team.members') }}</h4>
      <TeamMemberRow v-for="member in details.members ?? []" :key="member.id" :team :member :view />
      <template v-if="admin">
        <p class="note">{{ t('team.invite_note') }}</p>
        <div v-for="link in view.links.value" :key="link.id" class="team-member">
          <span>{{ t('team.link_pending', { n: link.usesLeft }) }}</span>
          <small class="dim">{{ expires(link.expiresAt) }}</small>
          <button type="button" class="chip" :disabled="busy" @click="view.revokeLink(team, link)">
            {{ t('team.cancel') }}
          </button>
        </div>
      </template>
    </template>
  </section>
</template>
