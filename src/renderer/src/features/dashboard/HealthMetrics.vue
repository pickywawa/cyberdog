<script setup lang="ts">
// The figures of the last check: gauges (CPU, memory, load), swap, latency and uptime, disks.
import { computed } from 'vue'
import { t } from '../../i18n'
import { sizeOf } from '../explorer/file-format'
import HealthGauge from './HealthGauge.vue'
import LevelBar from './LevelBar.vue'
import { levelOf, loadPercent, msText, ramPercent, uniqueDisks, uptimeText, type Health } from './health'

const props = defineProps<{ health: Health }>()

const ram = computed(() => ramPercent(props.health))
const load = computed(() => loadPercent(props.health))
const swap = computed(() => {
  const mem = props.health.mem
  return mem?.swapTotal ? { pct: (mem.swapUsed / mem.swapTotal) * 100, used: mem.swapUsed, total: mem.swapTotal } : null
})
const disks = computed(() => uniqueDisks(props.health.disks))
</script>

<template>
  <div class="gauges">
    <HealthGauge
      v-if="health.cpu != null"
      :pct="health.cpu"
      :label="t('dash.cpu')"
      :sub="health.cores ? t('dash.cores', { n: health.cores }) : ''"
      :level="levelOf(health.cpu, 80, 90)"
    />
    <HealthGauge
      v-if="ram != null && health.mem"
      :pct="ram"
      :label="t('dash.ram')"
      :sub="`${sizeOf(health.mem.used)} / ${sizeOf(health.mem.total)}`"
      :level="levelOf(ram, 80, 90)"
    />
    <HealthGauge
      v-if="load != null"
      :pct="Math.min(load, 100)"
      :label="t('dash.load')"
      :sub="health.load?.join(' · ')"
      :level="levelOf(load, 100, 200)"
    />
  </div>
  <div v-if="swap" class="d-card slim">
    <div class="kv">
      <span>{{ t('dash.swap') }}</span>
      <span class="dim">{{ sizeOf(swap.used) }} / {{ sizeOf(swap.total) }}</span>
    </div>
    <LevelBar :pct="swap.pct" :level="levelOf(swap.pct, 50, 80)" />
  </div>
  <div class="tiles">
    <div class="tile-s">
      <small>{{ t('dash.latency') }}</small>
      <b :class="'lv-' + levelOf(health.latencyMs, 150, 400)">{{ msText(health.latencyMs) }}</b>
    </div>
    <div class="tile-s">
      <small>{{ t('dash.connect_time') }}</small>
      <b>{{ msText(health.connectMs) }}</b>
    </div>
    <div class="tile-s">
      <small>{{ t('dash.uptime') }}</small>
      <b>{{ health.uptime != null ? uptimeText(health.uptime, t) : '—' }}</b>
    </div>
  </div>
  <div v-if="disks.length" class="d-card">
    <h4>{{ t('dash.disks') }}</h4>
    <div v-for="disk in disks" :key="disk.mount" class="disk">
      <div class="kv">
        <b>{{ disk.mount }}</b>
        <span :class="'lv-' + levelOf(disk.pct, 80, 90)">{{ disk.pct }}%</span>
      </div>
      <LevelBar :pct="disk.pct" :level="levelOf(disk.pct, 80, 90)" />
      <small class="dim">
        {{ t('dash.free', { size: sizeOf(disk.avail) }) }} · {{ sizeOf(disk.used) }} / {{ sizeOf(disk.size) }} ·
        {{ disk.fs }}
      </small>
    </div>
  </div>
</template>
