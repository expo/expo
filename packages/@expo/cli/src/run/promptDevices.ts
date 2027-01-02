import type { Choice } from 'prompts';

import { CommandError } from '../utils/errors';
import type { ExpoChoice } from '../utils/prompts';
import prompt from '../utils/prompts';

/** Multi-select devices without changing the single-device pickers used by Metro. */
export async function promptDevicesAsync(
  choices: ExpoChoice<string>[],
  nonInteractiveHelp: string
): Promise<string[]> {
  if (!choices.some((choice) => !choice.disabled)) {
    throw new CommandError(
      'NO_DEVICES',
      'No usable devices found. Connect and authorize a device or create a simulator, then retry --device.'
    );
  }

  let previouslyAllSelected = false;
  const { value } = await prompt(
    {
      type: 'multiselect',
      name: 'value',
      message: 'Select devices',
      hint: '↑/↓ to navigate, Space to select, Enter to launch',
      instructions: false,
      min: 1,
      choices: [...choices, { title: 'Select all devices', value: null }],
      onRender(this: { value: Choice[] }) {
        const all = this.value[this.value.length - 1]!;
        this.value
          .filter((choice) => choice.disabled)
          .forEach((choice) => {
            choice.selected = false;
          });
        const devices = this.value.slice(0, -1).filter((choice) => !choice.disabled);
        // prompts clones choices internally. Keep the final row synchronized on each render.
        if (!!all.selected !== previouslyAllSelected) {
          devices.forEach((choice) => {
            choice.selected = !!all.selected;
          });
        } else {
          all.selected = devices.every((choice) => choice.selected);
        }
        previouslyAllSelected = !!all.selected;
      },
    },
    { nonInteractiveHelp }
  );
  return value.filter((id: string | null): id is string => id !== null);
}
