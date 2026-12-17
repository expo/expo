import chalk from 'chalk';

export function getHelp(includeOptions = true): string {
  return [
    ...(includeOptions ? ['', chalk`  {bold Info}`] : [chalk`  {bold ios}`]),
    '    Build the iOS app binary locally',
    '',
    ...(includeOptions
      ? [
          chalk`  {bold Usage}`,
          chalk`    {dim $} npx expo compile:ios`,
          '',
          chalk`  {bold Options}`,
          '    --dev                    Build in development mode',
          '    --prod                   Build in production mode (default)',
          '    --device <device>        Simulator name or UDID to build the app for',
          '    --output-dir <dir>       Directory to copy the built app to',
          '    --output-type <app|ipa>  Type of app binary to build',
          '    --no-build-cache         Clean the Xcode build before building',
          '    --port <port>            Dev server port the app connects to. Default: 8081',
          '    -h, --help               Usage info',
          '',
        ]
      : []),
    '  Build the app in development mode:',
    chalk`    {dim $} npx expo compile:ios --dev`,
    '',
    '  Copy the built app into a folder in your project:',
    chalk`    {dim $} npx expo compile:ios --dev --output-dir ./build`,
    '',
  ].join('\n');
}
