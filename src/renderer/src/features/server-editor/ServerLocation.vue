<script setup lang="ts">
// Where the server is kept (shown in the editor's head for SSH servers when signed in).
import AppIcon from '../../ui/AppIcon.vue'
import { t } from '../../i18n'
import { editorText } from './editor-texts'
import { injectServerEditor } from './use-server-editor'

const { state, scope } = injectServerEditor()
</script>

<template>
  <div class="server-location">
    <div class="server-location-choices" role="radiogroup" :aria-label="t('space.location')">
      <label v-for="choice in scope.choices.value" :key="choice.value">
        <input
          type="radio"
          name="server-location"
          :value="choice.value"
          :checked="scope.mode.value === choice.value"
          :disabled="choice.disabled"
          @change="scope.setMode(choice.value)"
        />
        <span class="se-loc-ic"><AppIcon :name="choice.icon" /></span>
        <span>{{ choice.label }}</span>
      </label>
    </div>
    <select
      v-if="scope.mode.value === 'team' && scope.teams.value.length > 1"
      :aria-label="editorText('teams')"
      :value="state.teamId"
      @change="scope.setTeam(($event.target as HTMLSelectElement).value)"
    >
      <option v-for="team in scope.teams.value" :key="team.id" :value="team.id">{{ team.name }}</option>
    </select>
    <small>{{ editorText(scope.mode.value) }}</small>
  </div>
</template>
