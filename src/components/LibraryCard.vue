<script setup lang="ts">
import { NButton, NCard, NInput, NPopconfirm, useMessage } from "naive-ui";
import { ref } from "vue";
import { errorMessage } from "../errors";
import { pickDirectory } from "../services/dialog";
import { useLibraryStore } from "../stores/library";

const library = useLibraryStore();
const message = useMessage();
const newPath = ref("");
const busy = ref(false);

async function pickFolder(): Promise<void> {
  try {
    const directory = await pickDirectory("选择游戏库目录");
    if (directory) newPath.value = directory;
  } catch (cause) {
    message.error(`选择目录失败：${errorMessage(cause)}`);
  }
}

async function addRoot(): Promise<void> {
  if (!newPath.value.trim()) {
    message.warning("请输入或选择要绑定的库目录");
    return;
  }
  if (busy.value) return;
  busy.value = true;
  try {
    await library.addRoot(newPath.value);
    newPath.value = "";
    if (library.syncError) {
      message.warning(`库目录已绑定，但扫描失败：${library.syncError}`);
    } else if (library.lastSync) {
      message.success(
        `库目录已绑定，本次扫描新增 ${library.lastSync.added} 款游戏`,
      );
    } else {
      message.success("库目录已绑定");
    }
  } catch (cause) {
    message.error(`添加失败：${errorMessage(cause)}`);
  } finally {
    busy.value = false;
  }
}

async function removeRoot(id: number): Promise<void> {
  try {
    await library.removeRoot(id);
    message.success("库目录已移除，相关游戏记录已从管理器中移除（磁盘文件未删除）");
  } catch (cause) {
    message.error(`移除失败：${errorMessage(cause)}`);
  }
}

async function rescan(): Promise<void> {
  await library.syncNow();
  if (library.syncError) {
    message.error(`扫描失败：${library.syncError}`);
  } else if (library.rootErrors.length) {
    message.warning(`部分库目录无法访问：${library.rootErrors[0]}`);
  } else if (library.lastSync) {
    message.success(
      `扫描完成：新增 ${library.lastSync.added}，移除 ${library.lastSync.removed}，补全启动文件 ${library.lastSync.updated}`,
    );
  }
}

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN");
}

</script>

<template>
  <n-card title="库目录" class="panel-card">
    <template #header-extra>
      <n-button
        size="small"
        :loading="library.syncing"
        :disabled="!library.roots.length"
        @click="rescan"
      >
        重新扫描
      </n-button>
    </template>

    <div class="inline-form">
      <n-input
        v-model:value="newPath"
        size="small"
        placeholder="例如 E:\Galgame"
        @keyup.enter="addRoot"
      />
      <n-button size="small" @click="pickFolder">浏览…</n-button>
      <n-button type="primary" size="small" :loading="busy" @click="addRoot">
        添加
      </n-button>
    </div>

    <div v-if="library.syncError" class="error-banner">
      扫描失败：{{ library.syncError }}
    </div>

    <ul v-if="library.roots.length" class="list">
      <li v-for="root in library.roots" :key="root.id" class="list-item">
        <div class="list-item-main">
          <div class="list-item-title">{{ root.path }}</div>
          <div class="list-item-meta">绑定于 {{ formatTime(root.addedAt) }}</div>
        </div>
        <n-popconfirm @positive-click="removeRoot(root.id)">
          <template #trigger>
            <n-button size="tiny" quaternary type="error">移除</n-button>
          </template>
          仅移除管理器记录，不删除磁盘文件。确认？
        </n-popconfirm>
      </li>
    </ul>
    <p v-else class="hint">还没有绑定库目录。</p>

    <ul v-if="library.rootErrors.length" class="error-list">
      <li v-for="error in library.rootErrors" :key="error">{{ error }}</li>
    </ul>

    <p v-if="library.lastSync" class="sync-meta">
      上次扫描：{{ formatTime(library.lastSync.scannedAt) }} · 新增
      {{ library.lastSync.added }} · 移除 {{ library.lastSync.removed }} · 补全启动文件
      {{ library.lastSync.updated }}
    </p>
  </n-card>
</template>
