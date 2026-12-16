<script setup lang="ts">
import { NButton, NCard, NInput, useMessage } from "naive-ui";
import { onMounted, ref } from "vue";
import { errorMessage } from "../errors";
import {
  deleteCredential,
  getCredential,
  setCredential,
} from "../services/credentials";
import { SETTING_KEYS } from "../services/settingsKeys";
import { useAppStore } from "../stores/app";
import { CREDENTIAL_ACCOUNTS } from "../types/app";

const store = useAppStore();
const message = useMessage();
const vndbToken = ref("");
const vndbUserId = ref("");
const busy = ref(false);

onMounted(async () => {
  const services = store.services;
  if (!services) return;
  try {
    const [vndbSecret, vndbUser] = await Promise.all([
      getCredential(CREDENTIAL_ACCOUNTS.vndbToken),
      services.settings.get(SETTING_KEYS.vndbUserId),
    ]);
    vndbToken.value = vndbSecret ?? "";
    vndbUserId.value = vndbUser ?? "";
  } catch (cause) {
    message.error(`读取 API 设置失败：${errorMessage(cause)}`);
  }
});

async function saveVndb(): Promise<void> {
  const services = store.services;
  if (!services || busy.value) return;
  busy.value = true;
  try {
    await services.settings.set(SETTING_KEYS.vndbUserId, vndbUserId.value.trim());
    const token = vndbToken.value.trim();
    if (token) await setCredential(CREDENTIAL_ACCOUNTS.vndbToken, token);
    message.success(token ? "VNDB 设置已保存" : "VNDB 用户 ID 已保存");
  } catch (cause) {
    message.error(`保存失败：${errorMessage(cause)}`);
  } finally {
    busy.value = false;
  }
}

async function clearVndbToken(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  try {
    await deleteCredential(CREDENTIAL_ACCOUNTS.vndbToken);
    vndbToken.value = "";
    message.success("已删除 VNDB Token");
  } catch (cause) {
    message.error(`删除失败：${errorMessage(cause)}`);
  } finally {
    busy.value = false;
  }
}

</script>

<template>
  <n-card title="账号与 API 凭据" class="panel-card">
    <p class="hint">
      令牌保存在 Windows 凭据管理器，不写入数据库；用户 ID 保存在应用设置中。
      令牌输入框留空表示保持现有令牌不变。
      注册 VNDB 账号及获取个人 Token 的方法见“帮助”页。
    </p>

    <div class="credential-block">
      <h3>VNDB</h3>
      <p class="hint">
        用于读取游戏信息与收藏记录，以及在详情中显式保存时把本地收藏修改同步到
        VNDB；用户 ID 留空且已保存 Token 时，会自动获取账户 ID。
      </p>
      <label class="field">
        <span>个人 Token</span>
        <n-input
          v-model:value="vndbToken"
          type="password"
          show-password-on="click"
          size="small"
          placeholder="留空表示保持现有令牌不变"
        />
      </label>
      <label class="field">
        <span>用户 ID（可选）</span>
        <n-input v-model:value="vndbUserId" size="small" placeholder="例如 u123456" />
      </label>
      <div class="button-row">
        <n-button type="primary" size="small" :loading="busy" @click="saveVndb">
          保存
        </n-button>
        <n-button size="small" tertiary @click="clearVndbToken">删除已存令牌</n-button>
      </div>
    </div>
  </n-card>
</template>
