<script lang="ts">
import MarkdownIt from 'markdown-it'

const markdown = new MarkdownIt({ html: false, breaks: true })
markdown.validateLink = url => /^https?:\/\//i.test(url)
markdown.renderer.rules.link_open = (tokens, index, options, _env, renderer) => {
  tokens[index].attrSet('target', '_blank')
  tokens[index].attrSet('rel', 'noopener noreferrer')
  return renderer.renderToken(tokens, index, options)
}
// Reference pictures go through the workstation's attachment viewer.
markdown.renderer.rules.image = (tokens, index) => markdown.utils.escapeHtml(tokens[index].content)
</script>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ text: string }>()
const html = computed(() => markdown.render(props.text))
</script>

<template>
  <div class="assistant-markdown" v-html="html" />
</template>

<style scoped>
.assistant-markdown { min-width: 0; white-space: normal; overflow-wrap: anywhere; }
.assistant-markdown :deep(:is(p, blockquote, ul, ol, pre, table, h1, h2, h3, h4, h5, h6)) { margin: 0; }
.assistant-markdown :deep(> * + *) { margin-top: .6em; }
.assistant-markdown :deep(:is(h1, h2, h3)) { font-size: 1.13em; line-height: 1.45; }
.assistant-markdown :deep(:is(ol, ul)) { padding-inline-start: 1.6em; }
.assistant-markdown :deep(ol) { list-style-type: decimal; }
.assistant-markdown :deep(ul) { list-style-type: disc; }
.assistant-markdown :deep(blockquote) { border-inline-start: 3px solid var(--line); padding-inline-start: .8em; color: var(--text-2); }
.assistant-markdown :deep(code) { font-family: monospace; background: var(--card); padding: .08em .25em; }
.assistant-markdown :deep(pre) { max-width: 100%; overflow-x: auto; padding: .65em; background: var(--card); border: 1px solid var(--line); }
.assistant-markdown :deep(pre code) { padding: 0; white-space: pre; }
.assistant-markdown :deep(table) { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
.assistant-markdown :deep(:is(th, td)) { padding: .25em .65em; border: 1px solid var(--line); }
.assistant-markdown :deep(a) { color: var(--accent); text-decoration: underline; }
</style>
