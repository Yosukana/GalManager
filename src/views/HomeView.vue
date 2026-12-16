<script setup lang="ts">
import { NButton, NTag, useMessage } from "naive-ui";
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import GameDetailDrawer from "../components/GameDetailDrawer.vue";
import { errorMessage } from "../errors";
import { useLibraryStore } from "../stores/library";
import { usePreferencesStore } from "../stores/preferences";
import { GAME_STATUS_LABELS } from "../types/domain";
import { resolveGameTitle } from "../utils/names";
import { formatPersonalRating } from "../utils/rating";

const library = useLibraryStore();
const preferences = usePreferencesStore();
const message = useMessage();
const router = useRouter();

const recent = computed(() => library.recentGame);
const recentTitle = computed(() =>
  recent.value ? resolveGameTitle(recent.value, preferences.nameLanguage) : "",
);
const detailVisible = ref(false);
const detailGameId = ref<string | null>(null);
const launchBusy = ref(false);

function formatDateTime(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN");
}

function openDetail(): void {
  if (!recent.value) return;
  detailGameId.value = recent.value.id;
  detailVisible.value = true;
}

async function launchRecent(): Promise<void> {
  if (!recent.value || launchBusy.value) return;
  if (!recent.value.exePath) {
    message.warning("请先在游戏详情中选择启动文件");
    openDetail();
    return;
  }
  launchBusy.value = true;
  try {
    await library.launchGame(recent.value);
    message.success(`已启动：${recentTitle.value}`);
  } catch (cause) {
    message.error(`启动失败：${errorMessage(cause)}`);
  } finally {
    launchBusy.value = false;
  }
}

watch(detailVisible, (visible) => {
  if (!visible) void library.refreshGames().catch(() => undefined);
});
</script>

<template>
  <div class="page home-page">
    <header class="page-heading">
      <h2>最近游玩</h2>
    </header>

    <section v-if="!library.initialized" class="panel-card home-placeholder">
      正在载入…
    </section>

    <section v-else-if="recent" class="panel-card recent-game">
      <div class="recent-cover">
        <img v-if="recent.coverUrl" :src="recent.coverUrl" alt="" />
        <span v-else>{{ recentTitle.slice(0, 1) }}</span>
      </div>
      <div class="recent-body">
        <div class="recent-kicker">上次启动</div>
        <h3>{{ recentTitle }}</h3>
        <div class="recent-meta">
          <n-tag size="small" :bordered="false" type="primary">
            {{ GAME_STATUS_LABELS[recent.status] }}
          </n-tag>
          <n-tag v-if="recent.vote != null" size="small" :bordered="false">
            个人评分 {{ formatPersonalRating(recent.vote) }}
          </n-tag>
          <n-tag v-if="recent.startDate" size="small" :bordered="false">
            开始 {{ recent.startDate }}
          </n-tag>
          <n-tag v-if="recent.finishDate" size="small" :bordered="false">
            完成 {{ recent.finishDate }}
          </n-tag>
        </div>
        <div class="recent-notes">
          <span class="recent-notes-label">简介</span>
          <p>{{ recent.notes || "暂无简介" }}</p>
        </div>
        <div class="recent-footer">
          <span class="sync-meta">
            {{ recent.lastPlayedAt ? `上次启动：${formatDateTime(recent.lastPlayedAt)}` : "" }}
          </span>
          <div class="button-row">
            <n-button
              size="small"
              type="primary"
              :loading="launchBusy"
              :disabled="!recent.exePath"
              @click="launchRecent"
            >
              启动游戏
            </n-button>
            <n-button size="small" @click="openDetail">查看详情</n-button>
          </div>
        </div>
      </div>
    </section>

    <section v-else class="panel-card home-empty">
      <div class="brand-mark">G</div>
      <h3>还没有最近游玩的游戏</h3>
      <p>从游戏库启动一款游戏后，会显示在这里。</p>
      <n-button size="small" @click="router.push('/library')">前往游戏库</n-button>
    </section>

    <GameDetailDrawer v-model:show="detailVisible" :game-id="detailGameId" />
  </div>
</template>
