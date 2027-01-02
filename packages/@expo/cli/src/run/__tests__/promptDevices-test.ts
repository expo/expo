import prompts from 'prompts';

import { promptDevicesAsync } from '../promptDevices';

jest.mock('prompts', () => jest.fn());
jest.mock('../../utils/interactive', () => ({ isInteractive: () => true }));

type Choice = { title: string; value: string | null; disabled?: boolean; selected?: boolean };

const choices = [
  { title: 'Phone', value: 'phone' },
  { title: 'Emulator', value: 'emulator' },
  { title: 'Unauthorized', value: 'locked', disabled: true },
];

function answer(interact: (state: { value: Choice[] }, render: () => void) => void) {
  jest.mocked(prompts).mockImplementationOnce(async (questions) => {
    const question = Array.isArray(questions) ? questions[0]! : questions;
    expect(question.type).toBe('multiselect');
    expect(question.min).toBe(1);
    const state = { value: (question.choices as Choice[]).map((choice) => ({ ...choice })) };
    expect(state.value.at(-1)?.title).toBe('Select all devices');
    const render = () => question.onRender!.call(state, {} as never);
    render();
    interact(state, render);
    return { value: state.value.filter((choice) => choice.selected).map((choice) => choice.value) };
  });
}

it('returns the selected devices without disabled entries or the select-all row', async () => {
  answer((state, render) => {
    state.value[0]!.selected = true;
    state.value[2]!.selected = true;
    render();
    expect(state.value[2]!.selected).toBe(false);
    expect(state.value.at(-1)?.selected).toBe(false);
  });
  await expect(promptDevicesAsync(choices, 'Use --device <id>.')).resolves.toEqual(['phone']);
});

it('selects all usable devices, then allows an individual device to be deselected', async () => {
  answer((state, render) => {
    state.value.at(-1)!.selected = true;
    render();
    expect(state.value.map((choice) => !!choice.selected)).toEqual([true, true, false, true]);
    state.value[1]!.selected = false;
    render();
    expect(state.value.at(-1)?.selected).toBe(false);
  });
  await expect(promptDevicesAsync(choices, 'Use --device <id>.')).resolves.toEqual(['phone']);
});

it('checks select-all when every usable device is selected, and can clear them all', async () => {
  answer((state, render) => {
    state.value[0]!.selected = state.value[1]!.selected = true;
    render();
    expect(state.value.at(-1)?.selected).toBe(true);
    state.value.at(-1)!.selected = false;
    render();
    expect(state.value.every((choice) => !choice.selected)).toBe(true);
    state.value.at(-1)!.selected = true;
    render();
  });
  await expect(promptDevicesAsync(choices, 'Use --device <id>.')).resolves.toEqual([
    'phone',
    'emulator',
  ]);
});

it('reports when no usable devices are available', async () => {
  await expect(promptDevicesAsync([choices[2]!], 'Use --device <id>.')).rejects.toThrow(
    'No usable devices'
  );
});
