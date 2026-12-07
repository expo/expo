import {
  Box,
  Button,
  Column,
  FilledTonalButton,
  FlowRow,
  Host,
  LazyColumn,
  OutlinedButton,
  Row,
  SegmentedButton,
  SingleChoiceSegmentedButtonRow,
  Text,
  isDynamicColorAvailable,
  type MaterialColors,
  useMaterialColors,
} from '@expo/ui/jetpack-compose';
import {
  background,
  border,
  clickable,
  fillMaxWidth,
  padding,
  size,
} from '@expo/ui/jetpack-compose/modifiers';
import { useMemo, useState } from 'react';

type ColorSchemeOption = 'auto' | 'light' | 'dark';

type SeedPreset = {
  name: string;
  value: string | undefined;
};

const SEED_PRESETS: SeedPreset[] = [
  { name: 'Wallpaper', value: undefined },
  { name: 'Red', value: '#E53935' },
  { name: 'Orange', value: '#FB8C00' },
  { name: 'Yellow', value: '#FDD835' },
  { name: 'Green', value: '#43A047' },
  { name: 'Teal', value: '#00897B' },
  { name: 'Blue', value: '#1E88E5' },
  { name: 'Indigo', value: '#3949AB' },
  { name: 'Purple', value: '#8E24AA' },
  { name: 'Pink', value: '#D81B60' },
];

const COLOR_SCHEMES: ColorSchemeOption[] = ['auto', 'light', 'dark'];

const CONTRAST_LEVELS = [-1, 0, 0.5, 1];

const PRIMARY_OVERRIDE = { primary: '#00897BFF', onPrimary: '#FFFFFFFF' } as const;

export default function MaterialColorsScreen() {
  const [colorScheme, setColorScheme] = useState<ColorSchemeOption>('auto');
  const [seedColor, setSeedColor] = useState<string | undefined>(undefined);
  const [overridePrimary, setOverridePrimary] = useState(false);
  const [contrastLevel, setContrastLevel] = useState(0);

  return (
    <Host
      style={{ flex: 1 }}
      colorScheme={colorScheme === 'auto' ? undefined : colorScheme}
      seedColor={seedColor}
      contrastLevel={contrastLevel}
      colorOverrides={overridePrimary ? PRIMARY_OVERRIDE : undefined}>
      <Content
        colorScheme={colorScheme}
        seedColor={seedColor}
        overridePrimary={overridePrimary}
        contrastLevel={contrastLevel}
        setColorScheme={setColorScheme}
        setSeedColor={setSeedColor}
        setOverridePrimary={setOverridePrimary}
        setContrastLevel={setContrastLevel}
      />
    </Host>
  );
}

function Content({
  colorScheme,
  seedColor,
  overridePrimary,
  contrastLevel,
  setColorScheme,
  setSeedColor,
  setOverridePrimary,
  setContrastLevel,
}: {
  colorScheme: ColorSchemeOption;
  seedColor: string | undefined;
  overridePrimary: boolean;
  setColorScheme: (s: ColorSchemeOption) => void;
  setSeedColor: (s: string | undefined) => void;
  setOverridePrimary: (value: boolean) => void;
  contrastLevel: number;
  setContrastLevel: (value: number) => void;
}) {
  const colors = useMaterialColors();

  const tokens = useMemo(
    () => (Object.entries(colors) as [keyof MaterialColors, string][]).sort(),
    [colors]
  );

  return (
    <LazyColumn
      verticalArrangement={{ spacedBy: 12 }}
      modifiers={[padding(16, 16, 16, 16), fillMaxWidth()]}>
      <Text style={{ fontSize: 22, fontWeight: '700' }}>Material 3 colors</Text>
      <Text style={{ fontSize: 14 }}>
        Wallpaper-based dynamic colors: {isDynamicColorAvailable ? 'available' : 'not available'}
      </Text>

      <Text style={{ fontSize: 16, fontWeight: '600' }}>Appearance</Text>
      <SingleChoiceSegmentedButtonRow>
        {COLOR_SCHEMES.map((option) => (
          <SegmentedButton
            key={option}
            selected={colorScheme === option}
            onClick={() => setColorScheme(option)}>
            <SegmentedButton.Label>
              <Text>{option}</Text>
            </SegmentedButton.Label>
          </SegmentedButton>
        ))}
      </SingleChoiceSegmentedButtonRow>

      <Text style={{ fontSize: 16, fontWeight: '600' }}>Seed color</Text>
      <FlowRow horizontalArrangement={{ spacedBy: 8 }} verticalArrangement={{ spacedBy: 8 }}>
        {SEED_PRESETS.map((preset) => {
          const isSelected = seedColor === preset.value;
          const bg = preset.value ?? '#BDBDBD';
          const labelColor = preset.value ? '#FFFFFF' : '#000000';
          return (
            <Box
              key={preset.name}
              contentAlignment="center"
              modifiers={[
                size(88, 40),
                background(bg),
                border(isSelected ? 3 : 1, isSelected ? colors.primary : '#33000000'),
                clickable(() => setSeedColor(preset.value)),
              ]}>
              <Text color={labelColor} style={{ fontSize: 13, fontWeight: '600' }}>
                {preset.name}
              </Text>
            </Box>
          );
        })}
      </FlowRow>

      <Text style={{ fontSize: 16, fontWeight: '600' }}>Contrast level</Text>
      <Text>Applies only with a seed color.</Text>
      <SingleChoiceSegmentedButtonRow>
        {CONTRAST_LEVELS.map((level) => (
          <SegmentedButton
            key={level}
            selected={contrastLevel === level}
            onClick={() => setContrastLevel(level)}>
            <SegmentedButton.Label>
              <Text>{String(level)}</Text>
            </SegmentedButton.Label>
          </SegmentedButton>
        ))}
      </SingleChoiceSegmentedButtonRow>

      <Text style={{ fontSize: 16, fontWeight: '600' }}>Color overrides</Text>
      <SingleChoiceSegmentedButtonRow>
        {[false, true].map((option) => (
          <SegmentedButton
            key={String(option)}
            selected={overridePrimary === option}
            onClick={() => setOverridePrimary(option)}>
            <SegmentedButton.Label>
              <Text>{option ? 'Teal primary' : 'None'}</Text>
            </SegmentedButton.Label>
          </SegmentedButton>
        ))}
      </SingleChoiceSegmentedButtonRow>

      <Text style={{ fontSize: 16, fontWeight: '600' }}>Compose components</Text>
      <Text>These native buttons inherit the palette from Host.</Text>
      <Row horizontalArrangement={{ spacedBy: 8 }}>
        <Button onClick={() => {}}>
          <Text>Filled</Text>
        </Button>
        <FilledTonalButton onClick={() => {}}>
          <Text>Tonal</Text>
        </FilledTonalButton>
        <OutlinedButton onClick={() => {}}>
          <Text>Outlined</Text>
        </OutlinedButton>
      </Row>

      <Text style={{ fontSize: 16, fontWeight: '600' }}>Palette</Text>
      {tokens.map(([name, value]) => (
        <Row
          key={name}
          verticalAlignment="center"
          horizontalArrangement={{ spacedBy: 12 }}
          modifiers={[fillMaxWidth()]}>
          <Box modifiers={[size(40, 40), background(value), border(1, '#33000000')]} />
          <Column>
            <Text style={{ fontSize: 14, fontWeight: '500' }}>{name}</Text>
            <Text style={{ fontSize: 12, fontFamily: 'monospace' }}>{value}</Text>
          </Column>
        </Row>
      ))}
    </LazyColumn>
  );
}

MaterialColorsScreen.navigationOptions = {
  title: 'Material Colors',
};
