import { act, render, screen } from '@testing-library/react-native';

import type { Manifest, UpdatesNativeStateMachineContext } from '../Updates.types';
import { emitTestStateChangeEvent, resetLatestContext } from '../UpdatesEmitter';
import { UpdateInfoType } from '../UseUpdates.types';
import { updateFromManifest, updatesStateFromContext } from '../UseUpdatesUtils';
import UseUpdatesTestApp from './UseUpdatesTestApp';

type UpdatesNativeStateChangeTestEvent = {
  context: UpdatesNativeStateMachineContext & {
    lastCheckForUpdateTimeString?: string;
  };
};

jest.mock('../ExpoUpdates');

describe('useUpdates()', () => {
  describe('Component tests', () => {
    const mockDate = new Date();
    const mockManifest = {
      id: '0000-2222',
      createdAt: mockDate.toISOString(),
      runtimeVersion: '1.0.0',
      launchAsset: {
        url: 'testUrl',
      },
      assets: [],
      metadata: {},
    };
    const mockError = { name: 'UpdatesError', code: 'ERR_TEST', message: 'test message' };
    const isCheckingEvent: UpdatesNativeStateChangeTestEvent = {
      context: {
        isStartupProcedureRunning: false,
        isUpdateAvailable: false,
        isUpdatePending: false,
        isRestarting: false,
        restartCount: 0,
        isChecking: true,
        isDownloading: false,
        lastCheckForUpdateTimeString: mockDate.toISOString(),
        sequenceNumber: 0,
        downloadProgress: 0,
      },
    };
    const updateAvailableEvent: UpdatesNativeStateChangeTestEvent = {
      context: {
        isStartupProcedureRunning: false,
        isUpdateAvailable: true,
        isUpdatePending: false,
        isRestarting: false,
        restartCount: 0,
        isChecking: false,
        isDownloading: false,
        latestManifest: mockManifest,
        lastCheckForUpdateTimeString: mockDate.toISOString(),
        sequenceNumber: 1,
        downloadProgress: 0,
      },
    };
    const updateUnavailableEvent: UpdatesNativeStateChangeTestEvent = {
      context: {
        isStartupProcedureRunning: false,
        isUpdateAvailable: false,
        isUpdatePending: false,
        isRestarting: false,
        restartCount: 0,
        isChecking: false,
        isDownloading: false,
        lastCheckForUpdateTimeString: mockDate.toISOString(),
        sequenceNumber: 1,
        downloadProgress: 0,
      },
    };
    const checkErrorEvent: UpdatesNativeStateChangeTestEvent = {
      context: {
        isStartupProcedureRunning: false,
        isUpdateAvailable: false,
        isUpdatePending: false,
        isRestarting: false,
        restartCount: 0,
        isChecking: false,
        isDownloading: false,
        checkError: mockError,
        lastCheckForUpdateTimeString: mockDate.toISOString(),
        sequenceNumber: 1,
        downloadProgress: 0,
      },
    };
    const isDownloadingEvent: UpdatesNativeStateChangeTestEvent = {
      context: {
        isStartupProcedureRunning: false,
        isUpdateAvailable: false,
        isUpdatePending: false,
        isRestarting: false,
        restartCount: 0,
        isChecking: false,
        isDownloading: true,
        lastCheckForUpdateTimeString: mockDate.toISOString(),
        sequenceNumber: 0,
        downloadProgress: 0,
      },
    };
    const updateDownloadedEvent: UpdatesNativeStateChangeTestEvent = {
      context: {
        isStartupProcedureRunning: false,
        isUpdateAvailable: true,
        isUpdatePending: true,
        isRestarting: false,
        restartCount: 0,
        isChecking: false,
        isDownloading: false,
        latestManifest: mockManifest,
        downloadedManifest: mockManifest,
        lastCheckForUpdateTimeString: mockDate.toISOString(),
        sequenceNumber: 1,
        downloadProgress: 0,
      },
    };
    const downloadErrorEvent: UpdatesNativeStateChangeTestEvent = {
      context: {
        isStartupProcedureRunning: false,
        isUpdateAvailable: false,
        isUpdatePending: false,
        isRestarting: false,
        restartCount: 0,
        isChecking: false,
        isDownloading: false,
        downloadError: mockError,
        lastCheckForUpdateTimeString: mockDate.toISOString(),
        sequenceNumber: 1,
        downloadProgress: 0,
      },
    };
    const updateAvailableWithRollbackEvent: UpdatesNativeStateChangeTestEvent = {
      context: {
        isStartupProcedureRunning: false,
        isUpdateAvailable: true,
        isUpdatePending: false,
        isRestarting: false,
        restartCount: 0,
        isChecking: false,
        isDownloading: false,
        rollback: {
          commitTime: mockDate.toISOString(),
        },
        lastCheckForUpdateTimeString: mockDate.toISOString(),
        sequenceNumber: 1,
        downloadProgress: 0,
      },
    };

    beforeEach(() => {
      resetLatestContext();
    });

    it('Shows currently running info', async () => {
      await render(<UseUpdatesTestApp />);
      const updateIdView = await screen.findByTestId('currentlyRunning_updateId');
      expect(updateIdView).toHaveTextContent('0000-1111');
      const createdAtView = await screen.findByTestId('currentlyRunning_createdAt');
      expect(createdAtView).toHaveTextContent('2023-03-26T04:58:02.560Z');
      const channelView = await screen.findByTestId('currentlyRunning_channel');
      expect(channelView).toHaveTextContent('main');
    }, 8000);

    it('Shows available update after receiving state change', async () => {
      await render(<UseUpdatesTestApp />);
      await act(async () => {
        emitTestStateChangeEvent(isCheckingEvent);
      });
      await act(async () => {
        emitTestStateChangeEvent(updateAvailableEvent);
      });
      const updateIdView = await screen.findByTestId('availableUpdate_updateId');
      expect(updateIdView).toHaveTextContent('0000-2222');
      const lastCheckForUpdateTimeView = await screen.findByTestId('lastCheckForUpdateTime');
      expect(lastCheckForUpdateTimeView).toHaveTextContent(
        // truncate the fractional part of the seconds value in the time
        mockDate.toISOString().substring(0, 19)
      );
      const isUpdateAvailableView = await screen.findByTestId('isUpdateAvailable');
      expect(isUpdateAvailableView).toHaveTextContent('true');
    });

    it('Shows no available update after receiving state change', async () => {
      await render(<UseUpdatesTestApp />);
      await act(async () => {
        emitTestStateChangeEvent(isCheckingEvent);
      });
      await act(async () => {
        emitTestStateChangeEvent(updateUnavailableEvent);
      });
      const updateIdView = await screen.findByTestId('availableUpdate_updateId');
      // No update so text is empty
      expect(updateIdView).toHaveTextContent('');
      const lastCheckForUpdateTimeView = await screen.findByTestId('lastCheckForUpdateTime');
      expect(lastCheckForUpdateTimeView).toHaveTextContent(
        // truncate the fractional part of the seconds value in the time
        mockDate.toISOString().substring(0, 19)
      );
      const isUpdateAvailableView = await screen.findByTestId('isUpdateAvailable');
      expect(isUpdateAvailableView).toHaveTextContent('false');
    });

    it('Handles error in checkForUpdate()', async () => {
      await render(<UseUpdatesTestApp />);
      await act(async () => {
        emitTestStateChangeEvent(isCheckingEvent);
      });
      await act(async () => {
        emitTestStateChangeEvent(checkErrorEvent);
      });
      const errorView = await screen.findByTestId('checkError');
      expect(errorView).toHaveTextContent('test message');
      const isUpdateAvailableView = await screen.findByTestId('isUpdateAvailable');
      expect(isUpdateAvailableView).toHaveTextContent('false');
    });

    it('Shows downloaded update after receiving state change', async () => {
      await render(<UseUpdatesTestApp />);
      await act(async () => {
        emitTestStateChangeEvent(isDownloadingEvent);
      });
      await act(async () => {
        emitTestStateChangeEvent(updateDownloadedEvent);
      });
      const isUpdateAvailableView = await screen.findByTestId('isUpdateAvailable');
      expect(isUpdateAvailableView).toHaveTextContent('true');
      const updateIdView = await screen.findByTestId('downloadedUpdate_updateId');
      expect(updateIdView).toHaveTextContent('0000-2222');
      const isUpdatePendingView = await screen.findByTestId('isUpdatePending');
      expect(isUpdatePendingView).toHaveTextContent('true');
    });

    it('Shows a state change that arrives between the first render and the listener', async () => {
      // This component renders after the hook, so its event comes before the hook's effect runs.
      let emitted = false;
      const EmitDuringFirstRender = () => {
        if (!emitted) {
          emitted = true;
          emitTestStateChangeEvent(updateDownloadedEvent);
        }
        return null;
      };
      await render(
        <>
          <UseUpdatesTestApp />
          <EmitDuringFirstRender />
        </>
      );
      const updateIdView = await screen.findByTestId('downloadedUpdate_updateId');
      expect(updateIdView).toHaveTextContent('0000-2222');
      const isUpdatePendingView = await screen.findByTestId('isUpdatePending');
      expect(isUpdatePendingView).toHaveTextContent('true');
    });

    it('Handles error during downloadUpdate()', async () => {
      await render(<UseUpdatesTestApp />);
      await act(async () => {
        emitTestStateChangeEvent(isDownloadingEvent);
      });
      await act(async () => {
        emitTestStateChangeEvent(downloadErrorEvent);
      });
      const errorView = await screen.findByTestId('downloadError');
      expect(errorView).toHaveTextContent('test message');
      const isUpdateAvailableView = await screen.findByTestId('isUpdateAvailable');
      expect(isUpdateAvailableView).toHaveTextContent('false');
      const isUpdatePendingView = await screen.findByTestId('isUpdatePending');
      expect(isUpdatePendingView).toHaveTextContent('false');
    });

    it('Handles rollback', async () => {
      await render(<UseUpdatesTestApp />);
      await act(async () => {
        emitTestStateChangeEvent(isCheckingEvent);
      });
      await act(async () => {
        emitTestStateChangeEvent(updateAvailableWithRollbackEvent);
      });
      const isUpdateAvailableView = await screen.findByTestId('isUpdateAvailable');
      expect(isUpdateAvailableView).toHaveTextContent('true');
      const isUpdatePendingView = await screen.findByTestId('isUpdatePending');
      expect(isUpdatePendingView).toHaveTextContent('false');
      const isRollbackView = await screen.findByTestId('isRollback');
      expect(isRollbackView).toHaveTextContent('true');
      const rollbackTimeView = await screen.findByTestId('rollbackTime');
      expect(rollbackTimeView).toHaveTextContent(
        // truncate the fractional part of the seconds value in the time
        mockDate.toISOString().substring(0, 19)
      );
    });
  });

  describe('Test individual methods', () => {
    const mockDate = new Date();
    const manifest: Manifest = {
      id: '0000-2222',
      createdAt: mockDate.toISOString(),
      runtimeVersion: '1.0.0',
      launchAsset: {
        url: 'testUrl',
      },
      assets: [],
      metadata: {},
    };

    it('updateFromManifest() with a manifest', () => {
      const result = updateFromManifest(manifest);
      expect(result?.updateId).toEqual('0000-2222');
      expect(result?.createdAt).toEqual(mockDate);
      expect(result?.manifest).toEqual(manifest);
    });

    it('updatesStateFromContext() omits downloadedUpdate for an unfetched rollback', () => {
      const state = updatesStateFromContext({
        isStartupProcedureRunning: false,
        isUpdateAvailable: true,
        isUpdatePending: false,
        isChecking: false,
        isDownloading: false,
        isRestarting: false,
        restartCount: 0,
        sequenceNumber: 1,
        downloadProgress: 0,
        rollback: { commitTime: mockDate.toISOString() },
      });

      expect(state.availableUpdate).toEqual({
        type: UpdateInfoType.ROLLBACK,
        createdAt: mockDate,
        manifest: undefined,
        updateId: undefined,
      });
      expect(state.downloadedUpdate).toBeUndefined();
    });

    it('updatesStateFromContext() sets downloadedUpdate for a fetched rollback', () => {
      const state = updatesStateFromContext({
        isStartupProcedureRunning: false,
        isUpdateAvailable: true,
        isUpdatePending: true,
        isChecking: false,
        isDownloading: false,
        isRestarting: false,
        restartCount: 0,
        sequenceNumber: 2,
        downloadProgress: 1,
        rollback: { commitTime: mockDate.toISOString() },
      });

      expect(state.downloadedUpdate).toEqual({
        type: UpdateInfoType.ROLLBACK,
        createdAt: mockDate,
        manifest: undefined,
        updateId: undefined,
      });
    });
  });
});
