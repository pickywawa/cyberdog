<script setup lang="ts">
// The teams of the signed-in user: join or create one, the invitations received, and the team chosen.
import { t } from '../../i18n'
import { useAccount } from '../workspace/account-store'
import { showServerHistory } from './history'
import { joinFromLink } from './team-actions'
import TeamDetails from './TeamDetails.vue'
import { useTeams } from './use-teams'

const account = useAccount()
const view = useTeams()
const { busy, message, selected } = view
</script>

<template>
  <div class="account-page">
    <div class="account-content">
      <div class="team-heading">
        <h3>{{ t('team.title') }}</h3>
        <div class="chips">
          <button type="button" class="chip" :disabled="busy" @click="joinFromLink()">{{ t('team.join') }}</button>
          <button type="button" class="primary" :disabled="busy" @click="view.askName('create_team')">
            {{ t('team.create') }}
          </button>
        </div>
      </div>
      <button
        type="button"
        class="chip"
        :disabled="busy"
        @click="showServerHistory({ teamId: account.account.personalSpaceId })"
      >
        {{ t('history.personal') }}
      </button>
      <template v-if="account.account.invitations?.length">
        <h4>{{ t('team.invitations') }}</h4>
        <div v-for="invitation in account.account.invitations" :key="invitation.id" class="team-member">
          <span>{{ invitation.name }}</span>
          <button type="button" class="chip" :disabled="busy" @click="view.act('accept_invite', { id: invitation.id })">
            {{ t('team.accept') }}
          </button>
        </div>
      </template>
      <p v-if="!account.account.teams.length" class="dim">{{ t('team.empty') }}</p>
      <div class="team-cards">
        <button
          v-for="team in account.account.teams"
          :key="team.id"
          type="button"
          class="team-card"
          :class="{ selected: selected?.id === team.id }"
          :disabled="busy"
          data-testid="team-card"
          @click="view.select(team)"
        >
          <strong>{{ team.name }}</strong>
          <small class="dim">{{ t('team.' + team.role) }}</small>
        </button>
      </div>
      <TeamDetails v-if="selected" :team="selected" :view />
    </div>
    <p v-if="message" class="err" role="alert">{{ message }}</p>
  </div>
</template>
