<script setup lang="ts">
import {
  NButton,
  NCard,
  NInput,
  NPagination,
  NSelect,
  NTable,
  useMessage,
} from "naive-ui";
import { computed, ref } from "vue";
import { errorMessage } from "../errors";
import {
  useLibraryStore,
  type SaveGameCollectionResult,
} from "../stores/library";
import type { LibraryViewMode } from "../stores/preferences";
import {
  GAME_LIST_COLUMNS,
  GAME_SORT_DEFAULT_DIRECTION,
  GAME_STATUSES,
  GAME_STATUS_LABELS,
  type Game,
  type GameListColumn,
  type GameSortField,
  type GameStatus,
} from "../types/domain";
import { resolveGameTitle } from "../utils/names";
import { formatPersonalRating } from "../utils/rating";
import { usePreferencesStore } from "../stores/preferences";
import GameDetailDrawer from "./GameDetailDrawer.vue";

const library = useLibraryStore();
const preferences = usePreferencesStore();
const message = useMessage();

const search = ref("");
const directoryPath = ref("");
const displayTitle = ref("");
const exePath = ref("");
const formStatus = ref(0);
const busy = ref(false);

const detailVisible = ref(false);
const detailGameId = ref<string | null>(null);

const viewMode = computed(() => library.gamesViewMode);

async function setViewMode(mode: LibraryViewMode): Promise<void> {
  try {
    await library.setGamesViewMode(mode);
  } catch (cause) {
    message.error(`保存视图设置失败：${errorMessage(cause)}`);
  }
}

const statusOptions = GAME_STATUSES.map((status) => ({
  label: GAME_STATUS_LABELS[status],
  value: status,
}));

const LIST_COLUMN_WIDTHS: Record<GameListColumn, number> = {
  status: 112,
  vote: 88,
  startDate: 116,
  finishDate: 116,
  vndbAverage: 110,
  notes: 170,
};

const visibleColumns = computed<GameListColumn[]>(() =>
  GAME_LIST_COLUMNS.filter((column) =>
    preferences.listColumns.includes(column),
  ),
);

const visibleColumnCount = computed(() => visibleColumns.value.length + 2);
const tableMinWidth = computed(
  () =>
    300 +
    150 +
    visibleColumns.value.reduce(
      (total, column) => total + LIST_COLUMN_WIDTHS[column],
      0,
    ),
);

function gameTitle(game: Game): string {
  return resolveGameTitle(game, preferences.nameLanguage);
}

function showCollectionResult(
  result: SaveGameCollectionResult,
  action: string,
): void {
  if (result.syncState === "synced") {
    if (result.syncMessage) {
      message.warning(`${action}并已同步到 VNDB；${result.syncMessage}`);
    } else {
      message.success(`${action}并已同步到 VNDB`);
    }
  } else if (result.syncState === "failed") {
    message.warning(
      `${action}，但同步到 VNDB 失败：${result.syncMessage ?? "未知错误"}`,
    );
  } else if (result.syncState === "not-linked") {
    message.success(`${action}（未绑定 VNDB）`);
  } else {
    message.success(action);
  }
}

async function toggleSort(field: GameSortField): Promise<void> {
  const direction =
    library.sortBy === field
      ? library.sortDir === "asc"
        ? "desc"
        : "asc"
      : GAME_SORT_DEFAULT_DIRECTION[field];
  try {
    await library.setSort(field, direction);
  } catch (cause) {
    message.error(`排序失败：${errorMessage(cause)}`);
  }
}

function sortIndicator(field: GameSortField): string {
  if (library.sortBy !== field) return "↕";
  return library.sortDir === "asc" ? "↑" : "↓";
}

async function loadGames(): Promise<void> {
  try {
    await library.applySearch(search.value);
  } catch (cause) {
    message.error(`读取游戏列表失败：${errorMessage(cause)}`);
  }
}

async function changePage(value: number): Promise<void> {
  try {
    await library.setPage(value);
  } catch (cause) {
    message.error(`翻页失败：${errorMessage(cause)}`);
  }
}

async function addGame(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  try {
    await library.createManualGame({
      directoryPath: directoryPath.value,
      displayTitle: displayTitle.value,
      exePath: exePath.value || null,
      status: formStatus.value as GameStatus,
    });
    directoryPath.value = "";
    displayTitle.value = "";
    exePath.value = "";
    formStatus.value = 0;
    message.success("游戏已添加到库中");
  } catch (cause) {
    message.error(`添加失败：${errorMessage(cause)}`);
  } finally {
    busy.value = false;
  }
}

async function changeStatus(
  gameId: string,
  value: string | number | null,
): Promise<void> {
  const next = Number(value);
  if (!Number.isInteger(next) || !(GAME_STATUSES as readonly number[]).includes(next)) {
    return;
  }
  try {
    const result = await library.updateStatus(gameId, next as GameStatus);
    showCollectionResult(result, "游戏状态已更新");
  } catch (cause) {
    message.error(`更新失败：${errorMessage(cause)}`);
    await loadGames();
  }
}

async function launch(game: Game): Promise<void> {
  if (!game.exePath) {
    message.warning("请先在游戏详情中选择启动文件");
    return;
  }
  try {
    await library.launchGame(game);
    message.success(`已启动：${gameTitle(game)}`);
  } catch (cause) {
    message.error(`启动失败：${errorMessage(cause)}`);
  }
}

function openDetail(game: Game): void {
  detailGameId.value = game.id;
  detailVisible.value = true;
}

</script>

<template>
  <n-card title="游戏库" class="panel-card games-card">
    <template #header-extra>
      <div class="games-header-tools">
        <div class="view-switch">
          <n-button
            size="small"
            :type="viewMode === 'list' ? 'primary' : 'default'"
            @click="setViewMode('list')"
          >
            列表
          </n-button>
          <n-button
            size="small"
            :type="viewMode === 'grid' ? 'primary' : 'default'"
            @click="setViewMode('grid')"
          >
            图标
          </n-button>
        </div>
        <n-button size="small" :loading="library.syncing" @click="loadGames">
          刷新
        </n-button>
      </div>
    </template>

    <div class="search-row">
      <n-input
        v-model:value="search"
        size="small"
        clearable
        placeholder="按显示名称或别名搜索"
        @keyup.enter="loadGames"
      />
      <n-button size="small" @click="loadGames">搜索</n-button>
    </div>

    <div v-if="viewMode === 'list'" class="table-wrap">
      <n-table
        :bordered="false"
        :single-line="false"
        size="small"
        class="games-table"
        :style="{ minWidth: `${tableMinWidth}px` }"
      >
        <thead>
          <tr>
            <th class="sortable-th" @click="toggleSort('title')">
              显示名称 <span class="sort-indicator">{{ sortIndicator("title") }}</span>
            </th>
            <th
              v-if="preferences.listColumns.includes('status')"
              class="sortable-th"
              :style="{ width: `${LIST_COLUMN_WIDTHS.status}px` }"
              @click="toggleSort('status')"
            >
              状态 <span class="sort-indicator">{{ sortIndicator("status") }}</span>
            </th>
            <th
              v-if="preferences.listColumns.includes('vote')"
              class="sortable-th"
              :style="{ width: `${LIST_COLUMN_WIDTHS.vote}px` }"
              @click="toggleSort('vote')"
            >
              个人评分 <span class="sort-indicator">{{ sortIndicator("vote") }}</span>
            </th>
            <th
              v-if="preferences.listColumns.includes('startDate')"
              class="sortable-th"
              :style="{ width: `${LIST_COLUMN_WIDTHS.startDate}px` }"
              @click="toggleSort('startDate')"
            >
              开始日期 <span class="sort-indicator">{{ sortIndicator("startDate") }}</span>
            </th>
            <th
              v-if="preferences.listColumns.includes('finishDate')"
              class="sortable-th"
              :style="{ width: `${LIST_COLUMN_WIDTHS.finishDate}px` }"
              @click="toggleSort('finishDate')"
            >
              完成日期 <span class="sort-indicator">{{ sortIndicator("finishDate") }}</span>
            </th>
            <th
              v-if="preferences.listColumns.includes('vndbAverage')"
              class="sortable-th"
              :style="{ width: `${LIST_COLUMN_WIDTHS.vndbAverage}px` }"
              @click="toggleSort('vndbAverage')"
            >
              VNDB 平均分 <span class="sort-indicator">{{ sortIndicator("vndbAverage") }}</span>
            </th>
            <th
              v-if="preferences.listColumns.includes('notes')"
              :style="{ width: `${LIST_COLUMN_WIDTHS.notes}px` }"
            >
              备注
            </th>
            <th style="width: 120px">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="game in library.games" :key="game.id">
            <td>
              <div class="game-title-cell">
                <div class="game-cover-thumb">
                  <img
                    v-if="game.coverUrl"
                    :src="game.coverUrl"
                    alt=""
                    loading="lazy"
                  />
                  <span v-else>{{ gameTitle(game).slice(0, 1) }}</span>
                </div>
                <n-button text class="title-button" @click="openDetail(game)">
                  {{ gameTitle(game) }}
                </n-button>
              </div>
            </td>
            <td v-if="preferences.listColumns.includes('status')">
              <n-select
                :value="game.status"
                size="small"
                :options="statusOptions"
                @update:value="changeStatus(game.id, $event)"
              />
            </td>
            <td
              v-if="preferences.listColumns.includes('vote')"
              class="numeric-cell"
            >
              {{ formatPersonalRating(game.vote) }}
            </td>
            <td v-if="preferences.listColumns.includes('startDate')">
              {{ game.startDate || "—" }}
            </td>
            <td v-if="preferences.listColumns.includes('finishDate')">
              {{ game.finishDate || "—" }}
            </td>
            <td
              v-if="preferences.listColumns.includes('vndbAverage')"
              class="numeric-cell"
            >
              {{ formatPersonalRating(game.vndbAverage) }}
            </td>
            <td
              v-if="preferences.listColumns.includes('notes')"
              class="notes-cell"
              :title="game.notes || ''"
            >
              {{ game.notes || "—" }}
            </td>
            <td>
              <div class="action-row">
                <n-button size="tiny" quaternary @click="openDetail(game)">
                  详情
                </n-button>
                <n-button
                  size="tiny"
                  type="primary"
                  @click="launch(game)"
                >
                  启动
                </n-button>
              </div>
            </td>
          </tr>
          <tr v-if="library.games.length === 0">
            <td :colspan="visibleColumnCount" class="empty-cell">
              {{
                library.roots.length
                  ? "库目录中还没有发现游戏。"
                  : "暂无游戏。请先添加库目录。"
              }}
            </td>
          </tr>
        </tbody>
      </n-table>
    </div>

    <div v-else class="game-grid">
      <div
        v-for="game in library.games"
        :key="game.id"
        class="game-grid-card"
        role="button"
        tabindex="0"
        :title="gameTitle(game)"
        :aria-label="`启动 ${gameTitle(game)}`"
        @click="launch(game)"
        @keydown.enter.self="launch(game)"
        @keydown.space.self.prevent="launch(game)"
      >
        <img
          v-if="game.coverUrl"
          class="game-grid-cover"
          :src="game.coverUrl"
          alt=""
          loading="lazy"
          draggable="false"
        />
        <div v-else class="game-grid-fallback">
          {{ gameTitle(game).slice(0, 1) }}
        </div>
        <div class="game-grid-overlay">
          <div class="game-grid-title">{{ gameTitle(game) }}</div>
          <div class="game-grid-meta">
            <span>{{ GAME_STATUS_LABELS[game.status] }}</span>
            <span v-if="game.vote != null">评分 {{ formatPersonalRating(game.vote) }}</span>
          </div>
          <div
            v-if="game.startDate || game.finishDate"
            class="game-grid-meta game-grid-dates"
          >
            <span v-if="game.startDate">开始 {{ game.startDate }}</span>
            <span v-if="game.finishDate">完成 {{ game.finishDate }}</span>
          </div>
        </div>
        <n-button
          class="game-grid-detail"
          size="tiny"
          secondary
          @click.stop="openDetail(game)"
        >
          详情
        </n-button>
      </div>
      <div v-if="library.games.length === 0" class="game-grid-empty">
        {{
          library.roots.length
            ? "库目录中还没有发现游戏。"
            : "暂无游戏。请先添加库目录。"
        }}
      </div>
    </div>

    <div v-if="library.total > library.pageSize" class="pagination-row">
      <n-pagination
        :page="library.page"
        :page-size="library.pageSize"
        :item-count="library.total"
        @update:page="changePage"
      />
      <span class="pagination-total">共 {{ library.total }} 部游戏</span>
    </div>

    <details class="manual-add">
      <summary>手动登记不在库目录中的游戏（可选）</summary>
      <div class="game-form">
        <n-input
          v-model:value="directoryPath"
          size="small"
          placeholder="游戏目录，例如 E:\Galgame\SomeGame"
        />
        <n-input v-model:value="displayTitle" size="small" placeholder="显示名称" />
        <n-input
          v-model:value="exePath"
          size="small"
          placeholder="可执行文件路径（可选）"
        />
        <n-select v-model:value="formStatus" size="small" :options="statusOptions" />
        <n-button type="primary" size="small" :loading="busy" @click="addGame">
          添加到库
        </n-button>
      </div>
    </details>

    <GameDetailDrawer v-model:show="detailVisible" :game-id="detailGameId" />
  </n-card>
</template>
