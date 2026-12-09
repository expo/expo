import { jest } from '@jest/globals';
import { type PropsWithChildren } from 'react';

type ChatState = {
  error: string | null;
  isGeneratingAnswer: boolean;
  latest?: {
    status: 'streaming' | 'completed';
    answer: string;
    sources: { title: string; source_url: string }[];
  };
};

let isRequestActive = false;
const submitQuery = jest.fn((_question: string) => {
  if (isRequestActive) {
    return false;
  }
  isRequestActive = true;
  return true;
});
let chatState: ChatState;

jest.unstable_mockModule('@kapaai/react-sdk', () => ({
  KapaProvider: ({ children }: PropsWithChildren) => children,
  useChat: () => ({
    submitQuery,
    error: chatState.error,
    isGeneratingAnswer: chatState.isGeneratingAnswer,
    conversation: { getLatest: () => chatState.latest },
  }),
}));

const { askKapaAsync } = await import('./askDocs');

beforeEach(() => {
  submitQuery.mockClear();
  isRequestActive = false;
});

describe(askKapaAsync, () => {
  it('submits the question and resolves with the finished answer and its sources', async () => {
    chatState = {
      error: null,
      isGeneratingAnswer: false,
      latest: {
        status: 'completed',
        answer: 'Use expo-camera.',
        sources: [
          { title: 'Camera', source_url: 'https://docs.expo.dev/versions/latest/sdk/camera/' },
        ],
      },
    };

    const answer = await askKapaAsync('How do I add a camera?', new AbortController().signal);

    expect(submitQuery).toHaveBeenCalledTimes(1);
    expect(submitQuery).toHaveBeenCalledWith('How do I add a camera?');
    expect(submitQuery).toHaveReturnedWith(true);
    expect(answer).toEqual({
      answer: 'Use expo-camera.',
      sources: [{ title: 'Camera', url: 'https://docs.expo.dev/versions/latest/sdk/camera/' }],
    });
    await Promise.resolve();
    expect(document.body).toBeEmptyDOMElement();
  });

  it('rejects when Kapa reports an error', async () => {
    chatState = { error: 'captcha failed', isGeneratingAnswer: false };

    await expect(askKapaAsync('Hi', new AbortController().signal)).rejects.toMatchObject({
      message: 'Kapa could not answer: captcha failed',
      reason: 'kapa_error',
    });
  });

  it('rejects when the agent aborts while the answer is still streaming', async () => {
    chatState = {
      error: null,
      isGeneratingAnswer: true,
      latest: { status: 'streaming', answer: 'Use', sources: [] },
    };
    const controller = new AbortController();

    const pending = askKapaAsync('Hi', controller.signal);
    controller.abort(new Error('stopped'));

    await expect(pending).rejects.toThrow('stopped');
  });

  it('rejects with kapa_timeout when Kapa does not finish in time', async () => {
    jest.useFakeTimers();
    try {
      chatState = {
        error: null,
        isGeneratingAnswer: true,
        latest: { status: 'streaming', answer: 'Use', sources: [] },
      };

      const pending = askKapaAsync('Hi', new AbortController().signal);
      jest.advanceTimersByTime(60_000);

      await expect(pending).rejects.toMatchObject({
        message: 'Kapa did not answer within 60 seconds.',
        reason: 'kapa_timeout',
      });
    } finally {
      jest.useRealTimers();
    }
  });
});
