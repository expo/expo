type WidgetRegistryEntry = {
  layout: string;
  initialProps?: Record<string, unknown>;
};

const widgets: Record<string, WidgetRegistryEntry> = {};
const noopWidget = {
  reload() {},
  isInstalledAsync() {
    return Promise.resolve(false);
  },
  updateTimeline() {},
  updateSnapshot() {},
  getTimeline() {
    return Promise.resolve([]);
  },
};
const noopLiveActivityFactory = {
  start() {
    return {};
  },
  getInstances() {
    return [];
  },
  addStartListener() {
    return { remove() {} };
  },
};

export function createWidget(name: string, layout: string, initialProps?: Record<string, unknown>) {
  widgets[name] = { layout };
  if (initialProps != null) {
    widgets[name].initialProps = initialProps;
  }
  return noopWidget;
}

export function createLiveActivity() {
  return noopLiveActivityFactory;
}

const noopCustomNotificationFactory = {
  post() {
    return Promise.resolve({});
  },
  get() {
    return Promise.resolve(null);
  },
  getActive() {
    return Promise.resolve([]);
  },
  cancelAll() {
    return Promise.resolve();
  },
};

export function createCustomNotification() {
  return noopCustomNotificationFactory;
}

export function addUserInteractionListener() {
  return { remove() {} };
}

export function addPushToStartTokenListener() {
  return { remove() {} };
}

export function after(date: Date) {
  return { after: date };
}

export function __expoWidgetsGetLayoutRegistry() {
  return {
    widgets: { ...widgets },
  };
}
