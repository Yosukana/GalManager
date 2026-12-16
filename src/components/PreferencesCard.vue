<script setup lang="ts">
import {
  NCard,
  NCheckbox,
  NCheckboxGroup,
  NRadioButton,
  NRadioGroup,
  NSelect,
  NSwitch,
  useMessage,
} from "naive-ui";
import { errorMessage } from "../errors";
import { useLibraryStore } from "../stores/library";
import {
  PAGE_SIZE_OPTIONS,
  THEME_OPTIONS,
  usePreferencesStore,
  type ThemePreference,
} from "../stores/preferences";
import {
  GAME_LIST_COLUMNS,
  GAME_SORT_DEFAULT_DIRECTION,
  type GameListColumn,
  type GameSortField,
  type NameLanguage,
  type SortDirection,
} from "../types/domain";

const preferences = usePreferencesStore();
const library = useLibraryStore();
const message = useMessage();

const pageSizeOptions = PAGE_SIZE_OPTIONS.map((size) => ({
  label: `${size} 条`,
  value: size,
}));

const themeLabels: Record<ThemePreference, string> = {
  system: "跟随系统",
  light: "浅色",
  dark: "深色",
};

const nameLanguageOptions: Array<{ label: string; value: NameLanguage }> = [
  { label: "原始语言", value: "original" },
  { label: "简体中文", value: "zh-Hans" },
  { label: "English", value: "en" },
];

const columnLabels: Record<GameListColumn, string> = {
  status: "游玩状态",
  vote: "个人评分",
  startDate: "开始时间",
  finishDate: "完成时间",
  vndbAverage: "VNDB 平均分",
  notes: "备注",
};

const columnOptions = GAME_LIST_COLUMNS.map((column) => ({
  label: columnLabels[column],
  value: column,
}));

const sortFieldOptions: Array<{ label: string; value: GameSortField }> = [
  { label: "名称", value: "title" },
  { label: "游玩状态", value: "status" },
  { label: "个人评分", value: "vote" },
  { label: "开始日期", value: "startDate" },
  { label: "完成日期", value: "finishDate" },
  { label: "VNDB 平均分", value: "vndbAverage" },
];

const sortDirectionOptions: Array<{ label: string; value: SortDirection }> = [
  { label: "降序", value: "desc" },
  { label: "升序", value: "asc" },
];

async function changePageSize(value: string | number | null): Promise<void> {
  if (typeof value !== "number" || value === preferences.pageSize) return;
  try {
    await library.setPageSize(value);
    message.success("每页条数已更新");
  } catch (cause) {
    message.error(`保存失败：${errorMessage(cause)}`);
  }
}

async function changeViewMode(value: string | number | null): Promise<void> {
  if (value !== "list" && value !== "grid") return;
  try {
    await library.setGamesViewMode(value);
  } catch (cause) {
    message.error(`保存失败：${errorMessage(cause)}`);
  }
}

async function changeTheme(value: string | number | null): Promise<void> {
  if (value !== "system" && value !== "light" && value !== "dark") return;
  try {
    await preferences.setTheme(value);
  } catch (cause) {
    message.error(`保存失败：${errorMessage(cause)}`);
  }
}

async function changeNameLanguage(value: string | number | null): Promise<void> {
  if (value !== "original" && value !== "zh-Hans" && value !== "en") return;
  try {
    await preferences.setNameLanguage(value);
    await library.refreshGames();
    message.success("显示语言已更新");
  } catch (cause) {
    message.error(`保存失败：${errorMessage(cause)}`);
  }
}

async function changeHideSpoilers(value: boolean): Promise<void> {
  try {
    await preferences.setHideSpoilers(value);
    message.success(value ? "已隐藏剧透内容" : "已显示全部内容");
  } catch (cause) {
    message.error(`保存失败：${errorMessage(cause)}`);
  }
}

async function changeShowSpoilersForFinished(value: boolean): Promise<void> {
  try {
    await preferences.setShowSpoilersForFinished(value);
    message.success(
      value ? "已允许对所有“玩过”游戏显示剧透" : "已关闭玩过游戏剧透例外",
    );
  } catch (cause) {
    message.error(`保存失败：${errorMessage(cause)}`);
  }
}

async function changeListColumns(values: Array<string | number>): Promise<void> {
  const next = GAME_LIST_COLUMNS.filter((column) =>
    values.includes(column),
  );
  try {
    await preferences.setListColumns(next);
  } catch (cause) {
    message.error(`保存失败：${errorMessage(cause)}`);
  }
}

async function changeDefaultSortField(value: GameSortField | number | string | null): Promise<void> {
  if (
    value !== "title" &&
    value !== "status" &&
    value !== "vote" &&
    value !== "startDate" &&
    value !== "finishDate" &&
    value !== "vndbAverage"
  ) {
    return;
  }
  try {
    await preferences.setDefaultSort(
      value,
      GAME_SORT_DEFAULT_DIRECTION[value],
    );
    await library.applyDefaultSort();
    message.success("默认排序已更新");
  } catch (cause) {
    message.error(`保存失败：${errorMessage(cause)}`);
  }
}

async function changeDefaultSortDirection(value: string | number | null): Promise<void> {
  if (value !== "asc" && value !== "desc") return;
  try {
    await preferences.setDefaultSort(preferences.defaultSortBy, value);
    await library.applyDefaultSort();
    message.success("默认排序已更新");
  } catch (cause) {
    message.error(`保存失败：${errorMessage(cause)}`);
  }
}
</script>

<template>
  <n-card title="偏好设置" class="panel-card preferences-card">
    <div class="preference-list">
      <div class="preference-row">
        <div class="preference-copy">
          <span class="preference-label">外观</span>
          <span class="preference-description">跟随系统、浅色或深色界面</span>
        </div>
        <n-radio-group
          :value="preferences.theme"
          :disabled="preferences.loading"
          size="small"
          @update:value="changeTheme"
        >
          <n-radio-button
            v-for="option in THEME_OPTIONS"
            :key="option"
            :value="option"
          >
            {{ themeLabels[option] }}
          </n-radio-button>
        </n-radio-group>
      </div>

      <div class="preference-row">
        <div class="preference-copy">
          <span class="preference-label">每页显示条数</span>
          <span class="preference-description">游戏库分页时每页包含的游戏数量</span>
        </div>
        <n-select
          :value="preferences.pageSize"
          :options="pageSizeOptions"
          :disabled="preferences.loading"
          style="width: 132px"
          @update:value="changePageSize"
        />
      </div>

      <div class="preference-row">
        <div class="preference-copy">
          <span class="preference-label">游戏库默认视图</span>
          <span class="preference-description">列表视图或图标视图</span>
        </div>
        <n-radio-group
          :value="preferences.libraryViewMode"
          :disabled="preferences.loading"
          size="small"
          @update:value="changeViewMode"
        >
          <n-radio-button value="list">列表</n-radio-button>
          <n-radio-button value="grid">图标</n-radio-button>
        </n-radio-group>
      </div>

      <div class="preference-row">
        <div class="preference-copy">
          <span class="preference-label">游戏与角色名称语言</span>
          <span class="preference-description">
            从 VNDB 获取的名称优先按所选语言显示；没有对应语言时回退
          </span>
        </div>
        <n-radio-group
          :value="preferences.nameLanguage"
          :disabled="preferences.loading"
          size="small"
          @update:value="changeNameLanguage"
        >
          <n-radio-button
            v-for="option in nameLanguageOptions"
            :key="option.value"
            :value="option.value"
          >
            {{ option.label }}
          </n-radio-button>
        </n-radio-group>
      </div>

      <div class="preference-row">
        <div class="preference-copy">
          <span class="preference-label">隐藏剧透内容</span>
          <span class="preference-description">
            在游戏详情和角色详情中隐藏标记为剧透的角色与登场记录
          </span>
        </div>
        <n-switch
          :value="preferences.hideSpoilers"
          :disabled="preferences.loading"
          @update:value="changeHideSpoilers"
        />
      </div>

      <div
        class="preference-row"
        :class="{ 'preference-row-disabled': !preferences.hideSpoilers }"
      >
        <div class="preference-copy">
          <span class="preference-label">对所有“玩过”的游戏允许剧透</span>
          <span class="preference-description">
            开启后，状态为“玩过”的游戏不再隐藏剧透；其他状态仍按设置处理
          </span>
        </div>
        <n-switch
          :value="preferences.showSpoilersForFinished"
          :disabled="preferences.loading || !preferences.hideSpoilers"
          @update:value="changeShowSpoilersForFinished"
        />
      </div>

      <div class="preference-row">
        <div class="preference-copy">
          <span class="preference-label">列表视图显示的列</span>
          <span class="preference-description">
            “名称”与“操作”始终显示；其余列可在此勾选
          </span>
        </div>
        <n-checkbox-group
          :value="preferences.listColumns"
          :disabled="preferences.loading"
          @update:value="changeListColumns"
        >
          <div class="column-choice-list">
            <n-checkbox
              v-for="option in columnOptions"
              :key="option.value"
              :value="option.value"
            >
              {{ option.label }}
            </n-checkbox>
          </div>
        </n-checkbox-group>
      </div>

      <div class="preference-row">
        <div class="preference-copy">
          <span class="preference-label">游戏库默认排序</span>
          <span class="preference-description">
            切换为默认排序后，列表与图标视图都按此顺序排列
          </span>
        </div>
        <div class="sort-setting-controls">
          <n-select
            :value="preferences.defaultSortBy"
            :options="sortFieldOptions"
            :disabled="preferences.loading"
            style="width: 150px"
            @update:value="changeDefaultSortField"
          />
          <n-radio-group
            :value="preferences.defaultSortDir"
            :disabled="preferences.loading"
            size="small"
            @update:value="changeDefaultSortDirection"
          >
            <n-radio-button
              v-for="option in sortDirectionOptions"
              :key="option.value"
              :value="option.value"
            >
              {{ option.label }}
            </n-radio-button>
          </n-radio-group>
        </div>
      </div>
    </div>
    <p v-if="preferences.error" class="error-banner">
      读取设置失败：{{ preferences.error }}
    </p>
  </n-card>
</template>
