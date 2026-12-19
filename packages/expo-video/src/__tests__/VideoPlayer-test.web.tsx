/** @jest-environment jsdom */

import { render } from '@testing-library/react';

import VideoPlayer from '../VideoPlayer.web';
import VideoView from '../VideoView.web';

const SOURCE = { uri: 'https://example.com/video.mp4' };

beforeEach(() => {
  jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('plays the video when play() was called before the view mounted', () => {
  const player = new VideoPlayer(SOURCE);
  player.play();

  const { container } = render(<VideoView player={player} />);
  const video = container.querySelector('video')!;

  expect(jest.mocked(HTMLMediaElement.prototype.play).mock.contexts).toContain(video);
});

it('does not play the video when pause() was called after play() before the view mounted', () => {
  const player = new VideoPlayer(SOURCE);
  player.play();
  player.pause();

  render(<VideoView player={player} />);

  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
});

it('does not report playing after replace() when no video plays', () => {
  const player = new VideoPlayer(SOURCE);
  player.replace({ uri: 'https://example.com/other.mp4' });
  expect(player.playing).toBe(false);

  render(<VideoView player={player} />);
  player.replace(null);
  expect(player.playing).toBe(false);
});

it('moves the audio to another view when the view that plays the audio unmounts', () => {
  const player = new VideoPlayer(SOURCE);
  const audioContext = { destination: { name: 'destination' } } as unknown as AudioContext;
  const zeroGainNode = { name: 'zero gain' } as unknown as GainNode;
  const createAudioNode = () =>
    ({ connect: jest.fn(), disconnect: jest.fn() }) as unknown as MediaElementAudioSourceNode;
  const lastConnection = (node: MediaElementAudioSourceNode) =>
    jest.mocked(node.connect).mock.calls.at(-1)?.[0];
  const [firstVideo, secondVideo] = [
    document.createElement('video'),
    document.createElement('video'),
  ];
  const [firstNode, secondNode] = [createAudioNode(), createAudioNode()];

  // The same calls and order as the effect of `VideoView` and its cleanup.
  player.mountVideoView(firstVideo);
  player.mountAudioNode(audioContext, zeroGainNode, firstNode);
  player.mountVideoView(secondVideo);
  player.mountAudioNode(audioContext, zeroGainNode, secondNode);
  expect(lastConnection(firstNode)).toBe(audioContext.destination);
  expect(lastConnection(secondNode)).toBe(zeroGainNode);

  player.unmountVideoView(firstVideo);
  player.unmountAudioNode(firstVideo, audioContext, firstNode);

  expect(lastConnection(secondNode)).toBe(audioContext.destination);
});
