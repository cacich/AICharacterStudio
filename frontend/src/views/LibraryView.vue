<script setup lang="ts">
import { useWorkspace } from "../workspace";
import StudioPanel from "../components/StudioPanel.vue";
import StudioIcon from "../components/StudioIcon.vue";

const { s, of, lib, guard, imageURL, importWorkflow } = useWorkspace();
</script>
<template>
  <div class="page-layout">
    <div class="dual-layout">
      <StudioPanel title="工作流版本" icon="library"
        ><div class="grid">
          <label>名稱<input v-model="lib.name" /></label
          ><label>版本<input v-model="lib.version" /></label
          ><label
            >匯入 ComfyUI JSON<input
              type="file"
              accept=".json"
              @change="importWorkflow"
          /></label>
        </div>
        <div class="record-list">
          <article class="record" v-for="r in of('workflow')" :key="r.id">
            <div class="record-title">
              <StudioIcon name="file" />
              <h3>{{ r.data.name }}</h3>
            </div>
            <div class="bar">
              <code>{{ r.data.version }}</code
              ><span class="count">{{ r.data.format }}</span
              ><a :href="imageURL(r.id)" :download="r.data.name + '.json'"
                ><StudioIcon name="download" :size="14" />匯出 JSON</a
              >
            </div>
          </article>
        </div></StudioPanel
      ><StudioPanel title="註冊 Anima LoRA" icon="training"
        ><p>將 safetensors 放到 shared_models/loras，再填入檔名與發布資料。</p>
        <div class="grid">
          <label>檔名<input v-model="lib.file" /></label
          ><label>版本<input v-model="lib.version" /></label
          ><label>來源<input v-model="lib.source" /></label
          ><label>授權<input v-model="lib.license" /></label
          ><label
            >類型<select v-model="lib.category">
              <option
                v-for="k in [
                  'Character',
                  'Style',
                  'Concept',
                  'Outfit',
                  'Lighting',
                ]"
              >
                {{ k }}
              </option>
            </select></label
          >
        </div>
        <p v-for="r in of('lora')">
          {{ r.data.registered }} · {{ r.data.version }} ·
          {{ r.data.license }}
        </p>
        <template #footer
          ><button class="primary" @click="guard(() => s.act('register', lib))">
            檢查並註冊
          </button></template
        ></StudioPanel
      >
    </div>
  </div>
</template>
