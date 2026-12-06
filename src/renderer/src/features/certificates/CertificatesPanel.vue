<script setup lang="ts">
// The certificates panel: the folder to scan, the alert threshold, sudo, then each certificate (the soonest to
// expire first) with its dates, issuer, domains and files, and its renewal when Certbot manages it.
import type { Certificate } from '@shared/ops/types'
import { computed, ref } from 'vue'
import { language, t } from '../../i18n'
import AppIcon from '../../ui/AppIcon.vue'
import { dateOf } from '../explorer/file-format'
import type { ServerSession } from '../server-tab/server-session'
import { usePoll } from '../server-views/panel-context'
import PanelLayout from '../server-views/PanelLayout.vue'
import {
  certificateAlert,
  certificateName,
  certificatesOf,
  certificateStatus,
  renewCertificate,
  scanCertificates,
  setCertificateOptions,
  THRESHOLDS,
} from './certificate-state'

const props = defineProps<{ session: ServerSession; active: boolean }>()

const state = certificatesOf(props.session)
usePoll(
  () => props.active,
  60000,
  () => scanCertificates(props.session),
)

const directory = ref(state.directory)
const certificates = computed(() => [...(state.data?.certificates ?? [])].sort((a, b) => a.validTo - b.validTo))
const alertCount = computed(
  () => certificates.value.filter(cert => certificateStatus(cert, state.days).level !== 'ok').length,
)

function scan(): void {
  setCertificateOptions(props.session, { directory: directory.value.trim() })
  void scanCertificates(props.session)
}

function setSudo(event: Event): void {
  setCertificateOptions(props.session, { sudo: (event.target as HTMLInputElement).checked })
  void scanCertificates(props.session)
}

const setDays = (event: Event): void =>
  setCertificateOptions(props.session, { days: Number((event.target as HTMLSelectElement).value) })

function statusText(cert: Certificate): string {
  const status = certificateStatus(cert, state.days)
  return status.level === 'ok' ? t('cert.valid_days', { days: status.days }) : certificateAlert(cert, status)
}

const rows = (cert: Certificate): string[][] => [
  [t('cert.valid_from'), dateOf(cert.validFrom)],
  [t('cert.valid_to'), dateOf(cert.validTo)],
  [t('cert.issuer'), cert.issuer],
  [t('cert.domains'), cert.domains || '—'],
  [t('cert.files'), cert.paths.join('\n')],
  ['SHA-256', cert.fingerprint],
]
const renewable = (cert: Certificate): boolean => !!state.data?.certbot && !!cert.certName
</script>

<template>
  <PanelLayout>
    <template #actions>
      <button class="ib" :title="t('tb.refresh')" @click="scanCertificates(session)"><AppIcon name="refresh" /></button>
    </template>
    <p class="security-note dim">{{ t('cert.note') }}</p>
    <div class="security-tools">
      <input
        v-model="directory"
        class="s-filter"
        :placeholder="t('cert.directory_ph')"
        :aria-label="t('cert.directory')"
        @keydown.enter="scan"
      />
      <button class="chip" @click="scan">{{ t('cert.scan') }}</button>
    </div>
    <div class="security-tools">
      <label>
        {{ t('cert.threshold') }}
        <select class="lsel" :aria-label="t('cert.threshold')" :value="state.days" @change="setDays">
          <option v-for="n in THRESHOLDS" :key="n" :value="n">{{ t('cert.days_before', { n }) }}</option>
        </select>
      </label>
      <label class="check"><input type="checkbox" :checked="state.sudo" @change="setSudo" />{{ t('cert.sudo') }}</label>
    </div>
    <div class="security-list">
      <p v-if="state.error" class="err" role="alert">{{ state.error }}</p>
      <p v-if="state.busy" class="dim">{{ t('cert.scanning') }}</p>
      <template v-if="state.data">
        <p v-if="state.data.truncated" class="lv-warn">{{ t('cert.limit') }}</p>
        <div class="tiles">
          <div class="tile-s">
            <small>{{ t('cert.count') }}</small><b>{{ certificates.length }}</b>
          </div>
          <div class="tile-s">
            <small>{{ t('cert.alerts') }}</small><b :class="alertCount ? 'lv-warn' : 'lv-ok'">{{ alertCount }}</b>
          </div>
        </div>
        <small class="dim">
          {{ t('cert.last_scan', { time: new Date(state.data.scannedAt).toLocaleString(language()) }) }}
        </small>
        <p v-if="!certificates.length" class="dim">{{ t('cert.empty') }}</p>
        <article v-for="cert in certificates" :key="cert.fingerprint" class="d-card certificate-card">
          <b>{{ certificateName(cert) }}</b>
          <span class="mchip" :class="'lv-' + certificateStatus(cert, state.days).level">{{ statusText(cert) }}</span>
          <div class="kvtable">
            <div v-for="[key, value] in rows(cert)" :key="key" class="kvrow">
              <span class="k">{{ key }}</span><span class="v">{{ value }}</span>
            </div>
          </div>
          <button
            class="chip"
            :disabled="!renewable(cert) || state.renewing"
            :title="t(renewable(cert) ? 'cert.renew_note' : 'cert.unsupported')"
            @click="renewCertificate(session, cert)"
          >
            {{ t('cert.renew') }}
          </button>
        </article>
      </template>
      <p v-if="state.renewing" class="dim">{{ t('cert.renewing') }}</p>
      <details v-if="state.output" class="res" open>
        <summary>{{ t('cert.result') }}</summary>
        <pre>{{ state.output }}</pre>
      </details>
    </div>
  </PanelLayout>
</template>
