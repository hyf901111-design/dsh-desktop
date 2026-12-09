<template>
  <section class="layout-library" :aria-label="t('幻灯片版式', 'Slide layouts')">
    <header>
      <ToolbarSelect :label="t('版式库', 'Layout library')" v-model="group" :options="[{value:'v6',label:t('易方达 V6','E Fund V6')},{value:'master',label:t('易方达经典母版','E Fund classic masters')}]" />
      <ToolbarSelect :label="t('应用方式', 'Apply to')" v-model="action" :options="[{value:'current',label:t('应用到当前页','Current slide')},{value:'new',label:t('新建幻灯片','New slide')}]" />
    </header>
    <div class="layout-grid">
      <button
        v-for="layout in choices"
        :key="layout.id"
        :data-layout-id="layout.id"
        :aria-pressed="active === layout.id"
        :title="t(layout.name, displayNames.get(layout.id))"
        @click="$emit('choose', layout, action)"
      >
        <span class="layout-preview">
          <img :src="'./layout-art/' + layout.art" alt="" loading="lazy" />
          <i
            v-for="(slot, i) in layout.slots"
            :key="i"
            :data-role="slot.role"
            :style="{
              left: slot.x * 100 + '%',
              top: slot.y * 100 + '%',
              width: slot.w * 100 + '%',
              height: slot.h * 100 + '%'
            }"
          />
        </span>
        <span class="layout-caption">{{ displayNames.get(layout.id) }}</span>
      </button>
    </div>
  </section>
</template>
<script setup>
import { computed, ref } from 'vue'
import ToolbarSelect from './ToolbarSelect.vue'
import catalog from './efund-layouts.json'
import { editorText as t } from './editor-locale'
const props = defineProps({ active: String })
defineEmits(['choose'])
const group = ref(catalog.find((l) => l.id === props.active)?.group || 'v6'),
  action = ref('current')
const choices = computed(() => catalog.filter((l) => l.group === group.value))
const englishNames = {
  '中文封面页': 'Cover slide (Chinese)',
  '中文目录页': 'Contents (Chinese)',
  '标题和内容': 'Title and content',
  '图形内容1': 'Graphic content 1',
  '图形内容2': 'Graphic content 2',
  '结尾页': 'Closing slide',
  '首页': 'Title slide',
  '章节页': 'Section divider',
  '文字内容页': 'Text content',
  '表格内容1': 'Table content 1',
  '业务介绍': 'Business overview',
  '易方达公司概况': 'About E Fund'
}
const displayNames = computed(() => {
  const counts = new Map()
  return new Map(
    choices.value.map((l) => {
      const [, variant, base] = l.name.match(/^([0-9]+)_(.+)$/) ?? [null, null, l.name]
      const name = t(base, englishNames[base] ?? base) + (variant ? ' · ' + variant : '')
      const n = (counts.get(name) || 0) + 1
      counts.set(name, n)
      return [l.id, n === 1 ? name : name + ' · ' + n]
    })
  )
})
</script>
<style scoped>
.layout-library {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.layout-library header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 8px 10px;
  border-bottom: 1px solid var(--line);
}
.layout-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 94px), 1fr));
  gap: 6px;
  padding: 8px 2px 2px;
  overflow: auto;
}
.menu .layout-grid button {
  display: flex;
  flex-direction: column;
  gap: 5px;
  align-items: stretch;
  padding: 5px;
  min-width: 0;
  border-radius: 5px;
  height: auto;
}
.layout-grid button[aria-pressed='true'] {
  background: var(--hover);
  box-shadow: inset 0 0 0 1px var(--muted);
}
.layout-preview {
  display: block;
  position: relative;
  aspect-ratio: 16/9;
  background: white;
  border-radius: 2px;
  overflow: hidden;
}
.layout-preview img {
  display: block;
  width: 100%;
  height: 100%;
}
.layout-preview i {
  position: absolute;
  border: 1px dotted #88949e;
  box-sizing: border-box;
}
.layout-preview i[data-role='table'] {
  background: repeating-linear-gradient(0deg, transparent 0 3px, #bdcbd3 3px 4px);
}
.layout-preview i[data-role='chart'] {
  background: linear-gradient(
    90deg,
    #00bbd6 18%,
    transparent 18% 36%,
    #00bbd6 36% 56%,
    transparent 56% 74%,
    #005298 74%
  );
  border: none;
  clip-path: polygon(0 65%, 32% 65%, 32% 33%, 68% 33%, 68% 0, 100% 0, 100% 100%, 0 100%);
}
.layout-caption {
  padding: 0 1px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 11px;
  text-align: center;
}
</style>
