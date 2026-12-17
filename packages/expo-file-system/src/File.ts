import { UnavailabilityError, uuid, type EventSubscription } from 'expo-modules-core';
import { Platform } from 'react-native';

import { Directory } from './Directory';
import ExpoFileSystem from './ExpoFileSystem';
import {
  FileMode,
  type FileCanPreviewOptions,
  type FilePreviewOptions,
  type FilePreviewCollectionOptions,
  type PickFileOptions,
  type PickMultipleFilesOptions,
  type PickMultipleFilesResult,
  type PickSingleFileOptions,
  type PickSingleFileResult,
} from './File.types';
import { FileHandle } from './FileHandle';
import { FileSlice } from './FileSlice';
import {
  type WatchEvent,
  type WatchOptions,
  type WatchSubscription,
} from './FileSystemWatcher.types';
import { DownloadTask, UploadTask } from './NetworkTasks';
import {
  type DownloadOptions,
  type DownloadProgress,
  type DownloadTaskOptions,
  type UploadOptions,
  type UploadResult,
} from './NetworkTasks.types';
import { Paths } from './Paths';
import { FileSystemWatcher } from './internal/FileSystemWatcher';
import { FileSystemReadableStreamSource, FileSystemWritableSink } from './internal/streams';

/**
 * Represents a file on the filesystem.
 *
 * A `File` instance can be created for any path, and does not need to exist on the filesystem during creation.
 *
 * The constructor accepts an array of strings that are joined to create the file URI. The first argument can also be a `Directory` instance (like `Paths.cache`) or a `File` instance (which creates a new reference to the same file).
 * @example
 * ```ts
 * const file = new File(Paths.cache, "subdirName", "file.txt");
 * ```
 */
export class File extends ExpoFileSystem.FileSystemFile implements Blob {
  /**
   * Checks whether every supplied local file can be previewed.
   * Android resolves to `false` for more than one file. Only iOS previews multiple files.
   * An array with one file behaves like a single `File`.
   * Rejects empty arrays and invalid arguments.
   * @platform ios
   * @platform android
   *
   * @example
   * ```ts
   * const files = [new File(Paths.cache, 'report.pdf'), new File(Paths.cache, 'notes.txt')];
   * const canPreviewAll = await File.canPreview(files);
   * ```
   */
  static async canPreview(input: File | File[], options?: FileCanPreviewOptions): Promise<boolean> {
    const files = normalizePreviewFiles(input);
    validateCollectionPreviewOptions(files, options);
    if (files.length === 1) {
      return files[0]!.canPreview(options);
    }
    if (Platform.OS !== 'ios' || Platform.isTV) {
      return false;
    }
    if (!ExpoFileSystem.canPreview) {
      throw new UnavailabilityError('expo-file-system', 'File.canPreview');
    }
    return ExpoFileSystem.canPreview(files);
  }

  /**
   * Previews local files in the supplied order, starting at `initialIndex` (default `0`).
   * Android rejects more than one file. Only iOS previews multiple files.
   * An array with one file behaves like a single `File`.
   * Rejects if you pass `title` or `mimeType` with more than one file.
   * Also rejects empty arrays, an invalid `initialIndex`, and files that cannot be previewed.
   * Resolves at presentation or handoff to another app, not when the viewer closes.
   * @platform ios
   * @platform android
   *
   * @example
   * ```ts
   * // The files must exist before previewing.
   * const files = [new File(Paths.cache, 'report.pdf'), new File(Paths.cache, 'notes.txt')];
   * if (await File.canPreview(files)) {
   *   await File.preview(files, { initialIndex: 1 });
   * }
   * ```
   */
  static async preview(
    input: File | File[],
    options?: FilePreviewOptions & FilePreviewCollectionOptions
  ): Promise<void> {
    const files = normalizePreviewFiles(input);
    const initialIndex = options?.initialIndex ?? 0;
    if (!Number.isInteger(initialIndex) || initialIndex < 0 || initialIndex >= files.length) {
      throw new RangeError('initialIndex must be an integer within the preview collection.');
    }
    validateCollectionPreviewOptions(files, options);
    if (files.length === 1) {
      return files[0]!.preview({ title: options?.title, mimeType: options?.mimeType });
    }
    if (Platform.OS !== 'ios' || Platform.isTV || !ExpoFileSystem.preview) {
      throw new UnavailabilityError('expo-file-system', 'File.preview (multiple files)');
    }
    return ExpoFileSystem.preview(files, initialIndex);
  }

  /**
   * A static method that downloads a file from the network.
   *
   * On Android, the response body streams directly into the target file. If the download fails after
   * it starts, a partially written file may remain at the destination. On iOS, the download first
   * completes in a temporary location and the file is moved into place only after success, so no
   * file is left behind when the request fails.
   *
   * @param url - The URL of the file to download.
   * @param destination - The destination directory or file. If a directory is provided, the resulting filename will be determined based on the response headers.
   * @param options - Download options. When the destination already contains a file, the promise rejects with a `DestinationAlreadyExists` error unless `options.idempotent` is set to `true`. With `idempotent: true`, the download overwrites the existing file instead of failing.
   *
   * @returns A promise that resolves to the downloaded file. When the server responds with
   * a non-2xx HTTP status, the promise rejects with an `UnableToDownload` error whose
   * message includes the status code. No file is created in that scenario.
   *
   * @example
   * ```ts
   * const file = await File.downloadFileAsync("https://example.com/image.png", new Directory(Paths.document));
   * ```
   */
  static downloadFileAsync: (
    url: string,
    destination: Directory | File,
    options?: DownloadOptions
  ) => Promise<File>;

  /**
   * Opens the system file picker for selecting a single file.
   *
   * This overload requires `options.multipleFiles` to be `undefined` or `false`.
   *
   * @param options File picker options.
   */
  static pickFileAsync(options?: PickSingleFileOptions): Promise<PickSingleFileResult>;
  /**
   * Opens the system file picker for selecting multiple files.
   *
   * This overload requires `options.multipleFiles` to be `true`.
   *
   * @param options File picker options.
   *
   * @example
   * ```ts
   * const result = await File.pickFileAsync({
   *   multipleFiles: true,
   *   mimeTypes: ['image/*', 'application/pdf'],
   * });
   *
   * if (!result.canceled) {
   *   for (const file of result.result) {
   *     console.log(file.uri);
   *   }
   * }
   * ```
   */
  static pickFileAsync(options?: PickMultipleFilesOptions): Promise<PickMultipleFilesResult>;
  /**
   * A static method that opens a file picker to select a single file of specified type. On iOS, it returns a temporary copy of the file leaving the original file untouched.
   *
   * Selecting multiple files is not supported yet.
   *
   * @deprecated Use `pickFileAsync({initialUri, mimeTypes: mimeType})` instead.
   * @param initialUri An optional URI pointing to an initial folder on which the file picker is opened.
   * @param mimeType A mime type that is used to filter out files that can be picked out.
   * @returns A `File` instance or an array of `File` instances.
   */
  static pickFileAsync(initialUri?: string, mimeType?: string): Promise<File | File[]>;
  static async pickFileAsync(
    initialUriOrOptions?: string | PickFileOptions,
    mimeType?: string
  ): Promise<File | File[] | PickSingleFileResult | PickMultipleFilesResult> {
    const { options, usingOldAPI } = parsePickFileOptions(initialUriOrOptions, mimeType);
    try {
      if (options.multipleFiles) {
        const files = await ExpoFileSystem.pickFileAsync(options);
        return { result: files.map((file) => new File(file.uri)), canceled: false };
      }
      const file = await ExpoFileSystem.pickFileAsync(options);
      if (usingOldAPI) {
        return new File(file.uri);
      }
      return {
        result: new File(file.uri),
        canceled: false,
      };
    } catch (e) {
      if (usingOldAPI) {
        throw e;
      }
      return {
        result: null,
        canceled: true,
      };
    }
  }

  /**
   * Creates an instance of a file. It can be created for any path, and does not need to exist on the filesystem during creation.
   *
   * The constructor accepts an array of strings that are joined to create the file URI. The first argument can also be a `Directory` instance (like `Paths.cache`) or a `File` instance (which creates a new reference to the same file).
   * @param uris An array of: `file:///` string URIs, `File` instances, and `Directory` instances representing an arbitrary location on the file system.
   * @example
   * ```ts
   * const file = new File(Paths.cache, "subdirName", "file.txt");
   * ```
   */
  constructor(...uris: (string | File | Directory)[]) {
    super(Paths.join(...uris));
    this.validatePath();
  }

  /*
   * Directory containing the file.
   */
  get parentDirectory() {
    return new Directory(Paths.dirname(this.uri));
  }

  /**
   * File extension.
   * @example '.png'
   */
  get extension() {
    return Paths.extname(this.uri);
  }

  /**
   * File name. Includes the extension.
   */
  get name() {
    return Paths.basename(this.uri);
  }

  /**
   * Returns a `FileHandle` object that can be used to read and write data to the file.
   *
   * @param mode - The {@link FileMode} to use.
   * - On **Android**, SAF `content://` URIs do not support `ReadWrite` mode.
   * - **Defaults**:
   *   - For SAF `content://` URIs, the default is `FileMode.ReadOnly`.
   *   - For standard `file://` URIs, the default is `FileMode.ReadWrite`.
   *
   * @throws Error if the file does not exist or cannot be opened.
   */
  open(mode?: FileMode): FileHandle {
    return new FileHandle(super.openHandle(mode), mode);
  }

  /**
   * Creates a `ReadableStream` that reads from this file using a `FileHandle` internally.
   *
   * The stream reads in 1024-byte chunks by default. The underlying file handle is
   * closed automatically when the stream is fully consumed or cancelled.
   *
   * @return A byte-oriented `ReadableStream` backed by this file.
   */
  readableStream() {
    return new ReadableStream(new FileSystemReadableStreamSource(this.open(FileMode.ReadOnly)));
  }

  /**
   * Creates a `WritableStream` that writes to this file using a `FileHandle` internally.
   *
   * The underlying file handle is closed automatically when the stream is closed or aborted.
   *
   * @return A `WritableStream` that accepts `Uint8Array` chunks.
   */
  writableStream() {
    return new WritableStream<Uint8Array>(
      new FileSystemWritableSink(this.open(FileMode.WriteOnly))
    );
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    const bytes = await this.bytes();
    return bytes.buffer as ArrayBuffer;
  }

  async json(): Promise<any> {
    return JSON.parse(await this.text());
  }

  async formData(): ReturnType<Response['formData']> {
    return new Response(await this.arrayBuffer(), {
      headers: this.type ? { 'Content-Type': this.type } : undefined,
    }).formData();
  }

  /**
   * Returns a `ReadableStream` for this file. This is an alias for `readableStream()`
   * and implements the `Blob.stream()` interface.
   *
   * @return A byte-oriented `ReadableStream` backed by this file.
   */
  stream(): ReadableStream<Uint8Array<ArrayBuffer>> {
    return this.readableStream();
  }

  slice(start?: number, end?: number, contentType?: string): Blob {
    const fileSize = this.size ?? 0;
    const relStart =
      start == null ? 0 : start < 0 ? Math.max(fileSize + start, 0) : Math.min(start, fileSize);
    const relEnd =
      end == null ? fileSize : end < 0 ? Math.max(fileSize + end, 0) : Math.min(end, fileSize);
    return new FileSlice(this, relStart, Math.max(relStart, relEnd), contentType ?? this.type);
  }

  /**
   * Determines whether the platform can preview this file.
   *
   * On iOS, this checks whether Quick Look can preview the file. On Android, this checks whether
   * an installed app can handle the preview intent for the file's MIME type.
   * Invalid files and files the app cannot read reject instead of returning `false`. If the file
   * does not exist, the promise resolves to `false`.
   *
   * @param options Preview options.
   * @returns A promise that resolves to `true` if the file can be previewed, and `false` otherwise.
   * @platform android
   * @platform ios
   */
  canPreview(options?: FileCanPreviewOptions): Promise<boolean> {
    return super.canPreview(options ?? {});
  }

  /**
   * Opens this file with the platform's file preview flow.
   *
   * On iOS, this presents Quick Look. On Android, this starts an `ACTION_VIEW` intent.
   * The promise resolves once the preview has been presented or handed off to another app.
   * The promise rejects if the file does not exist or cannot be previewed.
   *
   * @param options Preview options.
   * @platform android
   * @platform ios
   */
  preview(options?: FilePreviewOptions): Promise<void> {
    return super.preview(options ?? {});
  }

  /**
   * Uploads this file to a server and starts the request immediately.
   *
   * The promise resolves with the HTTP response metadata and body for any completed response,
   * including non-2xx status codes. It is rejected only when the file cannot be read, the
   * request fails, or the upload is cancelled.
   *
   * @param url The URL to upload the file to.
   * @param options Upload options.
   * @returns A promise that resolves to the upload result.
   */
  upload(url: string, options?: UploadOptions): Promise<UploadResult> {
    return new UploadTask(this, url, options).uploadAsync();
  }

  /**
   * Creates an upload task for this file without starting it.
   *
   * Call `uploadAsync()` on the returned task to start the upload. Use this when you need to
   * inspect task state, cancel the upload, or subscribe to progress manually.
   *
   * @param url The URL to upload the file to.
   * @param options Upload options.
   * @returns An upload task that can be started with `uploadAsync()`.
   *
   * @example
   * ```ts
   * const file = new File(Paths.document, 'photo.jpg');
   * const task = file.createUploadTask('https://example.com/upload', {
   *   uploadType: UploadType.MULTIPART,
   *   onProgress: ({ bytesSent, totalBytes }) => {
   *     console.log(`${bytesSent} / ${totalBytes}`);
   *   },
   * });
   *
   * const result = await task.uploadAsync();
   * ```
   */
  createUploadTask(url: string, options?: UploadOptions): UploadTask {
    return new UploadTask(this, url, options);
  }

  /**
   * Creates a download task without starting it.
   *
   * Call `downloadAsync()` on the returned task to start the download. Use this when you need
   * pause/resume support, task state, cancellation, or manual progress subscriptions.
   *
   * @param url The URL of the file to download.
   * @param destination The destination file or directory. If a directory is provided, the
   * resulting filename is determined from the response headers or URL.
   * @param options Download task options.
   * @returns A download task that can be started with `downloadAsync()`.
   *
   * @example
   * ```ts
   * const destination = new File(Paths.document, 'video.mp4');
   * const task = File.createDownloadTask('https://example.com/video.mp4', destination, {
   *   onProgress: ({ bytesWritten, totalBytes }) => {
   *     console.log(`${bytesWritten} / ${totalBytes}`);
   *   },
   * });
   *
   * const file = await task.downloadAsync();
   * ```
   */
  static createDownloadTask(
    url: string,
    destination: File | Directory,
    options?: DownloadTaskOptions
  ): DownloadTask {
    return new DownloadTask(url, destination, options);
  }

  /**
   * Watches this file for changes on the filesystem.
   *
   * The watcher automatically stops when the file is deleted or renamed. To stop watching manually,
   * call `remove()` on the returned subscription.
   *
   * @param callback Invoked when a change is detected. Receives a `WatchEvent` describing what changed.
   * @param options Configuration for debouncing and filtering events.
   * @return A subscription handle. Call `remove()` to stop watching.
   *
   * @example
   * ```ts
   * const file = new File(Paths.cache, 'data.json');
   * const subscription = file.watch((event) => {
   *   console.log(`File ${event.type}`);
   * });
   *
   * // Later, stop watching:
   * subscription.remove();
   * ```
   */
  watch(callback: (event: WatchEvent<File>) => void, options?: WatchOptions): WatchSubscription {
    return new FileSystemWatcher<File>(this.uri, callback, options, (uri) => new File(uri));
  }
}

function createAbortError(reason?: unknown): Error {
  const error = new Error(typeof reason === 'string' ? reason : 'The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

// Cannot use `static` keyword in class declaration because of a runtime error.
File.downloadFileAsync = async function downloadFileAsync(
  url: string,
  to: File | Directory,
  options?: DownloadOptions
) {
  const needsUuid = options?.onProgress || options?.signal;
  const downloadUuid = needsUuid ? uuid.v4() : undefined;

  let subscription: EventSubscription | undefined;
  let abortHandler: (() => void) | undefined;
  let lastProgress: DownloadProgress | undefined;

  try {
    if (options?.signal?.aborted) {
      throw createAbortError(options.signal.reason);
    }

    if (downloadUuid && options?.onProgress) {
      subscription = ExpoFileSystem.addListener('downloadProgress', (event) => {
        if (event.uuid === downloadUuid) {
          lastProgress = event.data;
          options.onProgress!(lastProgress);
        }
      });
    }

    if (downloadUuid && options?.signal) {
      abortHandler = () => {
        ExpoFileSystem.cancelDownloadAsync(downloadUuid);
      };
      options.signal.addEventListener('abort', abortHandler, { once: true });
    }

    const outputURI = await ExpoFileSystem.downloadFileAsync(url, to, options, downloadUuid);
    const file = new File(outputURI);
    const fileSize = file.size ?? 0;
    if (
      options?.onProgress &&
      fileSize > 0 &&
      (lastProgress?.bytesWritten !== fileSize || lastProgress?.totalBytes !== fileSize)
    ) {
      options.onProgress({ bytesWritten: fileSize, totalBytes: fileSize });
    }
    return file;
  } catch (error: any) {
    if (options?.signal?.aborted) {
      throw createAbortError(options.signal.reason);
    }
    throw error;
  } finally {
    subscription?.remove();
    if (abortHandler && options?.signal) {
      options.signal.removeEventListener('abort', abortHandler);
    }
  }
};

/**
 * Used to parse different APIs merged together.
 * @hidden
 */
function parsePickFileOptions(
  initialUriOrOptions?: string | PickFileOptions,
  mimeType?: string
): { options: PickFileOptions; usingOldAPI: boolean } {
  if (typeof initialUriOrOptions === 'object') {
    return { options: initialUriOrOptions, usingOldAPI: false };
  }
  return {
    options: {
      initialUri: initialUriOrOptions,
      mimeTypes: mimeType,
      multipleFiles: false,
    },
    usingOldAPI: mimeType !== undefined || typeof initialUriOrOptions === 'string',
  };
}

function normalizePreviewFiles(input: File | File[]): File[] {
  const files = Array.isArray(input) ? [...input] : [input];
  if (files.length === 0) {
    throw new RangeError('At least one file is required for a preview.');
  }
  for (const file of files) {
    if (!(file instanceof ExpoFileSystem.FileSystemFile)) {
      throw new TypeError('Preview input must contain File instances.');
    }
  }
  return files;
}

function validateCollectionPreviewOptions(files: File[], options?: FilePreviewOptions): void {
  if (files.length > 1 && (options?.title !== undefined || options?.mimeType !== undefined)) {
    throw new TypeError('title and mimeType are only supported for single-file previews.');
  }
}
