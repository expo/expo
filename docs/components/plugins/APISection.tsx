import { useEffect } from 'react';

import { listMissingHashLinkTargets } from '~/common/utilities';
import {
  ClassDefinitionData,
  DefaultPropsDefinitionData,
  GeneratedData,
  PropData,
  TypeDefinitionData,
  TypeDocKind,
} from '~/components/plugins/api/APIDataTypes';
import APISectionClasses from '~/components/plugins/api/APISectionClasses';
import APISectionComponents from '~/components/plugins/api/APISectionComponents';
import {
  COMPONENT_TYPE_NAMES,
  deriveComponentsFromProps,
} from '~/components/plugins/api/APISectionCompoundNames';
import APISectionConstants from '~/components/plugins/api/APISectionConstants';
import APISectionEnums from '~/components/plugins/api/APISectionEnums';
import APISectionInterfaces from '~/components/plugins/api/APISectionInterfaces';
import APISectionMethods from '~/components/plugins/api/APISectionMethods';
import APISectionNamespaces from '~/components/plugins/api/APISectionNamespaces';
import APISectionProps from '~/components/plugins/api/APISectionProps';
import APISectionTypes from '~/components/plugins/api/APISectionTypes';
import {
  APISectionPackageContext,
  getCommentContent,
  getPossibleComponentPropsNames,
  unwrapPropsWithChildren,
} from '~/components/plugins/api/APISectionUtils';
import { type ApiSectionData, useApiSectionData } from '~/providers/api-data';
import { usePageApiVersion } from '~/providers/page-api-version';
import versions from '~/public/static/constants/versions.json' with { type: 'json' };
import { WithTestRequire } from '~/types/common';
import { P } from '~/ui/components/Text';

const { LATEST_VERSION } = versions;

type Props = {
  packageName?: string | string[];
  apiName?: string;
  forceVersion?: string;
  headersMapping?: Record<string, string>;
} & WithTestRequire;

type ApiDataEntry = GeneratedData | PropData;

const filterDataByKind = <T extends { kind?: TypeDocKind }>(
  entries: T[] = [],
  kind: TypeDocKind | TypeDocKind[],
  additionalCondition: (entry: T) => boolean = () => true
) =>
  entries.filter(
    (entry: T) =>
      entry.kind !== undefined &&
      (Array.isArray(kind) ? kind.includes(entry.kind) : entry.kind === kind) &&
      additionalCondition(entry)
  );

const isHook = ({ name }: { name: string }) => name.startsWith('use');

const isListener = ({ name }: GeneratedData) =>
  name.endsWith('Listener') || name.endsWith('Listeners');

const isFunctionLikeVariable = (entry: ApiDataEntry) =>
  entry.kind === TypeDocKind.Variable && !!entry.type?.declaration?.signatures?.length;

const isConfigPluginVariable = (entry: ApiDataEntry) =>
  entry.kind === TypeDocKind.Variable &&
  entry.type?.type === 'reference' &&
  entry.type?.name === 'ConfigPlugin' &&
  (!entry.type?.target?.qualifiedName || entry.type?.target?.qualifiedName === 'ConfigPlugin');

const isFunctionLikeEntry = (entry: ApiDataEntry) =>
  entry.kind === TypeDocKind.Function ||
  isFunctionLikeVariable(entry) ||
  isConfigPluginVariable(entry);

const getTypeSignatures = (type?: TypeDefinitionData) => {
  if (type?.declaration?.signatures?.length) {
    return type.declaration.signatures;
  }
  if (type?.type === 'intersection' || type?.type === 'union') {
    return (
      type.types?.find(
        candidate => candidate.type === 'reflection' && candidate.declaration?.signatures?.length
      )?.declaration?.signatures ?? []
    );
  }
  return [];
};

const getEntrySignatures = (entry: ApiDataEntry) =>
  entry.signatures?.length ? entry.signatures : getTypeSignatures(entry.type);

const isDefaultPropsDefinitionData = (entry?: PropData): entry is DefaultPropsDefinitionData =>
  !!entry?.type && entry.kind !== undefined;

const sortByName = <T extends { name?: string }>(entries: T[]): T[] =>
  entries
    .slice()
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', undefined, { sensitivity: 'base' }));

const PROP_EXCEPTIONS = new Set([
  'AppMetricsErrorBoundaryFallbackProps',
  'AppMetricsErrorBoundaryProps',
  'AppMetricsRootProps',
  'BottomSheetBackdropProps',
  'BottomSheetBackgroundProps',
  'BottomSheetFooterProps',
  'BottomSheetHandleProps',
  'DrawerSheetProps',
  'StackHeaderItemSharedProps',
]);

const isProp = ({ name }: GeneratedData) =>
  name.includes('Props') &&
  name !== 'ErrorRecoveryProps' &&
  name !== 'WebAnchorProps' &&
  name !== 'ScreenProps' &&
  !PROP_EXCEPTIONS.has(name);

const componentTypeNames = COMPONENT_TYPE_NAMES;

const interfaceClassNames = new Set([
  'EventEmitterType',
  'NativeModuleType',
  'SharedObjectType',
  'SharedRefType',
  'FileHandle',
  'ImageManipulatorContext',
  'ImageRef',
  'VideoThumbnail',
]);

const isComponent = (entry: GeneratedData) => {
  const { type, extendedTypes } = entry;
  const signatures = getEntrySignatures(entry);
  if (type?.name && componentTypeNames.has(type?.name)) {
    return true;
  } else if (extendedTypes?.length) {
    return extendedTypes[0].name === 'Component' || extendedTypes[0].name === 'PureComponent';
  } else if (signatures?.length) {
    const mainSignature = signatures[0];
    if (
      mainSignature.parameters?.[0].name === 'props' ||
      mainSignature.parameters?.[0].name === '__namedParameters'
    ) {
      return true;
    }
  }
  return false;
};

const isConstant = ({ name, type }: GeneratedData) =>
  ![
    'default',
    'Constants',
    'EventEmitter',
    'SharedObject',
    'NativeModule',
    'AppMetrics',
    'Observe',
  ].includes(name) && !(type?.name && componentTypeNames.has(type?.name));

const hasCategoryHeader = (entry: ApiDataEntry): boolean => {
  const signature = getEntrySignatures(entry)[0];
  const comment = signature?.comment ?? entry.comment;
  return (
    (comment?.blockTags &&
      comment.blockTags.length > 0 &&
      comment.blockTags.some(tag => tag?.tag === '@header')) ??
    false
  );
};

const groupByHeader = (entries: ApiDataEntry[]) => {
  return entries.reduce((group: Record<string, ApiDataEntry[]>, entry) => {
    const signature = getEntrySignatures(entry)[0];
    const comment = signature?.comment ?? entry.comment;
    const header = getCommentContent(
      comment?.blockTags?.filter(tag => tag.tag === '@header')[0].content ?? []
    );
    if (header) {
      group[header] = group[header] ?? [];
      group[header].push(entry);
    }
    return group;
  }, {});
};

const renderAPI = (
  sdkVersion: string,
  apiSectionData: ApiSectionData | undefined,
  {
    packageName,
    apiName,
    testRequire = undefined,
    headersMapping = {},
  }: Omit<Props, 'forceVersion'>
) => {
  try {
    const loadPackageData = (name?: string): GeneratedData[] => {
      if (testRequire) {
        const { children } = testRequire(`~/public/static/data/${sdkVersion}/${name}.json`);
        return children;
      }
      const children = apiSectionData?.[`${sdkVersion}/${name}`];
      if (!children) {
        throw new Error(
          `Missing API data for ${sdkVersion}/${name}: the page's getStaticProps did not provide it. ` +
            'This usually means mdx-plugins/remark-api-section-data.js could not resolve this <APISection> ' +
            'usage at build time. Keep packageName (and forceVersion) string or array-of-string literals ' +
            'in the MDX source so the data can be loaded with the page.'
        );
      }
      return children as GeneratedData[];
    };

    let data: GeneratedData[] = [];
    // `deriveComponentsFromProps` synthesizes a derived component entry
    // for each static property typed as `React.FC<X>` or similar. It
    // powers compound-component APIs like `Stack.Screen` in `expo-router`
    // and `FieldGroup.Section` in `expo-ui`.
    //
    // Scope the opt-in to those package families so unrelated docs aren't
    // affected if their props happen to match the heuristic. Drop the gate
    // when more packages adopt the pattern.
    const isCompoundComponentsPackage = (name?: string) =>
      !!name && (name.startsWith('expo-router') || name.startsWith('expo-ui'));
    const shouldDeriveCompoundComponents = Array.isArray(packageName)
      ? packageName.some(isCompoundComponentsPackage)
      : isCompoundComponentsPackage(packageName);

    if (Array.isArray(packageName)) {
      data = packageName
        .map(name => loadPackageData(name))
        .flat()
        .sort((a: GeneratedData, b: GeneratedData) => a.name.localeCompare(b.name));
    } else {
      data = loadPackageData(packageName);
    }

    const functionLikeEntries = data.filter(isFunctionLikeEntry);
    const methods = sortByName<GeneratedData>(
      functionLikeEntries.filter(
        (entry: GeneratedData) =>
          !isListener(entry) && !isHook(entry) && !isComponent(entry) && !hasCategoryHeader(entry)
      )
    );
    const eventSubscriptions = sortByName<GeneratedData>(
      functionLikeEntries.filter(
        (entry: GeneratedData) => isListener(entry) && !hasCategoryHeader(entry)
      )
    );

    const categorizedMethods = Object.entries(
      groupByHeader(
        functionLikeEntries.filter(
          (entry: GeneratedData) => !isComponent(entry) && hasCategoryHeader(entry)
        )
      )
    ).reduce((group: Record<string, ApiDataEntry[]>, [key, entries]) => {
      group[key] = sortByName<ApiDataEntry>(entries);
      return group;
    }, {});
    const hasCategorizedMethods = Object.keys(categorizedMethods).length > 0;
    const hasHeadersMapping = Object.keys(headersMapping).length;

    const allTypes = filterDataByKind(
      data,
      [TypeDocKind.TypeAlias, TypeDocKind.TypeAlias_Legacy],
      entry =>
        !isProp(entry) &&
        entry?.variant !== 'reference' &&
        !!(
          entry.type?.declaration ??
          entry.type?.types ??
          entry.type?.type ??
          entry.type?.typeArguments ??
          entry.children
        )
    );
    const types = allTypes.filter(entry => entry._source !== 'plugin');
    const configPluginTypes = allTypes.filter(entry => entry._source === 'plugin');

    const props = filterDataByKind(
      data,
      [TypeDocKind.TypeAlias, TypeDocKind.TypeAlias_Legacy, TypeDocKind.Interface],
      entry => {
        if (!isProp(entry)) {
          return false;
        }
        if (![TypeDocKind.TypeAlias, TypeDocKind.TypeAlias_Legacy].includes(entry.kind)) {
          return true;
        }
        const propsType = unwrapPropsWithChildren(entry.type);
        return !!(propsType?.types ?? propsType?.declaration?.children ?? entry.children);
      }
    );
    const classChildren = data
      .filter(entry => entry.kind === TypeDocKind.Class)
      .flatMap(entry => (entry as ClassDefinitionData).children ?? []);
    const defaultPropsCandidate = filterDataByKind<PropData>(
      classChildren,
      TypeDocKind.Property,
      entry => entry.name === 'defaultProps'
    )[0];
    const defaultProps = isDefaultPropsDefinitionData(defaultPropsCandidate)
      ? defaultPropsCandidate
      : undefined;

    const shouldStripLocationEnumPrefix =
      packageName === 'expo-location' ||
      (Array.isArray(packageName) && packageName.includes('expo-location'));
    const enums = filterDataByKind(data, TypeDocKind.Enum, entry => entry.name !== 'default').map(
      entry =>
        shouldStripLocationEnumPrefix && entry.name.startsWith('Location')
          ? { ...entry, name: entry.name.replace(/^Location/, '') }
          : entry
    );
    const isRouterUiPackage =
      packageName === 'expo-router-ui' ||
      packageName === 'expo-router/ui' ||
      (Array.isArray(packageName) &&
        (packageName.includes('expo-router-ui') || packageName.includes('expo-router/ui')));
    const routerUiComponentOverrides = new Set(['TabContext']);
    const isRouterUiComponentOverride = (entry: GeneratedData) =>
      isRouterUiPackage && routerUiComponentOverrides.has(entry.name);

    const interfaces = filterDataByKind(
      data,
      TypeDocKind.Interface,
      entry =>
        (!entry.name.includes('Props') || PROP_EXCEPTIONS.has(entry.name)) &&
        !interfaceClassNames.has(entry.name)
    );
    const constants = filterDataByKind(
      data,
      TypeDocKind.Variable,
      entry =>
        isConstant(entry) &&
        !isFunctionLikeVariable(entry) &&
        !isConfigPluginVariable(entry) &&
        !isComponent(entry) &&
        !isRouterUiComponentOverride(entry)
    );

    const components = filterDataByKind(
      data,
      [TypeDocKind.Variable, TypeDocKind.Class, TypeDocKind.Function],
      entry => isComponent(entry) || isRouterUiComponentOverride(entry)
    );
    const componentsWithDerived = shouldDeriveCompoundComponents
      ? deriveComponentsFromProps(components)
      : components;
    const componentsPropNames = new Set(
      componentsWithDerived
        .map(({ name, children }) => getPossibleComponentPropsNames(name, children))
        .flat()
    );

    const componentsProps = filterDataByKind(
      props,
      [TypeDocKind.TypeAlias, TypeDocKind.TypeAlias_Legacy, TypeDocKind.Interface],
      entry => componentsPropNames.has(entry.name)
    );

    const namespaces = filterDataByKind(
      data,
      TypeDocKind.Namespace,
      entry => !['AppMetricsRoot'].includes(entry.name)
    );

    const classes = [
      ...filterDataByKind(
        data,
        TypeDocKind.Class,
        entry => !isComponent(entry) && entry.name !== 'default'
      ),
      ...filterDataByKind(data, TypeDocKind.Interface, entry =>
        interfaceClassNames.has(entry.name)
      ),
    ].filter((entry, index, list) => list.findIndex(item => item.name === entry.name) === index);

    const filterComponentMembers = (children: PropData[] = []) =>
      children.filter(
        child =>
          (child?.kind === TypeDocKind.Method || child?.kind === TypeDocKind.Property) &&
          !child.inheritedFrom &&
          child.name !== 'render' &&
          // note(simek): hide unannotated "private" methods
          !child.name.startsWith('_')
      );
    const componentMembers = (cls: ClassDefinitionData) => filterComponentMembers(cls.children);

    const componentsChildren = components.flatMap(componentMembers).filter(Boolean);

    const methodsNames = new Set(methods.map(method => method.name));
    const staticMethods = componentsChildren.filter(
      // note(simek): hide duplicate exports from class components
      method =>
        method?.kind === TypeDocKind.Method &&
        method?.flags?.isStatic === true &&
        !methodsNames.has(method.name) &&
        !isHook(method)
    );
    const componentMethods = componentsChildren
      .filter(
        method =>
          method?.kind === TypeDocKind.Method &&
          method?.flags?.isStatic !== true &&
          !method?.overwrites
      )
      .filter(Boolean);

    const hooks = sortByName<ApiDataEntry>(
      filterDataByKind(
        [...data, ...componentsChildren].filter(Boolean),
        [TypeDocKind.Function, TypeDocKind.Property, TypeDocKind.Variable],
        entry =>
          isHook(entry) &&
          !hasCategoryHeader(entry) &&
          (entry.kind !== TypeDocKind.Variable || isFunctionLikeVariable(entry))
      )
    );

    const packageNames = Array.isArray(packageName)
      ? packageName
      : packageName
        ? [packageName]
        : [];
    const typeNames = new Set(data.map(entry => entry.name));

    return (
      <APISectionPackageContext.Provider value={{ packageNames, typeNames }}>
        {hasCategorizedMethods &&
          (hasHeadersMapping
            ? Object.entries(headersMapping).map(([key, header], index) => (
                <APISectionMethods
                  data={categorizedMethods[key]}
                  header={header}
                  key={`${header}-${index}`}
                  sdkVersion={sdkVersion}
                />
              ))
            : Object.entries(categorizedMethods).map(([key, data], index) => (
                <APISectionMethods
                  data={data}
                  header={key}
                  key={`${key}-${index}`}
                  sdkVersion={sdkVersion}
                />
              )))}
        <APISectionComponents
          data={componentsWithDerived}
          sdkVersion={sdkVersion}
          componentsProps={componentsProps}
        />
        <APISectionMethods data={staticMethods} header="Static methods" sdkVersion={sdkVersion} />
        <APISectionMethods
          data={componentMethods}
          header="Component methods"
          sdkVersion={sdkVersion}
        />
        <APISectionConstants data={constants} apiName={apiName} sdkVersion={sdkVersion} />
        <APISectionMethods data={hooks} header="Hooks" sdkVersion={sdkVersion} />
        <APISectionClasses data={classes} sdkVersion={sdkVersion} />
        {props && componentsProps.length === 0 ? (
          <APISectionProps data={props} sdkVersion={sdkVersion} defaultProps={defaultProps} />
        ) : null}
        <APISectionMethods data={methods} apiName={apiName} sdkVersion={sdkVersion} />
        <APISectionMethods
          data={eventSubscriptions}
          apiName={apiName}
          header="Event subscriptions"
          sdkVersion={sdkVersion}
        />
        <APISectionNamespaces data={namespaces} sdkVersion={sdkVersion} />
        <APISectionInterfaces data={interfaces} sdkVersion={sdkVersion} />
        <APISectionTypes data={types} sdkVersion={sdkVersion} />
        <APISectionTypes
          data={configPluginTypes}
          sdkVersion={sdkVersion}
          header="Config plugin types"
        />
        <APISectionEnums data={enums} />
      </APISectionPackageContext.Provider>
    );
  } catch (error) {
    console.error(error);
    return <P>No API data file found, sorry!</P>;
  }
};

const isDevMode = process.env.NODE_ENV === 'development';

const APISection = ({ forceVersion, ...restProps }: Props) => {
  const { version } = usePageApiVersion();
  const apiSectionData = useApiSectionData();
  const resolvedVersion =
    forceVersion ??
    (version === 'unversioned' ? version : version === 'latest' ? LATEST_VERSION : version);

  useEffect(() => {
    if (isDevMode) {
      listMissingHashLinkTargets(restProps.apiName);
    }
  }, []);

  return renderAPI(resolvedVersion, apiSectionData, restProps);
};

export default APISection;
