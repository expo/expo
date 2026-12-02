import ExpoUI from './modules/expo-ui';

const nativeModuleStubs: Record<string, any> = { ExpoUI };

// The objects of `expo.packages`. List each view that `@expo/ui` registers for its package (a public `@ExpoView`).
const nativePackageStubs: Record<string, Record<string, any>> = {
  '@expo/ui': {
    AlertView: createViewStub('AlertView'),
    ArrangementViewView: createViewStub('ArrangementViewView'),
    BottomSheetView: createViewStub('BottomSheetView'),
    ColorPickerView: createViewStub('ColorPickerView'),
    ConcentricRectangleView: createViewStub('ConcentricRectangleView'),
    ConfirmationDialogView: createViewStub('ConfirmationDialogView'),
    ContentUnavailableView: createViewStub('ContentUnavailableView'),
    ContextMenu: createViewStub('ContextMenu'),
    ControlGroupView: createViewStub('ControlGroupView'),
    DatePickerView: createViewStub('DatePickerView'),
    DisclosureGroupView: createViewStub('DisclosureGroupView'),
    FormView: createViewStub('FormView'),
    GlassEffectContainerView: createViewStub('GlassEffectContainerView'),
    GridRowView: createViewStub('GridRowView'),
    GridView: createViewStub('GridView'),
    GroupView: createViewStub('GroupView'),
    LabeledContentView: createViewStub('LabeledContentView'),
    LazyHStackView: createViewStub('LazyHStackView'),
    LazyVStackView: createViewStub('LazyVStackView'),
    ListView: createViewStub('ListView'),
    MenuView: createViewStub('MenuView'),
    NamespaceView: createViewStub('NamespaceView'),
    NavigationLinkView: createViewStub('NavigationLinkView'),
    NavigationSplitViewView: createViewStub('NavigationSplitViewView'),
    NavigationStackView: createViewStub('NavigationStackView'),
    PickerView: createViewStub('PickerView'),
    PopoverView: createViewStub('PopoverView'),
    ScrollViewComponent: createViewStub('ScrollViewComponent'),
    SectionView: createViewStub('SectionView'),
    SliderView: createViewStub('SliderView'),
    StepperView: createViewStub('StepperView'),
    SwipeActionsView: createViewStub('SwipeActionsView'),
    SyncToggleView: createViewStub('SyncToggleView'),
    ToggleView: createViewStub('ToggleView'),
    ToolbarView: createViewStub('ToolbarView'),
  },
};

export function requireNativeModule(name: string) {
  return nativeModuleStubs[name] ?? {};
}

export function requireOptionalNative(packageName: string) {
  return nativePackageStubs[packageName] ?? null;
}

export function requireNativeView(moduleName: string, viewName: string) {
  return createViewStub(viewName);
}

function createViewStub(viewName: string) {
  const wrapper = {
    [viewName]: (props?: Record<string, any>) => {
      return {
        type: viewName,
        props: props || {},
      };
    },
  };
  return wrapper[viewName] as unknown as React.ComponentType<any>;
}
