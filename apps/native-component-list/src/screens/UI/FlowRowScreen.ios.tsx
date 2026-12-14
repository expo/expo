import { FlowRow, Host, Text } from '@expo/ui/swift-ui';
import { background, cornerRadius, padding } from '@expo/ui/swift-ui/modifiers';

const topics = [
  'Lakes',
  'Wildflowers',
  'Cliffs',
  'Shoreline',
  'Birdwatching',
  'Forests',
  'Mountains',
];

export default function FlowRowScreen() {
  return (
    <Host style={{ flex: 1 }}>
      <FlowRow horizontalSpacing={8} verticalSpacing={8}>
        {topics.map((topic) => (
          <Text
            key={topic}
            modifiers={[
              padding({ horizontal: 12, vertical: 6 }),
              background('#88888833'),
              cornerRadius(16),
            ]}>
            {topic}
          </Text>
        ))}
      </FlowRow>
    </Host>
  );
}
