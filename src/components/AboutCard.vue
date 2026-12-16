<script setup lang="ts">
import { NCard, NTag } from "naive-ui";
import { computed } from "vue";
import packageJson from "../../package.json";
import { useAppStore } from "../stores/app";

const app = useAppStore();
const version = packageJson.version;
const schemaVersion = computed(() => app.services?.schemaVersion ?? "—");
</script>

<template>
  <n-card title="关于" class="panel-card about-card">
    <div class="about-header">
      <div class="brand-mark">G</div>
      <div>
        <h3>GalManager</h3>
        <div class="about-version">
          <n-tag size="small" :bordered="false">v{{ version }}</n-tag>
          <span>数据格式 v{{ schemaVersion }}</span>
        </div>
      </div>
    </div>

    <p class="about-description">
      轻量、便携的 Windows Galgame 管理器，用于管理本地游戏库、标签与角色备注，并可选同步 VNDB 资料。
    </p>

    <div class="about-section">
      <h4>开发与署名</h4>
      <p>开发者：Yosukana · DeepseekHarness</p>
      <p>本项目由 AI 辅助完成。</p>
      <p>项目地址：<code>github.com/Yosukana/GalManager</code></p>
    </div>

    <div class="about-section">
      <h4>许可</h4>
      <p>
        本项目源代码以个人、非商业使用为目的开放。未经版权所有者明确许可，禁止任何形式的商业使用；
        详见项目根目录的 LICENSE 文件。
      </p>
    </div>

    <div class="about-section">
      <h4>说明</h4>
      <p>
        这是一个个人项目，按现状提供，不设推广计划，也不保证后续更新。项目与 VNDB 等第三方平台没有关联，
        使用第三方服务时请遵守其各自的条款。
      </p>
    </div>
  </n-card>
</template>
