import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { space, type, usePalette } from '@/theme';

type Block = { kind: 'heading' | 'paragraph'; text: string }
  | { kind: 'list'; items: { marker: string; text: string }[] };

// Keep soft line breaks within a paragraph or a list item. The marker has its
// own column so wrapped lines align with the first word at any font scale.
function parseBlocks(content: string) {
  const blocks: Block[] = [];
  let current: Block | undefined;
  for (const line of content.split(/\r?\n/)) {
    const heading = /^#{1,6}[ \t]+(.+)$/.exec(line);
    const item = /^\s*([-*+•]|\d+[.)])[ \t]+(.+)$/.exec(line);
    if (heading) {
      blocks.push({ kind: 'heading', text: heading[1] });
      current = undefined;
    } else if (!line.trim()) {
      current = undefined;
    } else if (item) {
      if (current?.kind !== 'list') {
        current = { kind: 'list', items: [] };
        blocks.push(current);
      }
      current.items.push({ marker: item[1].length === 1 ? '•' : item[1], text: item[2] });
    } else if (current?.kind === 'list') {
      current.items[current.items.length - 1].text += '\n' + line.trimStart();
    } else if (current?.kind === 'paragraph') {
      current.text += '\n' + line;
    } else {
      current = { kind: 'paragraph', text: line };
      blocks.push(current);
    }
  }
  return blocks;
}

export function AnalysisContent({ content, renderText }: { content: string; renderText?: (text: string) => ReactNode }) {
  function inline(text: string) {
    return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => {
      const value = index % 2 ? part.slice(2, -2) : part;
      const rendered = renderText ? renderText(value) : value;
      return index % 2 ? <Text key={index} style={{ fontWeight: '700' }}>{rendered}</Text> : rendered;
    });
  }
  const c = usePalette();
  const blocks = parseBlocks(content);
  return <View>{blocks.map((block, index) => {
    const marginTop = !index ? 0 : block.kind === 'heading' ? space.lg : blocks[index - 1].kind === 'heading' ? space.xs : space.sm;
    if (block.kind === 'list') {
      return <View key={index} style={{ gap: space.xs, marginTop }}>
        {block.items.map(({ marker, text }, i) => <View key={i} style={{ flexDirection: 'row', gap: space.xs }}>
          <Text style={[type.body, { color: c.muted }]}>{marker}</Text>
          <Text selectable style={[type.body, { color: c.text, flex: 1 }]}>{inline(text)}</Text>
        </View>)}
      </View>;
    }
    const heading = block.kind === 'heading';
    return <Text key={index} selectable accessibilityRole={heading ? 'header' : undefined}
      style={[heading ? type.headline : type.body, { color: c.text, marginTop }]}>{inline(block.text)}</Text>;
  })}</View>;
}
