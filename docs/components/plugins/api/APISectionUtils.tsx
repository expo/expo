import { mergeClasses } from '@expo/styleguide';
import { slug } from 'github-slugger';
import { type ComponentProps, type ReactNode, createContext, useContext } from 'react';
import { type Components } from 'react-markdown';

import { HeadingType } from '~/common/headingManager';
import { Code as PrismCodeBlock } from '~/components/base/code';
import { InlineHelp } from '~/ui/components/InlineHelp';
import { HeaderCell, Row, Table, TableHead } from '~/ui/components/Table';
import {
  A,
  BOLD,
  CALLOUT,
  CODE,
  H4,
  LI,
  OL,
  PermalinkedText,
  RawH3,
  UL,
} from '~/ui/components/Text';

import {
  CommentContentData,
  CommentData,
  DefaultPropsDefinitionData,
  MethodDefinitionData,
  MethodParamData,
  MethodSignatureData,
  PropData,
  TypeDefinitionData,
  TypeDocKind,
  TypeParameterData,
  TypePropertyDataFlags,
  TypeSignaturesData,
} from './APIDataTypes';
import {
  hardcodedTypeLinks,
  nonLinkableTypes,
  omittableTypes,
  packageLinks,
  packagesWithoutReplaceableTypes,
  replaceableTypes,
  replaceableTypesByPackage,
  sdkVersionHardcodedTypeLinks,
} from './APIStaticData';
import { ELEMENT_SPACING, STYLES_OPTIONAL, STYLES_SECONDARY } from './styles';

const isDev = process.env.NODE_ENV === 'development';

export const DEFAULT_BASE_NESTING_LEVEL = 2;
export const LITERAL_UNION_COLLAPSE_THRESHOLD = 50;

const getInvalidLinkMessage = (href: string) =>
  `Using "../" when linking other packages in doc comments produce a broken link! Please use "./" instead. Problematic link:\n\t${href}`;

export const mdComponents: Components = {
  blockquote: ({ children }) => (
    <InlineHelp size="sm" className={mergeClasses('shadow-none', ELEMENT_SPACING)}>
      {children}
    </InlineHelp>
  ),
  code: ({ className, children, node }) => {
    const codeBlockTitle =
      node?.data && 'meta' in node.data ? (node.data.meta as string) : undefined;

    return className ? (
      <PrismCodeBlock className={className} title={codeBlockTitle}>
        {children}
      </PrismCodeBlock>
    ) : (
      <CODE className="inline! py-0 wrap-break-word">{children}</CODE>
    );
  },
  pre: ({ children }) => <>{children}</>,
  h1: ({ children }) => <H4 hideInSidebar>{children}</H4>,
  ul: ({ children }) => <UL className={ELEMENT_SPACING}>{children}</UL>,
  ol: ({ children }) => <OL className={ELEMENT_SPACING}>{children}</OL>,
  li: ({ children }) => <LI className="text-sm">{children}</LI>,
  a: ({ href, children }) => {
    if (
      href?.startsWith('../') &&
      !href?.startsWith('../..') &&
      !href?.startsWith('../react-native')
    ) {
      if (isDev) {
        throw new Error(getInvalidLinkMessage(href));
      } else {
        console.warn(getInvalidLinkMessage(href));
      }
    }
    return <A href={href}>{children}</A>;
  },
  p: ({ children }) =>
    children ? <CALLOUT className={ELEMENT_SPACING}>{children}</CALLOUT> : null,
  strong: ({ children }) => <BOLD>{children}</BOLD>,
  span: ({ children }) => (children ? <span>{children}</span> : null),
  table: ({ children }) => <Table>{children}</Table>,
  thead: ({ children }) => <TableHead>{children}</TableHead>,
  tr: ({ children }) => <Row>{children}</Row>,
  th: ({ children }) => <HeaderCell>{children}</HeaderCell>,
  sup: ({ children }) => <sup>{children}</sup>,
  sub: ({ children }) => <sub>{children}</sub>,
};

export const mdComponentsNoValidation: Components = {
  ...mdComponents,
  a: ({ href, children }) => <A href={href}>{children}</A>,
};

type APISectionPackageContextValue = {
  packageNames: string[];
  typeNames: ReadonlySet<string>;
};

export const APISectionPackageContext = createContext<APISectionPackageContextValue>({
  packageNames: [],
  typeNames: new Set(),
});

const GLOBAL_TYPE_DOCS_ORIGIN = 'https://developer.mozilla.org/';
const GLOBAL_TYPE_PACKAGE = 'typescript';

type TypeLinkProps = {
  name: string;
  type?: string;
  typePackage?: string;
  isTypeParameter?: boolean;
  sdkVersion: string;
};

const TypeLink = ({ name, type, typePackage, isTypeParameter, sdkVersion }: TypeLinkProps) => {
  const { packageNames, typeNames } = useContext(APISectionPackageContext);
  const skipReplacement = packageNames.some(packageName =>
    packagesWithoutReplaceableTypes.includes(packageName)
  );
  const packageReplacements = typePackage ? replaceableTypesByPackage[typePackage] : undefined;
  const replacedName =
    packageReplacements?.[name] ?? (skipReplacement ? name : (replaceableTypes[name] ?? name));

  if (name.includes('.')) {
    return name;
  }

  if (!isTypeParameter && typePackage && packageLinks[typePackage]) {
    return (
      <A
        href={`${packageLinks[typePackage]}/#${replacedName.toLowerCase()}`}
        key={`type-link-${replacedName}`}>
        {replacedName}
        {type === 'array' && '[]'}
      </A>
    );
  }

  const hardcodedHref =
    sdkVersionHardcodedTypeLinks[sdkVersion]?.[replacedName] ?? hardcodedTypeLinks[replacedName];
  const isPageTypeNamedLikeGlobal =
    typeNames.has(name) &&
    typePackage !== undefined &&
    typePackage !== GLOBAL_TYPE_PACKAGE &&
    !!hardcodedHref?.startsWith(GLOBAL_TYPE_DOCS_ORIGIN);
  const linkHref = isPageTypeNamedLikeGlobal ? undefined : hardcodedHref;

  const hasOwnSection = !isTypeParameter && !nonLinkableTypes.includes(replacedName);

  if (linkHref || hasOwnSection) {
    return (
      <A href={linkHref ?? `#${replacedName.toLowerCase()}`} key={`type-link-${replacedName}`}>
        {replacedName}
        {type === 'array' && '[]'}
      </A>
    );
  }

  return replacedName + (type === 'array' ? '[]' : '');
};

const renderWithLink = (props: TypeLinkProps) => (
  <TypeLink key={`type-link-${props.name}`} {...props} />
);

const renderUnion = (types: TypeDefinitionData[], { sdkVersion }: { sdkVersion: string }) =>
  types
    .map(type => resolveTypeName(type, sdkVersion))
    .map((valueToRender, index) => (
      <span key={`union-type-${index}`}>
        {valueToRender}
        {index + 1 !== types.length && <span className="text-quaternary"> | </span>}
      </span>
    ));

export const resolveTypeName = (
  typeDefinition: TypeDefinitionData,
  sdkVersion: string
): ReactNode => {
  if (!typeDefinition) {
    return 'undefined';
  }

  const {
    element,
    elements,
    elementType,
    name,
    type,
    types,
    typeArguments,
    declaration,
    value,
    queryType,
    operator,
    objectType,
    indexType,
    target,
    head,
    tail,
    refersToTypeParameter,
  } = typeDefinition;

  const builtinTypes = new Set(['Record', 'React.ComponentProps', 'Set', 'Map']);
  try {
    if (name) {
      if (type === 'reference') {
        if (typeArguments) {
          if (builtinTypes.has(name)) {
            return (
              <>
                {name}
                <span className="text-quaternary">{'<'}</span>
                {typeArguments.map((type, index) => (
                  <span key={`record-type-${index}`}>
                    {resolveTypeName(type, sdkVersion)}
                    {index !== typeArguments.length - 1 ? (
                      <span className="text-quaternary">, </span>
                    ) : null}
                  </span>
                ))}
                <span className="text-quaternary">{'>'}</span>
              </>
            );
          } else {
            return (
              <>
                {renderWithLink({ name, typePackage: typeDefinition.package, sdkVersion })}
                <span className="text-quaternary">{'<'}</span>
                {typeArguments.map((type, index) => (
                  <span key={`${name}-nested-type-${index}`}>
                    {resolveTypeName(type, sdkVersion)}
                    {index !== typeArguments.length - 1 ? (
                      <span className="text-quaternary">, </span>
                    ) : null}
                  </span>
                ))}
                <span className="text-quaternary">{'>'}</span>
              </>
            );
          }
        } else {
          return renderWithLink({
            name,
            typePackage: typeDefinition.package,
            isTypeParameter: refersToTypeParameter,
            sdkVersion,
          });
        }
      } else if (type === 'namedTupleMember' && element) {
        return `${name}: ${element.name}`;
      } else {
        return name;
      }
    } else if (elementType?.name) {
      if (elementType.type === 'reference') {
        return renderWithLink({
          name: elementType.name,
          type,
          typePackage: elementType.package,
          isTypeParameter: elementType.refersToTypeParameter,
          sdkVersion,
        });
      } else if (type === 'array') {
        return <>{resolveTypeName(elementType, sdkVersion)}[]</>;
      }
      return elementType.name + type;
    } else if (type === 'rest' && elementType) {
      return <>...{resolveTypeName(elementType, sdkVersion)}</>;
    } else if (elementType?.type === 'array') {
      return <>{resolveTypeName(elementType, sdkVersion)}[]</>;
    } else if (elementType?.declaration) {
      if (type === 'array') {
        const { parameters, type: paramType } = elementType.declaration.indexSignatures?.[0] ?? {};
        if (parameters && paramType) {
          return (
            <>
              <span className="text-quaternary">{'{'}</span>
              {` [${listParams(parameters)}]: ${resolveTypeName(paramType, sdkVersion)} `}
              <span className="text-quaternary">{'}'}</span>
            </>
          );
        }
      }
      return elementType.name + type;
    } else if (type === 'union' && types?.length) {
      const COLLAPSIBLE_LITERAL_KINDS = new Set(['literal', 'templateLiteral']);
      const literalMembers = types.filter((t: TypeDefinitionData) =>
        COLLAPSIBLE_LITERAL_KINDS.has(t.type)
      );
      if (literalMembers.length > LITERAL_UNION_COLLAPSE_THRESHOLD) {
        const nonLiteralMembers = types.filter(
          (t: TypeDefinitionData) => !COLLAPSIBLE_LITERAL_KINDS.has(t.type)
        );
        if (nonLiteralMembers.length === 0) {
          return 'See description for available values.';
        }
        return (
          <>
            {renderUnion(nonLiteralMembers, { sdkVersion })}
            <span className="text-quaternary"> | </span>
            See description for available values.
          </>
        );
      }
      return renderUnion(types, { sdkVersion });
    } else if (elementType?.type === 'union' && elementType?.types?.length) {
      const unionTypes = elementType?.types ?? [];
      return (
        <>
          <span className="text-quaternary">(</span>
          {renderUnion(unionTypes, { sdkVersion })}
          <span className="text-quaternary">)</span>
          {type === 'array' && <span className="text-quaternary">[]</span>}
        </>
      );
    } else if (declaration?.signatures) {
      const baseSignature = declaration.signatures[0];
      if (baseSignature?.parameters?.length) {
        return (
          <>
            <span className="text-quaternary">(</span>
            {baseSignature.parameters?.map((param, index) => (
              <span key={`param-${index}-${param.name}`}>
                {param.name}
                <span className="text-quaternary">:</span> {resolveTypeName(param.type, sdkVersion)}
                {index + 1 !== baseSignature.parameters?.length && (
                  <span className="text-quaternary">, </span>
                )}
              </span>
            ))}
            <span className="text-quaternary">{') =>'}</span>{' '}
            {baseSignature.type ? resolveTypeName(baseSignature.type, sdkVersion) : 'undefined'}
          </>
        );
      } else {
        return (
          <>
            <span className="text-quaternary">{'() =>'}</span>{' '}
            {baseSignature.type ? resolveTypeName(baseSignature.type, sdkVersion) : 'undefined'}
          </>
        );
      }
    } else if (type === 'reflection' && declaration?.children) {
      return (
        <>
          <span className="text-quaternary">{'{\n'}</span>
          {declaration?.children.map((child: PropData, i) => {
            if (!child.type) {
              return null;
            }
            return (
              <span key={`reflection-${name}-${i}`}>
                {'  '}
                {child.name + ': '}
                {resolveTypeName(child.type, sdkVersion)}
                {i + 1 !== declaration?.children?.length ? ', ' : null}
                {'\n'}
              </span>
            );
          })}
          <span className="text-quaternary">{'}'}</span>
        </>
      );
    } else if (type === 'tuple' && elements) {
      return (
        <>
          <span className="text-quaternary">[</span>
          {elements.map((elem, i) => (
            <span key={`tuple-${name}-${i}`}>
              {resolveTypeName(elem, sdkVersion)}
              {i + 1 !== elements.length ? <span className="text-quaternary">, </span> : null}
            </span>
          ))}
          <span className="text-quaternary">]</span>
        </>
      );
    } else if (type === 'templateLiteral' && tail) {
      const possibleData = [head ?? '', ...tail.flat()];
      return (
        <>
          {possibleData.map((elem, i) => (
            <span key={`tl-${name}-${i}`}>
              {typeof elem === 'string' ? elem : `{${elem?.name}}`}
            </span>
          ))}
        </>
      );
    } else if (type === 'query' && queryType) {
      return queryType.name;
    } else if (type === 'literal' && typeof value === 'boolean') {
      return `${value}`;
    } else if (type === 'literal' && (value || (typeof value === 'number' && value === 0))) {
      return `'${value}'`;
    } else if (type === 'intersection' && types) {
      return types
        .filter(({ name }) => !omittableTypes.includes(name ?? ''))
        .map((value, index, array) => (
          <span key={`intersection-${name}-${index}`}>
            {resolveTypeName(value, sdkVersion)}
            {index + 1 !== array.length && ' & '}
          </span>
        ));
    } else if (type === 'indexedAccess') {
      if (indexType?.name) {
        return (
          <>
            {objectType?.name}
            <span className="text-quaternary">[</span>
            {indexType?.name}
            <span className="text-quaternary">]</span>
          </>
        );
      }
      return (
        <>
          {objectType?.name}
          <span className="text-quaternary">[</span>
          {indexType?.value}
          <span className="text-quaternary">]</span>
        </>
      );
    } else if (type === 'typeOperator') {
      if (target && operator && ['readonly', 'keyof'].includes(operator)) {
        return (
          <>
            {operator} {resolveTypeName(target, sdkVersion)}
          </>
        );
      }
      return operator ?? 'undefined';
    } else if (type === 'intrinsic') {
      return name ?? 'undefined';
    } else if (value === null) {
      return 'null';
    }
    return 'undefined';
  } catch (error) {
    console.warn('Type resolve has failed!', error);
    return 'undefined';
  }
};

export const parseParamName = (name: string) => (name.startsWith('__') ? name.slice(2) : name);

export const listParams = (parameters: MethodParamData[]) =>
  parameters
    ? parameters
        ?.map(param => {
          if (param.flags?.isRest) {
            return `...${parseParamName(param.name)}`;
          }
          return parseParamName(param.name);
        })
        .join(', ')
    : '';

export const renderDefaultValue = (defaultValue?: string) =>
  defaultValue && defaultValue !== '...' ? (
    <div className="flex items-start gap-1">
      <span className={STYLES_SECONDARY}>Default:</span>
      <CODE className="text-[90%]!">{defaultValue}</CODE>
    </div>
  ) : undefined;

export const renderFlags = (flags?: TypePropertyDataFlags, defaultValue?: string) =>
  (flags?.isOptional || defaultValue) && <span className={STYLES_OPTIONAL}>(optional)</span>;

export const renderIndexSignature = (kind: TypeDocKind) =>
  kind === TypeDocKind.Parameter && (
    <A
      className={STYLES_OPTIONAL}
      href="https://www.typescriptlang.org/docs/handbook/2/objects.html#index-signatures"
      openInNewTab
      isStyled>
      (index signature)
    </A>
  );

export const parseCommentContent = (content?: string): string =>
  content?.length ? content.replace(/&ast;/g, '*').replace(/\t/g, '') : '';

export const getCommentOrSignatureComment = (
  comment?: CommentData,
  signatures?: MethodSignatureData[] | TypeSignaturesData[]
) => comment ?? signatures?.[0]?.comment;

export const getTagData = (tagName: string, comment?: CommentData) =>
  getAllTagData(tagName, comment)?.[0];

export const getAllTagData = (tagName: string, comment?: CommentData) =>
  [...(comment?.blockTags ?? []), ...(comment?.modifierTags ?? [])]
    .map(tag => {
      if (typeof tag === 'string') {
        return {
          tag,
          content: [
            {
              text: tag.slice(1),
              tag,
            } as CommentContentData,
          ],
        };
      } else if (tag.content.length === 0 && tag.name) {
        return {
          tag: tag.tag,
          content: [
            {
              kind: 'text',
              text: tag.name.includes('`') ? tag.name : '`' + tag.name + '`',
            },
          ],
        };
      }
      return tag;
    })
    .filter(tag => tag.tag.slice(1) === tagName);

export const getTagNamesList = (comment?: CommentData) =>
  comment && [
    ...(getAllTagData('platform', comment)?.map(platformData =>
      getCommentContent(platformData.content)
    ) || []),
    ...(getTagData('deprecated', comment) ? ['deprecated'] : []),
    ...(getTagData('experimental', comment) ? ['experimental'] : []),
  ];

export function getTypeParametersNames(typeParameters?: TypeParameterData[]) {
  if (typeParameters?.length) {
    return `<${typeParameters.map(param => param.name).join(', ')}>`;
  }
  return '';
}

export const getMethodName = (
  method: MethodDefinitionData,
  apiName?: string,
  name?: string,
  parameters?: MethodParamData[],
  typeParameters?: TypeParameterData[]
) => {
  const isProperty = method.kind === TypeDocKind.Property && !parameters?.length;
  const methodName =
    ((apiName && `${apiName}.`) ?? '') +
    (method.name || name) +
    getTypeParametersNames(typeParameters);

  if (!isProperty) {
    return `${methodName}(${parameters ? listParams(parameters) : ''})`;
  }

  return methodName;
};

export const getCommentContent = (content: CommentContentData[]) => {
  return content
    .map(entry => {
      if (entry.tag === '@link' && !entry.text.includes('/')) {
        return `[\`${entry.tsLinkText?.length ? entry.tsLinkText : entry.text}\`](#${slug(entry.text)})`;
      }
      return entry.text;
    })
    .join('')
    .trim();
};

type CodeHeadingProps = Omit<
  ComponentProps<typeof PermalinkedText>,
  'BaseComponent' | 'options'
> & {
  baseNestingLevel: number;
};

export function CodeHeading({ baseNestingLevel, ...props }: CodeHeadingProps) {
  return (
    <PermalinkedText
      BaseComponent={RawH3}
      options={{ baseNestingLevel, sidebarType: HeadingType.INLINE_CODE }}
      {...props}
    />
  );
}

export const getComponentName = (name?: string, children: PropData[] = []) => {
  if (name && name !== 'default') {
    return name;
  }
  const ctor = children.filter((child: PropData) => child.name === 'constructor')[0];
  return ctor?.signatures?.[0]?.type?.name ?? 'default';
};

export function getPossibleComponentPropsNames(name?: string, children: PropData[] = []) {
  const componentName = getComponentName(name, children);
  return [`${componentName}Props`, `${componentName.replace('View', '')}Props`];
}

const PROPS_WITH_CHILDREN_NAMES = new Set(['PropsWithChildren', 'React.PropsWithChildren']);

export function unwrapPropsWithChildren(type?: TypeDefinitionData) {
  if (type?.type === 'reference' && PROPS_WITH_CHILDREN_NAMES.has(type.name ?? '')) {
    return type.typeArguments?.[0] ?? type;
  }
  return type;
}

export function extractDefaultPropValue(
  { comment, name }: PropData,
  defaultProps?: DefaultPropsDefinitionData
) {
  const annotationDefault = getTagData('default', comment);
  if (annotationDefault) {
    return getCommentContent(annotationDefault.content);
  }
  return defaultProps?.type?.declaration?.children?.filter(
    (defaultProp: PropData) => defaultProp.name === name
  )[0]?.defaultValue;
}

export function defineLiteralType(types: TypeDefinitionData[]) {
  const uniqueTypes = Array.from(
    new Set(
      types.map((td: TypeDefinitionData) => {
        if ('head' in td) {
          return td.head;
        } else if ('value' in td) {
          return td.value && typeof td.value;
        } else if ('name' in td) {
          return td.name;
        }
      })
    )
  );
  if (uniqueTypes.length === 1) {
    return <CODE>{uniqueTypes[0]}</CODE>;
  }
  if (uniqueTypes.filter(Boolean).every(type => typeof type === 'string')) {
    return <CODE>union</CODE>;
  }
  return null;
}
