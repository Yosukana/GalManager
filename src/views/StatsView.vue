<script setup lang="ts">
import { NAlert, NCard, NSelect, NSpin } from "naive-ui";
import { computed, onMounted, ref } from "vue";
import { errorMessage } from "../errors";
import { useLibraryStore } from "../stores/library";
import { usePreferencesStore } from "../stores/preferences";
import type { Game } from "../types/domain";
import { resolveGameTitle } from "../utils/names";
import {
  buildCalendarDays,
  buildRatingDifferences,
  buildRatingHistogram,
  summarizeRatingDifferences,
} from "../utils/stats";

interface CalendarCell {
  date: string;
  day: number;
  starts: Game[];
  finishes: Game[];
}

interface CalendarWeek {
  cells: Array<CalendarCell | null>;
}

interface CalendarMonthLabel {
  label: string;
  column: number;
}

interface CalendarData {
  year: number;
  weeks: CalendarWeek[];
  monthLabels: CalendarMonthLabel[];
  totalStarts: number;
  totalFinishes: number;
  weekdayLabels: Array<{ label: string; row: number }>;
}

const library = useLibraryStore();
const preferences = usePreferencesStore();

const games = ref<Game[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const selectedYear = ref<number | null>(null);

function gameName(game: Game): string {
  return resolveGameTitle(game, preferences.nameLanguage);
}

const yearOptions = computed(() => {
  const years = new Set<number>();
  const currentYear = new Date().getFullYear();
  years.add(currentYear);
  for (const game of games.value) {
    for (const value of [game.startDate, game.finishDate]) {
      if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        years.add(Number(value.slice(0, 4)));
      }
    }
  }
  return [...years]
    .sort((a, b) => b - a)
    .map((year) => ({ label: `${year} 年`, value: year }));
});

const ratedCount = computed(
  () => games.value.filter((game) => game.vote != null).length,
);
const ratingHistogram = computed(() => buildRatingHistogram(games.value));
const maxHistogramCount = computed(() =>
  Math.max(0, ...ratingHistogram.value.map((bucket) => bucket.count)),
);
const averagePersonalRating = computed(() => {
  const rated = games.value.filter(
    (game): game is Game & { vote: number } => game.vote != null,
  );
  if (!rated.length) return null;
  return (
    rated.reduce((sum, game) => sum + game.vote, 0) /
    rated.length /
    10
  );
});

const differenceRows = computed(() =>
  buildRatingDifferences(games.value).sort(
    (a, b) =>
      b.diff - a.diff ||
      gameName(a.game).localeCompare(gameName(b.game), "zh-Hans"),
  ),
);
const differenceStats = computed(() =>
  summarizeRatingDifferences(differenceRows.value),
);
const maxDifference = computed(() =>
  Math.max(1, ...differenceRows.value.map((row) => Math.abs(row.diff))),
);

function buildCalendar(year: number): CalendarData {
  const days = buildCalendarDays(games.value, year);
  const firstDay = new Date(year, 0, 1);
  const lastDay = new Date(year, 11, 31);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const dayCount =
    Math.round((lastDay.getTime() - firstDay.getTime()) / 86_400_000) + 1;
  const cells: Array<CalendarCell | null> = [];
  for (let index = 0; index < startOffset; index += 1) cells.push(null);
  let totalStarts = 0;
  let totalFinishes = 0;
  for (let day = 1; day <= dayCount; day += 1) {
    const date = new Date(year, 0, day);
    const iso = `${year}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
      date.getDate(),
    ).padStart(2, "0")}`;
    const entry = days.get(iso);
    const starts = entry?.starts ?? [];
    const finishes = entry?.finishes ?? [];
    totalStarts += starts.length;
    totalFinishes += finishes.length;
    cells.push({ date: iso, day, starts, finishes });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: CalendarWeek[] = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push({ cells: cells.slice(index, index + 7) });
  }
  const monthLabels: CalendarMonthLabel[] = [];
  let previousColumn = 0;
  for (let month = 0; month < 12; month += 1) {
    const first = new Date(year, month, 1);
    const position =
      startOffset +
      Math.round((first.getTime() - firstDay.getTime()) / 86_400_000);
    const column = Math.floor(position / 7) + 1;
    if (column > previousColumn) {
      monthLabels.push({ label: `${month + 1}月`, column });
      previousColumn = column;
    }
  }
  return {
    year,
    weeks,
    monthLabels,
    totalStarts,
    totalFinishes,
    weekdayLabels: [
      { label: "一", row: 1 },
      { label: "三", row: 3 },
      { label: "五", row: 5 },
      { label: "日", row: 7 },
    ],
  };
}

const activeYear = computed(() => selectedYear.value ?? new Date().getFullYear());
const calendar = computed(() => buildCalendar(activeYear.value));

function cellHasStarts(cell: CalendarCell): boolean {
  return cell.starts.length > 0;
}

function cellHasFinishes(cell: CalendarCell): boolean {
  return cell.finishes.length > 0;
}

function cellClass(cell: CalendarCell | null): string {
  if (!cell) return "calendar-cell calendar-cell-empty";
  const hasStarts = cellHasStarts(cell);
  const hasFinishes = cellHasFinishes(cell);
  if (hasStarts && hasFinishes) {
    return "calendar-cell calendar-cell-both";
  }
  if (hasStarts) return "calendar-cell calendar-cell-start";
  if (hasFinishes) return "calendar-cell calendar-cell-finish";
  return "calendar-cell calendar-cell-empty";
}

function cellTooltip(cell: CalendarCell): string {
  const lines: string[] = [];
  if (cell.starts.length) {
    lines.push(
      `${cell.date} 开始了：${cell.starts.map((game) => gameName(game)).join("，")}`,
    );
  }
  if (cell.finishes.length) {
    lines.push(
      `${cell.starts.length ? "" : `${cell.date} `}完成了：${cell.finishes
        .map((game) => gameName(game))
        .join("，")}`,
    );
  }
  return lines.join("\n");
}

function histogramHeight(count: number): string {
  if (count <= 0 || maxHistogramCount.value <= 0) return "0%";
  return `${Math.max(6, (count / maxHistogramCount.value) * 100)}%`;
}

function differenceWidth(diff: number): string {
  if (Math.abs(diff) < 0.0001) return "0%";
  return `${Math.max(0.8, (Math.abs(diff) / maxDifference.value) * 50)}%`;
}

function differenceLeft(diff: number): string {
  if (diff >= 0) return "50%";
  const width = (Math.abs(diff) / maxDifference.value) * 50;
  return `${50 - Math.max(0.8, width)}%`;
}

function formatSigned(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}`;
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    await library.initialize();
    games.value = await library.listAllGames();
    if (
      selectedYear.value === null ||
      !yearOptions.value.some((option) => option.value === selectedYear.value)
    ) {
      const yearsWithRecords = games.value
        .flatMap((game) => [game.startDate, game.finishDate])
        .filter(
          (value): value is string =>
            Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value)),
        )
        .map((value) => Number(value.slice(0, 4)));
      selectedYear.value = yearsWithRecords.length
        ? Math.max(...yearsWithRecords)
        : yearOptions.value[0]?.value ?? new Date().getFullYear();
    }
  } catch (cause) {
    error.value = errorMessage(cause);
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void load();
});
</script>

<template>
  <div class="page-stack stats-page">
    <header class="page-heading">
      <h2>统计</h2>
      <p>根据本地游戏库中的个人评分、游玩日期与 VNDB 平均分生成。</p>
    </header>

    <n-spin :show="loading">
      <n-alert v-if="error" type="error" :title="error" class="stats-alert" />
      <div v-else class="stats-grid">
        <n-card title="个人评分分布" class="panel-card stats-card stats-wide">
          <template #header-extra>
            <span v-if="ratedCount" class="sync-meta">
              {{ ratedCount }} 部有评分 · 平均 {{ averagePersonalRating?.toFixed(1) }}
            </span>
          </template>
          <div v-if="ratedCount" class="rating-histogram">
            <div class="histogram-bars">
              <div
                v-for="bucket in ratingHistogram"
                :key="bucket.score"
                class="histogram-column"
                :title="`${bucket.score} 分：${bucket.count} 部游戏`"
              >
                <span class="histogram-count">{{ bucket.count }}</span>
                <div class="histogram-track">
                  <div
                    class="histogram-bar"
                    :style="{ height: histogramHeight(bucket.count) }"
                  />
                </div>
                <span class="histogram-label">{{ bucket.score }} 分</span>
              </div>
            </div>
            <div class="histogram-caption">
              按个人评分四舍五入到整数分统计（例如 8.2 记为 8 分，8.8 记为 9 分）。
            </div>
          </div>
          <p v-else class="hint">还没有游戏填写个人评分。</p>
        </n-card>

        <n-card title="开始与完成时间日历" class="panel-card stats-card stats-wide">
          <template #header-extra>
            <div class="calendar-toolbar">
              <div class="calendar-legend">
                <span class="calendar-legend-item">
                  <i class="legend-swatch legend-start" />开始
                </span>
                <span class="calendar-legend-item">
                  <i class="legend-swatch legend-finish" />完成
                </span>
                <span class="calendar-legend-item">
                  <i class="legend-swatch legend-both" />开始与完成
                </span>
              </div>
              <n-select
                v-model:value="selectedYear"
                :options="yearOptions"
                size="small"
                style="width: 116px"
              />
            </div>
          </template>
          <div class="calendar-caption">
            <strong>{{ activeYear }} 年</strong>
            <span>
              开始 {{ calendar.totalStarts }} 条 · 完成 {{ calendar.totalFinishes }} 条
            </span>
          </div>
          <div class="calendar-layout">
            <div class="calendar-weekdays" aria-hidden="true">
              <span
                v-for="weekday in calendar.weekdayLabels"
                :key="weekday.label"
                :style="{ gridRow: weekday.row }"
              >
                {{ weekday.label }}
              </span>
            </div>
            <div class="calendar-main">
              <div
                class="calendar-months"
                :style="{ '--calendar-columns': calendar.weeks.length }"
              >
                <span
                  v-for="month in calendar.monthLabels"
                  :key="month.label"
                  :style="{ gridColumn: month.column }"
                >
                  {{ month.label }}
                </span>
              </div>
              <div class="calendar-grid">
                <template
                  v-for="(week, weekIndex) in calendar.weeks"
                  :key="`week-${weekIndex}`"
                >
                  <template
                    v-for="(cell, dayIndex) in week.cells"
                    :key="`day-${weekIndex}-${dayIndex}`"
                  >
                    <span
                      v-if="cell"
                      :class="cellClass(cell)"
                      :title="cellTooltip(cell)"
                    />
                    <span v-else class="calendar-cell calendar-cell-empty" />
                  </template>
                </template>
              </div>
            </div>
          </div>
          <p
            v-if="!calendar.totalStarts && !calendar.totalFinishes"
            class="hint"
          >
            当前年份还没有开始或完成日期记录。
          </p>
          <p v-else class="hint">
            将鼠标移到有记录的日期上可查看对应游戏。
          </p>
        </n-card>

        <n-card
          title="个人评分与 VNDB 平均分的差异"
          class="panel-card stats-card stats-wide"
        >
          <template #header-extra>
            <span v-if="differenceStats.count" class="sync-meta">
              {{ differenceStats.count }} 部可比游戏
            </span>
          </template>
          <template v-if="differenceStats.count">
            <div class="diff-summary">
              <div class="diff-stat">
                <span class="diff-stat-label">平均偏差</span>
                <strong>
                  {{ differenceStats.mean >= 0 ? "+" : "" }}{{ differenceStats.mean.toFixed(2) }}
                </strong>
              </div>
              <div class="diff-stat">
                <span class="diff-stat-label">平均绝对差</span>
                <strong>{{ differenceStats.mae.toFixed(2) }}</strong>
              </div>
              <div class="diff-stat">
                <span class="diff-stat-label">高于 / 低于 VNDB</span>
                <strong>{{ differenceStats.above }} / {{ differenceStats.below }}</strong>
              </div>
            </div>
            <p class="hint">
              差异 = 个人评分 − VNDB 平均分（均为十分制）。正值表示个人评分更高，负值表示更低。
            </p>
            <div class="diff-bars">
              <div
                v-for="row in differenceRows"
                :key="row.game.id"
                class="diff-row"
                :title="`${gameName(row.game)}：个人 ${row.personal.toFixed(1)}，VNDB ${row.vndb.toFixed(1)}，差异 ${formatSigned(row.diff)}`"
              >
                <span class="stat-row-name">
                  {{ gameName(row.game) }}
                  <small class="diff-row-detail">
                    个人 {{ row.personal.toFixed(1) }} · VNDB {{ row.vndb.toFixed(1) }}
                  </small>
                </span>
                <div class="diff-track">
                  <span class="diff-zero" />
                  <span
                    class="diff-bar"
                    :class="row.diff >= 0 ? 'diff-bar-positive' : 'diff-bar-negative'"
                    :style="{
                      left: differenceLeft(row.diff),
                      width: differenceWidth(row.diff),
                    }"
                  />
                </div>
                <span class="stat-row-value">{{ formatSigned(row.diff) }}</span>
              </div>
            </div>
          </template>
          <p v-else class="hint">
            需要同时拥有个人评分和 VNDB 平均分的游戏才能比较。
          </p>
        </n-card>
      </div>
    </n-spin>
  </div>
</template>
