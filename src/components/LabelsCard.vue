<script setup lang="ts">
import {
  NButton,
  NCard,
  NInput,
  NModal,
  NPopconfirm,
  NSelect,
  useMessage,
} from "naive-ui";
import { computed, onMounted, ref } from "vue";
import { errorMessage } from "../errors";
import { useAppStore } from "../stores/app";
import type { Label, LabelGroup } from "../types/domain";

const app = useAppStore();
const message = useMessage();
const labels = ref<Label[]>([]);
const groups = ref<LabelGroup[]>([]);
const newGroupName = ref("");
const newLabelName = ref("");
const newLabelColor = ref("#7c3aed");
const newLabelGroupId = ref<number | null>(null);
const busy = ref(false);
const groupBusy = ref(false);
const editVisible = ref(false);
const editBusy = ref(false);
const editLabelId = ref<number | null>(null);
const editLabelName = ref("");
const editLabelColor = ref("#7c3aed");
const editLabelGroupId = ref<number | null>(null);
const editGroupVisible = ref(false);
const editGroupBusy = ref(false);
const editGroupId = ref<number | null>(null);
const editGroupName = ref("");

const groupOptions = computed(() =>
  groups.value.map((group) => ({ label: group.name, value: group.id })),
);

function services() {
  if (!app.services) throw new Error("应用服务尚未初始化");
  return app.services;
}

function groupName(groupId: number | null): string {
  if (groupId == null) return "未分组";
  return groups.value.find((group) => group.id === groupId)?.name ?? "未分组";
}

function labelsInGroup(groupId: number): number {
  return labels.value.filter((label) => label.groupId === groupId).length;
}

async function reload(): Promise<void> {
  try {
    const [nextLabels, nextGroups] = await Promise.all([
      services().labels.list(),
      services().labelGroups.list(),
    ]);
    labels.value = nextLabels;
    groups.value = nextGroups;
  } catch (cause) {
    message.error(`读取标签失败：${errorMessage(cause)}`);
  }
}

async function createGroup(): Promise<void> {
  if (groupBusy.value) return;
  if (!newGroupName.value.trim()) {
    message.warning("请输入标签组名称");
    return;
  }
  groupBusy.value = true;
  try {
    await services().labelGroups.create(newGroupName.value);
    newGroupName.value = "";
    await reload();
    app.notifyLabelsChanged();
    message.success("标签组已创建");
  } catch (cause) {
    message.error(`创建标签组失败：${errorMessage(cause)}`);
  } finally {
    groupBusy.value = false;
  }
}

function openEditGroup(group: LabelGroup): void {
  editGroupId.value = group.id;
  editGroupName.value = group.name;
  editGroupVisible.value = true;
}

async function saveGroupEdit(): Promise<void> {
  if (editGroupId.value == null || editGroupBusy.value) return;
  if (!editGroupName.value.trim()) {
    message.warning("请输入标签组名称");
    return;
  }
  editGroupBusy.value = true;
  try {
    await services().labelGroups.update(editGroupId.value, editGroupName.value);
    editGroupVisible.value = false;
    await reload();
    app.notifyLabelsChanged();
    message.success("标签组已更新");
  } catch (cause) {
    message.error(`更新标签组失败：${errorMessage(cause)}`);
  } finally {
    editGroupBusy.value = false;
  }
}

async function removeGroup(id: number): Promise<void> {
  try {
    await services().labelGroups.remove(id);
    await reload();
    app.notifyLabelsChanged();
    message.success("标签组已删除，组内标签已变为未分组");
  } catch (cause) {
    message.error(`删除标签组失败：${errorMessage(cause)}`);
  }
}

async function createLabel(): Promise<void> {
  if (busy.value) return;
  if (!newLabelName.value.trim()) {
    message.warning("请输入标签名称");
    return;
  }
  busy.value = true;
  try {
    await services().labels.create(
      newLabelName.value,
      newLabelColor.value,
      newLabelGroupId.value,
    );
    newLabelName.value = "";
    await reload();
    app.notifyLabelsChanged();
    message.success("标签已创建");
  } catch (cause) {
    message.error(`创建标签失败：${errorMessage(cause)}`);
  } finally {
    busy.value = false;
  }
}

function openEditLabel(label: Label): void {
  editLabelId.value = label.id;
  editLabelName.value = label.name;
  editLabelColor.value = label.color ?? "#7c3aed";
  editLabelGroupId.value = label.groupId;
  editVisible.value = true;
}

async function saveLabelEdit(): Promise<void> {
  if (editLabelId.value == null || editBusy.value) return;
  if (!editLabelName.value.trim()) {
    message.warning("请输入标签名称");
    return;
  }
  editBusy.value = true;
  try {
    const patch: { name: string; color: string | null; groupId: number | null } = {
      name: editLabelName.value,
      color: editLabelColor.value,
      groupId: editLabelGroupId.value,
    };
    await services().labels.update(editLabelId.value, patch);
    editVisible.value = false;
    await reload();
    app.notifyLabelsChanged();
    message.success("标签已更新");
  } catch (cause) {
    message.error(`更新标签失败：${errorMessage(cause)}`);
  } finally {
    editBusy.value = false;
  }
}

async function removeLabel(id: number): Promise<void> {
  try {
    await services().labels.remove(id);
    await reload();
    app.notifyLabelsChanged();
    message.success("标签已删除");
  } catch (cause) {
    message.error(`删除标签失败：${errorMessage(cause)}`);
  }
}

onMounted(() => {
  void reload();
});
</script>

<template>
  <n-card title="标签与分组" class="panel-card">
    <h3 class="detail-heading">标签组</h3>
    <div class="inline-form">
      <n-input
        v-model:value="newGroupName"
        size="small"
        placeholder="新建标签组名称"
        @keyup.enter="createGroup"
      />
      <n-button size="small" :loading="groupBusy" @click="createGroup">
        新建标签组
      </n-button>
    </div>
    <ul v-if="groups.length" class="list">
      <li v-for="group in groups" :key="group.id" class="list-item">
        <div class="list-item-main">
          <div class="list-item-title">
            {{ group.name }}
            <span class="hint">· {{ labelsInGroup(group.id) }} 个标签</span>
          </div>
        </div>
        <div class="button-row">
          <n-button size="tiny" @click="openEditGroup(group)">改名</n-button>
          <n-popconfirm @positive-click="removeGroup(group.id)">
            <template #trigger>
              <n-button size="tiny" quaternary type="error">删除</n-button>
            </template>
            删除标签组不会删除标签；组内标签会变为未分组。
          </n-popconfirm>
        </div>
      </li>
    </ul>
    <p v-else class="hint">还没有标签组。</p>

    <h3 class="detail-heading" style="margin-top: 16px">标签</h3>
    <div class="inline-form">
      <n-input
        v-model:value="newLabelName"
        size="small"
        placeholder="标签名称"
        @keyup.enter="createLabel"
      />
      <input
        v-model="newLabelColor"
        class="color-input"
        type="color"
        aria-label="标签颜色"
      />
      <n-select
        v-model:value="newLabelGroupId"
        size="small"
        clearable
        placeholder="标签组（可不选）"
        :options="groupOptions"
        style="min-width: 140px"
      />
      <n-button size="small" type="primary" :loading="busy" @click="createLabel">
        新建标签
      </n-button>
    </div>

    <ul v-if="labels.length" class="list">
      <li v-for="label in labels" :key="label.id" class="list-item">
        <div class="list-item-main">
          <div class="list-item-title">
            <span
              class="color-dot"
              :style="{ backgroundColor: label.color ?? '#94a3b8' }"
            />
            {{ label.name }}
            <span class="hint">· {{ groupName(label.groupId) }}</span>
          </div>
        </div>
        <div class="button-row">
          <n-button size="tiny" @click="openEditLabel(label)">编辑</n-button>
          <n-popconfirm @positive-click="removeLabel(label.id)">
            <template #trigger>
              <n-button size="tiny" quaternary type="error">删除</n-button>
            </template>
            删除标签不会删除游戏或角色，但会解除它们的标签关联。
          </n-popconfirm>
        </div>
      </li>
    </ul>
    <p v-else class="hint">还没有标签。</p>

    <n-modal
      v-model:show="editVisible"
      preset="card"
      title="编辑标签"
      style="width: 460px"
    >
      <div class="collection-form">
        <label class="collection-field">
          <span>标签名称</span>
          <n-input
            v-model:value="editLabelName"
            size="small"
          />
        </label>
        <label class="collection-field">
          <span>颜色</span>
          <input
            v-model="editLabelColor"
            class="color-input"
            type="color"
            aria-label="标签颜色"
          />
        </label>
        <label class="collection-field">
          <span>标签组</span>
          <n-select
            v-model:value="editLabelGroupId"
            size="small"
            clearable
            placeholder="未分组"
            :options="groupOptions"
          />
        </label>
      </div>
      <div class="button-row" style="margin-top: 16px">
        <n-button size="small" @click="editVisible = false">取消</n-button>
        <n-button
          size="small"
          type="primary"
          :loading="editBusy"
          @click="saveLabelEdit"
        >
          保存
        </n-button>
      </div>
    </n-modal>

    <n-modal
      v-model:show="editGroupVisible"
      preset="card"
      title="重命名标签组"
      style="width: 420px"
    >
      <n-input
        v-model:value="editGroupName"
        size="small"
        placeholder="标签组名称"
        @keyup.enter="saveGroupEdit"
      />
      <div class="button-row" style="margin-top: 16px">
        <n-button size="small" @click="editGroupVisible = false">取消</n-button>
        <n-button
          size="small"
          type="primary"
          :loading="editGroupBusy"
          @click="saveGroupEdit"
        >
          保存
        </n-button>
      </div>
    </n-modal>
  </n-card>
</template>
