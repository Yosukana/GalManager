<script setup lang="ts">
import { NButton, NCard, NTag, useMessage } from "naive-ui";
import { computed, ref } from "vue";
import { errorMessage } from "../errors";
import { useAppStore } from "../stores/app";

const store = useAppStore();
const message = useMessage();
const paths = computed(() => store.services?.paths ?? null);
const backingUp = ref(false);
const lastBackup = ref<string | null>(null);

async function backupNow(): Promise<void> {
  const services = store.services;
  if (!services || backingUp.value) return;
  backingUp.value = true;
  try {
    lastBackup.value = await services.backup();
    message.success("数据库备份已生成");
  } catch (cause) {
    message.error(`备份失败：${errorMessage(cause)}`);
  } finally {
    backingUp.value = false;
  }
}
</script>

<template>
  <n-card title="运行环境" class="panel-card">
    <template #header-extra>
      <n-tag v-if="paths" :type="paths.portable ? 'success' : 'info'" size="small" round>
        {{ paths.portable ? "便携模式" : "标准模式" }}
      </n-tag>
    </template>

    <dl v-if="paths" class="kv-list">
      <div>
        <dt>数据目录</dt>
        <dd>{{ paths.dataDir }}</dd>
      </div>
      <div>
        <dt>数据库文件</dt>
        <dd>{{ paths.dbPath }}</dd>
      </div>
      <div>
        <dt>备份目录</dt>
        <dd>{{ paths.backupsDir }}</dd>
      </div>
      <div>
        <dt>Schema 版本</dt>
        <dd>v{{ store.services?.schemaVersion }}</dd>
      </div>
    </dl>

    <div class="panel-actions">
      <n-button type="primary" size="small" :loading="backingUp" @click="backupNow">
        立即备份数据库
      </n-button>
    </div>
    <p v-if="lastBackup" class="hint">最近备份：{{ lastBackup }}</p>
  </n-card>
</template>
