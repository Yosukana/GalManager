<script setup lang="ts">
import {
  NButton,
  NCard,
  NPopconfirm,
  NSpin,
  NTag,
  useMessage,
} from "naive-ui";
import { computed, onMounted, ref, watch } from "vue";
import { errorMessage } from "../errors";
import { useAppStore } from "../stores/app";
import { useLibraryStore } from "../stores/library";
import { usePreferencesStore } from "../stores/preferences";
import type { LabeledCharacter } from "../types/character";
import {
  GAME_STATUS_LABELS,
  type Game,
  type Label,
  type LabelGroup,
  type LabelListEntityType,
  type LabelListScope,
  type LabelListScopeType,
} from "../types/domain";
import { applySavedOrder, moveListItem } from "../utils/labelBrowser";
import { resolveCharacterName, resolveGameTitle } from "../utils/names";
import { formatPersonalRating } from "../utils/rating";
import CharacterDetailModal from "./CharacterDetailModal.vue";
import GameDetailDrawer from "./GameDetailDrawer.vue";

const app = useAppStore();
const library = useLibraryStore();
const preferences = usePreferencesStore();
const message = useMessage();

const loading = ref(false);
const error = ref<string | null>(null);
const labels = ref<Label[]>([]);
const groups = ref<LabelGroup[]>([]);
const currentScope = ref<LabelListScope | null>(null);
const entityTab = ref<LabelListEntityType>("game");
const games = ref<Game[]>([]);
const characters = ref<LabeledCharacter[]>([]);
const savedGameOrder = ref<string[]>([]);
const savedCharacterOrder = ref<string[]>([]);
const gameDirty = ref(false);
const characterDirty = ref(false);
const saving = ref<LabelListEntityType | null>(null);
const detailVisible = ref(false);
const detailGameId = ref<string | null>(null);
const characterVisible = ref(false);
const characterId = ref<string | null>(null);

const groupedScopes = computed(() =>
  groups.value.map((group) => ({
    ...group,
    labels: labels.value.filter((label) => label.groupId === group.id),
  })),
);
const ungroupedLabels = computed(() =>
  labels.value.filter((label) => label.groupId == null),
);
const hasScopes = computed(() => groups.value.length > 0 || labels.value.length > 0);
const dirty = computed(() =>
  entityTab.value === "game" ? gameDirty.value : characterDirty.value,
);
const canReset = computed(() =>
  entityTab.value === "game"
    ? gameDirty.value || savedGameOrder.value.length > 0
    : characterDirty.value || savedCharacterOrder.value.length > 0,
);
const scopeKind = computed(() => (currentScope.value?.type === "group" ? "标签组" : "标签"));
const scopeTitle = computed(() => {
  const scope = currentScope.value;
  if (!scope) return "标签浏览";
  if (scope.type === "group") {
    return groups.value.find((group) => group.id === scope.id)?.name ?? "标签组";
  }
  return labels.value.find((label) => label.id === scope.id)?.name ?? "标签";
});

function services() {
  if (!app.services) throw new Error("应用服务尚未初始化");
  return app.services;
}

function gameName(game: Game): string {
  return resolveGameTitle(game, preferences.nameLanguage);
}

function characterName(character: LabeledCharacter): string {
  return resolveCharacterName(character, preferences.nameLanguage);
}

function characterSecondaryName(character: LabeledCharacter): string {
  if (preferences.nameLanguage === "original") {
    return character.name !== character.originalName ? character.name : "";
  }
  return character.originalName && character.originalName !== characterName(character)
    ? character.originalName
    : "";
}

function scopeIsValid(scope: LabelListScope | null): scope is LabelListScope {
  if (!scope) return false;
  return scope.type === "group"
    ? groups.value.some((group) => group.id === scope.id)
    : labels.value.some((label) => label.id === scope.id);
}

async function refreshMetadata(): Promise<void> {
  const [allLabels, allGroups] = await Promise.all([
    services().labels.list(),
    services().labelGroups.list(),
  ]);
  labels.value = allLabels;
  groups.value = allGroups;
  if (!scopeIsValid(currentScope.value)) {
    currentScope.value = allGroups.length
      ? { type: "group", id: allGroups[0]!.id }
      : allLabels.length
        ? { type: "label", id: allLabels[0]!.id }
        : null;
  }
}

async function loadScopeData(): Promise<void> {
  const scope = currentScope.value;
  if (!scope) {
    games.value = [];
    characters.value = [];
    savedGameOrder.value = [];
    savedCharacterOrder.value = [];
    gameDirty.value = false;
    characterDirty.value = false;
    return;
  }
  const service = services().labelBrowser;
  const [nextGames, nextCharacters, gameOrder, characterOrder] = await Promise.all([
    service.listGames(scope),
    service.listCharacters(scope),
    service.getOrder(scope, "game"),
    service.getOrder(scope, "character"),
  ]);
  games.value = applySavedOrder(nextGames, gameOrder, (game) => game.id);
  characters.value = applySavedOrder(
    nextCharacters,
    characterOrder,
    (character) => character.characterId,
  );
  savedGameOrder.value = gameOrder;
  savedCharacterOrder.value = characterOrder;
  gameDirty.value = false;
  characterDirty.value = false;
}

async function reloadAll(): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    await refreshMetadata();
    await loadScopeData();
  } catch (cause) {
    error.value = errorMessage(cause);
  } finally {
    loading.value = false;
  }
}

async function selectScope(type: LabelListScopeType, id: number): Promise<void> {
  if (currentScope.value?.type === type && currentScope.value.id === id) return;
  currentScope.value = { type, id };
  loading.value = true;
  error.value = null;
  try {
    await loadScopeData();
  } catch (cause) {
    error.value = errorMessage(cause);
  } finally {
    loading.value = false;
  }
}

function moveGame(index: number, offset: number): void {
  games.value = moveListItem(games.value, index, index + offset);
  gameDirty.value = true;
}

function moveCharacter(index: number, offset: number): void {
  characters.value = moveListItem(characters.value, index, index + offset);
  characterDirty.value = true;
}

async function saveOrder(): Promise<void> {
  const scope = currentScope.value;
  if (!scope || saving.value) return;
  saving.value = entityTab.value;
  try {
    if (entityTab.value === "game") {
      const ids = games.value.map((game) => game.id);
      await services().labelBrowser.saveOrder(scope, "game", ids);
      savedGameOrder.value = ids;
      gameDirty.value = false;
    } else {
      const ids = characters.value.map((character) => character.characterId);
      await services().labelBrowser.saveOrder(scope, "character", ids);
      savedCharacterOrder.value = ids;
      characterDirty.value = false;
    }
    message.success("排序已保存为默认排序");
  } catch (cause) {
    message.error(`保存排序失败：${errorMessage(cause)}`);
  } finally {
    saving.value = null;
  }
}

async function resetOrder(): Promise<void> {
  const scope = currentScope.value;
  if (!scope) return;
  loading.value = true;
  error.value = null;
  try {
    await services().labelBrowser.clearOrder(scope, entityTab.value);
    await loadScopeData();
    message.success("已恢复默认排序");
  } catch (cause) {
    error.value = errorMessage(cause);
  } finally {
    loading.value = false;
  }
}

async function launchGame(game: Game): Promise<void> {
  if (!game.exePath) {
    message.warning("请先在游戏详情中选择启动文件");
    return;
  }
  try {
    await library.launchGame(game);
    message.success(`已启动：${gameName(game)}`);
  } catch (cause) {
    message.error(`启动失败：${errorMessage(cause)}`);
  }
}

function openGameDetail(game: Game): void {
  detailGameId.value = game.id;
  detailVisible.value = true;
}

function openCharacterDetail(character: LabeledCharacter): void {
  characterId.value = character.characterId;
  characterVisible.value = true;
}

function coverInitial(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || "G";
}

watch(
  () => app.labelsVersion,
  () => {
    void reloadAll();
  },
);
watch(detailVisible, (visible, previous) => {
  if (!visible && previous) void reloadAll();
});
watch(characterVisible, (visible, previous) => {
  if (!visible && previous) void reloadAll();
});

onMounted(() => {
  void reloadAll();
});
</script>

<template>
  <n-card class="label-browser-card" title="标签分组浏览">
    <template #header-extra>
      <n-button size="small" :loading="loading" @click="reloadAll">刷新</n-button>
    </template>
    <div v-if="error" class="error-banner">{{ error }}</div>
    <div v-if="!hasScopes && !loading" class="empty-block">
      <p class="hint">暂无标签或标签组。</p>
    </div>
    <div v-else class="label-browser-layout">
      <aside class="label-browser-side">
        <template v-if="groupedScopes.length">
          <p class="label-browser-side-title">标签组</p>
          <div
            v-for="group in groupedScopes"
            :key="`group-${group.id}`"
            class="label-browser-group"
          >
            <button
              type="button"
              class="label-browser-scope"
              :class="{
                active:
                  currentScope?.type === 'group' && currentScope.id === group.id,
              }"
              @click="selectScope('group', group.id)"
            >
              <span class="label-browser-scope-name">{{ group.name }}</span>
              <span class="label-browser-scope-meta">
                {{ group.labels.length }} 个标签
              </span>
            </button>
            <div v-if="group.labels.length" class="label-browser-labels">
              <button
                v-for="label in group.labels"
                :key="label.id"
                type="button"
                class="label-browser-label"
                :class="{
                  active:
                    currentScope?.type === 'label' && currentScope.id === label.id,
                }"
                @click="selectScope('label', label.id)"
              >
                <span
                  class="color-dot"
                  :style="{ backgroundColor: label.color ?? '#94a3b8' }"
                />
                {{ label.name }}
              </button>
            </div>
          </div>
        </template>
        <template v-if="ungroupedLabels.length">
          <p class="label-browser-side-title">未分组标签</p>
          <button
            v-for="label in ungroupedLabels"
            :key="label.id"
            type="button"
            class="label-browser-label"
            :class="{
              active: currentScope?.type === 'label' && currentScope.id === label.id,
            }"
            @click="selectScope('label', label.id)"
          >
            <span
              class="color-dot"
              :style="{ backgroundColor: label.color ?? '#94a3b8' }"
            />
            {{ label.name }}
          </button>
        </template>
        <p v-if="!hasScopes" class="hint">暂无标签。</p>
      </aside>

      <section class="label-browser-main">
        <template v-if="currentScope">
          <header class="label-browser-header">
            <div>
              <h3 class="label-browser-title">{{ scopeTitle }}</h3>
              <p class="label-browser-scope-caption">{{ scopeKind }}</p>
            </div>
            <div class="button-row">
              <n-popconfirm @positive-click="resetOrder">
                <template #trigger>
                  <n-button size="small" :disabled="!canReset">恢复默认排序</n-button>
                </template>
                将丢弃当前{{ entityTab === "game" ? "游戏" : "角色" }}列表的自定义排序，恢复为默认排序。
              </n-popconfirm>
              <n-button
                size="small"
                type="primary"
                :loading="saving === entityTab"
                :disabled="!dirty"
                @click="saveOrder"
              >
                保存为默认排序
              </n-button>
            </div>
          </header>
          <div class="label-browser-tabs">
            <button
              type="button"
              class="label-browser-tab"
              :class="{ active: entityTab === 'game' }"
              @click="entityTab = 'game'"
            >
              游戏 <span>{{ games.length }}</span>
            </button>
            <button
              type="button"
              class="label-browser-tab"
              :class="{ active: entityTab === 'character' }"
              @click="entityTab = 'character'"
            >
              角色 <span>{{ characters.length }}</span>
            </button>
          </div>
          <p v-if="dirty" class="label-browser-dirty">排序已修改，尚未保存为默认排序</p>
          <n-spin :show="loading">
            <div v-if="entityTab === 'game'">
              <div v-if="games.length" class="label-browser-list">
                <div
                  v-for="(game, index) in games"
                  :key="game.id"
                  class="label-browser-row"
                >
                  <div class="label-browser-order">
                    <n-button
                      size="tiny"
                      quaternary
                      :disabled="index === 0"
                      title="上移"
                      @click="moveGame(index, -1)"
                    >
                      ↑
                    </n-button>
                    <n-button
                      size="tiny"
                      quaternary
                      :disabled="index === games.length - 1"
                      title="下移"
                      @click="moveGame(index, 1)"
                    >
                      ↓
                    </n-button>
                  </div>
                  <div class="label-browser-cover">
                    <img v-if="game.coverUrl" :src="game.coverUrl" alt="" />
                    <span v-else>{{ coverInitial(gameName(game)) }}</span>
                  </div>
                  <div class="label-browser-item">
                    <div class="label-browser-item-title">{{ gameName(game) }}</div>
                    <div class="label-browser-item-meta">
                      <n-tag size="tiny" :bordered="false">
                        {{ GAME_STATUS_LABELS[game.status] }}
                      </n-tag>
                      <span v-if="game.vote != null">评分 {{ formatPersonalRating(game.vote) }}</span>
                      <span v-if="game.startDate">开始 {{ game.startDate }}</span>
                      <span v-if="game.finishDate">完成 {{ game.finishDate }}</span>
                    </div>
                  </div>
                  <div class="button-row">
                    <n-button
                      size="small"
                      type="primary"
                      :disabled="!game.exePath"
                      @click="launchGame(game)"
                    >
                      启动
                    </n-button>
                    <n-button size="small" @click="openGameDetail(game)">详情</n-button>
                  </div>
                </div>
              </div>
              <p v-else-if="!loading" class="hint">
                该{{ scopeKind }}下没有关联游戏。
              </p>
            </div>
            <div v-else>
              <div v-if="characters.length" class="label-browser-list">
                <div
                  v-for="(character, index) in characters"
                  :key="character.characterId"
                  class="label-browser-row"
                >
                  <div class="label-browser-order">
                    <n-button
                      size="tiny"
                      quaternary
                      :disabled="index === 0"
                      title="上移"
                      @click="moveCharacter(index, -1)"
                    >
                      ↑
                    </n-button>
                    <n-button
                      size="tiny"
                      quaternary
                      :disabled="index === characters.length - 1"
                      title="下移"
                      @click="moveCharacter(index, 1)"
                    >
                      ↓
                    </n-button>
                  </div>
                  <div class="label-browser-cover">
                    <img v-if="character.imageUrl" :src="character.imageUrl" alt="" />
                    <span v-else>{{ coverInitial(characterName(character)) }}</span>
                  </div>
                  <div class="label-browser-item">
                    <div class="label-browser-item-title">{{ characterName(character) }}</div>
                    <div class="label-browser-item-meta">
                      <span v-if="characterSecondaryName(character)">
                        {{ characterSecondaryName(character) }}
                      </span>
                      <n-tag
                        v-for="label in character.labels"
                        :key="label.id"
                        size="tiny"
                        :bordered="false"
                        :style="
                          label.color
                            ? {
                                backgroundColor: `${label.color}22`,
                                color: label.color,
                              }
                            : undefined
                        "
                      >
                        {{ label.name }}
                      </n-tag>
                    </div>
                  </div>
                  <div class="button-row">
                    <n-button size="small" @click="openCharacterDetail(character)">
                      详情
                    </n-button>
                  </div>
                </div>
              </div>
              <p v-else-if="!loading" class="hint">
                该{{ scopeKind }}下没有关联角色。
              </p>
            </div>
          </n-spin>
        </template>
        <div v-else class="empty-block">
          <p class="hint">请选择一个标签组或标签。</p>
        </div>
      </section>
    </div>
  </n-card>

  <GameDetailDrawer v-model:show="detailVisible" :game-id="detailGameId" />
  <CharacterDetailModal
    v-model:show="characterVisible"
    :character-id="characterId"
  />
</template>
