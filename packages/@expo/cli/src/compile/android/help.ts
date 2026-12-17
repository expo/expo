import chalk from 'chalk';

export function getHelp(includeOptions = true): string {
  return [
    ...(includeOptions ? ['', chalk`  {bold Info}`] : [chalk`  {bold android}`]),
    '    Build the Android app binary locally',
    '',
    ...(includeOptions
      ? [
          chalk`  {bold Usage}`,
          chalk`    {dim $} npx expo compile:android`,
          '',
          chalk`  {bold Options}`,
          '    --dev                    Build in development mode',
          '    --prod                   Build in production mode (default)',
          '    --device <device>        Serial or name of a connected device. Builds only its ABI',
          '    --arch <archs>           Comma-separated ABIs to build for. Overrides the device ABI',
          '    --output-dir <dir>       Directory to copy the built app to',
          '    --output-type <apk|aab>  Type of app binary to build',
          "    --no-build-cache         Build without Gradle's build cache",
          '    --port <port>            Dev server port the app connects to. Default: 8081',
          '    -h, --help               Usage info',
          '',
        ]
      : []),
    '  Build the app in development mode:',
    chalk`    {dim $} npx expo compile:android --dev`,
    '',
    '  Copy the built app into a folder in your project:',
    chalk`    {dim $} npx expo compile:android --dev --output-dir ./build`,
    '',
  ].join('\n');
}
