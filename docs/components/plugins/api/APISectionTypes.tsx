import { mergeClasses } from '@expo/styleguide';
import { CornerDownRightIcon } from '@expo/styleguide-icons/outline/CornerDownRightIcon';
import { Fragment } from 'react';

import { APIBox } from '~/components/plugins/APIBox';
import { APIBoxHeader } from '~/components/plugins/api/components/APIBoxHeader';
import { APIParamDetailsBlock } from '~/components/plugins/api/components/APIParamDetailsBlock';
import { Cell, Row, Table } from '~/ui/components/Table';
import { H2, CODE, MONOSPACE, CALLOUT, RawH4, DEMI } from '~/ui/components/Text';

import {
  PropData,
  TypeDeclarationContentData,
  TypeDefinitionData,
  TypeGeneralData,
} from './APIDataTypes';
import { APISectionDeprecationNote } from './APISectionDeprecationNote';
import {
  resolveTypeName,
  renderFlags,
  parseCommentContent,
  getCommentOrSignatureComment,
  getTagData,
  renderDefaultValue,
  renderIndexSignature,
  getCommentContent,
  listParams,
  defineLiteralType,
  LITERAL_UNION_COLLAPSE_THRESHOLD,
} from './APISectionUtils';
import { APICommentTextBlock } from './components/APICommentTextBlock';
import { APIDataType } from './components/APIDataType';
import { APIMethodParamRows } from './components/APIMethodParamRows';
import { APIParamsTableHeadRow } from './components/APIParamsTableHeadRow';
import { APITypeOrSignatureType } from './components/APITypeOrSignatureType';
import { ELEMENT_SPACING, STYLES_APIBOX, STYLES_SECONDARY, VERTICAL_SPACING } from './styles';

export type APISectionTypesProps = {
  data: TypeGeneralData[];
  sdkVersion: string;
  header?: string;
};

const COLLAPSED_LITERAL_MESSAGE = 'Acceptable values are: See description for available values.';

const renderTypeDeclarationTable = (
  { children, indexSignatures, comment }: TypeDeclarationContentData,
  sdkVersion: string,
  index?: number
) => (
  <Fragment
    key={`type-declaration-table-${index ?? 0}-${children?.map(child => child.name).join('-')}`}>
    {index && index > 0 ? (
      <CALLOUT
        className={mergeClasses(STYLES_SECONDARY, 'border-t border-palette-gray4 px-4 py-3')}>
        Or <CODE className="text-default">object</CODE> shaped as below:
      </CALLOUT>
    ) : undefined}
    <APICommentTextBlock comment={comment} />
    <Table containerClassName={mergeClasses('mt-0.5 rounded-none border-0 border-t')}>
      <APIParamsTableHeadRow mainCellLabel="Property" />
      <tbody>
        {children?.map(prop => renderTypePropertyRow(prop, sdkVersion))}
        {indexSignatures?.map(sig =>
          sig.parameters?.map(param =>
            renderTypePropertyRow({ ...param, type: sig.type ?? param.type }, sdkVersion)
          )
        )}
      </tbody>
    </Table>
  </Fragment>
);

const renderTypeMethodEntry = (
  { children, signatures, comment }: TypeDeclarationContentData,
  sdkVersion: string,
  inline: boolean = false
) => {
  const baseSignature = signatures?.[0];

  if (!baseSignature?.type) {
    return null;
  }

  const content = (
    <>
      <RawH4 className="mb-3!">
        <MONOSPACE>
          {`(${baseSignature.parameters ? listParams(baseSignature?.parameters) : ''})`}
          {` => `}
          <APITypeOrSignatureType type={baseSignature.type} sdkVersion={sdkVersion} />
        </MONOSPACE>
      </RawH4>
      <APICommentTextBlock comment={comment} />
      <Table>
        <APIParamsTableHeadRow mainCellLabel="Parameter" />
        <tbody>
          {baseSignature.parameters?.map(param => renderTypePropertyRow(param, sdkVersion))}
        </tbody>
      </Table>
    </>
  );

  if (inline) {
    return <div className="border-t border-secondary p-4 pt-2.5">{content}</div>;
  } else {
    return (
      <APIBox
        key={`type-declaration-table-${children?.map(child => child.name).join('-')}`}
        className="mb-0!">
        {content}
      </APIBox>
    );
  }
};

const renderTypePropertyRow = (
  { name, flags, type, comment, defaultValue, signatures, kind }: PropData,
  sdkVersion: string
) => {
  const defaultTag = getTagData('default', comment);
  const initValue = parseCommentContent(
    defaultValue ?? (defaultTag ? getCommentContent(defaultTag.content) : undefined)
  );
  const commentData = getCommentOrSignatureComment(
    comment,
    type?.declaration?.signatures ?? signatures
  );
  const hasDeprecationNote = Boolean(getTagData('deprecated', comment));
  const params = type?.declaration?.signatures?.length
    ? type.declaration.signatures[0].parameters
    : undefined;

  return (
    <Row key={name}>
      <Cell>
        <DEMI>{name}</DEMI>
        {renderFlags(flags, initValue)}
        {kind && renderIndexSignature(kind)}
      </Cell>
      <Cell>
        <APITypeOrSignatureType
          allowBlock
          type={type}
          signatures={signatures}
          sdkVersion={sdkVersion}
        />
      </Cell>
      <Cell>
        <APISectionDeprecationNote comment={comment} />
        <APICommentTextBlock
          inlineHeaders
          comment={commentData}
          afterContent={renderDefaultValue(initValue)}
          emptyCommentFallback={hasDeprecationNote ? undefined : '-'}
        />
        {params?.map(param => (
          <APIParamDetailsBlock
            key={param.name}
            param={param}
            sdkVersion={sdkVersion}
            className="mt-2"
          />
        ))}
      </Cell>
    </Row>
  );
};

const renderType = (
  { name, comment, type, typeParameter, children }: TypeGeneralData,
  sdkVersion: string
) => {
  const resolvedType = type ?? ({} as TypeDefinitionData);
  const declaration = resolvedType.declaration ?? (children ? { children } : undefined);
  const defaultTag = getTagData('default', comment);
  const defaultValue = parseCommentContent(
    defaultTag ? getCommentContent(defaultTag.content) : undefined
  );
  const defaultValueElement = defaultValue ? (
    <CALLOUT className="flex items-start gap-1">
      <span className={STYLES_SECONDARY}>Default:</span>
      <CODE className="text-[90%]!">{defaultValue}</CODE>
    </CALLOUT>
  ) : undefined;

  if (declaration) {
    // Object Types
    const signature = resolvedType.declaration?.signatures?.[0];
    return (
      <div key={`type-definition-${name}`} className={STYLES_APIBOX}>
        <APISectionDeprecationNote comment={comment} sticky />
        <APIBoxHeader
          name={`${name}${signature ? `(${signature.parameters ? listParams(signature.parameters) : ''})` : ''}`}
          comment={comment}
        />
        <APICommentTextBlock
          comment={comment}
          includePlatforms={false}
          afterContent={defaultValueElement}
        />
        {(declaration.children || declaration.indexSignatures) &&
          renderTypeDeclarationTable(declaration, sdkVersion)}
        {signature ? (
          <div key={`type-definition-signature-${signature.name}`}>
            <APICommentTextBlock comment={signature.comment} />
            {signature.parameters && (
              <APIMethodParamRows parameters={signature.parameters} sdkVersion={sdkVersion} />
            )}
          </div>
        ) : null}
        {signature?.type && (
          <div
            className={mergeClasses(
              VERTICAL_SPACING,
              ELEMENT_SPACING,
              'mt-3.5 flex flex-row items-start gap-2'
            )}>
            <div className="flex flex-row items-center gap-2">
              <CornerDownRightIcon
                aria-hidden="true"
                className="relative -mt-0.5 inline-block icon-sm text-icon-tertiary"
              />
              <span className={STYLES_SECONDARY}>Returns:</span>
            </div>
            <CALLOUT>
              <APIDataType typeDefinition={signature.type} sdkVersion={sdkVersion} />
            </CALLOUT>
          </div>
        )}
      </div>
    );
  } else if (resolvedType.elements) {
    return (
      <div key={`type-tuple-${name}`} className={STYLES_APIBOX}>
        <APISectionDeprecationNote comment={comment} sticky />
        <APIBoxHeader name={name} comment={comment} />
        <APICommentTextBlock
          comment={comment}
          includePlatforms={false}
          afterContent={defaultValueElement}
        />
        <CALLOUT className={mergeClasses(STYLES_SECONDARY, VERTICAL_SPACING)}>
          Tuple: <CODE>{resolveTypeName(resolvedType, sdkVersion)}</CODE>
        </CALLOUT>
      </div>
    );
  } else if (resolvedType.types && ['union', 'intersection'].includes(resolvedType.type)) {
    const literalTypes = resolvedType.types.filter((t: TypeDefinitionData) =>
      ['literal', 'templateLiteral', 'intrinsic', 'reference', 'tuple'].includes(t.type)
    );
    const propTypes = resolvedType.types.filter((t: TypeDefinitionData) => t.type === 'reflection');
    const propMethodDefinitions = propTypes.filter(
      (t: TypeDefinitionData) => t.declaration?.signatures?.length
    );
    const propObjectDefinitions = propTypes.filter(type => !propMethodDefinitions.includes(type));

    if (propTypes.length > 0) {
      return (
        <div key={`prop-type-definition-${name}`} className={STYLES_APIBOX}>
          <APISectionDeprecationNote comment={comment} sticky />
          <APIBoxHeader name={name} comment={comment} />
          <APICommentTextBlock
            comment={comment}
            includePlatforms={false}
            afterContent={defaultValueElement}
          />
          {resolvedType.type === 'intersection' || resolvedType.type === 'union' ? (
            <CALLOUT className={mergeClasses(STYLES_SECONDARY, VERTICAL_SPACING, ELEMENT_SPACING)}>
              Type:{' '}
              {resolvedType.types
                .filter(type =>
                  ['reference', 'union', 'intersection', 'intrinsic', 'literal'].includes(type.type)
                )
                .map((validType, index) => (
                  <Fragment key={`nested-reference-type-${index}`}>
                    <CODE className="text-default">{resolveTypeName(validType, sdkVersion)}</CODE>
                    {resolvedType.type === 'union' ? ' or ' : ' '}
                  </Fragment>
                ))}
              {resolvedType.type === 'union' ? (
                propMethodDefinitions.length > 2 ? (
                  'An anonymous method defined as described below'
                ) : (
                  <>
                    <CODE className="text-default">object</CODE> shaped as below
                  </>
                )
              ) : (
                'extended by'
              )}
              :
            </CALLOUT>
          ) : null}
          {propObjectDefinitions.map(
            (propType, index) =>
              propType.declaration &&
              renderTypeDeclarationTable(propType.declaration, sdkVersion, index)
          )}
          {propMethodDefinitions.map(
            (propType, index) =>
              propType.declaration && (
                <Fragment key={`type-method-entry-${index}`}>
                  {renderTypeMethodEntry(propType.declaration, sdkVersion, true)}
                </Fragment>
              )
          )}
        </div>
      );
    } else if (literalTypes.length > 0) {
      const shouldCollapseLiteralTypes = literalTypes.length > LITERAL_UNION_COLLAPSE_THRESHOLD;
      const acceptedLiteralTypes = defineLiteralType(literalTypes);
      return (
        <div key={`type-definition-${name}`} className={STYLES_APIBOX}>
          <APISectionDeprecationNote comment={comment} sticky />
          <APIBoxHeader name={name} comment={comment} />
          <CALLOUT className={mergeClasses(VERTICAL_SPACING, 'mb-1.5')}>
            <span className={STYLES_SECONDARY}>Literal type: </span>
            {acceptedLiteralTypes ?? 'multiple types'}
          </CALLOUT>
          <APICommentTextBlock
            comment={comment}
            includePlatforms={false}
            afterContent={defaultValueElement}
          />
          <CALLOUT className={mergeClasses(STYLES_SECONDARY, VERTICAL_SPACING, ELEMENT_SPACING)}>
            {shouldCollapseLiteralTypes ? (
              <>{COLLAPSED_LITERAL_MESSAGE}</>
            ) : (
              <>
                Acceptable values are:{' '}
                {literalTypes.map((lt, index) => (
                  <Fragment key={`${name}-literal-type-${index}`}>
                    <CODE className="mb-px">{resolveTypeName(lt, sdkVersion)}</CODE>
                    {index + 1 !== literalTypes.length ? (
                      <span className="text-quaternary"> | </span>
                    ) : null}
                  </Fragment>
                ))}
              </>
            )}
          </CALLOUT>
        </div>
      );
    }
  } else if (
    (resolvedType.name === 'Record' && resolvedType.typeArguments) ||
    ['array', 'reference'].includes(resolvedType.type)
  ) {
    return (
      <div key={`record-definition-${name}`} className={mergeClasses(STYLES_APIBOX)}>
        <APISectionDeprecationNote comment={comment} sticky />
        <APIBoxHeader name={name} comment={comment} />
        <CALLOUT className={mergeClasses(VERTICAL_SPACING, 'mb-3')}>
          <span className={STYLES_SECONDARY}>Type: </span>
          <APIDataType typeDefinition={resolvedType} sdkVersion={sdkVersion} />
        </CALLOUT>
        <APICommentTextBlock
          comment={comment}
          includePlatforms={false}
          afterContent={defaultValueElement}
        />
      </div>
    );
  } else if (resolvedType.type === 'intrinsic') {
    return (
      <div key={`generic-type-definition-${name}`} className={STYLES_APIBOX}>
        <APISectionDeprecationNote comment={comment} sticky />
        <APIBoxHeader name={name} comment={comment} />
        <APICommentTextBlock
          comment={comment}
          includePlatforms={false}
          afterContent={defaultValueElement}
        />
        <CALLOUT className={mergeClasses(VERTICAL_SPACING, ELEMENT_SPACING)}>
          <span className={STYLES_SECONDARY}>Type: </span>
          <CODE>{resolvedType.name}</CODE>
        </CALLOUT>
      </div>
    );
  } else if (resolvedType.type === 'conditional' && resolvedType.checkType) {
    return (
      <div key={`conditional-type-definition-${name}`} className={STYLES_APIBOX}>
        <APISectionDeprecationNote comment={comment} sticky />
        <APIBoxHeader name={`${name}<${resolvedType.checkType.name}>`} comment={comment} />
        <APICommentTextBlock
          comment={comment}
          includePlatforms={false}
          afterContent={defaultValueElement}
        />
        <CALLOUT className={mergeClasses(VERTICAL_SPACING, 'mb-1')}>
          <span className={STYLES_SECONDARY}>Generic: </span>
          <CODE>
            {resolvedType.checkType.name}
            {typeParameter?.[0]?.type && (
              <> extends {resolveTypeName(typeParameter[0].type, sdkVersion)}</>
            )}
          </CODE>
        </CALLOUT>
        <CALLOUT className={mergeClasses(VERTICAL_SPACING, ELEMENT_SPACING)}>
          <span className={STYLES_SECONDARY}>Type: </span>
          <CODE>
            {resolvedType.checkType.name}
            {typeParameter && (
              <>
                {' '}
                extends{' '}
                {resolvedType.extendsType && resolveTypeName(resolvedType.extendsType, sdkVersion)}
              </>
            )}
            {' ? '}
            {resolvedType.trueType && resolveTypeName(resolvedType.trueType, sdkVersion)}
            {' : '}
            {resolvedType.falseType && resolveTypeName(resolvedType.falseType, sdkVersion)}
          </CODE>
        </CALLOUT>
      </div>
    );
  } else if (resolvedType.type === 'templateLiteral' && resolvedType.tail) {
    const possibleData = [resolvedType.head ?? '', ...resolvedType.tail.flat()].filter(
      entry => typeof entry !== 'string'
    );

    if (possibleData.length === 0 || typeof possibleData[0] === 'string') {
      return undefined;
    }

    return (
      <div key={`conditional-type-definition-${name}`} className={STYLES_APIBOX}>
        <APISectionDeprecationNote comment={comment} sticky />
        <APIBoxHeader name={name} comment={comment} />
        <APICommentTextBlock
          comment={comment}
          includePlatforms={false}
          afterContent={defaultValueElement}
        />
        <CALLOUT className={VERTICAL_SPACING}>
          String union of <CODE>{resolveTypeName(possibleData[0], sdkVersion)}</CODE> values.
        </CALLOUT>
      </div>
    );
  }
  return undefined;
};

const APISectionTypes = ({ data, sdkVersion, header = 'Types' }: APISectionTypesProps) =>
  data?.length ? (
    <>
      <H2 key="types-header">{header}</H2>
      {data.map(d => renderType(d, sdkVersion))}
    </>
  ) : null;

export default APISectionTypes;
