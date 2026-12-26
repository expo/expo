import { parse } from 'acorn';

// AST transformer adds `getStaticProps` to the tree based on provided mapping.
// When remark-api-section-data collected API reference data for the page, it is
// merged into the props so it reaches hydration through `__NEXT_DATA__` instead
// of the client JS bundles.
export default function createNextStaticProps(map) {
  return function transformer(tree, file) {
    const overrides = [];
    if (file.data?.filePath) {
      overrides.push(`meta: { ...__props.meta, filePath: ${JSON.stringify(file.data.filePath)} }`);
    }
    if (file.data?.apiSectionDataExpression) {
      overrides.push(`apiSectionData: ${file.data.apiSectionDataExpression}`);
    }
    const body =
      overrides.length > 0
        ? `{ const __props = ${map}; return { props: { ...__props, ${overrides.join(', ')} } }; }`
        : `({ props: ${map} })`;
    tree.children.push({
      type: 'mdxjsEsm',
      data: {
        estree: parse(`export const getStaticProps = () => ${body};`, {
          sourceType: 'module',
          ecmaVersion: 2022,
        }),
      },
    });
  };
}
