<script setup lang="ts">
import { NCard, NTag } from "naive-ui";
import { computed } from "vue";
import { useAppStore } from "../stores/app";

const app = useAppStore();
const plugins = computed(() => app.services?.plugins.list() ?? []);
const providers = computed(() => app.services?.plugins.metadataProviders() ?? []);

const capabilities: Array<{ label: string; value: string }> = [
  { label: "搜索", value: "search" },
  { label: "游戏资料", value: "game-metadata" },
  { label: "用户收藏", value: "user-collection" },
  { label: "角色资料", value: "character-metadata" },
];
</script>

<template>
  <n-card title="插件" class="panel-card">
    <div v-if="plugins.length" class="plugin-list">
      <div v-for="plugin in plugins" :key="plugin.id" class="plugin-row">
        <div>
          <strong>{{ plugin.name }}</strong>
          <span class="plugin-version">v{{ plugin.version }}</span>
          <p v-if="plugin.description" class="plugin-description">
            {{ plugin.description }}
          </p>
        </div>
        <n-tag size="small" :bordered="false">{{ plugin.id }}</n-tag>
      </div>
    </div>
    <p v-else class="hint">当前没有加载插件。</p>

    <div class="plugin-interface">
      <h4>已预留的扩展接口</h4>
      <div class="plugin-capabilities">
        <n-tag
          v-for="capability in capabilities"
          :key="capability.value"
          size="small"
          :bordered="false"
        >
          {{ capability.label }}
        </n-tag>
      </div>
      <p class="hint">
        插件可以在启动时注册外部元数据提供器，用于接入其他元数据平台。
      </p>
      <p v-if="providers.length" class="hint">
        已注册元数据提供器：{{ providers.map((provider) => provider.name).join("、") }}
      </p>
    </div>
  </n-card>
</template>
