<script setup lang="ts">
import { NTabPane, NTabs } from "naive-ui";
import { ref } from "vue";
import AboutCard from "../components/AboutCard.vue";
import CredentialsCard from "../components/CredentialsCard.vue";
import HelpCard from "../components/HelpCard.vue";
import PluginsCard from "../components/PluginsCard.vue";
import PreferencesCard from "../components/PreferencesCard.vue";
import RuntimeCard from "../components/RuntimeCard.vue";

const activeTab = ref("general");

function changeTab(value: string | number): void {
  activeTab.value = String(value);
}
</script>

<template>
  <div class="page settings-page">
    <header class="page-heading">
      <h2>设置</h2>
    </header>

    <n-tabs :value="activeTab" type="line" animated @update:value="changeTab">
      <n-tab-pane name="general" tab="通用">
        <div class="settings-stack">
          <PreferencesCard />
        </div>
      </n-tab-pane>
      <n-tab-pane name="account" tab="账号与数据">
        <div class="card-grid settings-grid">
          <CredentialsCard />
          <RuntimeCard />
        </div>
      </n-tab-pane>
      <n-tab-pane name="plugins" tab="插件">
        <div class="settings-stack">
          <PluginsCard />
        </div>
      </n-tab-pane>
      <n-tab-pane name="help" tab="帮助">
        <div class="settings-stack">
          <HelpCard />
        </div>
      </n-tab-pane>
      <n-tab-pane name="about" tab="关于">
        <div class="settings-stack">
          <AboutCard />
        </div>
      </n-tab-pane>
    </n-tabs>
  </div>
</template>
