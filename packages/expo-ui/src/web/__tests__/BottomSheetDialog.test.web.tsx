/**
 * @jest-environment jsdom
 */

import { act, render, screen, waitFor } from '@testing-library/react';
import { Text } from 'react-native';

import { BottomSheetDialog } from '../BottomSheetDialog';

describe('BottomSheetDialog handle contrast', () => {
  it('should use a dark handle on a light sheet', async () => {
    render(
      <BottomSheetDialog open onOpenChange={() => {}}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    await waitFor(() => {
      expect(screen.getByTestId('expo-ui-bottom-sheet-handle')).toBeTruthy();
    });

    expect(screen.getByTestId('expo-ui-bottom-sheet-handle').style.backgroundColor).toBe(
      'rgba(60, 60, 67, 0.3)'
    );
  });

  it('should not expose the overlay as a button', async () => {
    render(
      <BottomSheetDialog open onOpenChange={() => {}}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    await waitFor(() => {
      expect(screen.getByTestId('expo-ui-bottom-sheet-overlay')).toBeTruthy();
    });

    const overlay = screen.getByTestId('expo-ui-bottom-sheet-overlay');
    expect(overlay.tagName.toLowerCase()).toBe('div');
    expect(overlay.getAttribute('role')).not.toBe('button');
    expect(overlay.getAttribute('tabindex')).toBeNull();
  });

  it('should use a light handle on a dark sheet', async () => {
    render(
      <BottomSheetDialog open onOpenChange={() => {}} style={{ backgroundColor: '#000' }}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    await waitFor(() => {
      expect(screen.getByTestId('expo-ui-bottom-sheet-handle')).toBeTruthy();
    });

    expect(screen.getByTestId('expo-ui-bottom-sheet-handle').style.backgroundColor).toBe(
      'rgba(235, 235, 245, 0.55)'
    );
  });
});

describe('BottomSheetDialog body scroll lock', () => {
  it('should keep the page locked until the last open sheet closes', async () => {
    const { rerender } = render(
      <>
        <BottomSheetDialog open onOpenChange={() => {}}>
          <Text>One</Text>
        </BottomSheetDialog>
        <BottomSheetDialog open onOpenChange={() => {}}>
          <Text>Two</Text>
        </BottomSheetDialog>
      </>
    );

    await waitFor(() => {
      expect(screen.getAllByTestId('expo-ui-bottom-sheet')).toHaveLength(2);
    });
    expect(document.body.style.overflow).toBe('hidden');

    rerender(
      <>
        <BottomSheetDialog open={false} onOpenChange={() => {}}>
          <Text>One</Text>
        </BottomSheetDialog>
        <BottomSheetDialog open onOpenChange={() => {}}>
          <Text>Two</Text>
        </BottomSheetDialog>
      </>
    );

    expect(document.body.style.overflow).toBe('hidden');

    rerender(
      <>
        <BottomSheetDialog open={false} onOpenChange={() => {}}>
          <Text>One</Text>
        </BottomSheetDialog>
        <BottomSheetDialog open={false} onOpenChange={() => {}}>
          <Text>Two</Text>
        </BottomSheetDialog>
      </>
    );

    expect(document.body.style.overflow).not.toBe('hidden');
  });

  it('should not pin the body with position: fixed', async () => {
    const { rerender } = render(
      <BottomSheetDialog open onOpenChange={() => {}}>
        <Text>Sheet</Text>
      </BottomSheetDialog>
    );

    await waitFor(() => {
      expect(screen.getByTestId('expo-ui-bottom-sheet')).toBeTruthy();
    });
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.body.style.position).toBe('');
    expect(document.body.style.top).toBe('');

    rerender(
      <BottomSheetDialog open={false} onOpenChange={() => {}}>
        <Text>Sheet</Text>
      </BottomSheetDialog>
    );

    expect(document.body.style.overflow).not.toBe('hidden');
  });
});

function dispatchPointer(
  target: EventTarget,
  type: string,
  init: { pointerId: number; clientY: number; button?: number; buttons?: number }
) {
  const event = new Event(type, { bubbles: true });
  Object.assign(event, {
    pointerId: init.pointerId,
    clientY: init.clientY,
    button: init.button ?? 0,
    buttons: init.buttons ?? 0,
  });
  target.dispatchEvent(event);
}

describe('BottomSheetDialog drag cancel', () => {
  it('should abort the drag on pointercancel without dismissing or snapping', async () => {
    const onOpenChange = jest.fn();
    const onDragEnd = jest.fn();
    render(
      <BottomSheetDialog
        open
        onOpenChange={onOpenChange}
        onDragEnd={onDragEnd}
        height={400}
        minSnapHeight={200}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    const panel = await waitFor(() => screen.getByTestId('expo-ui-bottom-sheet'));
    act(() => {
      dispatchPointer(panel, 'pointerdown', { pointerId: 1, clientY: 100, button: 0 });
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientY: 180 });
      dispatchPointer(window, 'pointercancel', { pointerId: 1, clientY: 500 });
      dispatchPointer(window, 'pointerup', { pointerId: 1, clientY: 500 });
    });

    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onDragEnd).not.toHaveBeenCalled();
  });

  it('should snap from lostpointercapture when pointerup never arrives', async () => {
    const onOpenChange = jest.fn();
    const onDragEnd = jest.fn();
    render(
      <BottomSheetDialog
        open
        onOpenChange={onOpenChange}
        onDragEnd={onDragEnd}
        height={400}
        minSnapHeight={200}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    const panel = await waitFor(() => screen.getByTestId('expo-ui-bottom-sheet'));
    act(() => {
      dispatchPointer(panel, 'pointerdown', { pointerId: 1, clientY: 100, button: 0 });
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientY: 180 });
      dispatchPointer(panel, 'lostpointercapture', { pointerId: 1, clientY: 180 });
    });

    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onDragEnd).toHaveBeenCalledWith(320);
  });

  it('should snap once when lostpointercapture fires before pointerup', async () => {
    const onDragEnd = jest.fn();
    render(
      <BottomSheetDialog
        open
        onOpenChange={() => {}}
        onDragEnd={onDragEnd}
        height={400}
        minSnapHeight={200}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    const panel = await waitFor(() => screen.getByTestId('expo-ui-bottom-sheet'));
    act(() => {
      dispatchPointer(panel, 'pointerdown', { pointerId: 1, clientY: 100, button: 0 });
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientY: 180 });
      dispatchPointer(panel, 'lostpointercapture', { pointerId: 1, clientY: 180 });
      dispatchPointer(window, 'pointerup', { pointerId: 1, clientY: 180 });
    });

    expect(onDragEnd).toHaveBeenCalledTimes(1);
    expect(onDragEnd).toHaveBeenCalledWith(320);
  });

  it('should not snap twice when pointerup is followed by lostpointercapture', async () => {
    const onDragEnd = jest.fn();
    render(
      <BottomSheetDialog
        open
        onOpenChange={() => {}}
        onDragEnd={onDragEnd}
        height={400}
        minSnapHeight={200}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    const panel = await waitFor(() => screen.getByTestId('expo-ui-bottom-sheet'));
    act(() => {
      dispatchPointer(panel, 'pointerdown', { pointerId: 1, clientY: 100, button: 0 });
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientY: 180 });
      dispatchPointer(window, 'pointerup', { pointerId: 1, clientY: 180 });
      dispatchPointer(panel, 'lostpointercapture', { pointerId: 1, clientY: 180 });
    });

    expect(onDragEnd).toHaveBeenCalledTimes(1);
    expect(onDragEnd).toHaveBeenCalledWith(320);
  });

  it('should keep the drag when capture is lost while the pointer is still down', async () => {
    const onDragEnd = jest.fn();
    render(
      <BottomSheetDialog
        open
        onOpenChange={() => {}}
        onDragEnd={onDragEnd}
        height={400}
        minSnapHeight={200}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    const panel = await waitFor(() => screen.getByTestId('expo-ui-bottom-sheet'));
    act(() => {
      dispatchPointer(panel, 'pointerdown', { pointerId: 1, clientY: 100, button: 0, buttons: 1 });
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientY: 180, buttons: 1 });
      dispatchPointer(panel, 'lostpointercapture', { pointerId: 1, clientY: 180, buttons: 1 });
    });

    expect(onDragEnd).not.toHaveBeenCalled();

    act(() => {
      dispatchPointer(window, 'pointerup', { pointerId: 1, clientY: 180 });
    });

    expect(onDragEnd).toHaveBeenCalledTimes(1);
    expect(onDragEnd).toHaveBeenCalledWith(320);
  });

  it('should not start a drag from a button press', async () => {
    const onClick = jest.fn();
    const onDragEnd = jest.fn();
    const onOpenChange = jest.fn();
    render(
      <BottomSheetDialog
        open
        onOpenChange={onOpenChange}
        onDragEnd={onDragEnd}
        height={400}
        minSnapHeight={200}>
        <button type="button" onClick={onClick}>
          Snap 2
        </button>
      </BottomSheetDialog>
    );

    const button = await waitFor(() => screen.getByRole('button', { name: 'Snap 2' }));
    act(() => {
      dispatchPointer(button, 'pointerdown', { pointerId: 1, clientY: 100, button: 0 });
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientY: 400 });
      dispatchPointer(window, 'pointerup', { pointerId: 1, clientY: 400 });
      button.click();
    });

    expect(onDragEnd).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onClick).toHaveBeenCalled();
  });

  it('should keep the drag after onOpenChange identity changes', async () => {
    const onOpenChange = jest.fn();
    const { rerender } = render(
      <BottomSheetDialog open onOpenChange={onOpenChange} height={400} minSnapHeight={200}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    const panel = await waitFor(() => screen.getByTestId('expo-ui-bottom-sheet'));
    act(() => {
      dispatchPointer(panel, 'pointerdown', { pointerId: 1, clientY: 100, button: 0 });
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientY: 180 });
    });

    const nextOnOpenChange = jest.fn();
    rerender(
      <BottomSheetDialog open onOpenChange={nextOnOpenChange} height={400} minSnapHeight={200}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    act(() => {
      dispatchPointer(window, 'pointerup', { pointerId: 1, clientY: 500 });
    });

    expect(onOpenChange).not.toHaveBeenCalled();
    expect(nextOnOpenChange).toHaveBeenCalledWith(false);
  });

  it('should not capture the pointer until the drag passes the threshold', async () => {
    render(
      <BottomSheetDialog open onOpenChange={() => {}} height={400} minSnapHeight={200}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    const panel = await waitFor(() => screen.getByTestId('expo-ui-bottom-sheet'));
    const capture = jest.fn();
    (panel as HTMLElement).setPointerCapture = capture;

    act(() => {
      dispatchPointer(panel, 'pointerdown', { pointerId: 1, clientY: 100, button: 0 });
    });
    expect(capture).not.toHaveBeenCalled();

    act(() => {
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientY: 104 });
    });
    expect(capture).not.toHaveBeenCalled();

    act(() => {
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientY: 120 });
    });
    expect(capture).toHaveBeenCalledWith(1);
  });

  it('should fire click on a non-button child when the pointer does not drag', async () => {
    const onClick = jest.fn();
    const onOpenChange = jest.fn();
    const onDragEnd = jest.fn();
    render(
      <BottomSheetDialog
        open
        onOpenChange={onOpenChange}
        onDragEnd={onDragEnd}
        height={400}
        minSnapHeight={200}>
        <div onClick={onClick}>Row</div>
      </BottomSheetDialog>
    );

    const row = await waitFor(() => screen.getByText('Row'));
    act(() => {
      dispatchPointer(row, 'pointerdown', { pointerId: 1, clientY: 100, button: 0 });
      dispatchPointer(window, 'pointerup', { pointerId: 1, clientY: 100 });
      row.click();
    });

    expect(onClick).toHaveBeenCalled();
    expect(onDragEnd).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('should translate the sheet instead of changing height while dragging down', async () => {
    render(
      <BottomSheetDialog open onOpenChange={() => {}} height={400} minSnapHeight={200}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    const panel = await waitFor(() => screen.getByTestId('expo-ui-bottom-sheet'));
    expect(panel.style.height).toBe('400px');

    act(() => {
      dispatchPointer(panel, 'pointerdown', { pointerId: 1, clientY: 100, button: 0 });
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientY: 180 });
    });

    expect(panel.style.height).toBe('400px');
    expect(panel.style.transform).toContain('translateY(80px)');
  });

  it('should dismiss a sheet without snap points after dragging past half its height', async () => {
    const onOpenChange = jest.fn();
    render(
      <BottomSheetDialog open onOpenChange={onOpenChange} height={400}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    const panel = await waitFor(() => screen.getByTestId('expo-ui-bottom-sheet'));
    act(() => {
      dispatchPointer(panel, 'pointerdown', { pointerId: 1, clientY: 100, button: 0 });
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientY: 320 });
      dispatchPointer(window, 'pointerup', { pointerId: 1, clientY: 320 });
    });

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('should not dismiss a sheet without snap points after a short drag', async () => {
    const onOpenChange = jest.fn();
    const onDragEnd = jest.fn();
    render(
      <BottomSheetDialog open onOpenChange={onOpenChange} onDragEnd={onDragEnd} height={400}>
        <Text>Body</Text>
      </BottomSheetDialog>
    );

    const panel = await waitFor(() => screen.getByTestId('expo-ui-bottom-sheet'));
    act(() => {
      dispatchPointer(panel, 'pointerdown', { pointerId: 1, clientY: 100, button: 0 });
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientY: 180 });
      dispatchPointer(window, 'pointerup', { pointerId: 1, clientY: 180 });
    });

    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onDragEnd).toHaveBeenCalledWith(320);
  });
});
