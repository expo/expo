import React from 'react';

export type ScreenConfig = {
  getComponent(): React.ComponentType<object> | (() => React.ReactElement);
  name: string;
  route?: string;
  hidden?: boolean;
  options?: object;
};
