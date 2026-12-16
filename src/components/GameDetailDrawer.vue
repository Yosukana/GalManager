<script setup lang="ts">
import { invoke } from "@tauri-apps/api/core";
import {
  NAlert,
  NButton,
  NCheckbox,
  NCheckboxGroup,
  NDatePicker,
  NDrawer,
  NDrawerContent,
  NInput,
  NInputNumber,
  NModal,
  NPopconfirm,
  NRadio,
  NRadioGroup,
  NSelect,
  NSpin,
  NTag,
  useMessage,
} from "naive-ui";
import { computed, ref, watch } from "vue";
import { errorMessage } from "../errors";
import { pickImageFile } from "../services/dialog";
import type { ScannedExecutable } from "../services/library";
import { useAppStore } from "../stores/app";
import { useLibraryStore } from "../stores/library";
import { usePreferencesStore } from "../stores/preferences";
import CharacterDetailModal from "./CharacterDetailModal.vue";
import {
  GAME_STATUSES,
  GAME_STATUS_LABELS,
  type ExternalLink,
  type GameDetail,
  type GameStatus,
  type GameUpdatePatch,
  type Label,
  type LabelGroup,
} from "../types/domain";
import {
  CHARACTER_ROLE_LABELS,
  type GameCharacter,
} from "../types/character";
import type { VndbUserEntry, VndbVn, VndbVnSummary } from "../types/vndb";
import { resolveCharacterName, resolveGameTitle } from "../utils/names";
import {
  formatPersonalRating,
  personalRatingToStored,
  storedPersonalRatingToDisplay,
} from "../utils/rating";
import {
  formatVndbDate,
  formatVndbDevStatus,
  formatVndbLanguage,
  formatVndbLength,
  formatVndbPlatform,
  formatVndbScore,
} from "../utils/vndb";

const props = defineProps<{
  show: boolean;
  gameId: string | null;
}>();

const emit = defineEmits<{
  (event: "update:show", value: boolean): void;
}>();

const app = useAppStore();
const library = useLibraryStore();
const preferences = usePreferencesStore();
const message = useMessage();

const showModel = computed({
  get: () => props.show,
  set: (value: boolean) => emit("update:show", value),
});

const detail = ref<GameDetail | null>(null);
const loading = ref(false);
const detailError = ref<string | null>(null);

const link = ref<ExternalLink | null>(null);
const vn = ref<VndbVn | null>(null);
const userEntry = ref<VndbUserEntry | null>(null);
const vndbLoading = ref(false);
const vnError = ref<string | null>(null);
const vnWarning = ref<string | null>(null);
const userEntryError = ref<string | null>(null);
const userEntryWarning = ref<string | null>(null);
const vnFetchedAt = ref<string | null>(null);
const vnFromCache = ref(false);
const userEntryFetchedAt = ref<string | null>(null);
const userEntryFromCache = ref(false);
const characters = ref<GameCharacter[]>([]);
const charactersLoading = ref(false);
const charactersError = ref<string | null>(null);
const charactersWarning = ref<string | null>(null);
const spoilersHidden = computed(
  () =>
    preferences.hideSpoilers &&
    !(
      preferences.showSpoilersForFinished &&
      detail.value?.status === 3
    ),
);
const visibleCharacters = computed(() =>
  spoilersHidden.value
    ? characters.value.filter((character) => character.spoiler <= 0)
    : characters.value,
);
const gameTitle = computed(() =>
  detail.value
    ? resolveGameTitle(detail.value, preferences.nameLanguage)
    : "游戏详情",
);
const charactersFetchedAt = ref<string | null>(null);
const charactersFromCache = ref(false);
const selectedCharacter = ref<GameCharacter | null>(null);
const characterModalVisible = ref(false);

const searchQuery = ref("");
const searchResults = ref<VndbVnSummary[]>([]);
const searching = ref(false);
const searchError = ref<string | null>(null);
const linkBusyId = ref<string | null>(null);
const unlinkBusy = ref(false);

const coverBusy = ref<"pick" | "restore" | null>(null);
const launchBusy = ref(false);
const directoryBusy = ref(false);
const exeVisible = ref(false);
const exeLoading = ref(false);
const exeCandidates = ref<ScannedExecutable[]>([]);
const selectedExe = ref<string | null>(null);
const exeBusy = ref(false);

const statusOptions = GAME_STATUSES.map((status) => ({
  label: GAME_STATUS_LABELS[status],
  value: status,
}));
const collectionStatus = ref<GameStatus>(0);
const collectionVote = ref<number | null>(null);
const collectionStartDate = ref<string | null>(null);
const collectionFinishDate = ref<string | null>(null);
const collectionNotes = ref("");
const collectionBusy = ref<"none" | "changed" | "all" | null>(null);
const allLabels = ref<Label[]>([]);
const allLabelGroups = ref<LabelGroup[]>([]);
const gameLabelModalVisible = ref(false);
const gameLabelSelection = ref<Array<string | number>>([]);
const gameLabelBusy = ref(false);
const renameVisible = ref(false);
const renameValue = ref("");
const renameBusy = ref(false);
const removeBusy = ref(false);

const vnTitles = computed(() => vn.value?.titles ?? []);
const vnDisplayTitle = computed(() => {
  if (!vn.value) return "";
  if (preferences.nameLanguage === "original") {
    return vndbTitleForLanguage(vn.value, vn.value.olang) ?? vn.value.title;
  }
  return vndbTitleForLanguage(vn.value, preferences.nameLanguage) ?? vn.value.title;
});
const labelGroupNames = computed(
  () => new Map(allLabelGroups.value.map((group) => [group.id, group.name])),
);
const developerText = computed(() => {
  const developers = vn.value?.developers ?? [];
  return developers.length
    ? developers.map((developer) => developer.original || developer.name).join(" / ")
    : "未知";
});
const platformText = computed(() => {
  const platforms = vn.value?.platforms ?? [];
  return platforms.length
    ? platforms.map(formatVndbPlatform).join(" / ")
    : "未知";
});
const vndbLinkUrl = computed(() => {
  const current = link.value;
  if (!current) return null;
  return current.url ?? `https://vndb.org/${current.externalId}`;
});

function services() {
  if (!app.services) throw new Error("应用尚未初始化");
  return app.services;
}

function vndbTitleForLanguage(
  value: VndbVn,
  language: string,
): string | null {
  return (
    value.titles?.find((title) => title.lang === language)?.title ??
    value.titles?.find((title) => title.main)?.title ??
    null
  );
}

function characterName(character: GameCharacter): string {
  return resolveCharacterName(character, preferences.nameLanguage);
}

function characterSecondaryName(character: GameCharacter): string {
  if (preferences.nameLanguage === "original") {
    return character.name !== character.originalName ? character.name : "";
  }
  return character.originalName && character.originalName !== characterName(character)
    ? character.originalName
    : "";
}

function openRename(): void {
  if (!detail.value) return;
  renameValue.value = gameTitle.value;
  renameVisible.value = true;
}

async function saveRename(): Promise<void> {
  if (!detail.value || renameBusy.value) return;
  const value = renameValue.value.trim();
  if (!value) {
    message.warning("名称不能为空");
    return;
  }
  renameBusy.value = true;
  try {
    await library.renameGame(detail.value.id, value);
    const fresh = await services().games.get(detail.value.id);
    if (fresh) detail.value = fresh;
    renameVisible.value = false;
    message.success("名称已更新");
  } catch (cause) {
    message.error(`保存名称失败：${errorMessage(cause)}`);
  } finally {
    renameBusy.value = false;
  }
}

async function restoreDefaultTitle(): Promise<void> {
  if (!detail.value) return;
  try {
    await library.restoreDefaultTitle(detail.value.id);
    const fresh = await services().games.get(detail.value.id);
    if (fresh) detail.value = fresh;
    message.success("已恢复为随语言设置显示的名称");
  } catch (cause) {
    message.error(`恢复名称失败：${errorMessage(cause)}`);
  }
}

async function removeCurrentGame(): Promise<void> {
  if (!detail.value || removeBusy.value) return;
  removeBusy.value = true;
  try {
    await library.removeGame(detail.value.id);
    showModel.value = false;
    message.success("已从库中移除，游戏文件未被删除");
  } catch (cause) {
    message.error(`移除失败：${errorMessage(cause)}`);
  } finally {
    removeBusy.value = false;
  }
}

function labelGroupName(groupId: number | null): string {
  if (groupId == null) return "未分组";
  return labelGroupNames.value.get(groupId) ?? "未分组";
}

async function reloadLabels(): Promise<void> {
  const [labels, groups] = await Promise.all([
    services().labels.list(),
    services().labelGroups.list(),
  ]);
  allLabels.value = labels;
  allLabelGroups.value = groups;
}

function openGameLabelEditor(): void {
  if (!detail.value) return;
  gameLabelSelection.value = detail.value.labels.map((label) => label.id);
  void reloadLabels().catch((cause) => message.error(`读取标签失败：${errorMessage(cause)}`));
  gameLabelModalVisible.value = true;
}

async function saveGameLabels(): Promise<void> {
  if (!detail.value || gameLabelBusy.value) return;
  gameLabelBusy.value = true;
  try {
    const labelIds = gameLabelSelection.value.map((value) => Number(value));
    detail.value = await library.saveGameLabels(detail.value.id, labelIds);
    gameLabelModalVisible.value = false;
    app.notifyLabelsChanged();
    message.success("标签已保存");
  } catch (cause) {
    message.error(`保存标签失败：${errorMessage(cause)}`);
  } finally {
    gameLabelBusy.value = false;
  }
}

function resetVndb(): void {
  vn.value = null;
  userEntry.value = null;
  vnError.value = null;
  vnWarning.value = null;
  userEntryError.value = null;
  userEntryWarning.value = null;
  vnFetchedAt.value = null;
  vnFromCache.value = false;
  userEntryFetchedAt.value = null;
  userEntryFromCache.value = false;
  characters.value = [];
  charactersError.value = null;
  charactersWarning.value = null;
  charactersFetchedAt.value = null;
  charactersFromCache.value = false;
  selectedCharacter.value = null;
  characterModalVisible.value = false;
  searchResults.value = [];
  searchError.value = null;
  linkBusyId.value = null;
}

function syncLocalForm(game: GameDetail): void {
  collectionStatus.value = game.status;
  collectionVote.value = storedPersonalRatingToDisplay(game.vote);
  collectionStartDate.value = game.startDate;
  collectionFinishDate.value = game.finishDate;
  collectionNotes.value = game.notes ?? "";
}

function onCollectionStatus(value: string | number | null): void {
  const next = Number(value);
  if (!Number.isInteger(next) || !(GAME_STATUSES as readonly number[]).includes(next)) {
    return;
  }
  collectionStatus.value = next as GameStatus;
}

function dateFormattedValue(
  value: string | number | [string, string] | null,
): string | null {
  return typeof value === "string" ? value : null;
}

function onStartDate(value: string | number | [string, string] | null): void {
  collectionStartDate.value = dateFormattedValue(value);
}

function onFinishDate(value: string | number | [string, string] | null): void {
  collectionFinishDate.value = dateFormattedValue(value);
}

async function saveCollection(
  mode: "none" | "changed" | "all",
): Promise<void> {
  if (!props.gameId || collectionBusy.value || !detail.value) return;
  const current = detail.value;
  const patch: GameUpdatePatch = {};
  if (collectionStatus.value !== current.status) {
    patch.status = collectionStatus.value;
  }
  if (personalRatingToStored(collectionVote.value) !== (current.vote ?? null)) {
    patch.vote = personalRatingToStored(collectionVote.value);
  }
  if ((collectionStartDate.value ?? null) !== (current.startDate ?? null)) {
    patch.startDate = collectionStartDate.value ?? null;
  }
  if ((collectionFinishDate.value ?? null) !== (current.finishDate ?? null)) {
    patch.finishDate = collectionFinishDate.value ?? null;
  }
  const notes = collectionNotes.value.trim();
  if (notes !== (current.notes ?? "")) {
    patch.notes = notes || null;
  }
  if (mode !== "all" && Object.keys(patch).length === 0) {
    message.info("没有需要保存的变化");
    return;
  }

  collectionBusy.value = mode;
  try {
    const result = await library.saveGameCollection(props.gameId, patch, mode);
    detail.value = result.game;
    syncLocalForm(result.game);
    link.value =
      result.game.externalLinks.find((item) => item.provider === "vndb") ?? null;
    if (mode !== "none" && link.value) {
      await loadVndb(false);
    }
    if (result.syncState === "synced") {
      if (result.syncMessage) {
        message.warning(`已保存并同步到 VNDB；${result.syncMessage}`);
      } else {
        message.success(
          mode === "all" ? "已用本地收藏覆盖 VNDB" : "已保存并同步到 VNDB",
        );
      }
    } else if (result.syncState === "failed") {
      message.warning(
        `已保存到本地，但同步到 VNDB 失败：${result.syncMessage ?? "未知错误"}`,
      );
    } else if (result.syncState === "not-linked") {
      message.success("已保存到本地（未绑定 VNDB）");
    } else {
      message.success("已保存到本地");
    }
  } catch (cause) {
    message.error(`保存失败：${errorMessage(cause)}`);
  } finally {
    collectionBusy.value = null;
  }
}

async function loadVndb(force: boolean): Promise<void> {
  if (!props.gameId) return;
  vndbLoading.value = true;
  charactersLoading.value = true;
  vnError.value = null;
  vnWarning.value = null;
  userEntryError.value = null;
  userEntryWarning.value = null;
  charactersError.value = null;
  charactersWarning.value = null;
  try {
    const [vnResult, entryResult, charactersResult] = await Promise.allSettled([
      services().vndb.getGameVn(props.gameId, { force }),
      services().vndb.mergeCollectionFromCloud(props.gameId, { force }),
      services().vndb.getGameCharacters(props.gameId, { force }),
    ]);
    if (vnResult.status === "fulfilled") {
      vn.value = vnResult.value.data;
      vnFetchedAt.value = vnResult.value.fetchedAt;
      vnFromCache.value = vnResult.value.fromCache;
      vnWarning.value = vnResult.value.warning ?? null;
    } else {
      vnError.value = errorMessage(vnResult.reason);
    }
    if (entryResult.status === "fulfilled") {
      const merged = entryResult.value;
      userEntry.value = merged.entry.data;
      userEntryFetchedAt.value = merged.entry.fetchedAt;
      userEntryFromCache.value = merged.entry.fromCache;
      userEntryWarning.value = merged.entry.warning ?? null;
      if (merged.mergedFields.length) {
        detail.value = merged.game;
        syncLocalForm(merged.game);
        link.value =
          merged.game.externalLinks.find((item) => item.provider === "vndb") ??
          null;
        await library.refreshGames();
      }
    } else {
      userEntryError.value = errorMessage(entryResult.reason);
    }
    if (charactersResult.status === "fulfilled") {
      characters.value = charactersResult.value.data;
      charactersFetchedAt.value = charactersResult.value.fetchedAt;
      charactersFromCache.value = charactersResult.value.fromCache;
      charactersWarning.value = charactersResult.value.warning ?? null;
    } else {
      charactersError.value = errorMessage(charactersResult.reason);
    }
  } finally {
    vndbLoading.value = false;
    charactersLoading.value = false;
  }
  const fresh = await services().games.get(props.gameId).catch(() => null);
  if (fresh && detail.value) {
    const coverChanged =
      detail.value.coverUrl !== fresh.coverUrl ||
      detail.value.coverSource !== fresh.coverSource;
    const titleChanged =
      detail.value.displayTitle !== fresh.displayTitle ||
      detail.value.displayTitleCustom !== fresh.displayTitleCustom;
    detail.value = {
      ...detail.value,
      coverUrl: fresh.coverUrl,
      coverSource: fresh.coverSource,
      displayTitle: fresh.displayTitle,
      displayTitleCustom: fresh.displayTitleCustom,
      ratingVndb: fresh.ratingVndb,
      vndbAverage: fresh.vndbAverage,
      vndbTitleOriginal: fresh.vndbTitleOriginal,
      vndbTitleZhHans: fresh.vndbTitleZhHans,
      vndbTitleEn: fresh.vndbTitleEn,
    };
    if (coverChanged || titleChanged) await library.refreshGames();
  }
}

async function openDetail(gameId: string): Promise<void> {
  loading.value = true;
  detailError.value = null;
  detail.value = null;
  link.value = null;
  resetVndb();
  gameLabelModalVisible.value = false;
  searchQuery.value = "";
  try {
    const game = await services().games.get(gameId);
    if (!game) throw new Error("游戏不存在");
    detail.value = game;
    syncLocalForm(game);
    await reloadLabels();
    searchQuery.value = resolveGameTitle(game, preferences.nameLanguage);
    link.value =
      game.externalLinks.find((item) => item.provider === "vndb") ?? null;
    if (link.value) await loadVndb(false);
    await library.refreshGames();
  } catch (cause) {
    detailError.value = errorMessage(cause);
  } finally {
    loading.value = false;
  }
}

async function changeCover(): Promise<void> {
  if (!props.gameId || coverBusy.value) return;
  const path = await pickImageFile("选择游戏封面");
  if (!path) return;
  coverBusy.value = "pick";
  try {
    detail.value = await library.setCustomCover(props.gameId, path);
    message.success("封面已更新");
  } catch (cause) {
    message.error(`更换封面失败：${errorMessage(cause)}`);
  } finally {
    coverBusy.value = null;
  }
}

async function restoreCover(): Promise<void> {
  if (!props.gameId || coverBusy.value) return;
  coverBusy.value = "restore";
  try {
    detail.value = await library.restoreVndbCover(props.gameId);
    message.success("已恢复 VNDB 封面");
  } catch (cause) {
    message.error(`恢复封面失败：${errorMessage(cause)}`);
  } finally {
    coverBusy.value = null;
  }
}

async function openExecutablePicker(): Promise<void> {
  if (!detail.value) return;
  exeCandidates.value = [];
  selectedExe.value = detail.value.exePath;
  exeVisible.value = true;
  exeLoading.value = true;
  try {
    const candidates = await library.listExecutables(detail.value.directoryPath);
    exeCandidates.value = candidates;
    if (!selectedExe.value) {
      const likely = candidates.find((candidate) => !candidate.auxiliary);
      selectedExe.value = likely?.path ?? candidates[0]?.path ?? null;
    }
  } catch (cause) {
    exeVisible.value = false;
    message.error(`读取可执行文件失败：${errorMessage(cause)}`);
  } finally {
    exeLoading.value = false;
  }
}

async function saveExecutable(): Promise<void> {
  if (!detail.value || !selectedExe.value || exeBusy.value) return;
  exeBusy.value = true;
  try {
    detail.value = await library.setExecutable(detail.value.id, selectedExe.value);
    exeVisible.value = false;
    message.success("启动文件已更新");
  } catch (cause) {
    message.error(`保存启动文件失败：${errorMessage(cause)}`);
  } finally {
    exeBusy.value = false;
  }
}

async function launchCurrent(): Promise<void> {
  if (!detail.value) return;
  if (!detail.value.exePath) {
    message.warning("请先选择启动文件");
    return;
  }
  launchBusy.value = true;
  try {
    await library.launchGame(detail.value);
    message.success(`已启动：${gameTitle.value}`);
  } catch (cause) {
    message.error(`启动失败：${errorMessage(cause)}`);
  } finally {
    launchBusy.value = false;
  }
}

async function openCurrentDirectory(): Promise<void> {
  if (!detail.value || directoryBusy.value) return;
  directoryBusy.value = true;
  try {
    await library.openGameDirectory(detail.value);
  } catch (cause) {
    message.error(`打开目录失败：${errorMessage(cause)}`);
  } finally {
    directoryBusy.value = false;
  }
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

watch(
  () => [showModel.value, props.gameId] as const,
  ([show, id]) => {
    if (show && id) void openDetail(id);
  },
  { immediate: true },
);

async function searchVndb(): Promise<void> {
  const query = searchQuery.value.trim();
  if (!query) {
    message.warning("请输入搜索关键词");
    return;
  }
  searching.value = true;
  searchError.value = null;
  try {
    searchResults.value = await services().vndb.search(query);
    if (!searchResults.value.length) {
      message.info("VNDB 中没有找到匹配的条目");
    }
  } catch (cause) {
    searchError.value = errorMessage(cause);
    searchResults.value = [];
  } finally {
    searching.value = false;
  }
}

async function bindVn(vnId: string): Promise<void> {
  if (!props.gameId || linkBusyId.value) return;
  linkBusyId.value = vnId;
  try {
    detail.value = await services().vndb.linkGame(props.gameId, vnId);
    link.value =
      detail.value.externalLinks.find((item) => item.provider === "vndb") ?? null;
    searchResults.value = [];
    if (link.value) await loadVndb(false);
    await library.refreshGames();
    message.success("已绑定 VNDB 条目");
  } catch (cause) {
    message.error(`绑定失败：${errorMessage(cause)}`);
  } finally {
    linkBusyId.value = null;
  }
}

async function refreshVndb(): Promise<void> {
  if (!link.value || vndbLoading.value) return;
  await loadVndb(true);
  if (!vnError.value) message.success("已刷新 VNDB 数据");
}

async function unbindVn(): Promise<void> {
  if (!props.gameId || unlinkBusy.value) return;
  unlinkBusy.value = true;
  try {
    detail.value = await services().vndb.unlinkGame(props.gameId);
    link.value = null;
    resetVndb();
    searchQuery.value = resolveGameTitle(detail.value, preferences.nameLanguage);
    message.success("已解除 VNDB 绑定");
  } catch (cause) {
    message.error(`解绑失败：${errorMessage(cause)}`);
  } finally {
    unlinkBusy.value = false;
  }
}

async function openLink(url: string | null | undefined): Promise<void> {
  if (!url) return;
  try {
    await invoke("open_external_url", { url });
  } catch (cause) {
    message.error(`无法打开链接：${errorMessage(cause)}`);
  }
}

function formatCacheTime(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("zh-CN", { hour12: false });
}

function openCharacter(character: GameCharacter): void {
  selectedCharacter.value = character;
  characterModalVisible.value = true;
}
</script>

<template>
  <n-drawer v-model:show="showModel" :width="760" placement="right">
    <n-drawer-content
      :title="detail ? gameTitle : '游戏详情'"
      closable
    >
      <n-spin :show="loading">
        <div v-if="detailError" class="error-banner">{{ detailError }}</div>
        <template v-else-if="detail">
          <section class="detail-section">
            <h3 class="detail-heading">游戏库信息</h3>
            <div class="detail-cover-row">
              <div class="detail-cover-box">
                <img v-if="detail.coverUrl" :src="detail.coverUrl" alt="" />
                <span v-else>暂无封面</span>
              </div>
              <div class="detail-cover-actions">
                <div class="button-row">
                  <n-button
                    size="small"
                    :loading="coverBusy === 'pick'"
                    :disabled="Boolean(coverBusy)"
                    @click="changeCover"
                  >
                    更换封面
                  </n-button>
                  <n-button
                    size="small"
                    :loading="coverBusy === 'restore'"
                    :disabled="!link || Boolean(coverBusy)"
                    @click="restoreCover"
                  >
                    恢复 VNDB 封面
                  </n-button>
                </div>
              </div>
            </div>
            <div class="detail-name-row">
              <div>
                <span class="detail-name-label">显示名称</span>
                <span class="detail-name-value">{{ gameTitle }}</span>
                <n-tag
                  v-if="detail.displayTitleCustom"
                  size="tiny"
                  :bordered="false"
                >
                  本地自定义
                </n-tag>
              </div>
              <div class="button-row">
                <n-button size="small" @click="openRename">修改名称</n-button>
                <n-button
                  v-if="detail.displayTitleCustom && (detail.vndbTitleOriginal || detail.vndbTitleZhHans || detail.vndbTitleEn)"
                  size="small"
                  quaternary
                  @click="restoreDefaultTitle"
                >
                  恢复跟随语言设置
                </n-button>
              </div>
            </div>
            <dl class="detail-facts">
              <div>
                <dt>游戏目录</dt>
                <dd>{{ detail.directoryPath }}</dd>
              </div>
              <div>
                <dt>启动文件</dt>
                <dd>{{ detail.exePath || "未选择" }}</dd>
              </div>
            </dl>
            <div class="button-row detail-action-row">
              <n-button size="small" @click="openExecutablePicker">
                {{ detail.exePath ? "更换启动文件" : "选择启动文件" }}
              </n-button>
              <n-button
                size="small"
                type="primary"
                :loading="launchBusy"
                :disabled="!detail.exePath"
                @click="launchCurrent"
              >
                启动游戏
              </n-button>
              <n-button
                size="small"
                :loading="directoryBusy"
                @click="openCurrentDirectory"
              >
                打开游戏目录
              </n-button>
              <n-popconfirm
                v-if="!library.isManagedGame(detail)"
                @positive-click="removeCurrentGame"
              >
                <template #trigger>
                  <n-button
                    size="small"
                    quaternary
                    type="error"
                    :loading="removeBusy"
                  >
                    从库中移除
                  </n-button>
                </template>
                仅从管理器移除，不会删除磁盘上的游戏文件。确认？
              </n-popconfirm>
            </div>
          </section>

          <section class="detail-section">
            <header class="vndb-header">
              <h3 class="detail-heading">本地收藏信息</h3>
              <div class="button-row vndb-actions">
                <n-button
                  size="small"
                  :loading="collectionBusy === 'none'"
                  :disabled="Boolean(collectionBusy)"
                  @click="saveCollection('none')"
                >
                  仅保存本地
                </n-button>
                <n-button
                  v-if="link"
                  size="small"
                  type="primary"
                  :loading="collectionBusy === 'changed'"
                  :disabled="Boolean(collectionBusy)"
                  @click="saveCollection('changed')"
                >
                  保存并同步 VNDB
                </n-button>
              </div>
            </header>
            <div class="collection-form">
              <label class="collection-field">
                <span>状态</span>
                <n-select
                  :value="collectionStatus"
                  size="small"
                  :options="statusOptions"
                  @update:value="onCollectionStatus"
                />
              </label>
              <label class="collection-field">
                <span>个人评分（1.0–10.0）</span>
                <n-input-number
                  v-model:value="collectionVote"
                  size="small"
                  clearable
                  :show-button="false"
                  :min="1"
                  :max="10"
                  :step="0.1"
                  :precision="1"
                  placeholder="未评分"
                />
              </label>
              <label class="collection-field">
                <span>开始日期</span>
                <n-date-picker
                  :formatted-value="collectionStartDate"
                  type="date"
                  value-format="yyyy-MM-dd"
                  size="small"
                  clearable
                  @update:formatted-value="onStartDate"
                />
              </label>
              <label class="collection-field">
                <span>完成日期</span>
                <n-date-picker
                  :formatted-value="collectionFinishDate"
                  type="date"
                  value-format="yyyy-MM-dd"
                  size="small"
                  clearable
                  @update:formatted-value="onFinishDate"
                />
              </label>
              <label class="collection-field collection-field-wide">
                <span>备注</span>
                <n-input
                  v-model:value="collectionNotes"
                  type="textarea"
                  size="small"
                  :autosize="{ minRows: 2, maxRows: 5 }"
                  placeholder="本地备注，可同步到 VNDB"
                />
              </label>
            </div>
          </section>

          <section class="detail-section">
            <header class="vndb-header">
              <h3 class="detail-heading">本地标签</h3>
              <n-button size="small" @click="openGameLabelEditor">编辑标签</n-button>
            </header>
            <div v-if="detail.labels.length" class="character-tag-list">
              <n-tag
                v-for="label in detail.labels"
                :key="label.id"
                size="small"
                :bordered="false"
                :style="label.color ? { backgroundColor: `${label.color}22`, color: label.color } : undefined"
              >
                {{ label.name }}
              </n-tag>
            </div>
            <p v-else class="hint">暂无标签。</p>
          </section>

          <section v-if="!link" class="detail-section">
            <h3 class="detail-heading">VNDB 条目</h3>
            <div class="search-row">
              <n-input
                v-model:value="searchQuery"
                size="small"
                clearable
                placeholder="输入游戏名搜索 VNDB"
                @keyup.enter="searchVndb"
              />
              <n-button
                size="small"
                type="primary"
                :loading="searching"
                @click="searchVndb"
              >
                搜索 VNDB
              </n-button>
            </div>
            <n-alert v-if="searchError" type="error" :show-icon="false">
              {{ searchError }}
            </n-alert>
            <div v-if="searchResults.length" class="vndb-results">
              <div
                v-for="result in searchResults"
                :key="result.id"
                class="vndb-result"
              >
                <img
                  v-if="result.image?.url"
                  :src="result.image.url"
                  class="vndb-result-cover"
                  alt=""
                />
                <div class="vndb-result-main">
                  <div class="vndb-result-title">{{ result.title }}</div>
                  <div v-if="result.alttitle" class="vndb-result-alt">
                    {{ result.alttitle }}
                  </div>
                  <div class="vndb-result-meta">
                    <span>{{ result.id }}</span>
                    <span>{{ formatVndbDate(result.released) }}</span>
                    <span>评分 {{ formatVndbScore(result.rating) }}</span>
                    <span>{{ result.votecount }} 人评分</span>
                  </div>
                </div>
                <n-button
                  size="small"
                  type="primary"
                  :loading="linkBusyId === result.id"
                  :disabled="Boolean(linkBusyId)"
                  @click="bindVn(result.id)"
                >
                  绑定
                </n-button>
              </div>
            </div>
          </section>

          <section v-else class="detail-section">
            <header class="vndb-header">
              <h3 class="detail-heading">VNDB 信息 · {{ link.externalId }}</h3>
              <div class="button-row vndb-actions">
                <n-popconfirm @positive-click="saveCollection('all')">
                  <template #trigger>
                    <n-button
                      size="small"
                      quaternary
                      type="warning"
                      :loading="collectionBusy === 'all'"
                      :disabled="Boolean(collectionBusy)"
                    >
                      以本地覆盖 VNDB
                    </n-button>
                  </template>
                  使用当前本地已填写的状态、评分、日期和备注覆盖 VNDB 收藏记录，未知字段会先从账户补齐。只影响当前条目，确认？
                </n-popconfirm>
                <n-button
                  size="small"
                  :loading="vndbLoading"
                  @click="refreshVndb"
                >
                  刷新 VNDB 数据
                </n-button>
                <n-button
                  size="small"
                  tertiary
                  @click="openLink(vndbLinkUrl)"
                >
                  在浏览器打开
                </n-button>
                <n-popconfirm @positive-click="unbindVn">
                  <template #trigger>
                    <n-button
                      size="small"
                      quaternary
                      type="error"
                      :loading="unlinkBusy"
                    >
                      解除绑定
                    </n-button>
                  </template>
                  只解除本地关联，不会修改 VNDB 账户数据。确认？
                </n-popconfirm>
              </div>
            </header>

            <n-spin :show="vndbLoading">
              <n-alert
                v-if="vnError"
                type="error"
                :show-icon="false"
                style="margin-bottom: 10px"
              >
                {{ vnError }}
              </n-alert>
              <n-alert
                v-else-if="vnWarning"
                type="warning"
                :show-icon="false"
                style="margin-bottom: 10px"
              >
                {{ vnWarning }}
              </n-alert>

              <template v-if="vn">
                <div class="vndb-hero">
                  <img
                    v-if="vn.image?.url"
                    :src="vn.image.url"
                    class="vndb-cover"
                    alt=""
                  />
                  <div class="vndb-hero-main">
                    <h2 class="vndb-title">{{ vnDisplayTitle }}</h2>
                    <p v-if="vn.alttitle" class="vndb-alt">{{ vn.alttitle }}</p>
                    <div class="vndb-stat-row">
                      <n-tag size="small" :bordered="false" type="primary">
                        评分 {{ formatVndbScore(vn.rating) }}
                      </n-tag>
                      <n-tag v-if="vn.average != null" size="small" :bordered="false">
                        平均 {{ formatVndbScore(vn.average) }}
                      </n-tag>
                      <n-tag size="small" :bordered="false">
                        {{ vn.votecount }} 人评分
                      </n-tag>
                      <n-tag size="small" :bordered="false">
                        {{ formatVndbDevStatus(vn.devstatus) }}
                      </n-tag>
                    </div>
                    <dl class="detail-facts vndb-facts">
                      <div>
                        <dt>发售日期</dt>
                        <dd>{{ formatVndbDate(vn.released) }}</dd>
                      </div>
                      <div>
                        <dt>游戏时长</dt>
                        <dd>{{ formatVndbLength(vn.length_minutes) }}</dd>
                      </div>
                      <div>
                        <dt>平台</dt>
                        <dd>{{ platformText }}</dd>
                      </div>
                      <div>
                        <dt>开发商</dt>
                        <dd>{{ developerText }}</dd>
                      </div>
                      <div v-if="vn.languages.length">
                        <dt>语言</dt>
                        <dd>
                          {{ vn.languages.map(formatVndbLanguage).join(" / ") }}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>

                <div v-if="vnTitles.length" class="vndb-block">
                  <h4>标题</h4>
                  <ul class="vndb-list">
                    <li
                      v-for="title in vnTitles"
                      :key="`${title.lang}:${title.title}`"
                    >
                      <span class="vndb-lang">{{ formatVndbLanguage(title.lang) }}</span>
                      <span class="vndb-title-item">{{ title.title }}</span>
                      <n-tag v-if="title.main" size="tiny" :bordered="false" type="primary">
                        主标题
                      </n-tag>
                      <n-tag v-if="title.official === false" size="tiny" :bordered="false">
                        非官方
                      </n-tag>
                    </li>
                  </ul>
                </div>

                <div v-if="vn.extlinks.length" class="vndb-block">
                  <h4>相关链接</h4>
                  <div class="vndb-link-list">
                    <n-button
                      v-for="externalLink in vn.extlinks"
                      :key="externalLink.url"
                      size="tiny"
                      quaternary
                      @click="openLink(externalLink.url)"
                    >
                      {{ externalLink.label || externalLink.name || externalLink.url }}
                    </n-button>
                  </div>
                </div>

                <p class="sync-meta">
                  数据获取时间：{{ formatCacheTime(vnFetchedAt) }}
                  <template v-if="vnFromCache">（来自本地缓存）</template>
                </p>
              </template>
            </n-spin>
          </section>

          <section v-if="link" class="detail-section">
              <header class="vndb-header">
                <h3 class="detail-heading">登场角色</h3>
              <span v-if="spoilersHidden" class="sync-meta">
                剧透内容已隐藏
              </span>
            </header>
            <n-alert v-if="charactersError" type="warning" :show-icon="false">
              {{ charactersError }}
            </n-alert>
            <n-alert
              v-else-if="charactersWarning"
              type="warning"
              :show-icon="false"
              style="margin-bottom: 10px"
            >
              {{ charactersWarning }}
            </n-alert>
            <n-spin :show="charactersLoading">
              <div v-if="visibleCharacters.length" class="character-grid">
                <button
                  v-for="character in visibleCharacters"
                  :key="character.characterId"
                  type="button"
                  class="character-card"
                  @click="openCharacter(character)"
                >
                  <img
                    v-if="character.imageUrl"
                    :src="character.imageUrl"
                    class="character-card-image"
                    alt=""
                  />
                  <span
                    v-else
                    class="character-card-image character-card-placeholder"
                  >
                    暂无图片
                  </span>
                  <span class="character-card-main">
                    <span class="character-card-name">{{ characterName(character) }}</span>
                    <span
                      v-if="characterSecondaryName(character)"
                      class="character-card-original"
                    >
                      {{ characterSecondaryName(character) }}
                    </span>
                    <span class="character-card-tags">
                      <n-tag size="tiny" :bordered="false" type="primary">
                        {{ CHARACTER_ROLE_LABELS[character.role] }}
                      </n-tag>
                      <n-tag
                        v-if="character.spoiler > 0"
                        size="tiny"
                        :bordered="false"
                        type="warning"
                      >
                        剧透 {{ character.spoiler }}
                      </n-tag>
                    </span>
                    <span
                      v-if="character.voiceActors.length"
                      class="character-card-va"
                    >
                      CV {{ character.voiceActors.map((va) => va.name).join(" / ") }}
                    </span>
                  </span>
                </button>
              </div>
              <p v-else-if="!charactersLoading" class="hint">
                {{
                  characters.length
                    ? "已隐藏剧透角色。"
                    : "该条目没有登记主人公或主要角色。"
                }}
              </p>
            </n-spin>
            <p v-if="charactersFetchedAt" class="sync-meta">
              角色数据获取时间：{{ formatCacheTime(charactersFetchedAt) }}
              <template v-if="charactersFromCache">（来自本地缓存）</template>
            </p>
          </section>

          <section v-if="link" class="detail-section">
            <h3 class="detail-heading">我的 VNDB 收藏</h3>
            <n-alert v-if="userEntryError" type="warning" :show-icon="false">
              {{ userEntryError }}
            </n-alert>
            <template v-else>
              <n-alert
                v-if="userEntryWarning"
                type="warning"
                :show-icon="false"
                style="margin-bottom: 10px"
              >
                {{ userEntryWarning }}
              </n-alert>
              <template v-if="userEntry">
                <dl class="detail-facts">
                  <div>
                    <dt>我的评分</dt>
                    <dd>
                      {{ userEntry.vote == null ? "未评分" : `${formatPersonalRating(userEntry.vote)} / 10` }}
                    </dd>
                  </div>
                  <div>
                    <dt>开始日期</dt>
                    <dd>{{ formatVndbDate(userEntry.started) }}</dd>
                  </div>
                  <div>
                    <dt>完成日期</dt>
                    <dd>{{ formatVndbDate(userEntry.finished) }}</dd>
                  </div>
                  <div>
                    <dt>备注</dt>
                    <dd>{{ userEntry.notes || "无" }}</dd>
                  </div>
                </dl>
              </template>
              <p v-else-if="!vndbLoading" class="hint">
                你的 VNDB 游戏列表中没有这个条目。
              </p>
            </template>
            <p v-if="userEntryFetchedAt" class="sync-meta">
              收藏记录获取时间：{{ formatCacheTime(userEntryFetchedAt) }}
              <template v-if="userEntryFromCache">（来自本地缓存）</template>
            </p>
          </section>

          <CharacterDetailModal
            v-model:show="characterModalVisible"
            :character-id="selectedCharacter?.characterId ?? null"
            :context="selectedCharacter"
            :context-game-status="detail?.status ?? null"
          />

          <n-modal
            v-model:show="gameLabelModalVisible"
            preset="card"
            title="编辑游戏标签"
            style="width: 520px"
          >
            <n-checkbox-group v-model:value="gameLabelSelection">
              <div v-if="allLabels.length" class="label-edit-list">
                <div v-for="label in allLabels" :key="label.id" class="label-edit-row">
                  <n-checkbox :value="label.id">
                    <span
                      class="color-dot"
                      :style="{ backgroundColor: label.color ?? '#94a3b8' }"
                    />
                    {{ label.name }}
                    <span class="hint">
                      · {{ labelGroupName(label.groupId) }}
                    </span>
                  </n-checkbox>
                </div>
              </div>
              <p v-else class="hint">暂无标签。</p>
            </n-checkbox-group>
            <div class="button-row" style="margin-top: 16px">
              <n-button size="small" @click="gameLabelModalVisible = false">取消</n-button>
              <n-button
                size="small"
                type="primary"
                :loading="gameLabelBusy"
                @click="saveGameLabels"
              >
                保存标签
              </n-button>
            </div>
          </n-modal>

          <n-modal
            v-model:show="exeVisible"
            preset="card"
            :title="detail ? `选择启动文件 · ${gameTitle}` : '选择启动文件'"
            style="width: 680px"
          >
            <p class="hint">游戏目录：{{ detail?.directoryPath }}</p>
            <n-spin :show="exeLoading">
              <div v-if="exeCandidates.length" class="exe-candidate-list">
                <n-radio-group v-model:value="selectedExe">
                  <div
                    v-for="candidate in exeCandidates"
                    :key="candidate.path"
                    class="exe-candidate"
                  >
                    <n-radio :value="candidate.path">
                      <span class="exe-candidate-name">{{ candidate.fileName }}</span>
                      <span v-if="candidate.auxiliary" class="exe-tag">
                        可能是辅助程序
                      </span>
                      <span class="exe-size">{{ formatBytes(candidate.sizeBytes) }}</span>
                    </n-radio>
                  </div>
                </n-radio-group>
              </div>
              <p v-else-if="!exeLoading" class="hint">
                游戏根目录中没有找到 .exe 文件。请确认游戏文件已经完整解压。
              </p>
            </n-spin>
            <template #footer>
              <div class="button-row modal-footer">
                <n-button @click="exeVisible = false">取消</n-button>
                <n-button
                  type="primary"
                  :loading="exeBusy"
                  :disabled="!selectedExe"
                  @click="saveExecutable"
                >
                  确定
                </n-button>
              </div>
            </template>
          </n-modal>

          <n-modal
            v-model:show="renameVisible"
            preset="card"
            title="修改显示名称"
            style="width: 480px"
          >
            <n-input
              v-model:value="renameValue"
              placeholder="输入显示名称"
              @keyup.enter="saveRename"
            />
            <div class="button-row" style="margin-top: 16px">
              <n-button size="small" @click="renameVisible = false">取消</n-button>
              <n-button
                size="small"
                type="primary"
                :loading="renameBusy"
                @click="saveRename"
              >
                保存
              </n-button>
            </div>
          </n-modal>
        </template>
      </n-spin>
    </n-drawer-content>
  </n-drawer>
</template>
