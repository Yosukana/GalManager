<script setup lang="ts">
import { NCard, NCollapse, NCollapseItem } from "naive-ui";
</script>

<template>
  <n-card title="帮助" class="panel-card help-card">
    <n-collapse :default-expanded-names="['library']">
      <n-collapse-item title="游戏库与库目录" name="library">
        <p class="help-text">
          绑定一个或多个库根目录后，每个根目录下的一级子文件夹会被识别为一款游戏，目录名作为初始名称，可随时重命名。管理器会监听库目录的新增与移除。
        </p>
        <p class="help-text">
          移除库目录或游戏时只会删除管理器内的记录，不会删除磁盘上的游戏文件。不在库目录中的游戏也可以用“手动登记”添加。
        </p>
      </n-collapse-item>
      <n-collapse-item title="列表视图与图标视图" name="views">
        <p class="help-text">
          列表视图适合按状态、评分、开始日期、完成日期或 VNDB 平均分排序；图标视图适合快速启动。两种视图共享搜索、排序和分页设置。
        </p>
        <p class="help-text">
          图标视图中点击封面即可启动游戏，悬停可查看简略信息，右下角的“详情”按钮打开完整详情。
        </p>
        <p class="help-text">
          列表视图中“名称”与“操作”始终显示，其余列可在“通用”设置中勾选；默认排序字段与升序/降序也在此设置。
        </p>
      </n-collapse-item>
      <n-collapse-item title="收藏信息与 VNDB" name="vndb">
        <p class="help-text">
          VNDB 令牌保存在 Windows 凭据管理器中，不会写入数据库。未配置令牌时也可以使用本地游戏库、标签和已缓存的数据。
        </p>
        <p class="help-text">
          本地收藏状态、评分、日期或备注为“未知”时，会用你的 VNDB 收藏自动补齐；已经填写的本地值优先。
          “保存并同步 VNDB”只提交本次修改，“以本地覆盖 VNDB”会提交全部已知字段。
        </p>
        <p class="help-text">
          VNDB 不接受把已有的开始或完成日期清空，因此空日期不会发送到 VNDB。状态会按 VNDB 内置状态标签同步，管理器自己的标签与分组只保存在本地。
        </p>
      </n-collapse-item>
      <n-collapse-item title="连接 VNDB（账号与 Token）" name="vndb-token">
        <p class="help-text">
          VNDB 主页为 https://vndb.org 。首次使用时，可在浏览器打开
          https://vndb.org/u/register 注册账号并完成登录；已有账号可直接在主页登录。
        </p>
        <p class="help-text">
          登录后打开 https://vndb.org/u/tokens ，在 Token 页面新建一个 API Token，
          并为它设置一个便于识别的名称。创建完成后页面会显示 Token 值，请立即复制并妥善保存。
        </p>
        <p class="help-text">
          回到管理器，在“设置 → 账号与数据 → VNDB”的个人 Token 输入框中粘贴该 Token 并保存。
          用户 ID（形如 u123456）可在个人主页地址中找到，也可以留空，由管理器在已保存 Token 时自动获取。
          Token 相当于账号的访问凭据，请不要分享给他人。
        </p>
      </n-collapse-item>
      <n-collapse-item title="标签、分组与标签浏览" name="labels">
        <p class="help-text">
          在“标签与分组”页面创建标签组和标签，之后可在游戏详情或角色详情中分配。标签浏览可按标签或标签组查看关联的游戏与角色。
        </p>
        <p class="help-text">
          标签浏览中的上下移动会临时调整顺序，点击“保存为默认排序”后生效；“恢复默认排序”会丢弃自定义排序。
        </p>
      </n-collapse-item>
      <n-collapse-item title="分页、剧透与角色资料" name="display">
        <p class="help-text">
          “通用”设置中可调整外观主题、每页显示条数、游戏库默认视图、游戏与角色名称的显示语言、剧透隐藏与列表列。开启“隐藏剧透内容”后，游戏详情和角色详情会隐藏标记为剧透的角色与登场记录；开启“对所有‘玩过’的游戏允许剧透”后，状态为“玩过”的游戏会显示这些内容。
        </p>
        <p class="help-text">
          名称语言可选择原始语言、简体中文或 English。游戏名称优先使用 VNDB 对应的语言标题，角色名称在 VNDB 没有简体中文或英文名时会回退到现有的原始语言或罗马字名称；在游戏详情中修改的本地显示名称始终优先。
        </p>
        <p class="help-text">
          角色资料来自 VNDB，登场记录由已绑定 VNDB 的本地游戏生成；同一角色在 VNDB 中有多个条目时会分别保留，不会自动合并。角色标签与备注只保存在本地。
        </p>
      </n-collapse-item>
      <n-collapse-item title="统计" name="stats">
        <p class="help-text">
          “统计”页面的个人评分分布是 10 到 1 分从左到右排列的直方图，统计每部游戏四舍五入后的个人评分（例如 8.2 记为 8 分，8.8 记为 9 分）。
        </p>
        <p class="help-text">
          开始与完成时间合并在同一张年度日历中：蓝色表示当天有游戏开始，紫色表示当天有游戏完成，绿色表示两种记录都有。
          将鼠标移到日期上可查看当天开始和完成的游戏名称。
        </p>
        <p class="help-text">
          差异图使用“个人评分 − VNDB 平均分”（均为十分制）比较同时具有两项评分的游戏，
          并给出平均偏差、平均绝对差以及高于/低于 VNDB 的游戏数量。
        </p>
      </n-collapse-item>
      <n-collapse-item title="数据、备份与便携模式" name="data">
        <p class="help-text">
          “账号与数据”页面显示当前数据目录、数据库文件、备份目录及最近备份。“立即备份数据库”会创建一份 SQLite 备份。
        </p>
        <p class="help-text">
          在程序所在目录放置 portable.flag 后进入便携模式，数据保存在程序旁的 data 目录中；否则使用系统的应用数据目录。
        </p>
      </n-collapse-item>
      <n-collapse-item title="插件" name="plugins">
        <p class="help-text">
          插件接口已预留，插件可以注册外部元数据提供器，用于接入 VNDB 之外的平台。当前版本没有内置第三方插件。
        </p>
      </n-collapse-item>
    </n-collapse>
  </n-card>
</template>
