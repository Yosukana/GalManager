<script setup lang="ts">
import {
  NButton,
  NCheckbox,
  NCheckboxGroup,
  NInput,
  NModal,
  NSpin,
  NTag,
  useMessage,
} from "naive-ui";
import { computed, ref, watch } from "vue";
import { errorMessage } from "../errors";
import { useAppStore } from "../stores/app";
import { usePreferencesStore } from "../stores/preferences";
import {
  CHARACTER_ROLE_LABELS,
  type CharacterDetail,
  type GameCharacter,
} from "../types/character";
import type { GameStatus, Label, LabelGroup } from "../types/domain";
import { resolveCharacterName, resolveGameTitle } from "../utils/names";

const props = defineProps<{
  show: boolean;
  characterId: string | null;
  context?: GameCharacter | null;
  contextGameStatus?: GameStatus | null;
}>();

const emit = defineEmits<{
  (event: "update:show", value: boolean): void;
  (event: "changed"): void;
}>();

const app = useAppStore();
const preferences = usePreferencesStore();
const message = useMessage();

const showModel = computed({
  get: () => props.show,
  set: (value: boolean) => emit("update:show", value),
});

const detail = ref<CharacterDetail | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);
const allLabels = ref<Label[]>([]);
const allLabelGroups = ref<LabelGroup[]>([]);
const labelModalVisible = ref(false);
const labelSelection = ref<Array<string | number>>([]);
const labelBusy = ref(false);
const notesDraft = ref("");
const notesBusy = ref(false);

const notesDirty = computed(
  () => notesDraft.value !== (detail.value?.notes ?? ""),
);
const groupNames = computed(
  () => new Map(allLabelGroups.value.map((group) => [group.id, group.name])),
);
const title = computed(() => {
  const character = detail.value ?? props.context;
  return character
    ? resolveCharacterName(character, preferences.nameLanguage)
    : "角色详情";
});
const secondaryName = computed(() => {
  const character = detail.value ?? props.context;
  if (!character) return "";
  if (preferences.nameLanguage === "original") {
    return character.name !== character.originalName ? character.name : "";
  }
  return character.originalName && character.originalName !== title.value
    ? character.originalName
    : "";
});
const contextSpoilersVisible = computed(
  () =>
    !preferences.hideSpoilers ||
    (preferences.showSpoilersForFinished &&
      props.contextGameStatus === 3),
);
const roleText = computed(() =>
  props.context ? CHARACTER_ROLE_LABELS[props.context.role] : "",
);
const visibleAppearances = computed(() => {
  const appearances = detail.value?.appearances ?? [];
  if (!preferences.hideSpoilers) return appearances;
  return appearances.filter(
    (appearance) =>
      appearance.spoiler <= 0 ||
      (preferences.showSpoilersForFinished && appearance.status === 3),
  );
});

const CHARACTER_SEX_LABELS: Record<string, string> = {
  m: "男",
  f: "女",
  b: "两性",
  n: "无",
};
const CHARACTER_GENDER_LABELS: Record<string, string> = {
  m: "男性",
  f: "女性",
  o: "非二元",
  a: "双性",
  n: "无",
};

function services() {
  if (!app.services) throw new Error("应用尚未初始化");
  return app.services;
}

function groupName(groupId: number | null): string {
  if (groupId == null) return "未分组";
  return groupNames.value.get(groupId) ?? "未分组";
}

function pairText(
  first: string | null,
  second: string | null,
  labels: Record<string, string>,
): string | null {
  const apparent = first ? labels[first] ?? first : null;
  const real = second ? labels[second] ?? second : null;
  if (apparent && real && apparent !== real) return `表面 ${apparent} / 实际 ${real}`;
  return apparent ?? real;
}

function birthdayText(month: number | null, day: number | null): string | null {
  if (month == null) return null;
  if (day == null || day <= 0) return `${month} 月`;
  return `${month} 月 ${day} 日`;
}

function numberWithUnit(value: number | null, unit: string): string | null {
  return value == null ? null : `${value} ${unit}`;
}

const facts = computed(() => {
  const current = detail.value;
  if (!current) return [];
  const items: Array<{ label: string; value: string }> = [];
  const add = (label: string, value: string): void => {
    items.push({ label, value });
  };
  const sex = pairText(current.sexApparent, current.sexReal, CHARACTER_SEX_LABELS);
  if (sex) add("性别", sex);
  const gender = pairText(
    current.genderApparent,
    current.genderReal,
    CHARACTER_GENDER_LABELS,
  );
  if (gender) add("性别认同", gender);
  if (current.bloodType) add("血型", current.bloodType);
  const birthday = birthdayText(current.birthdayMonth, current.birthdayDay);
  if (birthday) add("生日", birthday);
  if (current.age != null) add("年龄", `${current.age} 岁`);
  const height = numberWithUnit(current.heightCm, "cm");
  if (height) add("身高", height);
  const weight = numberWithUnit(current.weightKg, "kg");
  if (weight) add("体重", weight);
  const measurements = [current.bustCm, current.waistCm, current.hipsCm].filter(
    (value): value is number => value != null,
  );
  if (measurements.length) {
    add(
      "三围",
      `${current.bustCm ?? "—"} / ${current.waistCm ?? "—"} / ${current.hipsCm ?? "—"}`,
    );
  }
  if (current.cupSize) add("罩杯", current.cupSize);
  return items;
});

async function reloadLabels(): Promise<void> {
  const [labels, groups] = await Promise.all([
    services().labels.list(),
    services().labelGroups.list(),
  ]);
  allLabels.value = labels;
  allLabelGroups.value = groups;
}

async function loadCharacter(id: string): Promise<void> {
  loading.value = true;
  error.value = null;
  detail.value = null;
  labelModalVisible.value = false;
  try {
    const loaded = await services().characters.getCharacter(id);
    if (!loaded) throw new Error("角色不存在");
    detail.value = loaded;
    notesDraft.value = loaded.notes ?? "";
    await reloadLabels();
  } catch (cause) {
    error.value = errorMessage(cause);
  } finally {
    loading.value = false;
  }
}

function openLabelEditor(): void {
  if (!detail.value) return;
  labelSelection.value = detail.value.labels.map((label) => label.id);
  void reloadLabels().catch((cause) =>
    message.error(`读取标签失败：${errorMessage(cause)}`),
  );
  labelModalVisible.value = true;
}

async function saveLabels(): Promise<void> {
  if (!detail.value || labelBusy.value) return;
  labelBusy.value = true;
  try {
    const labelIds = labelSelection.value.map((value) => Number(value));
    await services().characters.setCharacterLabels(detail.value.characterId, labelIds);
    const refreshed = await services().characters.getCharacter(
      detail.value.characterId,
    );
    if (refreshed) detail.value = refreshed;
    labelModalVisible.value = false;
    app.notifyLabelsChanged();
    emit("changed");
    message.success("角色标签已保存");
  } catch (cause) {
    message.error(`保存角色标签失败：${errorMessage(cause)}`);
  } finally {
    labelBusy.value = false;
  }
}

async function saveNotes(): Promise<void> {
  if (!detail.value || notesBusy.value) return;
  notesBusy.value = true;
  try {
    detail.value = await services().characters.setCharacterNotes(
      detail.value.characterId,
      notesDraft.value,
    );
    notesDraft.value = detail.value.notes ?? "";
    emit("changed");
    message.success("角色备注已保存（仅本地）");
  } catch (cause) {
    message.error(`保存角色备注失败：${errorMessage(cause)}`);
  } finally {
    notesBusy.value = false;
  }
}

watch(
  () => [props.show, props.characterId] as const,
  ([show, id]) => {
    if (show && id) void loadCharacter(id);
  },
  { immediate: true },
);
</script>

<template>
  <n-modal v-model:show="showModel" preset="card" :title="title" style="width: 760px">
    <n-spin :show="loading">
      <div v-if="error" class="error-banner">{{ error }}</div>
      <template v-else-if="detail">
        <div class="character-detail-hero">
          <img
            v-if="detail.imageUrl"
            :src="detail.imageUrl"
            class="character-detail-image"
            alt=""
          />
          <div v-else class="character-detail-image character-card-placeholder">
            暂无图片
          </div>
          <div class="character-detail-head">
            <h3 class="character-detail-name">{{ title }}</h3>
            <p v-if="secondaryName" class="character-detail-original">
              {{ secondaryName }}
            </p>
            <div v-if="context" class="character-card-tags">
              <n-tag size="small" :bordered="false" type="primary">
                {{ roleText }}
              </n-tag>
              <n-tag
                v-if="contextSpoilersVisible && context.spoiler > 0"
                size="small"
                :bordered="false"
                type="warning"
              >
                登场剧透 {{ context.spoiler }}
              </n-tag>
            </div>
            <div v-if="context?.voiceActors.length" class="character-detail-va">
              <span class="character-label">声优</span>
              <span>
                {{
                  context.voiceActors
                    .map((va) => (va.original ? `${va.name}（${va.original}）` : va.name))
                    .join(" / ")
                }}
              </span>
            </div>
          </div>
        </div>

        <div v-if="detail.aliases.length" class="character-block">
          <h4>别名</h4>
          <div class="character-tag-list">
            <n-tag
              v-for="alias in detail.aliases"
              :key="alias"
              size="small"
              :bordered="false"
            >
              {{ alias }}
            </n-tag>
          </div>
        </div>

        <div class="character-block">
          <header class="vndb-header">
            <h4>本地标签</h4>
            <n-button size="tiny" @click="openLabelEditor">编辑标签</n-button>
          </header>
          <div v-if="detail.labels.length" class="character-tag-list">
            <n-tag
              v-for="label in detail.labels"
              :key="label.id"
              size="small"
              :bordered="false"
              :style="
                label.color
                  ? { backgroundColor: `${label.color}22`, color: label.color }
                  : undefined
              "
            >
              {{ label.name }}
            </n-tag>
          </div>
          <p v-else class="hint">暂无标签。</p>
        </div>

        <div class="character-block">
          <header class="vndb-header">
            <h4>本地备注</h4>
            <n-button
              size="tiny"
              type="primary"
              :loading="notesBusy"
              :disabled="!notesDirty"
              @click="saveNotes"
            >
              保存备注
            </n-button>
          </header>
          <n-input
            v-model:value="notesDraft"
            type="textarea"
            size="small"
            :autosize="{ minRows: 3, maxRows: 8 }"
            placeholder="记录本地备注"
          />
        </div>

        <dl v-if="facts.length" class="detail-facts character-detail-facts">
          <div v-for="fact in facts" :key="fact.label">
            <dt>{{ fact.label }}</dt>
            <dd>{{ fact.value }}</dd>
          </div>
        </dl>

        <div v-if="visibleAppearances.length" class="character-block">
          <h4>登场记录</h4>
          <ul class="vndb-list">
            <li v-for="appearance in visibleAppearances" :key="appearance.gameId">
              <span>{{ resolveGameTitle(appearance, preferences.nameLanguage) }}</span>
              <n-tag size="tiny" :bordered="false" type="primary">
                {{ CHARACTER_ROLE_LABELS[appearance.role] }}
              </n-tag>
              <n-tag
                v-if="appearance.spoiler > 0"
                size="tiny"
                :bordered="false"
                type="warning"
              >
                剧透 {{ appearance.spoiler }}
              </n-tag>
            </li>
          </ul>
        </div>
      </template>
    </n-spin>
  </n-modal>

  <n-modal
    v-model:show="labelModalVisible"
    preset="card"
    title="编辑角色标签"
    style="width: 520px"
  >
    <n-checkbox-group v-model:value="labelSelection">
      <div v-if="allLabels.length" class="label-edit-list">
        <div v-for="label in allLabels" :key="label.id" class="label-edit-row">
          <n-checkbox :value="label.id">
            <span
              class="color-dot"
              :style="{ backgroundColor: label.color ?? '#94a3b8' }"
            />
            {{ label.name }}
            <span class="hint">· {{ groupName(label.groupId) }}</span>
          </n-checkbox>
        </div>
      </div>
      <p v-else class="hint">暂无标签。</p>
    </n-checkbox-group>
    <div class="button-row" style="margin-top: 16px">
      <n-button size="small" @click="labelModalVisible = false">取消</n-button>
      <n-button
        size="small"
        type="primary"
        :loading="labelBusy"
        @click="saveLabels"
      >
        保存标签
      </n-button>
    </div>
  </n-modal>
</template>
